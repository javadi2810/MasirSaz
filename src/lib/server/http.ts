import { NextResponse } from 'next/server';

import { sanitizeApiKey } from '@/lib/aiKeyConfig';

export function readGitHubToken(headers: Headers): string | undefined {
  const raw = headers.get('x-github-token');
  const cleaned = raw ? sanitizeApiKey(raw) : '';
  return cleaned || undefined;
}

export function headersToRecord(headers: Headers): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  headers.forEach((value, key) => {
    out[key.toLowerCase()] = value;
  });
  return out;
}

export function jsonError(status: number, err: unknown) {
  const safeStatus =
    typeof status === 'number' && Number.isInteger(status) && status >= 400 && status <= 599
      ? status
      : 400;
  const message =
    err instanceof Error ? err.message : 'خطای غیرمنتظره در پردازش درخواست رخ داد.';
  return NextResponse.json({ error: message }, { status: safeStatus });
}
