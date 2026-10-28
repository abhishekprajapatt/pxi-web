import { NextRequest } from 'next/server';
import {
  directoryDelete,
  directoryGet,
  directoryPatch,
  directoryPost,
} from '@/server/directoryApi';

export const GET = (req: NextRequest) => directoryGet(req, 'connectors');
export const POST = (req: NextRequest) => directoryPost(req, 'connectors');
export const DELETE = (req: NextRequest) => directoryDelete(req, 'connectors');
export const PATCH = (req: NextRequest) => {
  const id = new URL(req.url).searchParams.get('id');
  if (!id) {
    return Response.json({ message: 'Item id is required' }, { status: 400 });
  }
  return directoryPatch(req, 'connectors', id);
};
