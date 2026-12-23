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
  formatFullReviewContext,
  formatFullRoadmapContext,
  formatProjectProgressSnapshot,
} from '@/lib/server/projectContext';

export const runtime = 'nodejs';

const VALID_PRIORITIES = new Set(['critical', 'high', 'medium', 'low']);

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  try {
    const config = extractAIConfigFromRequest(headersToRecord(req.headers), body?.aiConfig);
    const projectName = String(body?.projectName || 'پروژه').slice(0, 120);
    const repoId = typeof body?.repoId === 'string' && body.repoId.trim() ? body.repoId : undefined;
    const ideas = String(body?.ideas || '').slice(0, 6000);
    const goals = Array.isArray(body?.goals) ? body.goals.slice(0, 40) : [];
    const ideaItems = Array.isArray(body?.ideaItems) ? body.ideaItems.slice(0, 60) : [];
    const roadmap = body?.roadmap || null;
    const review = body?.review || null;
    const repoMeta = body?.repoMeta || undefined;
    const idea = body?.idea;
    const history = Array.isArray(body?.history)
      ? (body.history as ChatMessageInput[]).slice(-12)
      : [];

    if (!idea || typeof idea !== 'object' || history.length === 0) {
      return NextResponse.json(
        { error: 'اطلاعات ایده یا پیام کاربر ارسال نشده است.' },
        { status: 400 }
      );
    }

    const ideaTitle = String(idea.title || '').trim();
    const ideaDesc = String(idea.description || '').trim();
    const ideaPriority = VALID_PRIORITIES.has(String(idea.priority || 'medium'))
      ? String(idea.priority)
      : 'medium';
    const ideaPrompt = String(idea.prompt || '').trim();
    const ideaFiles = Array.isArray(idea.targetFiles)
      ? idea.targetFiles.map((f: unknown) => String(f || '').trim()).filter(Boolean).slice(0, 15)
      : [];
    const ideaCommit = String(idea.commitMessage || '').trim();
    const ideaNumber =
      typeof idea.number === 'number' && Number.isInteger(idea.number) && idea.number > 0
        ? idea.number
        : undefined;

    const latestMessage =
      [...history].reverse().find((m) => m.role === 'user')?.content || '';

    const repoCtx = await buildRepoContext(repoId, {
      queryText: `${ideaTitle} ${ideaDesc} ${latestMessage}`,
      targetFiles: ideaFiles,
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
    const fullIdeas = formatFullIdeasContext(ideaItems);
    const fullRoadmap = formatFullRoadmapContext(roadmap).slice(0, 8000);
    const fullReview = formatFullReviewContext(review).slice(0, 5000);
    const backendSummary = review?.backendAnalysis
      ? formatBackendAnalysisContext(review.backendAnalysis)
      : '';

    const systemInstruction = `تو معمار ارشد نرم‌افزار و مشاور محصول پروژه «${projectName}» هستی و الان دسترسی کامل به کل وضعیت پروژه (اهداف، تمام ایده‌ها، نقشه راه، پیشرفت فعلی، نقد و بک‌اند${isFromScratch ? ' — حالت ساخت از صفر بدون ریپازیتوری کلون‌شده' : ' و کد واقعی ریپازیتوری'}) داری.
کاربر می‌خواهد درباره ایده زیر با تو صحبت کند، آن را دقیق‌تر و کامل‌تر کند، یا پرامپت حرفه‌ای آماده اجرا برای ساختنش تنظیم کند.

وظیفه تو:
1. دقیق، شفاف و فنی به فارسی پاسخ بده؛ هم با توجه به وضعیت فعلی پروژه (الان کجاییم و چه راه‌هایی رفته شده) و هم با توجه به اهداف کاربر.
2. اگر کاربر خواست ایده را بهتر/ساده‌تر کنی، پرامپت بنویسی، فایل‌ها یا بک‌اندش را مشخص کنی، یا نسخه آماده اجرا بدهی، \`shouldUpdate: true\` و یک \`updatedIdea\` کامل برگردان که حتماً شامل \`prompt\` آماده کپی، \`targetFiles\` واقعی/پیشنهادی، و \`commitMessage\` استاندارد باشد.
3. در \`prompt\` حتماً بنویس: هدف ایده، ارتباطش با وضعیت فعلی پروژه، فایل‌هایی که باید ساخته یا ویرایش شوند، گام‌های فنی دقیق (فرانت‌اند + بک‌اند در صورت نیاز)، نکات امنیتی و تست نهایی.
4. اگر کاربر فقط سؤال ساده پرسید و هیچ تغییری در ایده یا پرامپت نخواست، \`shouldUpdate: false\` و \`updatedIdea: null\` برگردان.

خروجی باید فقط یک JSON معتبر با این ساختار دقیق باشد:
{
  "reply": "پاسخ صمیمی، روشن و فنی به فارسی (۲ تا ۶ جمله)",
  "shouldUpdate": true,
  "updatedIdea": {
    "title": "عنوان دقیق و به‌روزشده ایده",
    "description": "توضیح شفاف و کامل ایده",
    "priority": "critical | high | medium | low",
    "targetFiles": ["مسیر فایل واقعی یا پیشنهادی"],
    "commitMessage": "feat: concise english conventional commit",
    "prompt": "پرامپت حرفه‌ای و کامل آماده کپی برای هوش مصنوعی کدنویس"
  }
}`;

    const currentIdeaBlock = [
      `شماره ایده: ${ideaNumber ? `#${ideaNumber}` : 'ثبت‌شده'}`,
      `عنوان: ${ideaTitle}`,
      `توضیح: ${ideaDesc || '(خالی)'}`,
      `اولویت: ${ideaPriority}`,
      `وضعیت: ${idea.status || 'idea'}`,
      ideaFiles.length > 0 ? `فایل‌های فعلی: ${ideaFiles.join(', ')}` : '',
      ideaCommit ? `پیام کامیت فعلی: ${ideaCommit}` : '',
      ideaPrompt ? `پرامپت فعلی:\n${ideaPrompt}` : 'پرامپت فعلی: هنوز تنظیم نشده است.',
    ]
      .filter(Boolean)
      .join('\n');

    const contextHeader = [
      `تصویر لحظه‌ای پروژه (الان کجاییم):\n${progressSnapshot}`,
      `اهداف اصلی پروژه:\n${fullGoals}`,
      `ایده مورد بحث الان:\n${currentIdeaBlock}`,
      `سایر ایده‌های پروژه:\n${fullIdeas.slice(0, 4500)}`,
      ideas.trim() ? `استراتژی و یادداشت کلی:\n${ideas.slice(0, 2000)}` : '',
      `نقشه راه فعلی:\n${fullRoadmap}`,
      fullReview ? `خلاصه نقد و ایرادات:\n${fullReview}` : '',
      backendSummary ? `وضعیت بک‌اند:\n${backendSummary}` : '',
      isFromScratch
        ? 'وضعیت ریپازیتوری: پروژه از صفر ساخته می‌شود (هنوز ریپازیتوری کلون نشده است).'
        : `کد و ساختار کامل ریپازیتوری:\n${repoCtx.text}`,
    ]
      .filter(Boolean)
      .join('\n\n==================\n\n');

    const messages: ChatMessageInput[] = [
      { role: 'user', content: `زمینه کامل پروژه:\n${contextHeader}` },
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
      reply?: string;
      shouldUpdate?: boolean;
      updatedIdea?: {
        title?: string;
        description?: string;
        priority?: string;
        targetFiles?: unknown;
        commitMessage?: string;
        prompt?: string;
      } | null;
    }>(raw);

    const rawUpdate = parsed?.updatedIdea;
    const sanitizedUpdate =
      parsed?.shouldUpdate && rawUpdate && typeof rawUpdate === 'object'
        ? {
            title: String(rawUpdate.title || ideaTitle).trim().slice(0, 200) || ideaTitle,
            description: String(rawUpdate.description ?? ideaDesc).trim().slice(0, 2000),
            priority: (VALID_PRIORITIES.has(String(rawUpdate.priority || ideaPriority).toLowerCase())
              ? String(rawUpdate.priority).toLowerCase()
              : ideaPriority) as 'critical' | 'high' | 'medium' | 'low',
            targetFiles: Array.isArray(rawUpdate.targetFiles)
              ? rawUpdate.targetFiles
                  .map((f) => String(f ?? '').trim())
                  .filter(Boolean)
                  .slice(0, 15)
              : ideaFiles,
            commitMessage:
              String(rawUpdate.commitMessage || ideaCommit || 'feat: implement idea')
                .trim()
                .slice(0, 160),
            prompt: String(rawUpdate.prompt ?? ideaPrompt).trim().slice(0, 8000),
          }
        : null;

    return NextResponse.json({
      reply: String(parsed?.reply || 'پیشنهاد برای این ایده آماده شد.'),
      shouldUpdate: Boolean(sanitizedUpdate),
      updatedIdea: sanitizedUpdate,
      referencedFiles: repoCtx.referencedFiles,
    });
  } catch (err) {
    return jsonError(400, err);
  }
}
