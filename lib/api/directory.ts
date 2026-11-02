import { randomUUID } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/database/db';
import User, { type IUserDirectoryItem } from '@/models/User';
import { getUserIdFromRequest } from './auth';
import {
  decryptMcpCredential,
  encryptMcpCredential,
  verifyMcpEndpoint,
} from './mcpRuntime';

export type DirectoryKind = 'skills' | 'connectors' | 'plugins';

async function getMcpCatalog(search: string, cursor: string) {
  const registryUrl = new URL(
    process.env.MCP_REGISTRY_URL ||
      'https://registry.modelcontextprotocol.io/v0.1/servers',
  );
  registryUrl.searchParams.set('limit', '100');
  if (cursor) registryUrl.searchParams.set('cursor', cursor);
  const response = await fetch(registryUrl, { next: { revalidate: 300 } });
  if (!response.ok) throw new Error('MCP registry unavailable');
  const payload = (await response.json()) as {
    servers?: Array<{
      server?: {
        name?: string;
        title?: string;
        description?: string;
        websiteUrl?: string;
        icons?: Array<{ src?: string }>;
        remotes?: Array<{ url?: string }>;
      };
    }>;
    metadata?: { nextCursor?: string };
  };
  const normalizedSearch = search.trim().toLowerCase();
  const catalog = (payload.servers || [])
    .map(({ server }) => server)
    .filter(
      (
        server,
      ): server is {
        name: string;
        title?: string;
        description?: string;
        websiteUrl?: string;
        icons?: Array<{ src?: string }>;
        remotes?: Array<{ url?: string }>;
      } => Boolean(server?.name),
    )
    .filter(
      (server) =>
        !normalizedSearch ||
        `${server.name} ${server.title || ''} ${server.description || ''}`
          .toLowerCase()
          .includes(normalizedSearch),
    )
    .map((server) => ({
      id: `registry:${server.name}`,
      name: server.title || server.name,
      description:
        server.description || 'MCP server from the official registry.',
      author: server.name.split('/')[1] || server.name,
      category: 'MCP',
      downloads: '-',
      remoteUrl: server.remotes?.find((remote) => remote.url)?.url || '',
      iconUrl: server.icons?.find((icon) => icon.src)?.src || '',
      websiteUrl: server.websiteUrl || '',
      source: 'MCP Registry',
    }));
  return {
    items: Array.from(new Map(catalog.map((item) => [item.id, item])).values()),
    nextCursor: payload.metadata?.nextCursor || null,
  };
}

async function getGithubSkills(search: string, cursor: string) {
  const page = Number(cursor || '1');
  const response = await fetch(
    `https://api.github.com/repos/anthropics/skills/contents/skills?per_page=100&page=${page}`,
    {
      headers: { Accept: 'application/vnd.github+json' },
      next: { revalidate: 300 },
    },
  );
  if (!response.ok) throw new Error('GitHub skills catalog unavailable');
  const entries = (await response.json()) as Array<{
    type?: string;
    name?: string;
    path?: string;
    html_url?: string;
  }>;
  const normalizedSearch = search.trim().toLowerCase();
  const items = entries
    .filter((entry) => entry.type === 'dir' && entry.name)
    .filter((entry) => entry.name!.toLowerCase().includes(normalizedSearch))
    .map((entry) => ({
      id: `github:anthropics/skills:${entry.name}`,
      name: entry.name!,
      description:
        'Skill published in the official PXI skills repository.',
      author: 'PXI',
      category: 'Skills',
      downloads: '-',
      source: 'GitHub',
      sourceUrl:
        entry.html_url ||
        `https://github.com/anthropics/skills/tree/main/${entry.path}`,
    }));
  const nextLink = response.headers
    .get('link')
    ?.match(/<([^>]+)>;\s*rel="next"/)?.[1];
  const nextCursor = nextLink
    ? new URL(nextLink).searchParams.get('page')
    : null;
  return { items, nextCursor };
}

