import { NextRequest } from 'next/server';
import { updateArtifact } from '@/lib/api/artifact';

export const PATCH = (req: NextRequest, context: { params: Promise<{ id: string }> }) =>
  context.params.then(({ id }) => updateArtifact(req, id));
