import { isValidObjectId, type Model } from 'mongoose';
import { NextRequest, NextResponse } from 'next/server';

import connectDB from '@/database/db';
import Connector from '@/models/Connector';
import Plugin from '@/models/Plugin';
import Project from '@/models/Project';
import Skill from '@/models/Skill';
import { getUserIdFromRequest } from './auth';
import {
  decryptMcpCredential,
  encryptMcpCredential,
  verifyMcpEndpoint,
} from './mcpRuntime';

export type UserResource = 'projects' | 'plugins' | 'connectors' | 'skills';

const resourceModels: Record<UserResource, Model<any>> = {
  projects: Project,
  plugins: Plugin,
  connectors: Connector,
  skills: Skill,
};

const resourceFields: Record<UserResource, string[]> = {
  projects: [
    'name',
    'description',
    'summary',
    'status',
    'tags',
    'metadata',
  ],
  plugins: [
    'name',
    'description',
    'category',
    'version',
    'status',
    'config',
    'sourceUrl',
    'author',
  ],
  connectors: ['name', 'description', 'type', 'status', 'config', 'icon'],
  skills: [
    'name',
    'description',
    'category',
    'version',
    'author',
    'status',
    'prompt',
    'config',
  ],
};

const singularNames: Record<UserResource, string> = {
  projects: 'project',
  plugins: 'plugin',
  connectors: 'connector',
  skills: 'skill',
};

function pickFields(
  resource: UserResource,
  body: Record<string, unknown>,
): Record<string, unknown> {
  return Object.fromEntries(
    resourceFields[resource]
      .filter((field) => Object.prototype.hasOwnProperty.call(body, field))
      .map((field) => [field, body[field]]),
  );
}

async function getAuthenticatedUser(req: NextRequest) {
  const userId = await getUserIdFromRequest(req);
  if (!userId) {
    return {
      userId: null,
      response: NextResponse.json(
        { message: 'Authentication required' },
        { status: 401 },
      ),
    };
  }
  return { userId, response: null };
}

export async function getUserResources(
  req: NextRequest,
  resource: UserResource,
) {
  const { userId, response } = await getAuthenticatedUser(req);
  if (response) return response;

  const db = await connectDB();
  if (!db) {
    return NextResponse.json(
      { message: 'Database unavailable' },
      { status: 503 },
    );
  }

  const ownerField = resource === 'projects' ? 'ownerId' : 'userId';
  const items = await resourceModels[resource]
    .find({ [ownerField]: userId })
    .sort({ updatedAt: -1 })
    .lean();
  if (resource === 'plugins') {
    return NextResponse.json({
      plugins: items.map((item) => ({
        ...item,
        config: {
          ...(item.config || {}),
          mcpCredentialEnc: undefined,
        },
      })),
    });
  }
  return NextResponse.json({ [resource]: items });
}

export async function createUserResource(
  req: NextRequest,
  resource: UserResource,
) {
  const { userId, response } = await getAuthenticatedUser(req);
  if (response) return response;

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
  if (typeof body.name !== 'string' || !body.name.trim()) {
    return NextResponse.json(
      { message: 'A name is required' },
      { status: 400 },
    );
  }

  const db = await connectDB();
  if (!db) {
    return NextResponse.json(
      { message: 'Database unavailable' },
      { status: 503 },
    );
  }

  const ownerField = resource === 'projects' ? 'ownerId' : 'userId';
  const fields = pickFields(resource, body);
  if (resource === 'plugins') {
    const config =
      typeof body.config === 'object' && body.config !== null
        ? { ...(body.config as Record<string, unknown>) }
        : {};
    delete config.mcpCredentialEnc;
    delete config.mcpTools;
    const endpoint =
      typeof body.mcpEndpoint === 'string'
        ? body.mcpEndpoint.trim()
        : typeof config.mcpEndpoint === 'string'
          ? config.mcpEndpoint.trim()
          : '';
    const bearerToken =
      typeof body.mcpBearerToken === 'string' ? body.mcpBearerToken.trim() : '';
    if (bearerToken.length > 8192) {
      return NextResponse.json(
        { message: 'Bearer token is too long' },
        { status: 400 },
      );
    }
    if (endpoint) {
      try {
        if (endpoint.length > 2048) {
          throw new Error('MCP endpoint URL is too long.');
        }
        const tools = await verifyMcpEndpoint({
          id: 'plugin-test',
          name: body.name.trim(),
          endpoint,
          bearerToken: bearerToken || undefined,
        });
        if (tools.length === 0) {
          throw new Error('This MCP server did not advertise any tools.');
        }
        config.mcpEndpoint = endpoint;
        config.mcpTools = tools;
        if (bearerToken) {
          config.mcpCredentialEnc = encryptMcpCredential(bearerToken);
        }
      } catch (error) {
        return NextResponse.json(
          {
            message:
              error instanceof Error
                ? `Unable to connect plugin MCP server: ${error.message}`
                : 'Unable to connect plugin MCP server.',
          },
          { status: 400 },
        );
      }
    }
    fields.config = config;
  }
  const item = await resourceModels[resource].create({
    ...fields,
    name: body.name.trim(),
    [ownerField]: userId,
  });
  const responseItem =
    resource === 'plugins'
      ? {
          ...item.toObject(),
          config: {
            ...(item.config || {}),
            mcpCredentialEnc: undefined,
          },
        }
      : item;
  return NextResponse.json(
    { [singularNames[resource]]: responseItem },
    { status: 201 },
  );
}