async function loadOfficialSkillContent(sourceUrl: string): Promise<string> {
  const parsed = new URL(sourceUrl);
  const match = parsed.pathname.match(
    /^\/anthropics\/skills\/tree\/main\/skills\/([a-zA-Z0-9._-]+)\/?$/,
  );
  if (parsed.protocol !== 'https:' || parsed.hostname !== 'github.com' || !match) {
    throw new Error('Only skills from the official GitHub skills catalog can be installed by URL.');
  }
  const response = await fetch(
    `https://raw.githubusercontent.com/anthropics/skills/main/skills/${encodeURIComponent(match[1])}/SKILL.md`,
    { signal: AbortSignal.timeout(10_000) },
  );
  if (!response.ok || !response.body) {
    throw new Error('The selected GitHub skill does not contain a readable SKILL.md file.');
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let content = '';
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    content += decoder.decode(value, { stream: true });
    if (content.length > 100_000) {
      await reader.cancel();
      throw new Error('The selected skill exceeds the 100,000 character limit.');
    }
  }
  content += decoder.decode();
  return content;
}

export async function directoryGet(req: NextRequest, kind: DirectoryKind) {
  const searchParams = new URL(req.url).searchParams;
  if (searchParams.get('catalog')) {
    try {
      const catalog =
        kind === 'skills'
          ? await getGithubSkills(
              searchParams.get('search') || '',
              searchParams.get('cursor') || '',
            )
          : await getMcpCatalog(
              searchParams.get('search') || '',
              searchParams.get('cursor') || '',
            );
      return NextResponse.json(catalog);
    } catch {
      return NextResponse.json(
        { message: 'Directory catalog unavailable', items: [] },
        { status: 502 },
      );
    }
  }
  const userId = await getUserIdFromRequest(req);
  if (!userId) {
    return NextResponse.json({ items: [] });
  }
  const db = await connectDB();
  if (!db) return NextResponse.json({ items: [] });
  const user = await User.findOne({ firebaseUid: userId })
    .select('directoryItems')
    .lean();
  const directoryItems =
    (user as unknown as { directoryItems?: IUserDirectoryItem[] } | null)
      ?.directoryItems || [];
  return NextResponse.json({
    items: directoryItems
      .filter((item) => item.kind === kind)
      .map(({ mcpCredentialEnc: _credential, ...item }) => item),
  });
}

