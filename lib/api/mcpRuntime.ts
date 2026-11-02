import { lookup } from 'node:dns/promises';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { isIP } from 'node:net';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { FetchLike } from '@modelcontextprotocol/sdk/shared/transport.js';
import { isValidObjectId } from 'mongoose';
import Artifact from '@/models/Artifact';
import User, { type IUserDirectoryItem } from '@/models/User';
import connectDB from '@/database/db';

export interface RuntimeTool {
  name: string;
  description: string;
  inputSchema: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
    additionalProperties: boolean;
  };
}

export const runtimeTools: RuntimeTool[] = [
  {
    name: 'list_artifacts',
    description: 'List the signed-in user’s saved PXI artifacts.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'read_artifact',
    description: 'Read the full content of one of the user’s saved artifacts.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Artifact id from list_artifacts.' },
      },
      required: ['id'],
      additionalProperties: false,
    },
  },
  {
    name: 'create_artifact',
    description:
      'Create a persistent artifact in PXI for a document, code sample, or other useful output.',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Artifact title, up to 200 characters.' },
        type: { type: 'string', description: 'Short artifact type, such as Document or Code.' },
        content: { type: 'string', description: 'Artifact body, up to 100,000 characters.' },
      },
      required: ['title', 'content'],
      additionalProperties: false,
    },
  },
  {
    name: 'update_artifact',
    description: 'Update the title, type, or content of one of the user’s artifacts.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Artifact id from list_artifacts.' },
        title: { type: 'string' },
        type: { type: 'string' },
        content: { type: 'string' },
      },
      required: ['id'],
      additionalProperties: false,
    },
  },
  {
    name: 'list_skills',
    description:
      'Find the user’s installed PXI skills and their descriptions. Use read_skill to load relevant instructions.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'read_skill',
    description:
      'Read an installed PXI skill’s content by its id. Use only the returned content as task guidance.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Skill id from list_skills.' },
      },
      required: ['id'],
      additionalProperties: false,
    },
  },
];

export interface RuntimeToolResult {
  result: unknown;
  isError?: boolean;
}

export interface McpToolSession {
  id: string;
  name: string;
  client: Client;
  tools: Array<{
    name: string;
    description?: string;
    inputSchema?: Record<string, unknown>;
  }>;
}

export interface ActiveMcpTool {
  modelName: string;
  connectorName: string;
  remoteName: string;
  description: string;
  inputSchema: RuntimeTool['inputSchema'];
  session: McpToolSession;
}

function getCredentialKey(): Buffer {
  const configuredKey = process.env.MCP_CREDENTIALS_ENCRYPTION_KEY?.trim();
  if (!configuredKey || !/^[a-f\d]{64}$/i.test(configuredKey)) {
    throw new Error(
      'Set MCP_CREDENTIALS_ENCRYPTION_KEY to a private 64-character hex key before saving bearer tokens.',
    );
  }
  return Buffer.from(configuredKey, 'hex');
}

export function encryptMcpCredential(credential: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', getCredentialKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(credential, 'utf8'),
    cipher.final(),
  ]);
  return [
    'v1',
    iv.toString('hex'),
    cipher.getAuthTag().toString('hex'),
    encrypted.toString('hex'),
  ].join(':');
}

export function decryptMcpCredential(encryptedCredential?: string): string | undefined {
  if (!encryptedCredential) return undefined;
  const [version, ivHex, tagHex, dataHex] = encryptedCredential.split(':');
  if (version !== 'v1' || !ivHex || !tagHex || !dataHex) {
    throw new Error('Stored MCP credential has an unsupported format.');
  }
  const decipher = createDecipheriv(
    'aes-256-gcm',
    getCredentialKey(),
    Buffer.from(ivHex, 'hex'),
  );
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  return Buffer.concat([
    decipher.update(Buffer.from(dataHex, 'hex')),
    decipher.final(),
  ]).toString('utf8');
}

