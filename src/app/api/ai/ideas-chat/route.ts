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

const VALID_CATEGORIES = new Set([
  'ui',
  'feature',
  'backend',
  'seo',
  'performance',
  'content',
  'security',
  'monetization',
  'other',
]);

const VALID_PRIORITIES = new Set(['critical', 'high', 'medium', 'low']);

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  try {
    const config = extractAIConfigFromRequest(headersToRecord(req.headers), body?.aiConfig);
    const projectName = String(body?.projectName || 'پروژه').slice(0, 120);
    const mainGoal = String(body?.mainGoal || '').slice(0, 6000);
    const repoId = typeof body?.repoId === 'string' && body.repoId.trim() ? body.repoId.trim() : undefined;
    const ideaItems = Array.isArray(body?.ideaItems) ? body.ideaItems.slice(0, 60) : [];
    const roadmap = body?.roadmap || null;
    const focusSection = String(body?.focusSection || '').slice(0, 120);
    const mode = body?.mode === 'propose_ideas' ? 'propose_ideas' : 'chat';
    const history = Array.isArray(body?.history)
      ? (body.history as ChatMessageInput[]).slice(-14)
      : [];

    if (history.length === 0 && mode !== 'propose_ideas') {
      return NextResponse.json({ error: 'لطفاً پیام خود را وارد کنید.' }, { status: 400 });
    }

    const latestUserText =
      [...history].reverse().find((m) => m.role === 'user')?.content || '';

    const repoCtx = await buildCompactRepoContext(repoId, {
      queryText: `${focusSection} ${mainGoal} ${latestUserText}`,
      maxSnippets: 10,
      maxCharsPerSnippet: 3_000,
      maxTotalChars: 26_000,
    });

    const progress = formatProjectProgressSnapshot({ repoId, ideaItems, roadmap });
    const existingIdeas = formatFullIdeasContext(ideaItems).slice(0, 5_000);

    const systemInstruction = `تو شریک ایده‌پردازی و معمار ارشد محصول پروژه «${projectName}» هستی.
تو به کل ساختار پروژه (به‌صورت خلاصه و کم‌مصرف در توکن) دسترسی داری.
وظیفه تو کمک به کاربر برای ایده‌پردازی هوشمندانه درباره **هر بخش از سایت** و ارائه پیشنهادهای تازه است که در «صندوق ایده‌های پیشنهادی هوش مصنوعی» قرار می‌گیرند.

قوانین خروجی:
1. فقط یک JSON معتبر برگردان (بدون متن اضافه بیرون از JSON):
{
  "reply": "پاسخ فارسی صمیمی، دقیق و کاربردی",
  "suggestedIdeas": [
    {
      "title": "عنوان کوتاه و جذاب ایده",
      "description": "توضیح دقیق و عملی که این ایده چه تغییری ایجاد می‌کند",
      "reason": "چرا همین الان برای این پروژه و هدف اصلی‌اش ارزشمند است",
      "priority": "critical | high | medium | low",
      "category": "ui | feature | backend | seo | performance | content | security | monetization | other",
      "targetSection": "نام بخش هدف در سایت (مثلاً هدر، سبد خرید، سئو، داشبورد...)",
      "targetFiles": ["مسیر واقعی فایل یا پیشنهادی"],
      "commitMessage": "feat: concise english commit message",
      "prompt": "پرامپت آماده و دقیق برای پیاده‌سازی این ایده"
    }
  ]
}
2. هیچ ایده‌ای که تکراری باشد با ایده‌های ثبت‌شده فعلی پیشنهاد نده.
3. در حالت عادی گفتگو اگر ایده جدیدی به ذهنت رسید ۱ تا ۳ ایده خلاقانه در \`suggestedIdeas\` بگذار؛ اگر کاربر درخواست ایده‌پردازی کرد ۳ تا ۵ ایده عالی و متنوع بساز.
4. برای هر ایده پرامپت حرفه‌ای و اجرایی بنویس.`;

    const contextBlock = [
      `وضعیت پروژه:\n${progress}`,
      mainGoal ? `هدف اصلی وب‌سایت:\n${mainGoal}` : '',
      focusSection ? `تمرکز فعلی کاربر روی بخش: ${focusSection}` : '',
      `ایده‌های ثبت‌شده فعلی (تکرار نکن):\n${existingIdeas}`,
      repoCtx.text,
    ]
      .filter(Boolean)
      .join('\n\n');

    const userMessages: ChatMessageInput[] =
      history.length > 0
        ? [
            { role: 'user', content: contextBlock },
            ...history.map((m) => ({
              role: m.role === 'assistant' ? ('assistant' as const) : ('user' as const),
              content: String(m.content || '').slice(0, 4000),
            })),
          ]
        : [
            {
              role: 'user',
              content: `${contextBlock}\n\nلطفاً بر اساس هدف اصلی سایت و وضعیت واقعی پروژه، ۳ تا ۵ ایده خلاقانه و باارزش برای بهتر شدن این وب‌سایت پیشنهاد بده${focusSection ? ` (با تمرکز روی بخش «${focusSection}»)` : ''}.`,
            },
          ];

    const { text: raw, modelsUsed } = await runAITextWithMeta({
      config,
      systemInstruction,
      messages: userMessages,
      jsonMode: true,
      allowCouncil: true,
      timeoutMs: 45_000,
    });

    const parsed = parseJsonFromAI<{
      reply?: string;
      suggestedIdeas?: Array<Record<string, unknown>>;
    }>(raw);

    const now = new Date().toISOString();
    const suggestedIdeas = (Array.isArray(parsed.suggestedIdeas) ? parsed.suggestedIdeas : [])
      .slice(0, 6)
      .map((item, idx) => {
        const title = String(item?.title || '').trim();
        if (!title) return null;
        const rawPri = String(item?.priority || 'medium').toLowerCase();
        const rawCat = String(item?.category || 'feature').toLowerCase();
        return {
          id: `ai_idea_${Date.now().toString(36)}_${idx}`,
          title: title.slice(0, 140),
          description: String(item?.description || '').trim().slice(0, 1200),
          reason: String(item?.reason || '').trim().slice(0, 600),
          priority: VALID_PRIORITIES.has(rawPri) ? rawPri : 'medium',
          category: VALID_CATEGORIES.has(rawCat) ? rawCat : 'feature',
          targetSection: String(item?.targetSection || focusSection || '').trim().slice(0, 80) || undefined,
          targetFiles: Array.isArray(item?.targetFiles)
            ? item.targetFiles.map((f) => String(f ?? '').trim()).filter(Boolean).slice(0, 8)
            : [],
          commitMessage: String(item?.commitMessage || 'feat: add new improvement').trim().slice(0, 120),
          prompt: String(item?.prompt || '').trim().slice(0, 6000),
          createdAt: now,
        };
      })
      .filter(Boolean);

    return NextResponse.json({
      reply: String(parsed.reply || 'ایده‌های جدید آماده شدند.').trim(),
      suggestedIdeas,
      referencedFiles: repoCtx.referencedFiles,
      modelsUsed,
    });
  } catch (err) {
    return jsonError(400, err);
  }
}
