import { NextRequest, NextResponse } from 'next/server';
import { buildRepoContext } from '@/lib/server/gitService';
import {
  extractAIConfigFromRequest,
  runAIText,
  type ChatMessageInput,
} from '@/lib/server/aiService';
import { headersToRecord, jsonError } from '@/lib/server/http';
import {
  formatFullIdeasContext,
  formatFullReviewContext,
  formatFullRoadmapContext,
} from '@/lib/server/projectContext';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  try {
    const config = extractAIConfigFromRequest(headersToRecord(req.headers), body?.aiConfig);
    const projectName = String(body?.projectName || 'پروژه').slice(0, 120);
    const ideas = String(body?.ideas || '').slice(0, 12000);
    const ideaItems = Array.isArray(body?.ideaItems) ? body.ideaItems.slice(0, 80) : [];
    const roadmap = body?.roadmap || null;
    const review = body?.review || null;
    const monetization = body?.monetization || review?.monetization || null;
    const focusTopic = String(body?.focusTopic || '').trim().slice(0, 400);
    const repoId = typeof body?.repoId === 'string' ? body.repoId : undefined;
    const history = Array.isArray(body?.history)
      ? (body.history as ChatMessageInput[]).slice(-20)
      : [];

    if (history.length === 0) {
      return NextResponse.json({ error: 'پیامی برای ارسال وجود ندارد.' }, { status: 400 });
    }

    const latestUserText =
      [...history].reverse().find((m) => m.role === 'user')?.content || '';

    // Strictly read local cloned repo (zero direct GitHub access)
    const repoCtx = await buildRepoContext(repoId, {
      queryText: [
        focusTopic,
        latestUserText,
        ...history.slice(-4).map((m) => String(m.content || '').slice(0, 400)),
      ].join(' '),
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

    const fullIdeas = formatFullIdeasContext(ideaItems);
    const fullRoadmap = formatFullRoadmapContext(roadmap);
    const fullReview = formatFullReviewContext(review);

    const monetizationText = monetization
      ? JSON.stringify(
          {
            verdict: monetization.verdict,
            verdictLabel: monetization.verdictLabel,
            score: monetization.score,
            summary: monetization.summary,
            targetCustomers: monetization.targetCustomers,
            revenueModels: monetization.revenueModels,
            blockers: monetization.blockers,
            ideaEvaluations: monetization.ideaEvaluations || [],
            actionPlan: monetization.actionPlan,
            practicalIdeas: monetization.practicalIdeas,
          },
          null,
          2
        ).slice(0, 20_000)
      : 'هنوز تحلیل اولیه درآمدزایی اجرا نشده است.';

    const systemInstruction = `تو یک استراتژیست ارشد محصول، بنیان‌گذار باتجربه SaaS و مشاور صادق کسب‌وکار برای پروژه «${projectName}» هستی.
تو دقیقاً داخل بخش «تحلیل پتانسیل پول‌سازی و درآمدزایی» قرار داری و کاربر می‌خواهد درباره تبدیل کردن این وب‌سایت به یک محصول واقعی درآمدزا، ارزیابی ریسک ایده‌هایش، قیمت‌گذاری، مدل درآمدی، بازاریابی اولیه، یا هر کدام از بخش‌های تحلیل درآمدزایی با تو عمیق گفتگو کند.

قوانین پاسخ:
1. همیشه صادق، منطقی، واقع‌بین و بی‌تعارف به فارسی روان جواب بده. اگر ایده‌ای پرریسک، گران، بی‌تقاضا یا دور از درآمد است، صریح بگو چرا و جایگزین بهتر و عملی‌تر پیشنهاد بده.
2. پاسخ‌هایت را دقیقاً به کد واقعی همین ریپازیتوری محلی، ایده‌ها، نقشه راه و تحلیل درآمدزایی موجود گره بزن. چیزی از خودت اختراع نکن.
3. اگر کاربر درباره پیاده‌سازی یک ویژگی پول‌ساز یا اصلاح یک بخش پرسید، علاوه بر توضیح کاربردی، در صورت نیاز یک پرامپت دقیق آماده کپی هم ارائه بده.
4. از نصیحت‌های کلیشه‌ای پرهیز کن؛ عدد، سناریو، گام بعدی مشخص و قابل اجرا در این هفته بده.
${focusTopic ? `\nتمرکز ویژه این پیام کاربر روی بخش: «${focusTopic}»` : ''}

یادداشت و استراتژی کاربر:
${ideas || 'ثبت نشده'}

لیست کامل ایده‌های ساختاریافته:
${fullIdeas}

تحلیل درآمدزایی فعلی این پروژه:
${monetizationText}

نقد و ایرادات فعلی پروژه:
${fullReview}

نقشه راه فعلی پروژه:
${fullRoadmap}

کد واقعی ریپازیتوری محلی:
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
