import { NextRequest, NextResponse } from 'next/server';
import { buildRepoContext } from '@/lib/server/gitService';
import { extractAIConfigFromRequest, runAIText, type ChatMessageInput } from '@/lib/server/aiService';
import { headersToRecord, jsonError } from '@/lib/server/http';
import {
  formatFullIdeasContext,
  formatFullReviewContext,
  formatFullRoadmapContext,
  formatSyncReportContext,
} from '@/lib/server/projectContext';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  try {
    const config = extractAIConfigFromRequest(headersToRecord(req.headers), body?.aiConfig);
    const projectName = String(body?.projectName || 'پروژه').slice(0, 120);
    const ideas = String(body?.ideas || '').slice(0, 12000);
    const ideaItems = Array.isArray(body?.ideaItems) ? body.ideaItems.slice(0, 100) : [];
    const review = body?.review || null;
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
      deep: true,
      provider: config.provider,
      autoSync: false,
    });

    const fullRoadmap = formatFullRoadmapContext(roadmap);
    const fullIdeas = formatFullIdeasContext(ideaItems);
    const fullReview = formatFullReviewContext(review);
    const syncNote = formatSyncReportContext(lastSyncReport);

    const systemInstruction = `تو یک هم‌فکر، معمار نرم‌افزار ارشد و مشاور محصول صمیمی و صادق برای پروژه «${projectName}» هستی.
تو به آخرین نسخه ریپازیتوری کلون‌شده کاربر (درخت کامل فایل‌ها و سورس فایل‌های اصلی/مرتبط)، نقشه راه کامل با همه توضیحات و معیارها، لیست کامل ایده‌ها با جزئیاتشان، و نتیجه کامل نقد، ایرادات و ممیزی نهایی پروژه دسترسی داری.

قوانین پاسخ:
1. همیشه به فارسی روان، دقیق و بی‌تعارف جواب بده.
2. هر وقت درباره ساختار کد یا فایل‌ها صحبت می‌کنی، فقط به فایل‌ها و شواهد واقعی که در زمینه ریپازیتوری آمده استناد کن و چیزی از خودت اختراع نکن. اگر فایلی فقط در درخت بود و محتوایش بارگذاری نشده یا بریده شده بود، صادقانه اعلام کن.
3. اگر کاربر خواست تغییری در نقشه راه یا ایده‌ها بدهد، واضح بگو چه تغییری پیشنهاد می‌کنی و یادآوری کن می‌تواند از دکمه «به‌روزرسانی نقشه راه» یا «بررسی پیشرفت بعد از Pull» استفاده کند.
4. اگر کاربر در مورد پیاده‌سازی یک ویژگی یا رفع یک ایراد پرسید، علاوه بر توضیح کوتاه، یک پرامپت دقیق یا پیام کامیت پیشنهادی هم بنویس.

یادداشت و استراتژی کلی کاربر:
${ideas || 'ثبت نشده'}

لیست کامل ایده‌های ساختاریافته:
${fullIdeas}

وضعیت کامل نقد، ایرادات و ممیزی نهایی:
${fullReview}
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
