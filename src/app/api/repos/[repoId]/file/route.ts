import { NextRequest, NextResponse } from 'next/server';
import { readRepoFile } from '@/lib/server/gitService';
import { jsonError } from '@/lib/server/http';

export const runtime = 'nodejs';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ repoId: string }> }
) {
  const params = await context.params;

  try {
    const relPath = String(req.nextUrl.searchParams.get('path') || '').trim();
    if (!relPath) {
      return NextResponse.json({ error: 'مسیر فایل مشخص نشده است.' }, { status: 400 });
    }
    const file = await readRepoFile(String(params.repoId), relPath, 250_000);
    return NextResponse.json({ file });
  } catch (err) {
    return jsonError(400, err);
  }

}
