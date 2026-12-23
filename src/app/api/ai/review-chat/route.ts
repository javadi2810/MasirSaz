import { NextRequest, NextResponse } from 'next/server';
import { buildRepoContext } from '@/lib/server/gitService';
import { auditRepoCode, formatCodeAuditForAI } from '@/lib/server/codeAuditor';
import {
  extractAIConfigFromRequest,
  parseJsonFromAI,
  runAIText,
  type ChatMessageInput,
} from '@/lib/server/aiService';
import { headersToRecord, jsonError } from '@/lib/server/http';
import {
  formatFullIdeasContext,
  formatFullReviewContext,
  formatFullRoadmapContext,
  formatSyncReportContext,
} from '@/lib/server/projectContext';

export const runtime = 'nodejs';

const VALID_SEVERITIES = new Set(['critical', 'high', 'medium', 'low']);

interface SuggestedIssuePayload {
  title: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  category: string;
  whyProblem: string;
  solution: string;
  targetFiles: string[];
  prompt: string;
  commitMessage: string;
}

function sanitizeSuggestedIssue(raw: unknown): SuggestedIssuePayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const title = String(obj.title || '').trim();
  const whyProblem = String(obj.whyProblem || '').trim();
  const solution = String(obj.solution || '').trim();
  if (!title || (!whyProblem && !solution)) return null;
  const severityRaw = String(obj.severity || 'medium').toLowerCase();
  const severity = VALID_SEVERITIES.has(severityRaw)
    ? (severityRaw as SuggestedIssuePayload['severity'])
    : 'medium';
  const targetFiles = Array.isArray(obj.targetFiles)
    ? obj.targetFiles.map((f) => String(f || '').trim()).filter(Boolean).slice(0, 12)
    : [];
  return {
    title: title.slice(0, 200),
    severity,
    category: String(obj.category || 'نقد سفارشی').slice(0, 60),
    whyProblem: whyProblem.slice(0, 1500),
    solution: solution.slice(0, 2000),
    targetFiles,
    prompt: String(obj.prompt || solution || whyProblem).slice(0, 4000),
    commitMessage: String(obj.commitMessage || 'fix: address code review finding').slice(0, 120),
  };
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  try {
    const config = extractAIConfigFromRequest(headersToRecord(req.headers), body?.aiConfig);
    const projectName = String(body?.projectName || 'پروژه').slice(0, 120);
    const ideas = String(body?.ideas || '').slice(0, 12000);
    const ideaItems = Array.isArray(body?.ideaItems) ? body.ideaItems.slice(0, 100) : [];
    const roadmap = body?.roadmap || null;
    const review = body?.review || null;
    const lastSyncReport = body?.lastSyncReport || null;
    const repoId = typeof body?.repoId === 'string' && body.repoId.trim() ? body.repoId.trim() : undefined;
    const history = Array.isArray(body?.history)
      ? (body.history as ChatMessageInput[]).slice(-20)
      : [];

    if (history.length === 0) {
      return NextResponse.json({ error: 'پیامی برای ارسال وجود ندارد.' }, { status: 400 });
    }

    const latestUserText =
      [...history].reverse().find((m) => m.role === 'user')?.content || '';

    const [repoCtx, codeAudit] = await Promise.all([
      buildRepoContext(repoId, {
        queryText: [
          latestUserText,
          ...history.slice(-4).map((m) => String(m.content || '').slice(0, 500)),
        ].join(' '),
        deep: true,
        provider: config.provider,
        autoSync: false,
      }),
      repoId ? auditRepoCode(repoId) : Promise.resolve(null),
    ]);

    if (repoId && repoCtx.missing) {
      return NextResponse.json(
        {
          error:
            'فایل‌های این ریپازیتوری روی سرور یافت نشد. لطفاً از تب «ریپازیتوری» دوباره کلون یا Pull کنید تا هوش مصنوعی کد واقعی را ببیند.',
          repoMissing: true,
        },
        { status: 404 }
      );
    }

    const codeAuditText = codeAudit ? formatCodeAuditForAI(codeAudit) : '';
    const fullIdeas = formatFullIdeasContext(ideaItems);
    const fullRoadmap = formatFullRoadmapContext(roadmap);
    const fullReview = formatFullReviewContext(review);
    const syncNote = formatSyncReportContext(lastSyncReport);
    const identityLabel =
      repoCtx.repoIdentity?.owner && repoCtx.repoIdentity?.repo
        ? `${repoCtx.repoIdentity.owner}/${repoCtx.repoIdentity.repo}`
        : repoId || 'بدون ریپازیتوری';

    const systemInstruction = `تو یک بازبین ارشد کد (Staff Code Reviewer)، متخصص امنیت، پرفورمنس و تجربه کاربری (UX) برای پروژه «${projectName}» (ریپازیتوری فعال: \`${identityLabel}\`) هستی.
تو دقیقاً داخل بخش «نقد و بررسی کامل پروژه» قرار داری و کاربر هر موضوع خاصی که خودش بخواهد (چرا یک نقد یا پیشنهاد دادی، یک فایل خاص، امنیت، سئو، پرفورمنس، باگ پنهان، معماری، UX موبایل، دسترسی کامل AI به کدها، یا تداخل چندریپو) را می‌پرسد.
تو به آخرین و به‌روزترین نسخه **کد واقعی** همین ریپازیتوری، گزارش اسکن استاتیک قطعی، همه ایده‌ها، کل نقشه راه، نقد قبلی، ایرادات باز/حل‌شده و ممیزی نهایی دسترسی داری.

قوانین پاسخ:
1. خروجی باید **فقط یک JSON معتبر** با ساختار زیر باشد:
{
  "reply": "پاسخ کامل، صریح، حرفه‌ای و دقیق به فارسی. حتماً به نام فایل‌ها و شواهد واقعی کد همین ریپازیتوری (${identityLabel}) استناد کن. وقتی کاربر درباره یک نقد یا پیشنهاد قبلی می‌پرسد، دقیقاً از روی کد واقعی توضیح بده چرا آن را گفته‌ای و اگر فایلی بریده شده یا وجود نداشت صادقانه بگو.",
  "suggestedIssue": null
}
2. اگر کاربر درباره یک **مشکل، باگ، ضعف امنیتی، پرفورمنس، دسترسی AI، تداخل چندریپو، یا کمبود مشخص** پرسید و در کد واقعی شواهد آن را پیدا کردی، می‌توانی (فقط در صورت واقعی و اجرایی بودن) \`suggestedIssue\` را با این ساختار پر کنی تا کاربر با یک کلیک آن را به لیست ایرادات اضافه کند:
{
  "title": "عنوان کوتاه و دقیق ایراد",
  "severity": "critical" | "high" | "medium" | "low",
  "category": "امنیت | باگ | دسترسی AI | چندپروژه | پرفورمنس | معماری | UX | موبایل | سئو | نگهداری",
  "whyProblem": "توضیح دقیق علت و پیامد این مشکل",
  "solution": "راه‌حل فنی دقیق و عملی",
  "targetFiles": ["مسیر واقعی فایل"],
  "prompt": "پرامپت آماده کپی برای هوش مصنوعی کدنویس جهت رفع این ایراد",
  "commitMessage": "پیام کامیت استاندارد مثل fix: sanitize input"
}
اگر سؤال کاربر فقط توضیحی، تحلیلی یا عمومی بود و ایراد مشخص جدیدی وجود نداشت، \`suggestedIssue\` را \`null\` بگذار.
3. هرگز کد، خط یا فایل جعلی اختراع نکن و هرگز اطلاعات این ریپازیتوری را با ریپازیتوری دیگر قاطی نکن.

یادداشت و استراتژی کلی کاربر:
${ideas || 'ثبت نشده'}

لیست کامل ایده‌های ساختاریافته:
${fullIdeas}

نقد، ایرادات و ممیزی فعلی پروژه:
${fullReview}
${syncNote ? `\n${syncNote}` : ''}

نقشه راه کامل پروژه:
${fullRoadmap}
${codeAuditText ? `\n${codeAuditText}` : ''}

زمینه کامل و به‌روز ریپازیتوری کلون‌شده:
${repoCtx.text}`;

    const raw = await runAIText({
      config,
      systemInstruction,
      messages: history.map((m) => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: String(m.content || '').slice(0, 8000),
        attachments: m.attachments,
      })),
      jsonMode: true,
    });

    let reply = raw.trim();
    let suggestedIssue: SuggestedIssuePayload | null = null;
    try {
      const parsed = parseJsonFromAI<{ reply?: unknown; suggestedIssue?: unknown }>(raw);
      if (parsed && typeof parsed.reply === 'string' && parsed.reply.trim()) {
        reply = parsed.reply.trim();
      }
      suggestedIssue = sanitizeSuggestedIssue(parsed?.suggestedIssue);
    } catch {
      // If a provider returns plain text instead of JSON, still show the helpful critique
      reply = raw.trim();
    }

    return NextResponse.json({
      reply,
      suggestedIssue,
      referencedFiles: repoCtx.referencedFiles,
    });
  } catch (err) {
    return jsonError(400, err);
  }
}
