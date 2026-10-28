import { NextRequest } from 'next/server';

import {
  createUserResource,
  getUserResources,
} from '@/server/userResourceApi';

export const GET = (req: NextRequest) => getUserResources(req, 'connectors');
export const POST = (req: NextRequest) =>
  createUserResource(req, 'connectors');
