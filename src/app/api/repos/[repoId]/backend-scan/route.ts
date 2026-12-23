import { NextRequest, NextResponse } from 'next/server';
import { scanRepoBackendConnections } from '@/lib/server/backendScanner';
import { jsonError } from '@/lib/server/http';

export const runtime = 'nodejs';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ repoId: string }> }
) {
  const params = await context.params;

  try {
    const repoId = String(params.repoId);
    const scan = await scanRepoBackendConnections(repoId);
    return NextResponse.json({ scan });
  } catch (err) {
    return jsonError(400, err);
  }
}
