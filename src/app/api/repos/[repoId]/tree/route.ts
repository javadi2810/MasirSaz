import { NextRequest, NextResponse } from 'next/server';
import { getRepoTree } from '@/lib/server/gitService';
import { jsonError } from '@/lib/server/http';

export const runtime = 'nodejs';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ repoId: string }> }
) {
  const params = await context.params;

  try {
    const tree = await getRepoTree(String(params.repoId), 5000);
    return NextResponse.json({ tree });
  } catch (err) {
    return jsonError(400, err);
  }

}
