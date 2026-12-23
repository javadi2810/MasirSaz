import { NextRequest, NextResponse } from 'next/server';
import { pullExistingRepo } from '@/lib/server/gitService';
import { jsonError, readGitHubToken } from '@/lib/server/http';

export const runtime = 'nodejs';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ repoId: string }> }
) {
  const params = await context.params;

  try {
    const repo = await pullExistingRepo(String(params.repoId), readGitHubToken(req.headers));
    return NextResponse.json({ repo });
  } catch (err) {
    return jsonError(400, err);
  }

}
