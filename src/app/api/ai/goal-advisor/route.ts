import { NextRequest, NextResponse } from 'next/server';
import { buildCompactRepoContext } from '@/lib/server/gitService';
import {
  extractAIConfigFromRequest,
  parseJsonFromAI,
  runAITextWithMeta,
  type ChatMessageInput,
} from '@/lib/server/aiService';
import { headersToRecord, jsonError } from '@/lib/server/http';
import { formatFullIdeasContext, formatProjectProgressSnapshot } from '@/lib/server/projectContext';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  try {
    const config = extractAIConfigFromRequest(headersToRecord(req.headers), body?.aiConfig);
    const projectName = String(body?.projectName || 'پروژه').slice(0, 120);
    const mainGoal = String(body?.mainGoal || '').slice(0, 8000);
    const repoId = typeof body?.repoId === 'string' && body.repoId.trim() ? body.repoId.trim() : undefined;
    const ideaItems = Array.isArray(body?.ideaItems) ? body.ideaItems.slice(0, 50) : [];
    const roadmap = body?.roadmap || null;
    const history = Array.isArray(body?.history)
      ? (body.history as ChatMessageInput[]).slice(-10)
      : [];

    if (history.length === 0) {
      return NextResponse.json({ error: 'لطفاً پیام خود را وارد کنید.' }, { status: 400 });
    }

    const latestUserText =
      [...history].reverse().find((m) => m.role === 'user')?.content || '';

    const repoCtx = await buildCompactRepoContext(repoId, {
      queryText: `${mainGoal} ${latestUserText}`,
      maxSnippets: 8,
      maxCharsPerSnippet: 2_800,
      maxTotalChars: 22_000,
    });

    const progress = formatProjectProgressSnapshot({
      repoId,
      ideaItems,
      roadmap,
    });
    const ideasSummary = formatFullIdeasContext(ideaItems).slice(0, 4_000);

    const systemInstruction = `تو مشاور استراتژی محصول و معمار نرم‌افزار پروژه «${projectName}» هستی.
تو به کل ساختار پروژه (به‌صورت خلاصه و کم‌مصرف در توکن) دسترسی داری.
وظیفه تو این است که به کاربر کمک کنی **هدف اصلی وب‌سایت (Main Goal)** را خیلی شفاف، کامل، دقیق و قابل تبدیل به نقشه راه بنویسد.

قوانین:
1. فقط یک JSON معتبر برگردان (بدون هیچ توضیح خارج از JSON):
{
  "reply": "پاسخ صمیمی، روشن و مشورتی فارسی شامل پیشنهادات تکمیلی یا سوالات مهم برای دقیق‌تر شدن هدف",
  "suggestedMainGoal": "متن بازنویسی‌شده، کامل، حرفه‌ای و آماده ذخیره برای کادر «هدف اصلی وب‌سایت» (شامل: این سایت برای کیست، چه مشکلی را حل می‌کند، ویژگی‌های کلیدی، معیار موفقیت و اولویت‌های اصلی) — یا null اگر هنوز برای بازنویسی زود است",
  "keyHighlights": ["نکته یا اولویت مهم ۱", "نکته یا اولویت مهم ۲"]
}
2. اگر کاربر هدف پیش‌نویس خوبی دارد، آن را حرفه‌ای‌تر، شفاف‌تر و ساختاریافته‌تر بازنویسی کن تا نقشه راه بر اساس آن عالی ساخته شود.
3. اگر ریپازیتوری متصل است، به وضعیت واقعی پروژه استناد کن؛ اگر مستقل/از صفر است، به ساختار صفر تا صد فکر کن.`;

    const contextMessage = [
      `وضعیت فعلی پروژه:\n${progress}`,
      `پیش‌نویس فعلی «هدف اصلی سایت»:\n${mainGoal || '(هنوز نوشته نشده)'}`,
      `ایده‌های ثبت‌شده:\n${ideasSummary}`,
      repoCtx.text,
    ].join('\n\n');

    const { text: raw, modelsUsed } = await runAITextWithMeta({
      config,
      systemInstruction,
      allowCouncil: true,
      timeoutMs: 45_000,
      messages: [
        { role: 'user', content: contextMessage },
        ...history.map((m) => ({
          role: m.role === 'assistant' ? ('assistant' as const) : ('user' as const),
          content: String(m.content || '').slice(0, 4000),
        })),
      ],
      jsonMode: true,
    });

    const parsed = parseJsonFromAI<{
      reply?: string;
      suggestedMainGoal?: string | null;
      keyHighlights?: string[];
    }>(raw);

    return NextResponse.json({
      reply: String(parsed.reply || 'هدف بررسی شد.').trim(),
      suggestedMainGoal:
        typeof parsed.suggestedMainGoal === 'string' && parsed.suggestedMainGoal.trim()
          ? parsed.suggestedMainGoal.trim()
          : null,
      keyHighlights: Array.isArray(parsed.keyHighlights)
        ? parsed.keyHighlights.map((k) => String(k)).filter(Boolean).slice(0, 6)
        : [],
      referencedFiles: repoCtx.referencedFiles,
      modelsUsed,
    });
  } catch (err) {
    return jsonError(400, err);
  }
}
