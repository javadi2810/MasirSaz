import { NextRequest, NextResponse } from 'next/server';
import { checkRepoRemoteUpdates } from '@/lib/server/gitService';
import { jsonError, readGitHubToken } from '@/lib/server/http';

export const runtime = 'nodejs';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ repoId: string }> }
) {
  const params = await context.params;
  try {
    const githubToken = readGitHubToken(req.headers);
    const status = await checkRepoRemoteUpdates(String(params.repoId), githubToken);
    return NextResponse.json(status);
  } catch (err) {
    return jsonError(400, err);
  }
}
