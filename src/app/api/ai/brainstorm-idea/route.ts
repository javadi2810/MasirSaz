import { NextRequest, NextResponse } from 'next/server';
import { buildRepoContext } from '@/lib/server/gitService';
import { extractAIConfigFromRequest, parseJsonFromAI, runAIText, type ChatMessageInput } from '@/lib/server/aiService';
import { headersToRecord, jsonError } from '@/lib/server/http';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  try {

    const config = extractAIConfigFromRequest(headersToRecord(req.headers), body?.aiConfig);
    const projectName = String(body?.projectName || 'پروژه').slice(0, 120);
    const ideas = String(body?.ideas || '').slice(0, 6000);
    const ideaItems = Array.isArray(body?.ideaItems) ? body.ideaItems.slice(0, 50) : [];
    const roadmap = body?.roadmap || null;
    const repoId = typeof body?.repoId === 'string' ? body.repoId : undefined;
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
      deep: true,
      provider: config.provider,
      autoSync: false,
    });

    const existingIdeasList = ideaItems
      .map(
        (i: { number?: number; title?: string; status?: string; priority?: string }, idx: number) =>
          `- ایده #${typeof i.number === 'number' && i.number > 0 ? i.number : idx + 1} [${i.status || 'idea'}] (${i.priority || 'medium'}) ${i.title || ''}`
      )
      .join('\n');

    const compactRoadmap = roadmap?.phases
      ? JSON.stringify(
          roadmap.phases.map(
            (p: { title?: string; stages?: Array<{ title?: string; done?: boolean }> }) => ({
              title: p.title,
              stages: (p.stages || []).map((s) => `${s.done ? '[x]' : '[ ]'} ${s.title}`),
            })
          )
        )
      : 'هنوز نقشه راهی ساخته نشده است.';

    const systemInstruction = `تو یک مشاور محصول و معمار نرم‌افزار صادق، دقیق و سخت‌گیر برای پروژه «${projectName}» هستی.
کاربر می‌خواهد یک ایده جدید را **قبل از اضافه شدن به لیست ایده‌ها** با تو در میان بگذارد تا آن را از هر لحاظ بررسی کنی.

وظیفه تو:
1. بی‌تعارف و واقعی بررسی کن آیا این ایده:
   - ارزش واقعی برای کاربر و هدف پروژه دارد یا نه؟
   - با ساختار واقعی ریپازیتوری (اگر کلون شده) سازگار است و چقدر کار می‌برد؟
   - ریسک امنیتی، قانونی، هزینه سرور/AI، پیچیدگی نگهداری یا هم‌پوشانی با ایده‌ها/مراحل قبلی دارد یا نه؟
2. اگر ایده خام است یا زیادی بزرگ است، پیشنهاد اصلاح‌شده و کوچک‌تر بده.
3. فقط وقتی ایده واقعاً پخته، مفید و آماده اضافه شدن است \`readyToAdd: true\` و \`verdict: "good"\` بگذار؛ در غیر این صورت صادقانه \`needs_refinement\` یا \`risky\` برگردان و دلیلش را بگو.

خروجی باید فقط یک JSON معتبر باشد:
{
  "reply": "پاسخ طبیعی، صمیمی، روشن و صادقانه به فارسی برای ادامه گفتگو با کاربر (۳ تا ۶ جمله)",
  "evaluation": {
    "verdict": "good",
    "verdictLabel": "مناسب و آماده ثبت | نیازمند اصلاح | فعلاً پرریسک یا غیرضروری",
    "valueAnalysis": "بررسی ارزش محصولی و نیاز واقعی کاربر (۱ تا ۳ جمله)",
    "technicalFit": "بررسی سازگاری با معماری واقعی ریپازیتوری و میزان سختی پیاده‌سازی (۱ تا ۳ جمله)",
    "risksAndCosts": "ریسک‌ها، هزینه‌های احتمالی، تداخل با ایده‌های فعلی یا موارد امنیتی (۱ تا ۳ جمله)",
    "recommendation": "جمع‌بندی روشن و صادقانه: همین الان اضافه شود یا چه تغییری لازم است؟",
    "readyToAdd": true,
    "suggestedIdea": {
      "title": "عنوان دقیق و کوتاه پیشنهادی برای ثبت در لیست ایده‌ها",
      "description": "توضیح شفاف و خلاصه ایده با دامنه مشخص",
      "priority": "critical | high | medium | low"
    }
  }
}
مقدار \`verdict\` فقط یکی از \`good\`, \`needs_refinement\`, \`risky\` باشد. اگر کاربر فقط سؤال عمومی پرسید و هنوز ایده مشخصی مطرح نکرد، \`suggestedIdea: null\` و \`readyToAdd: false\` بگذار.`;

    const contextHeader = [
      ideas.trim() ? `استراتژی و هدف کلی پروژه:\n${ideas}` : '',
      existingIdeasList ? `ایده‌های فعلی ثبت‌شده:\n${existingIdeasList}` : 'هنوز ایده‌ای ثبت نشده است.',
      `خلاصه نقشه راه:\n${compactRoadmap}`,
      `زمینه واقعی ریپازیتوری:\n${repoCtx.text}`,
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
        suggestedIdea: rawEval.suggestedIdea?.title
          ? {
              title: String(rawEval.suggestedIdea.title),
              description: String(rawEval.suggestedIdea.description || ''),
              priority:
                rawEval.suggestedIdea.priority === 'critical' ||
                rawEval.suggestedIdea.priority === 'high' ||
                rawEval.suggestedIdea.priority === 'medium' ||
                rawEval.suggestedIdea.priority === 'low'
                  ? rawEval.suggestedIdea.priority
                  : 'medium',
            }
          : null,
      },
      referencedFiles: repoCtx.referencedFiles,
    });
  } catch (err) {
    return jsonError(400, err);
  }
}
