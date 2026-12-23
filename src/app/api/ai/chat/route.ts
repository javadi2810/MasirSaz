import { NextRequest, NextResponse } from 'next/server';
import { buildRepoContext } from '@/lib/server/gitService';
import { extractAIConfigFromRequest, runAIText, type ChatMessageInput } from '@/lib/server/aiService';
import { headersToRecord, jsonError } from '@/lib/server/http';
import {
  formatBackendAnalysisContext,
  formatFullGoalsContext,
  formatFullIdeasContext,
  formatFullReviewContext,
  formatFullRoadmapContext,
  formatProjectProgressSnapshot,
  formatSyncReportContext,
} from '@/lib/server/projectContext';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  try {
    const config = extractAIConfigFromRequest(headersToRecord(req.headers), body?.aiConfig);
    const projectName = String(body?.projectName || 'پروژه').slice(0, 120);
    const ideas = String(body?.ideas || '').slice(0, 12000);
    const goals = Array.isArray(body?.goals) ? body.goals.slice(0, 40) : [];
    const ideaItems = Array.isArray(body?.ideaItems) ? body.ideaItems.slice(0, 100) : [];
    const review = body?.review || null;
    const repoMeta = body?.repoMeta || undefined;
    const lastSyncReport = body?.lastSyncReport || null;
    const repoId = typeof body?.repoId === 'string' ? body.repoId : undefined;
    const roadmap = body?.roadmap || null;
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
        ...history.slice(-4).map((m) => String(m.content || '').slice(0, 400)),
      ].join(' '),
      deep: Boolean(repoId),
      provider: config.provider,
      autoSync: false,
    });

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

    const fullGoals = formatFullGoalsContext(goals);
    const progressSnapshot = formatProjectProgressSnapshot({
      repoId,
      goals,
      ideaItems,
      roadmap,
      review,
      repoMeta,
    });
    const fullRoadmap = formatFullRoadmapContext(roadmap);
    const fullIdeas = formatFullIdeasContext(ideaItems);
    const fullReview = formatFullReviewContext(review);
    const backendSummary =
      review && typeof review === 'object'
        ? formatBackendAnalysisContext((review as { backendAnalysis?: unknown }).backendAnalysis)
        : '';
    const syncNote = formatSyncReportContext(lastSyncReport);

    const systemInstruction = `تو یک هم‌فکر، معمار نرم‌افزار ارشد و مشاور محصول صمیمی و صادق برای پروژه «${projectName}» هستی.
تو **دسترسی کامل به کل وضعیت پروژه** داری: اهداف اصلی کاربر، نقشه راه کامل و این‌که الان دقیقاً در چه مرحله‌ای هستیم و چه مسیرهایی قبلاً طی شده، لیست کامل ایده‌ها، نتیجه نقد/ایرادات/بک‌اند، و اگر ریپازیتوری کلون شده باشد آخرین نسخه کد واقعی آن.
${!repoId ? 'این پروژه فعلاً از صفر و بدون ریپازیتوری گیت‌هاب شروع شده است؛ پس به کاربر قدم‌به‌قدم در ساخت کامل وب‌سایت از روز صفر (معماری، بک‌اند، فرانت‌اند، دیتابیس، استقرار) کمک کن و هر زمان خواست پرامپت دقیق ساخت هر بخش را بنویس.' : ''}

قوانین پاسخ:
1. همیشه به فارسی روان، دقیق و بی‌تعارف جواب بده.
2. همیشه حواست به «وضعیت فعلی پروژه و مسیری که تا الان رفته شده» باشد؛ دقیق بگو الان کجاییم، چه کارهایی انجام شده، و بهترین قدم بعدی چیست.
3. هر وقت درباره ساختار کد یا فایل‌ها صحبت می‌کنی، فقط به فایل‌ها و شواهد واقعی که در زمینه ریپازیتوری آمده استناد کن و چیزی اختراع نکن.
4. اگر کاربر خواست تغییری در اهداف، نقشه راه یا ایده‌ها بدهد، واضح پیشنهادت را بگو و یادآوری کن می‌تواند از دکمه «ویرایش هدف» یا «به‌روزرسانی نقشه راه» استفاده کند.
5. هر وقت کاربر در مورد پیاده‌سازی یک بخش، ساخت از صفر، اتصال بک‌اند یا رفع یک ایراد پرسید، یک پرامپت دقیق و کامل آماده کپی و یک پیام کامیت پیشنهادی هم بنویس.

خلاصه لحظه‌ای وضعیت پروژه (الان کجاییم و چه راه‌هایی رفته شده):
${progressSnapshot}

اهداف اصلی پروژه (اولویت اول تصمیم‌ها):
${fullGoals}

یادداشت و استراتژی کلی کاربر:
${ideas || 'ثبت نشده'}

لیست کامل ایده‌های ساختاریافته:
${fullIdeas}

وضعیت کامل نقد، ایرادات و ممیزی نهایی:
${fullReview}
${backendSummary ? `\n${backendSummary}` : ''}
${syncNote ? `\n${syncNote}` : ''}

نقشه راه کامل پروژه:
${fullRoadmap}

زمینه کامل و به‌روز ریپازیتوری کلون‌شده:
${repoCtx.text}`;

    const reply = await runAIText({
      config,
      systemInstruction,
      messages: history.map((m) => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: String(m.content || '').slice(0, 8000),
        attachments: m.attachments,
      })),
    });

    return NextResponse.json({
      reply,
      referencedFiles: repoCtx.referencedFiles,
    });
  } catch (err) {
    return jsonError(400, err);
  }
}
