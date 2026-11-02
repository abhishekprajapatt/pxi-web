import { NextRequest } from 'next/server';

import {
  createUserResource,
  getUserResources,
} from '@/lib/api/resource';

export const GET = (req: NextRequest) => getUserResources(req, 'connectors');
export const POST = (req: NextRequest) =>
  createUserResource(req, 'connectors');
