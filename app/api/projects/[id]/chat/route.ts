import { isValidObjectId } from 'mongoose';
import { NextRequest, NextResponse } from 'next/server';

import connectDB from '@/database/db';
import Chat from '@/models/Chat';
import Project from '@/models/Project';
import { getUserIdFromRequest } from '@/lib/api/auth';

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: RouteContext) {
  const userId = await getUserIdFromRequest(req);
  if (!userId) {
    return NextResponse.json(
      { message: 'Authentication required' },
      { status: 401 },
    );
  }

  const { id } = await params;
  if (!isValidObjectId(id)) {
    return NextResponse.json(
      { message: 'Invalid project id' },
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

  const project = await Project.findOne({ _id: id, ownerId: userId }).select(
    '_id',
  );
  if (!project) {
    return NextResponse.json({ message: 'Project not found' }, { status: 404 });
  }

  const chat = await Chat.findOne({ userId, projectId: project._id }).lean();
  return NextResponse.json({ chat });
}
