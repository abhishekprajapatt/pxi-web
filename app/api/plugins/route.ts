import { NextRequest } from 'next/server';

import {
  createUserResource,
  getUserResources,
} from '@/server/userResourceApi';

export const GET = (req: NextRequest) => getUserResources(req, 'plugins');
export const POST = (req: NextRequest) => createUserResource(req, 'plugins');
