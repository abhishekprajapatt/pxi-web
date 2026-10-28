import { NextRequest } from 'next/server';

import {
  deleteUserResource,
  updateUserResource,
} from '@/server/userResourceApi';

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: RouteContext) {
  const { id } = await params;
  return updateUserResource(req, 'connectors', id);
}

export async function DELETE(req: NextRequest, { params }: RouteContext) {
  const { id } = await params;
  return deleteUserResource(req, 'connectors', id);
}
