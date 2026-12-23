import { NextRequest, NextResponse } from 'next/server';
import { extractAIConfigFromRequest, runAIText, type ChatMessageInput } from '@/lib/server/aiService';
import { headersToRecord, jsonError } from '@/lib/server/http';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));

  try {
    const config = extractAIConfigFromRequest(headersToRecord(req.headers), body?.aiConfig);
    const reply = await runAIText({
      config,
      systemInstruction: 'تو یک دستیار فنی هستی. فقط یک جمله کوتاه فارسی بنویس که اتصال برقرار است.',
      messages: [{ role: 'user', content: 'تست اتصال' }],
      timeoutMs: 20_000,
    });
    return NextResponse.json({ ok: true, reply });
  } catch (err) {
    return jsonError(400, err);
  }

}