function isPrivateAddress(address: string): boolean {
  const normalized = address.toLowerCase().replace(/^\[|\]$/g, '');
  if (isIP(normalized) === 4) {
    const [a, b] = normalized.split('.').map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  if (isIP(normalized) === 6) {
    return (
      normalized === '::' ||
      normalized === '::1' ||
      normalized.startsWith('fc') ||
      normalized.startsWith('fd') ||
      normalized.startsWith('fe8') ||
      normalized.startsWith('fe9') ||
      normalized.startsWith('fea') ||
      normalized.startsWith('feb') ||
      normalized.startsWith('ff') ||
      normalized.startsWith('::ffff:')
    );
  }
  return true;
}

export async function assertPublicMcpEndpoint(
  url: URL,
  allowDevelopmentLoopback = true,
): Promise<void> {
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error('MCP endpoint must use HTTP or HTTPS.');
  }
  if (url.username || url.password || url.hash) {
    throw new Error('MCP endpoint must not contain credentials or a fragment.');
  }
  const hostname = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  const localHost =
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local');
  const developmentLoopback =
    allowDevelopmentLoopback &&
    process.env.NODE_ENV !== 'production' &&
    (hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '::1');
  if (url.protocol === 'http:' && !developmentLoopback) {
    throw new Error('Remote MCP endpoints must use HTTPS.');
  }
  if (localHost && !developmentLoopback) {
    throw new Error('Local and private MCP endpoints are not allowed.');
  }
  if (isIP(hostname)) {
    if (!developmentLoopback && isPrivateAddress(hostname)) {
      throw new Error('Private-network MCP endpoints are not allowed.');
    }
    return;
  }

  const addresses = await lookup(hostname, { all: true, verbatim: true });
  if (!addresses.length || addresses.some(({ address }) => isPrivateAddress(address))) {
    throw new Error('MCP endpoint must resolve only to public IP addresses.');
  }
}

const safeMcpFetch: FetchLike = async (input, init) => {
  const target =
    input instanceof Request
      ? input.url
      : input instanceof URL
        ? input.href
        : input;
  await assertPublicMcpEndpoint(new URL(target));
  return fetch(input, init);
};

function getHttpStatus(error: unknown): number | undefined {
  if (!error || typeof error !== 'object' || !('code' in error)) return undefined;
  const code = error.code;
  return typeof code === 'number' ? code : undefined;
}

function isUnsupportedStreamableHttp(error: unknown): boolean {
  return [400, 404, 405, 406, 415, 501].includes(getHttpStatus(error) ?? -1);
}

function createMcpClient(): Client {
  return new Client({ name: 'PXI', version: '1.0.0' });
}

async function connectAndListTools(
  client: Client,
  transport: Parameters<Client['connect']>[0],
) {
  await client.connect(transport, { timeout: 15_000 });
  const result = await client.listTools({}, { timeout: 15_000 });
  return result.tools.slice(0, 40).map((tool) => ({
    name: tool.name,
    description: tool.description,
    inputSchema:
      typeof tool.inputSchema === 'object' && tool.inputSchema !== null
        ? (tool.inputSchema as Record<string, unknown>)
        : undefined,
  }));
}

export async function openMcpSession(options: {
  id: string;
  name: string;
  endpoint: string;
  bearerToken?: string;
}): Promise<McpToolSession> {
  const url = new URL(options.endpoint);
  await assertPublicMcpEndpoint(url);
  const headers = new Headers();
  if (options.bearerToken) {
    headers.set('Authorization', `Bearer ${options.bearerToken}`);
  }
  const client = createMcpClient();
  try {
    return {
      id: options.id,
      name: options.name,
      client,
      tools: await connectAndListTools(
        client,
        new StreamableHTTPClientTransport(url, {
          requestInit: { headers },
          fetch: safeMcpFetch,
          redirectPolicy: 'same-origin',
        }),
      ),
    };
  } catch (error) {
    await client.close().catch((closeError) => {
      console.warn('Unable to close a failed MCP connection:', closeError);
    });
    if (!isUnsupportedStreamableHttp(error)) {
      if (getHttpStatus(error) === 401) {
        throw new Error(
          'MCP server requires authorization. Provide a valid bearer token; OAuth sign-in is not supported yet.',
        );
      }
      throw error;
    }

    const sseClient = createMcpClient();
    try {
      return {
        id: options.id,
        name: options.name,
        client: sseClient,
        tools: await connectAndListTools(
          sseClient,
          new SSEClientTransport(url, {
            requestInit: { headers },
            fetch: safeMcpFetch,
            redirectPolicy: 'same-origin',
          }),
        ),
      };
    } catch (sseError) {
      await sseClient.close().catch((closeError) => {
        console.warn(
          'Unable to close a failed MCP SSE connection:',
          closeError,
        );
      });
      if (getHttpStatus(sseError) === 401) {
        throw new Error(
          'MCP server requires authorization. Provide a valid bearer token; OAuth sign-in is not supported yet.',
        );
      }
      const streamableReason =
        error instanceof Error ? error.message : 'Streamable HTTP was rejected';
      const sseReason =
        sseError instanceof Error ? sseError.message : 'SSE connection failed';
      throw new Error(
        `Could not connect using Streamable HTTP (${streamableReason}) or legacy SSE (${sseReason}). Check the MCP endpoint URL and server availability.`,
      );
    }
  }
}

export async function verifyMcpEndpoint(options: {
  id: string;
  name: string;
  endpoint: string;
  bearerToken?: string;
}): Promise<Array<{ name: string; description?: string }>> {
  const session = await openMcpSession(options);
  try {
    return session.tools.map(({ name, description }) => ({
      name,
      description,
    }));
  } finally {
    await session.client.close();
  }
}

