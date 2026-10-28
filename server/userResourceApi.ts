import { isValidObjectId, type Model } from 'mongoose';
import { NextRequest, NextResponse } from 'next/server';

import connectDB from '@/database/db';
import Connector from '@/models/Connector';
import Plugin from '@/models/Plugin';
import Project from '@/models/Project';
import Skill from '@/models/Skill';
import { getUserIdFromRequest } from '@/server/auth';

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
  return NextResponse.json({ [resource]: items });
}

export async function createUserResource(
  req: NextRequest,
  resource: UserResource,
) {
  const { userId, response } = await getAuthenticatedUser(req);
  if (response) return response;

  const body = (await req.json()) as Record<string, unknown>;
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
  const item = await resourceModels[resource].create({
    ...pickFields(resource, body),
    name: body.name.trim(),
    [ownerField]: userId,
  });
  return NextResponse.json(
    { [singularNames[resource]]: item },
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
  const item = await resourceModels[resource].findOneAndUpdate(
    { _id: id, [ownerField]: userId },
    { $set: pickFields(resource, (await req.json()) as Record<string, unknown>) },
    { new: true, runValidators: true },
  );
  if (!item) {
    return NextResponse.json(
      { message: `${singularNames[resource]} not found` },
      { status: 404 },
    );
  }
  return NextResponse.json({ [singularNames[resource]]: item });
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
