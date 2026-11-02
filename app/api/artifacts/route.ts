import { NextRequest } from 'next/server';
import { createArtifact, getArtifacts } from '@/lib/api/artifact';

export const GET = (req: NextRequest) => getArtifacts(req);
export const POST = (req: NextRequest) => createArtifact(req);