export async function directoryPost(req: NextRequest, kind: DirectoryKind) {
  const firebaseUid = await getUserIdFromRequest(req);
  if (!firebaseUid)
    return NextResponse.json(
      { message: 'Authentication required' },
      { status: 401 },
    );
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await req.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Expected an object');
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { message: 'Request body must be a JSON object' },
      { status: 400 },
    );
  }
  if (
    typeof body.name !== 'string' ||
    !body.name.trim() ||
    body.name.length > 100
  )
    return NextResponse.json(
      { message: 'Name must be between 1 and 100 characters' },
      { status: 400 },
    );
  const remoteUrl =
    typeof body.remoteUrl === 'string' ? body.remoteUrl.trim() : '';
  if (remoteUrl.length > 2048) {
    return NextResponse.json(
      { message: 'MCP endpoint URL is too long' },
      { status: 400 },
    );
  }
  let mcpTools: Array<{ name: string; description?: string }> = [];
  let mcpCredentialEnc: string | undefined;
  let content =
    typeof body.content === 'string'
      ? body.content
      : typeof body.prompt === 'string'
        ? body.prompt
        : '';
  const sourceUrl =
    typeof body.sourceUrl === 'string' ? body.sourceUrl.trim() : '';
  if (sourceUrl.length > 2048 || content.length > 100_000) {
    return NextResponse.json(
      { message: 'Skill source URL or content exceeds the size limit' },
      { status: 400 },
    );
  }
  if (kind === 'skills' && !content && sourceUrl) {
    try {
      content = await loadOfficialSkillContent(sourceUrl);
    } catch (error) {
      return NextResponse.json(
        {
          message:
            error instanceof Error ? error.message : 'Unable to load skill content.',
        },
        { status: 400 },
      );
    }
  }
  if (kind === 'skills' && !content.trim()) {
    return NextResponse.json(
      { message: 'Skill instructions are required' },
      { status: 400 },
    );
  }
  if (kind !== 'skills') {
    try {
      if (!remoteUrl) throw new Error('Remote MCP endpoint is required.');
      const bearerToken =
        typeof body.bearerToken === 'string' ? body.bearerToken.trim() : '';
      if (bearerToken.length > 8192) {
        throw new Error('Bearer token is too long.');
      }
      mcpTools = await verifyMcpEndpoint({
        id: 'connection-test',
        name: body.name.trim(),
        endpoint: remoteUrl,
        bearerToken: bearerToken || undefined,
      });
      if (mcpTools.length === 0) {
        throw new Error('This MCP server did not advertise any tools.');
      }
      if (bearerToken) mcpCredentialEnc = encryptMcpCredential(bearerToken);
    } catch (error) {
      return NextResponse.json(
        {
          message:
            error instanceof Error
              ? `Unable to connect to MCP server: ${error.message}`
              : 'Unable to connect to MCP server.',
        },
        { status: 400 },
      );
    }
  }
  const db = await connectDB();
  if (!db)
    return NextResponse.json(
      { message: 'Database unavailable' },
      { status: 503 },
    );
  const item = {
    id: randomUUID(),
    kind,
    name: body.name.trim(),
    description:
      typeof body.description === 'string'
        ? body.description.trim().slice(0, 1000)
        : '',
    author:
      typeof body.author === 'string' ? body.author.trim().slice(0, 100) : 'You',
    category:
      typeof body.category === 'string'
        ? body.category.trim().slice(0, 100)
        : 'Other',
    content: content.slice(0, 100_000),
    remoteUrl,
    ...(mcpCredentialEnc ? { mcpCredentialEnc } : {}),
    ...(kind !== 'skills' ? { mcpTools } : {}),
    source: typeof body.source === 'string' ? body.source.trim().slice(0, 100) : '',
    sourceUrl: sourceUrl.slice(0, 2048),
    iconUrl:
      typeof body.iconUrl === 'string'
        ? body.iconUrl.trim().slice(0, 2048)
        : '',
    websiteUrl:
      typeof body.websiteUrl === 'string'
        ? body.websiteUrl.trim().slice(0, 2048)
        : '',
    status: kind === 'skills' ? 'installed' : 'connected',
    createdAt: new Date(),
  };
  await User.findOneAndUpdate(
    { firebaseUid },
    { $push: { directoryItems: item } },
  );
  const { mcpCredentialEnc: _credential, ...publicItem } = item;
  return NextResponse.json({ item: publicItem }, { status: 201 });
}

export async function directoryDelete(req: NextRequest, kind: DirectoryKind) {
  const firebaseUid = await getUserIdFromRequest(req);
  if (!firebaseUid)
    return NextResponse.json(
      { message: 'Authentication required' },
      { status: 401 },
    );
  const id = new URL(req.url).searchParams.get('id');
  if (!id)
    return NextResponse.json(
      { message: 'Item id is required' },
      { status: 400 },
    );
  const db = await connectDB();
  if (!db)
    return NextResponse.json(
      { message: 'Database unavailable' },
      { status: 503 },
    );
  await User.updateOne(
    { firebaseUid },
    { $pull: { directoryItems: { id, kind } } },
  );
  return NextResponse.json({ success: true });
}

