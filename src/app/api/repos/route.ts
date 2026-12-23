import { NextResponse } from 'next/server';
import { listClonedRepos } from '@/lib/server/gitService';
import { jsonError } from '@/lib/server/http';

export const runtime = 'nodejs';

export async function GET() {
  try {
    const repos = await listClonedRepos();
    return NextResponse.json({ repos });
  } catch (err) {
    return jsonError(500, err);
  }
}
