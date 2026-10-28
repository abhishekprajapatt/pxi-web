import { NextRequest } from 'next/server';

import { directoryPatch } from '@/server/directoryApi';

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: RouteContext) {
  const { id } = await params;
  return directoryPatch(req, 'skills', id);
}
