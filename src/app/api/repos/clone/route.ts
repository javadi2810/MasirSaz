import { NextRequest, NextResponse } from 'next/server';
import { cloneOrPullRepo } from '@/lib/server/gitService';
import { jsonError, readGitHubToken } from '@/lib/server/http';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));

  try {
    const url = String(body?.url || '').trim();
    if (!url) {
      return NextResponse.json({ error: 'لطفاً آدرس ریپازیتوری گیت‌هاب را وارد کنید.' }, { status: 400 });
    }
    const { summary, action, tokenIgnored } = await cloneOrPullRepo(url, readGitHubToken(req.headers));
    return NextResponse.json({ repo: summary, action, ...(tokenIgnored ? { tokenIgnored: true } : {}) });
  } catch (err) {
    return jsonError(400, err);
  }

}
