import { NextRequest, NextResponse } from 'next/server';
import { buildRepoContext } from '@/lib/server/gitService';
import { extractAIConfigFromRequest, parseJsonFromAI, runAIText, type ChatMessageInput } from '@/lib/server/aiService';
import { headersToRecord, jsonError } from '@/lib/server/http';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));

  try {
    const config = extractAIConfigFromRequest(headersToRecord(req.headers), body?.aiConfig);
    const repoId = typeof body?.repoId === 'string' ? body.repoId : undefined;
    const ideas = String(body?.ideas || '').slice(0, 4000);
    const issue = body?.issue;
    const history = Array.isArray(body?.history)
      ? (body.history as ChatMessageInput[]).slice(-10)
      : [];

    if (!issue || history.length === 0) {
      return NextResponse.json({ error: 'اطلاعات ایراد یا پیام کاربر ارسال نشده است.' }, { status: 400 });
    }

    const latestMessage = history[history.length - 1]?.content || '';
    const repoCtx = await buildRepoContext(repoId, {
      queryText: `${issue.title || ''} ${issue.whyProblem || ''} ${latestMessage}`,
      targetFiles: Array.isArray(issue.targetFiles) ? issue.targetFiles : [],
      deep: true,
      provider: config.provider,
      autoSync: false,
    });

    if (repoId && repoCtx.missing) {
      return NextResponse.json(
        {
          error:
            'فایل‌های این ریپازیتوری روی سرور یافت نشد. لطفاً از تب «ریپازیتوری» دوباره کلون یا Pull کنید.',
          repoMissing: true,
        },
        { status: 404 }
      );
    }

    const systemInstruction = `تو یک معمار نرم‌افزار هستی و داری با کاربر درباره یک ایراد مشخص در پروژه‌اش صحبت می‌کنی.
کاربر ممکن است بپرسد چرا این ایراد مهم است، بگوید راه‌حل ساده‌تری می‌خواهد، یا بخواهد پرامپت و کامیت این ایراد را تغییر دهد.

خروجی باید فقط یک JSON معتبر باشد:
{
  "reply": "پاسخ صمیمی، دقیق و کاملاً فنی به فارسی",
  "shouldUpdate": true,
  "updatedIssue": {
    "title": "عنوان به‌روزشده",
    "severity": "critical | high | medium | low",
    "category": "دسته",
    "whyProblem": "چرا مشکل دارد",
    "solution": "راه‌حل دقیق به‌روزشده",
    "targetFiles": ["مسیر واقعی فایل"],
    "prompt": "پرامپت حرفه‌ای به‌روزشده آماده کپی",
    "commitMessage": "fix: updated short commit"
  }
}
اگر کاربر فقط سؤال پرسید و نخواست کارت ایراد عوض شود، \`shouldUpdate: false\` و \`updatedIssue: null\` برگردان.`;

    const contextHeader = `ایراد فعلی:\n${JSON.stringify(issue, null, 2)}\n\nاهداف پروژه:\n${ideas}\n\nزمینه واقعی ریپازیتوری:\n${repoCtx.text}`;

    const messages: ChatMessageInput[] = [
      { role: 'user', content: `زمینه کار:\n${contextHeader}` },
      ...history.map((m) => ({
        role: m.role === 'assistant' ? ('assistant' as const) : ('user' as const),
        content: String(m.content || '').slice(0, 4000),
        attachments: m.attachments,
      })),
    ];

    const raw = await runAIText({
      config,
      systemInstruction,
      messages,
      jsonMode: true,
    });

    const parsed = parseJsonFromAI<{
      reply: string;
      shouldUpdate?: boolean;
      updatedIssue?: Record<string, unknown> | null;
    }>(raw);

    return NextResponse.json({
      reply: parsed.reply || 'پاسخ آماده است.',
      shouldUpdate: Boolean(parsed.shouldUpdate && parsed.updatedIssue),
      updatedIssue: parsed.updatedIssue || null,
      referencedFiles: repoCtx.referencedFiles,
    });
  } catch (err) {
    return jsonError(400, err);
  }

}