export async function updateUserResource(
  req: NextRequest,
  resource: UserResource,
  id: string,
) {
  const { userId, response } = await getAuthenticatedUser(req);
  if (response) return response;
  if (!isValidObjectId(id)) {
    return NextResponse.json(
      { message: 'Invalid resource id' },
      { status: 400 },
    );
  }

  const db = await connectDB();
  if (!db) {
    return NextResponse.json(
      { message: 'Database unavailable' },
      { status: 503 },
    );
  }

  const ownerField = resource === 'projects' ? 'ownerId' : 'userId';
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
  const updates = pickFields(resource, body);
  if (
    resource === 'plugins' &&
    (Object.prototype.hasOwnProperty.call(body, 'config') ||
      typeof body.mcpEndpoint === 'string' ||
      typeof body.mcpBearerToken === 'string')
  ) {
    const existing = (await Plugin.findOne({ _id: id, userId })
      .select('config')
      .lean()) as { config?: Record<string, unknown> } | null;
    if (!existing) {
      return NextResponse.json(
        { message: 'plugin not found' },
        { status: 404 },
      );
    }
    const existingConfig =
      typeof existing.config === 'object' && existing.config !== null
        ? existing.config
        : {};
    const config =
      typeof body.config === 'object' && body.config !== null
        ? { ...(body.config as Record<string, unknown>) }
        : { ...existingConfig };
    delete config.mcpCredentialEnc;
    const endpoint =
      typeof body.mcpEndpoint === 'string'
        ? body.mcpEndpoint.trim()
        : typeof config.mcpEndpoint === 'string'
          ? config.mcpEndpoint.trim()
          : '';
    const bearerToken =
      typeof body.mcpBearerToken === 'string'
        ? body.mcpBearerToken.trim()
        : '';
    if (bearerToken.length > 8192) {
      return NextResponse.json(
        { message: 'Bearer token is too long' },
        { status: 400 },
      );
    }
    if (endpoint) {
      try {
        const sameEndpoint = endpoint === existingConfig.mcpEndpoint;
        const credential =
          bearerToken ||
          (sameEndpoint && typeof existingConfig.mcpCredentialEnc === 'string'
            ? decryptMcpCredential(existingConfig.mcpCredentialEnc)
            : undefined);
        const tools = await verifyMcpEndpoint({
          id: 'plugin-update-test',
          name: typeof body.name === 'string' ? body.name : 'Plugin',
          endpoint,
          bearerToken: credential,
        });
        if (tools.length === 0) {
          throw new Error('This MCP server did not advertise any tools.');
        }
        config.mcpEndpoint = endpoint;
        config.mcpTools = tools;
        if (bearerToken) {
          config.mcpCredentialEnc = encryptMcpCredential(bearerToken);
        } else if (sameEndpoint && existingConfig.mcpCredentialEnc) {
          config.mcpCredentialEnc = existingConfig.mcpCredentialEnc;
        }
      } catch (error) {
        return NextResponse.json(
          {
            message:
              error instanceof Error
                ? `Unable to connect plugin MCP server: ${error.message}`
                : 'Unable to connect plugin MCP server.',
          },
          { status: 400 },
        );
      }
    } else {
      delete config.mcpEndpoint;
      delete config.mcpTools;
      delete config.mcpCredentialEnc;
    }
    updates.config = config;
  }
  const item = await resourceModels[resource].findOneAndUpdate(
    { _id: id, [ownerField]: userId },
    { $set: updates },
    { new: true, runValidators: true },
  );
  if (!item) {
    return NextResponse.json(
      { message: `${singularNames[resource]} not found` },
      { status: 404 },
    );
  }
  const responseItem =
    resource === 'plugins'
      ? {
          ...item.toObject(),
          config: {
            ...(item.config || {}),
            mcpCredentialEnc: undefined,
          },
        }
      : item;
  return NextResponse.json({ [singularNames[resource]]: responseItem });
}

export async function deleteUserResource(
  req: NextRequest,
  resource: UserResource,
  id: string,
) {
  const { userId, response } = await getAuthenticatedUser(req);
  if (response) return response;
  if (!isValidObjectId(id)) {
    return NextResponse.json(
      { message: 'Invalid resource id' },
      { status: 400 },
    );
  }

  const db = await connectDB();
  if (!db) {
    return NextResponse.json(
      { message: 'Database unavailable' },
      { status: 503 },
    );
  }

  const ownerField = resource === 'projects' ? 'ownerId' : 'userId';
  const item = await resourceModels[resource].findOneAndDelete({
    _id: id,
    [ownerField]: userId,
  });
  if (!item) {
    return NextResponse.json(
      { message: `${singularNames[resource]} not found` },
      { status: 404 },
    );
  }
  return NextResponse.json({ success: true });
}
