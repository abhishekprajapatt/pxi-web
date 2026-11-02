import { isValidObjectId } from 'mongoose';
import { NextRequest, NextResponse } from 'next/server';
import Artifact from '@/models/Artifact';
import connectDB from '@/database/db';
import { getUserIdFromRequest } from './auth';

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

export async function getArtifacts(req: NextRequest) {
  const { userId, response } = await getAuthenticatedUser(req);
  if (response) return response;
  const db = await connectDB();
  if (!db) {
    return NextResponse.json(
      { message: 'Database unavailable' },
      { status: 503 },
    );
  }
  const artifacts = await Artifact.find({ userId })
    .sort({ updatedAt: -1 })
    .lean();
  return NextResponse.json({
    artifacts: artifacts.map((artifact) => ({
      id: String(artifact._id),
      title: artifact.title,
      type: artifact.type,
      content: artifact.content,
      updatedAt: artifact.updatedAt,
    })),
  });
}

export async function createArtifact(req: NextRequest) {
  const { userId, response } = await getAuthenticatedUser(req);
  if (response) return response;
  const body = (await req.json()) as Record<string, unknown>;
  if (
    typeof body.title !== 'string' ||
    !body.title.trim() ||
    body.title.length > 200 ||
    (body.type !== undefined &&
      (typeof body.type !== 'string' || body.type.length > 40)) ||
    (body.content !== undefined &&
      (typeof body.content !== 'string' || body.content.length > 100_000))
  ) {
    return NextResponse.json(
      { message: 'Invalid artifact data' },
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
  const artifact = await Artifact.create({
    userId,
    title: body.title.trim(),
    type: typeof body.type === 'string' ? body.type : 'Document',
    content: typeof body.content === 'string' ? body.content : '',
  });
  return NextResponse.json(
    {
      artifact: {
        id: String(artifact._id),
        title: artifact.title,
        type: artifact.type,
        content: artifact.content,
        updatedAt: artifact.updatedAt,
      },
    },
    { status: 201 },
  );
}

export async function updateArtifact(req: NextRequest, id: string) {
  const { userId, response } = await getAuthenticatedUser(req);
  if (response) return response;
  if (!isValidObjectId(id)) {
    return NextResponse.json(
      { message: 'Invalid artifact id' },
      { status: 400 },
    );
  }
  const body = (await req.json()) as Record<string, unknown>;
  const updates: Record<string, string> = {};
  for (const [field, limit] of [
    ['title', 200],
    ['type', 40],
    ['content', 100_000],
  ] as const) {
    if (!Object.prototype.hasOwnProperty.call(body, field)) continue;
    const value = body[field];
    if (
      typeof value !== 'string' ||
      value.length > limit ||
      (field === 'title' && !value.trim())
    ) {
      return NextResponse.json(
        { message: `Invalid artifact ${field}` },
        { status: 400 },
      );
    }
    updates[field] = value;
  }
  if (Object.keys(updates).length === 0) {
    return NextResponse.json(
      { message: 'At least one artifact field is required' },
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
  const artifact = await Artifact.findOneAndUpdate(
    { _id: id, userId },
    { $set: updates },
    { new: true, runValidators: true },
  );
  if (!artifact) {
    return NextResponse.json(
      { message: 'Artifact not found' },
      { status: 404 },
    );
  }
  return NextResponse.json({
    artifact: {
      id: String(artifact._id),
      title: artifact.title,
      type: artifact.type,
      content: artifact.content,
      updatedAt: artifact.updatedAt,
    },
  });
}