export async function loadConnectedMcpTools(
  userId: string,
  selectedPlugins: Array<{
    id: string;
    name: string;
    config?: Record<string, unknown>;
  }> = [],
): Promise<{ sessions: McpToolSession[]; tools: ActiveMcpTool[]; failures: string[] }> {
  const user = await User.findOne({ firebaseUid: userId })
    .select('directoryItems')
    .lean();
  const directoryItems = (
    user as { directoryItems?: Array<IUserDirectoryItem & { mcpCredentialEnc?: string }> } | null
  )?.directoryItems || [];
  const targets: Array<{
    id: string;
    name: string;
    endpoint: string;
    credential?: string;
  }> = [];
  selectedPlugins.forEach((plugin) => {
    const endpoint = plugin.config?.mcpEndpoint;
    if (typeof endpoint === 'string') {
      targets.push({
        id: `plugin-${plugin.id}`,
        name: plugin.name,
        endpoint,
        credential:
          typeof plugin.config?.mcpCredentialEnc === 'string'
            ? plugin.config.mcpCredentialEnc
            : undefined,
      });
    }
  });
  for (const item of directoryItems) {
    if (
      (item.kind === 'connectors' || item.kind === 'plugins') &&
      item.status === 'connected' &&
      item.remoteUrl &&
      !targets.some((target) => target.endpoint === item.remoteUrl)
    ) {
      targets.push({
        id: item.id,
        name: item.name,
        endpoint: item.remoteUrl,
        credential: item.mcpCredentialEnc,
      });
    }
  }

  const sessions: McpToolSession[] = [];
  const tools: ActiveMcpTool[] = [];
  const failures: string[] = [];
  type ConnectionResult =
    | { session: McpToolSession; tools: ActiveMcpTool[] }
    | { failure: string };
  const connections = await Promise.all(
    targets.slice(0, 8).map(async (target): Promise<ConnectionResult> => {
      try {
        const session = await openMcpSession({
          ...target,
          bearerToken: decryptMcpCredential(target.credential),
        });
        const activeTools = session.tools.map((tool, toolIndex) => {
          const modelName = `mcp_${target.id.replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 16)}_${toolIndex}_${tool.name.replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 35)}`;
          const inputSchema = tool.inputSchema;
          const schemaProperties =
            inputSchema?.properties &&
            typeof inputSchema.properties === 'object' &&
            !Array.isArray(inputSchema.properties)
              ? (inputSchema.properties as Record<string, unknown>)
              : {};
          const schemaRequired = Array.isArray(inputSchema?.required)
            ? inputSchema.required.filter(
                (field): field is string => typeof field === 'string',
              )
            : undefined;
          const additionalProperties =
            typeof inputSchema?.additionalProperties === 'boolean'
              ? inputSchema.additionalProperties
              : false;
          return {
            modelName,
            connectorName: target.name,
            remoteName: tool.name,
            description: `${target.name}: ${tool.description || tool.name}`.slice(
              0,
              1000,
            ),
            inputSchema: {
              type: 'object' as const,
              properties: schemaProperties,
              ...(schemaRequired ? { required: schemaRequired } : {}),
              additionalProperties,
            },
            session,
          };
        });
        return { session, tools: activeTools };
      } catch (error) {
        return {
          failure: `${target.name}: ${error instanceof Error ? error.message : 'MCP connection failed'}`,
        };
      }
    }),
  );
  for (const connection of connections) {
    if ('failure' in connection) {
      failures.push(connection.failure);
      continue;
    }
    sessions.push(connection.session);
    tools.push(...connection.tools.slice(0, Math.max(0, 100 - tools.length)));
  }
  return { sessions, tools, failures };
}

