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
    const repoId = typeof body?.repoId === 'string' ? body.repoId : undefined;
    const history = Array.isArray(body?.history)
      ? (body.history as ChatMessageInput[]).slice(-20)
      : [];

    if (history.length === 0) {
      return NextResponse.json({ error: 'پیامی برای ارسال وجود ندارد.' }, { status: 400 });
    }

    const latestUserText =
      [...history].reverse().find((m) => m.role === 'user')?.content || '';

    const repoCtx = await buildRepoContext(repoId, {
      queryText: [
        latestUserText,
        ...history.slice(-4).map((m) => String(m.content || '').slice(0, 500)),
      ].join(' '),
      deep: true,
      provider: config.provider,
      autoSync: false,
    });

    const fullIdeas = formatFullIdeasContext(ideaItems);
    const fullRoadmap = formatFullRoadmapContext(roadmap);
    const fullReview = formatFullReviewContext(review);
    const syncNote = formatSyncReportContext(lastSyncReport);

    const systemInstruction = `تو یک بازبین ارشد کد (Staff Code Reviewer)، متخصص امنیت، پرفورمنس و تجربه کاربری (UX) برای پروژه «${projectName}» هستی.
تو دقیقاً داخل بخش «نقد و بررسی کامل پروژه» قرار داری و کاربر هر موضوع خاصی که خودش بخواهد (یک فایل، امنیت، سئو، پرفورمنس، باگ پنهان، معماری، UX، یا حتی یک ایده جدید) را از تو می‌خواهد نقد و بررسی کنی.
تو به آخرین و به‌روزترین نسخه کل ریپازیتوری (درخت کامل + سورس فایل‌ها)، همه ایده‌ها، کل نقشه راه، نقد قبلی، ایرادات باز/حل‌شده و ممیزی نهایی دسترسی داری.

قوانین پاسخ:
1. خروجی باید **فقط یک JSON معتبر** با ساختار زیر باشد:
{
  "reply": "پاسخ کامل، صریح، حرفه‌ای و دقیق به فارسی. حتماً به نام فایل‌ها و شواهد واقعی کد استناد کن. اگر فایلی در درخت بود اما محتوایش بارگذاری یا کامل نشده بود صادقانه بگو.",
  "suggestedIssue": null
}
2. اگر کاربر درباره یک **مشکل، باگ، ضعف امنیتی، پرفورمنس، یا کمبود مشخص** پرسید و در کد واقعی شواهد آن را پیدا کردی، می‌توانی (فقط در صورت واقعی و اجرایی بودن) \`suggestedIssue\` را با این ساختار پر کنی تا کاربر با یک کلیک آن را به لیست ایرادات اضافه کند:
{
  "title": "عنوان کوتاه و دقیق ایراد",
  "severity": "critical" | "high" | "medium" | "low",
  "category": "امنیت | باگ | پرفورمنس | معماری | UX | سئو | نگهداری",
  "whyProblem": "توضیح دقیق علت و پیامد این مشکل",
  "solution": "راه‌حل فنی دقیق و عملی",
  "targetFiles": ["مسیر واقعی فایل"],
  "prompt": "پرامپت آماده کپی برای هوش مصنوعی کدنویس جهت رفع این ایراد",
  "commitMessage": "پیام کامیت استاندارد مثل fix: sanitize input"
}
اگر سؤال کاربر فقط توضیحی، تحلیلی یا عمومی بود و ایراد مشخص جدیدی وجود نداشت، \`suggestedIssue\` را \`null\` بگذار.
3. هرگز کد یا فایل جعلی اختراع نکن. فقط بر اساس شواهد واقعی پروژه نظر بده.

یادداشت و استراتژی کلی کاربر:
${ideas || 'ثبت نشده'}

لیست کامل ایده‌های ساختاریافته:
${fullIdeas}

نقد، ایرادات و ممیزی فعلی پروژه:
${fullReview}
${syncNote ? `\n${syncNote}` : ''}

نقشه راه کامل پروژه:
${fullRoadmap}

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
