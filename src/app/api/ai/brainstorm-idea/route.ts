import { NextRequest, NextResponse } from 'next/server';
import { buildRepoContext } from '@/lib/server/gitService';
import {
  extractAIConfigFromRequest,
  parseJsonFromAI,
  runAIText,
  type ChatMessageInput,
} from '@/lib/server/aiService';
import { headersToRecord, jsonError } from '@/lib/server/http';
import {
  formatBackendAnalysisContext,
  formatFullGoalsContext,
  formatFullIdeasContext,
  formatProjectProgressSnapshot,
} from '@/lib/server/projectContext';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  try {
    const config = extractAIConfigFromRequest(headersToRecord(req.headers), body?.aiConfig);
    const projectName = String(body?.projectName || 'پروژه').slice(0, 120);
    const ideas = String(body?.ideas || '').slice(0, 6000);
    const goals = Array.isArray(body?.goals) ? body.goals.slice(0, 40) : [];
    const ideaItems = Array.isArray(body?.ideaItems) ? body.ideaItems.slice(0, 50) : [];
    const roadmap = body?.roadmap || null;
    const review = body?.review || null;
    const repoMeta = body?.repoMeta || undefined;
    const repoId = typeof body?.repoId === 'string' && body.repoId.trim() ? body.repoId : undefined;
    const history = Array.isArray(body?.history)
      ? (body.history as ChatMessageInput[]).slice(-12)
      : [];

    if (history.length === 0) {
      return NextResponse.json({ error: 'لطفاً ایده یا پیام خود را وارد کنید.' }, { status: 400 });
    }

    const latestUserText =
      [...history].reverse().find((m) => m.role === 'user')?.content || '';

    const repoCtx = await buildRepoContext(repoId, {
      queryText: latestUserText,
      deep: Boolean(repoId),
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

    const isFromScratch = !repoId;
    const progressSnapshot = formatProjectProgressSnapshot({
      repoId,
      goals,
      ideaItems,
      roadmap,
      review,
      repoMeta,
    });
    const fullGoals = formatFullGoalsContext(goals);
    const existingIdeasList = formatFullIdeasContext(ideaItems);
    const backendSummary = review?.backendAnalysis
      ? formatBackendAnalysisContext(review.backendAnalysis)
      : '';

    const compactRoadmap = roadmap?.phases
      ? JSON.stringify(
          roadmap.phases.map(
            (p: { title?: string; stages?: Array<{ title?: string; done?: boolean }> }) => ({
              title: p.title,
              stages: (p.stages || []).map((s) => `${s.done ? '[x]' : '[ ]'} ${s.title}`),
            })
          )
        ).slice(0, 6000)
      : 'هنوز نقشه راهی ساخته نشده است.';

    const systemInstruction = `تو یک مشاور محصول و معمار نرم‌افزار صادق، دقیق و سخت‌گیر برای پروژه «${projectName}» هستی و به کل پروژه (اهداف، پیشرفت فعلی، تمام ایده‌ها، نقشه راه، وضعیت بک‌اند${isFromScratch ? ' — در حالت ساخت از صفر' : ' و کد واقعی ریپازیتوری'}) دسترسی کامل داری.
کاربر می‌خواهد یک ایده جدید را **از صفر بسازد یا قبل از اضافه شدن به لیست ایده‌ها** با تو در میان بگذارد تا آن را از هر لحاظ بررسی کنی و پرامپت حرفه‌ای پیاده‌سازی‌اش را آماده کنی.

وظیفه تو:
1. بی‌تعارف و واقعی بررسی کن آیا این ایده:
   - ارزش واقعی برای کاربر و **اهداف اصلی پروژه** دارد یا نه؟
   - با وضعیت فعلی پروژه${isFromScratch ? ' (ساخت از صفر)' : ' و ساختار واقعی ریپازیتوری'} سازگار است و چقدر کار می‌برد؟
   - ریسک امنیتی، قانونی، هزینه سرور/AI، پیچیدگی نگهداری یا هم‌پوشانی با ایده‌ها/مراحل قبلی دارد یا نه؟
2. اگر ایده خام است یا زیادی بزرگ است، پیشنهاد اصلاح‌شده، کوچک‌تر و اجرایی بده.
3. وقتی ایده مشخص شد، در \`suggestedIdea\` علاوه بر \`title\`, \`description\`, \`priority\` حتماً یک \`prompt\` حرفه‌ای و کامل آماده کپی برای اجرای ایده، \`targetFiles\` واقعی/پیشنهادی، و \`commitMessage\` استاندارد انگلیسی هم تولید کن تا کاربر بتواند مستقیم روی ایده ذخیره‌اش کند.
4. فقط وقتی ایده واقعاً پخته، مفید و آماده اضافه شدن است \`readyToAdd: true\` و \`verdict: "good"\` بگذار؛ در غیر این صورت صادقانه \`needs_refinement\` یا \`risky\` برگردان و دلیلش را بگو.

خروجی باید فقط یک JSON معتبر باشد:
{
  "reply": "پاسخ طبیعی، صمیمی، روشن و صادقانه به فارسی برای ادامه گفتگو با کاربر (۳ تا ۶ جمله)",
  "evaluation": {
    "verdict": "good",
    "verdictLabel": "مناسب و آماده ثبت | نیازمند اصلاح | فعلاً پرریسک یا غیرضروری",
    "valueAnalysis": "بررسی ارزش محصولی و ارتباط با اهداف واقعی پروژه (۱ تا ۳ جمله)",
    "technicalFit": "بررسی سازگاری با معماری واقعی ریپازیتوری/ساخت از صفر و میزان سختی پیاده‌سازی (۱ تا ۳ جمله)",
    "risksAndCosts": "ریسک‌ها، هزینه‌های احتمالی، تداخل با ایده‌های فعلی یا موارد امنیتی (۱ تا ۳ جمله)",
    "recommendation": "جمع‌بندی روشن و صادقانه: همین الان اضافه شود یا چه تغییری لازم است؟",
    "readyToAdd": true,
    "suggestedIdea": {
      "title": "عنوان دقیق و کوتاه پیشنهادی برای ثبت در لیست ایده‌ها",
      "description": "توضیح شفاف و خلاصه ایده با دامنه مشخص",
      "priority": "critical | high | medium | low",
      "targetFiles": ["مسیر فایل واقعی یا پیشنهادی"],
      "commitMessage": "feat: concise commit message",
      "prompt": "پرامپت حرفه‌ای، دقیق و آماده کپی برای پیاده‌سازی این ایده (شامل هدف، فایل‌ها، فرانت‌اند/بک‌اند، امنیت و تست)"
    }
  }
}
مقدار \`verdict\` فقط یکی از \`good\`, \`needs_refinement\`, \`risky\` باشد. اگر کاربر فقط سؤال عمومی پرسید و هنوز ایده مشخصی مطرح نکرد، \`suggestedIdea: null\` و \`readyToAdd: false\` بگذار.`;

    const contextHeader = [
      `تصویر لحظه‌ای پروژه:\n${progressSnapshot}`,
      `اهداف اصلی پروژه:\n${fullGoals}`,
      ideas.trim() ? `استراتژی و هدف کلی پروژه:\n${ideas.slice(0, 3000)}` : '',
      `ایده‌های فعلی ثبت‌شده:\n${existingIdeasList.slice(0, 5000)}`,
      `خلاصه نقشه راه:\n${compactRoadmap}`,
      backendSummary ? `وضعیت بک‌اند:\n${backendSummary}` : '',
      isFromScratch
        ? 'وضعیت کد: پروژه از صفر ساخته می‌شود (هنوز ریپازیتوری کلون نشده است).'
        : `کد و ساختار کامل ریپازیتوری:\n${repoCtx.text}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    const messages: ChatMessageInput[] = [
      { role: 'user', content: `زمینه پروژه:\n${contextHeader}` },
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
      timeoutMs: 35_000,
    });

    const parsed = parseJsonFromAI<{
      reply: string;
      evaluation?: {
        verdict?: string;
        verdictLabel?: string;
        valueAnalysis?: string;
        technicalFit?: string;
        risksAndCosts?: string;
        recommendation?: string;
        readyToAdd?: boolean;
        suggestedIdea?: {
          title?: string;
          description?: string;
          priority?: string;
          prompt?: string;
          targetFiles?: unknown;
          commitMessage?: string;
        } | null;
      };
    }>(raw);

    const rawEval = parsed.evaluation || {};
    const verdict =
      rawEval.verdict === 'good' ||
      rawEval.verdict === 'needs_refinement' ||
      rawEval.verdict === 'risky'
        ? rawEval.verdict
        : 'needs_refinement';

    const rawSuggested = rawEval.suggestedIdea;
    const suggestedIdea = rawSuggested?.title
      ? {
          title: String(rawSuggested.title).trim(),
          description: String(rawSuggested.description || '').trim(),
          priority:
            rawSuggested.priority === 'critical' ||
            rawSuggested.priority === 'high' ||
            rawSuggested.priority === 'medium' ||
            rawSuggested.priority === 'low'
              ? rawSuggested.priority
              : ('medium' as const),
          prompt: rawSuggested.prompt ? String(rawSuggested.prompt).trim().slice(0, 8000) : '',
          targetFiles: Array.isArray(rawSuggested.targetFiles)
            ? rawSuggested.targetFiles
                .map((f) => String(f ?? '').trim())
                .filter(Boolean)
                .slice(0, 12)
            : [],
          commitMessage: rawSuggested.commitMessage
            ? String(rawSuggested.commitMessage).trim().slice(0, 160)
            : '',
        }
      : null;

    return NextResponse.json({
      reply: parsed.reply || 'بررسی ایده انجام شد.',
      evaluation: {
        verdict,
        verdictLabel:
          rawEval.verdictLabel ||
          (verdict === 'good'
            ? 'مناسب و آماده ثبت'
            : verdict === 'risky'
            ? 'فعلاً پرریسک یا غیرضروری'
            : 'نیازمند اصلاح'),
        valueAnalysis: rawEval.valueAnalysis || '',
        technicalFit: rawEval.technicalFit || '',
        risksAndCosts: rawEval.risksAndCosts || '',
        recommendation: rawEval.recommendation || '',
        readyToAdd: Boolean(rawEval.readyToAdd),
        suggestedIdea,
      },
      referencedFiles: repoCtx.referencedFiles,
    });
  } catch (err) {
    return jsonError(400, err);
  }
}
