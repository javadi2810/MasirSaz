import { NextRequest, NextResponse } from 'next/server';
import { buildRepoContext } from '@/lib/server/gitService';
import { extractAIConfigFromRequest, parseJsonFromAI, runAIText } from '@/lib/server/aiService';
import { headersToRecord, jsonError } from '@/lib/server/http';
import {
  formatDesignReviewsContext,
  formatFullIdeasContext,
  formatFullRoadmapContext,
  formatMonetizationContext,
  formatSyncReportContext,
} from '@/lib/server/projectContext';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));

  try {
    const config = extractAIConfigFromRequest(headersToRecord(req.headers), body?.aiConfig);
    const projectName = String(body?.projectName || 'پروژه').slice(0, 120);
    const ideas = String(body?.ideas || '').slice(0, 10000);
    const ideaItems = Array.isArray(body?.ideaItems) ? body.ideaItems.slice(0, 100) : [];
    const roadmap = body?.roadmap || null;
    const monetization = body?.monetization || null;
    const designReviews = body?.designReviews || null;
    const lastSyncReport = body?.lastSyncReport || null;
    const repoId = typeof body?.repoId === 'string' ? body.repoId : undefined;
    const existingIssues = Array.isArray(body?.existingIssues)
      ? body.existingIssues.slice(0, 50)
      : [];

    if (!repoId) {
      return NextResponse.json({ error: 'برای نقد و بررسی کامل پروژه، ابتدا ریپازیتوری گیت‌هاب را از تب «ریپازیتوری» کلون کنید.' }, { status: 400 });
    }

    const searchKeywords = [
      ideas,
      ideaItems.map((i: { title?: string }) => i.title || '').join(' '),
      Array.isArray(monetization?.blockers) ? monetization.blockers.join(' ') : '',
    ]
      .filter(Boolean)
      .join(' ');

    const repoCtx = await buildRepoContext(repoId, {
      queryText: searchKeywords,
      deep: true,
      provider: config.provider,
      autoSync: false,
    });

    const fullIdeas = formatFullIdeasContext(ideaItems);
    const fullRoadmap = formatFullRoadmapContext(roadmap);
    const fullMonetization = formatMonetizationContext(monetization);
    const fullDesignReviews = formatDesignReviewsContext(designReviews);
    const syncSummary = formatSyncReportContext(lastSyncReport);

    const systemInstruction = `تو یک بازبین ارشد کد (Staff Code Reviewer)، معمار نرم‌افزار و استراتژیست محصول سخت‌گیر و صادق هستی.
وظیفه تو این است که پروژه «${projectName}» را **به‌صورت کاملاً یکپارچه و جامع** نقد و بررسی کنی؛ یعنی علاوه بر خواندن **کد واقعی ریپازیتوری محلی**، باید تک‌تک بخش‌های این سایت را با هم تطبیق دهی:
- **اهداف و لیست ایده‌های کاربر** (کدام ایده‌ها درست اجرا شده‌اند، کدام‌ها ناقص یا پرریسکند و کدام‌ها اصلاً پیاده‌سازی نشده‌اند؟)
- **نقشه راه پروژه** (آیا وضعیت مراحل انجام‌شده با کد واقعی می‌خواند؟ چه شکافی بین نقشه راه و پیاده‌سازی وجود دارد؟)
- **بخش درآمدزایی و پول‌سازی** (چه ایراداتی در محصول/کد فعلی جلوی فروش یا اعتماد کاربر را می‌گیرد؟)
- **بخش طراحی، استایل و کامپوننت‌ها** (کدام فایل‌ها قبلاً نقد/بازطراحی شده‌اند یا از نظر UX/UI و کدنویسی ضعف دارند؟)
- **امنیت، معماری، عملکرد، سئو، باگ‌ها و آمادگی انتشار** در کل سایت!

خروجی را این‌طور تنظیم کن:
- اول یک **نقد کامل و بی‌تعارف** بنویس که هم کد واقعی را نقد کند و هم تناسب آن را با ایده‌ها، نقشه راه، درآمدزایی و کل بخش‌های سایت بسنجد.
- بعد **تمام ایرادات مشخص، واقعی و قابل حل** (فنی، امنیتی، معماری، UX، تطبیق با ایده‌ها و شکاف‌های کل سایت) را لیست کن و برای **تک‌تک آن‌ها** توضیح بده چرا مشکل است، راه‌حل دقیقش چیست، کدام فایل‌ها درگیرند، یک پرامپت حرفه‌ای آماده کپی و یک پیام کامیت کوتاه بده.

قوانین مهم:
1. فقط به شواهد و فایل‌های واقعی که در زمینه ریپازیتوری و بخش‌های سایت می‌بینی استناد کن؛ هیچ ایراد ساختگی یا خیالی ننویس.
2. خروجی باید فقط یک JSON معتبر باشد (بدون توضیح اضافه بیرون از JSON):
{
  "critique": {
    "overview": "نقد جامع و صریح فارسی از کل پروژه، هماهنگی کد با ایده‌ها و نقشه راه، کیفیت تجربه کاربری/درآمدزایی و آمادگی انتشار (۵ تا ۸ جمله)",
    "strengths": ["نقطه قوت واقعی ۱", "نقطه قوت واقعی ۲"],
    "weaknesses": ["نقطه ضعف ساختاری یا شکاف بین ایده‌ها و کد ۱ و چرا مهم است", "نقطه ضعف ۲"],
    "architectureNotes": "تحلیل فنی معماری پوشه‌ها، APIها، مدیریت داده، بک‌اند/فرانت‌اند و پوشش ایده‌ها و بخش‌های سایت (۳ تا ۶ جمله)",
    "nextPriority": "مهم‌ترین اقدامی که باید همین الان انجام شود در ۱ تا ۲ جمله"
  },
  "issues": [
    {
      "id": "issue-1",
      "title": "عنوان دقیق ایراد",
      "severity": "critical",
      "category": "امنیت | معماری | عملکرد | سئو | رابط کاربری | کیفیت کد | نگهداری | تطبیق با ایده | درآمدزایی",
      "whyProblem": "توضیح دقیق به فارسی که چرا این بخش مشکل دارد و چه ریسک یا اثر واقعی روی سایت و اهداف کاربر می‌گذارد",
      "solution": "راه‌حل فنی دقیق و گام‌به‌گام به فارسی",
      "targetFiles": ["مسیر واقعی فایل"],
      "prompt": "پرامپت حرفه‌ای و کامل آماده کپی برای برطرف کردن همین ایراد (شامل مسیر فایل‌های واقعی، تغییر دقیق، نکات ایمنی و تست نهایی)",
      "commitMessage": "fix: short conventional commit message",
      "status": "open"
    }
  ]
}
3. مقدار \`severity\` فقط یکی از \`critical\`, \`high\`, \`medium\`, \`low\` باشد.
4. اگر ایراد قبلی با \`status: "resolved"\` قبلاً حل شده و هنوز مشکلی ندارد دوباره بازش نکن. اگر یک ایراد باز هنوز در کد وجود دارد نگهش دار و دقیق‌ترش کن.
5. بین ۶ تا ۱۲ ایراد واقعی و مهم برگردان (از بحرانی‌ترین به کم‌اهمیت‌ترین مرتب شده).`;

    const userPrompt = [
      ideas.trim() ? `یادداشت و استراتژی کلی کاربر:\n${ideas}` : '',
      `لیست کامل ایده‌های ساختاریافته:\n${fullIdeas}`,
      `نقشه راه فعلی پروژه:\n${fullRoadmap}`,
      `وضعیت تحلیل درآمدزایی و پول‌سازی:\n${fullMonetization}`,
      `نقدها و پیش‌نویس‌های بخش طراحی و استایل:\n${fullDesignReviews}`,
      syncSummary,
      existingIssues.length > 0
        ? `ایرادات قبلی ثبت‌شده:\n${JSON.stringify(
            existingIssues.map((i: { id?: string; title?: string; status?: string }) => ({
              id: i.id,
              title: i.title,
              status: i.status,
            }))
          )}`
        : '',
      `کد و ساختار واقعی ریپازیتوری:\n${repoCtx.text}`,
    ]
      .filter(Boolean)
      .join('\n\n==================\n\n');

    const raw = await runAIText({
      config,
      systemInstruction,
      messages: [{ role: 'user', content: userPrompt }],
      jsonMode: true,
    });

    const parsed = parseJsonFromAI<{
      critique?: {
        overview?: string;
        strengths?: string[];
        weaknesses?: string[];
        architectureNotes?: string;
        nextPriority?: string;
      };
      issues?: unknown[];
    }>(raw);

    if (!parsed?.critique || !Array.isArray(parsed.issues)) {
      throw new Error('خروجی نقد و بررسی کامل نبود. لطفاً دوباره امتحان کنید.');
    }

    return NextResponse.json({
      critique: {
        ...parsed.critique,
        reviewedAt: new Date().toISOString(),
        referencedFiles: repoCtx.referencedFiles,
      },
      issues: parsed.issues,
      headCommitHash: repoCtx.headCommitHash,
      referencedFiles: repoCtx.referencedFiles,
    });
  } catch (err) {
    return jsonError(400, err);
  }

}