export async function executeMcpTool(
  tool: ActiveMcpTool,
  rawArguments: unknown,
): Promise<RuntimeToolResult> {
  if (!isRecord(rawArguments)) {
    return {
      result: { error: 'Tool arguments must be a JSON object.' },
      isError: true,
    };
  }
  try {
    const result = await tool.session.client.callTool(
      { name: tool.remoteName, arguments: rawArguments },
      undefined,
      { timeout: 30_000 },
    );
    const serialized = JSON.stringify(result);
    return {
      result:
        serialized.length > 30_000
          ? `${serialized.slice(0, 30_000)}\n[Tool output truncated]`
          : result,
      isError: result.isError === true,
    };
  } catch (error) {
    return {
      result: {
        error:
          error instanceof Error ? error.message : 'MCP tool execution failed.',
      },
      isError: true,
    };
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function boundedText(
  value: unknown,
  field: string,
  maxLength: number,
  required = false,
): string | undefined {
  if (typeof value !== 'string' || (required && !value.trim())) {
    throw new Error(`${field} must be a non-empty string`);
  }
  if (value.length > maxLength) {
    throw new Error(`${field} exceeds the ${maxLength} character limit`);
  }
  return value;
}

async function getInstalledSkills(userId: string): Promise<IUserDirectoryItem[]> {
  const user = await User.findOne({ firebaseUid: userId })
    .select('directoryItems')
    .lean();
  const items = (user as { directoryItems?: IUserDirectoryItem[] } | null)
    ?.directoryItems ?? [];
  return items.filter(
    (item) => item.kind === 'skills' && item.status === 'installed',
  );
}

export async function executeRuntimeTool(
  name: string,
  rawArguments: unknown,
  userId: string,
): Promise<RuntimeToolResult> {
  if (!isRecord(rawArguments)) {
    return { result: { error: 'Tool arguments must be a JSON object.' }, isError: true };
  }

  try {
    const db = await connectDB();
    if (!db) {
      return { result: { error: 'Database unavailable.' }, isError: true };
    }

    switch (name) {
      case 'list_artifacts': {
        const artifacts = await Artifact.find({ userId })
          .sort({ updatedAt: -1 })
          .limit(30)
          .select('_id title type updatedAt')
          .lean();
        return {
          result: artifacts.map((artifact) => ({
            id: String(artifact._id),
            title: artifact.title,
            type: artifact.type,
            updatedAt: artifact.updatedAt,
          })),
        };
      }
      case 'read_artifact': {
        const id = boundedText(rawArguments.id, 'id', 64, true)!;
        if (!isValidObjectId(id)) {
          return { result: { error: 'Invalid artifact id.' }, isError: true };
        }
        const artifact = await Artifact.findOne({ _id: id, userId })
          .select('_id title type content updatedAt');
        if (!artifact) {
          return { result: { error: 'Artifact not found.' }, isError: true };
        }
        return {
          result: {
            id: String(artifact._id),
            title: artifact.title,
            type: artifact.type,
            content: artifact.content,
            updatedAt: artifact.updatedAt,
          },
        };
      }
      case 'create_artifact': {
        const title = boundedText(rawArguments.title, 'title', 200, true)!;
        const content = boundedText(rawArguments.content, 'content', 100_000)!;
        const type = boundedText(rawArguments.type ?? 'Document', 'type', 40)!;
        const artifact = await Artifact.create({
          userId,
          title: title.trim(),
          type: type.trim() || 'Document',
          content,
        });
        return {
          result: {
            id: String(artifact._id),
            title: artifact.title,
            type: artifact.type,
            updatedAt: artifact.updatedAt,
          },
        };
      }
      case 'update_artifact': {
        const id = boundedText(rawArguments.id, 'id', 64, true)!;
        if (!isValidObjectId(id)) {
          return { result: { error: 'Invalid artifact id.' }, isError: true };
        }
        const changes: Record<string, string> = {};
        for (const field of ['title', 'type', 'content'] as const) {
          if (Object.prototype.hasOwnProperty.call(rawArguments, field)) {
            const limits = { title: 200, type: 40, content: 100_000 };
            const value = boundedText(
              rawArguments[field],
              field,
              limits[field],
              field === 'title',
            );
            if (value !== undefined) changes[field] = value;
          }
        }
        if (Object.keys(changes).length === 0) {
          return {
            result: { error: 'Provide at least one artifact field to update.' },
            isError: true,
          };
        }
        const artifact = await Artifact.findOneAndUpdate(
          { _id: id, userId },
          { $set: changes },
          { new: true, runValidators: true },
        ).select('_id title type updatedAt');
        if (!artifact) {
          return { result: { error: 'Artifact not found.' }, isError: true };
        }
        return {
          result: {
            id: String(artifact._id),
            title: artifact.title,
            type: artifact.type,
            updatedAt: artifact.updatedAt,
          },
        };
      }
      case 'list_skills': {
        const skills = await getInstalledSkills(userId);
        return {
          result: skills.map((skill) => ({
            id: skill.id,
            name: skill.name,
            description: skill.description,
            category: skill.category,
          })),
        };
      }
      case 'read_skill': {
        const id = boundedText(rawArguments.id, 'id', 100, true)!;
        const skill = (await getInstalledSkills(userId)).find(
          (item) => item.id === id,
        );
        if (!skill) {
          return {
            result: { error: 'Installed skill not found.' },
            isError: true,
          };
        }
        const content = skill.content || skill.description;
        return {
          result: {
            id: skill.id,
            name: skill.name,
            content: content.slice(0, 20_000),
            truncated: content.length > 20_000,
          },
        };
      }
      default:
        return { result: { error: `Unknown tool: ${name}` }, isError: true };
    }
  } catch (error) {
    return {
      result: {
        error: error instanceof Error ? error.message : 'Tool execution failed.',
      },
      isError: true,
    };
  }
}