export async function directoryPatch(
  req: NextRequest,
  kind: DirectoryKind,
  id: string,
) {
  const firebaseUid = await getUserIdFromRequest(req);
  if (!firebaseUid)
    return NextResponse.json(
      { message: 'Authentication required' },
      { status: 401 },
    );

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await req.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Expected an object');
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { message: 'Request body must be a JSON object' },
      { status: 400 },
    );
  }
  const fields = [
    'name',
    'description',
    'author',
    'category',
    'content',
    'remoteUrl',
    'source',
    'sourceUrl',
    'iconUrl',
    'websiteUrl',
  ];
  const updates = Object.fromEntries(
    fields
      .filter((field) => Object.prototype.hasOwnProperty.call(body, field))
      .map((field) => [field, body[field]]),
  );
  if (Object.prototype.hasOwnProperty.call(body, 'prompt')) {
    updates.content = body.prompt;
  }
  if (typeof body.status === 'string') {
    const requestedStatus =
      body.status === 'enabled' || body.status === 'installed'
        ? 'installed'
        : body.status === 'disabled' || body.status === 'connected'
          ? 'connected'
          : null;
    if (requestedStatus) {
      updates.status = kind === 'skills' ? requestedStatus : 'connected';
    }
  }

  const db = await connectDB();
  if (!db)
    return NextResponse.json(
      { message: 'Database unavailable' },
      { status: 503 },
    );
  if (kind !== 'skills') {
    const user = await User.findOne({ firebaseUid })
      .select('directoryItems')
      .lean();
    const items = (
      user as unknown as { directoryItems?: IUserDirectoryItem[] } | null
    )?.directoryItems || [];
    const existing = items.find((entry) => entry.id === id && entry.kind === kind);
    if (!existing) {
      return NextResponse.json(
        { message: 'Directory item not found' },
        { status: 404 },
      );
    }
    const endpoint =
      typeof updates.remoteUrl === 'string'
        ? updates.remoteUrl.trim()
        : existing.remoteUrl || '';
    const bearerToken =
      typeof body.bearerToken === 'string' ? body.bearerToken.trim() : '';
    if (bearerToken.length > 8192 || endpoint.length > 2048) {
      return NextResponse.json(
        { message: 'MCP endpoint or bearer token exceeds the size limit' },
        { status: 400 },
      );
    }
    if (updates.remoteUrl || bearerToken) {
      try {
        const sameEndpoint = endpoint === existing.remoteUrl;
        const credential =
          bearerToken ||
          (sameEndpoint
            ? decryptMcpCredential(existing.mcpCredentialEnc)
            : undefined);
        const tools = await verifyMcpEndpoint({
          id,
          name:
            typeof updates.name === 'string' ? updates.name : existing.name,
          endpoint,
          bearerToken: credential,
        });
        if (tools.length === 0) {
          throw new Error('This MCP server did not advertise any tools.');
        }
        updates.remoteUrl = endpoint;
        updates.mcpTools = tools;
        updates.status = 'connected';
        if (bearerToken) {
          updates.mcpCredentialEnc = encryptMcpCredential(bearerToken);
        } else if (!sameEndpoint) {
          updates.mcpCredentialEnc = '';
        }
      } catch (error) {
        return NextResponse.json(
          {
            message:
              error instanceof Error
                ? `Unable to connect to MCP server: ${error.message}`
                : 'Unable to connect to MCP server.',
          },
          { status: 400 },
        );
      }
    }
  }
  const result = await User.updateOne(
    { firebaseUid, directoryItems: { $elemMatch: { id, kind } } },
    {
      $set: Object.fromEntries(
        Object.entries(updates).map(([field, value]) => [
          `directoryItems.$.${field}`,
          value,
        ]),
      ),
    },
  );
  if (!result.matchedCount)
    return NextResponse.json(
      { message: 'Directory item not found' },
      { status: 404 },
    );

  const user = await User.findOne({ firebaseUid })
    .select('directoryItems')
    .lean();
  const item = (
    user as unknown as { directoryItems?: IUserDirectoryItem[] } | null
  )?.directoryItems?.find((entry) => entry.id === id && entry.kind === kind);
  if (!item) {
    return NextResponse.json(
      { message: 'Directory item not found' },
      { status: 404 },
    );
  }
  const { mcpCredentialEnc: _credential, ...publicItem } = item;
  return NextResponse.json({ item: publicItem });
}
