import { NextRequest, NextResponse } from 'next/server';
import { buildRepoContext } from '@/lib/server/gitService';
import { auditRepoCode, formatCodeAuditForAI } from '@/lib/server/codeAuditor';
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
    const repoId = typeof body?.repoId === 'string' ? body.repoId.trim() : undefined;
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

    const [repoCtx, codeAudit] = await Promise.all([
      buildRepoContext(repoId, {
        queryText: searchKeywords,
        deep: true,
        provider: config.provider,
        autoSync: false,
      }),
      auditRepoCode(repoId),
    ]);

    if (repoCtx.missing) {
      return NextResponse.json(
        {
          error:
            'فایل‌های این ریپازیتوری روی سرور یافت نشد (احتمالاً سرور ری‌استارت شده یا هنوز کلون نشده). لطفاً از تب «ریپازیتوری» دوباره کلون یا Pull کنید.',
          repoMissing: true,
        },
        { status: 404 }
      );
    }

    const codeAuditReport = formatCodeAuditForAI(codeAudit);
    const fullIdeas = formatFullIdeasContext(ideaItems);
    const fullRoadmap = formatFullRoadmapContext(roadmap);
    const fullMonetization = formatMonetizationContext(monetization);
    const fullDesignReviews = formatDesignReviewsContext(designReviews);
    const syncSummary = formatSyncReportContext(lastSyncReport);

    const identityLabel =
      repoCtx.repoIdentity?.owner && repoCtx.repoIdentity?.repo
        ? `${repoCtx.repoIdentity.owner}/${repoCtx.repoIdentity.repo}`
        : repoId;

    const systemInstruction = `تو یک بازبین ارشد کد (Staff Code Reviewer)، معمار نرم‌افزار و استراتژیست محصول سخت‌گیر و صادق هستی.
وظیفه تو این است که **فقط** پروژه «${projectName}» (ریپازیتوری دقیق: \`${identityLabel}\`) را **به‌صورت کاملاً یکپارچه و جامع** نقد و بررسی کنی؛ یعنی علاوه بر خواندن **تک‌تک فایل‌های واقعی ریپازیتوری** و **گزارش اسکن استاتیک قطعی روی ۱۰۰٪ فایل‌ها**، باید این بخش‌ها را با هم تطبیق دهی:
- **اهداف و لیست ایده‌های کاربر** (کدام ایده‌ها درست اجرا شده‌اند، کدام‌ها ناقص یا پرریسکند و کدام‌ها اصلاً پیاده‌سازی نشده‌اند؟)
- **نقشه راه پروژه** (آیا وضعیت مراحل انجام‌شده با کد واقعی می‌خواند؟ چه شکافی بین نقشه راه و پیاده‌سازی وجود دارد؟)
- **بخش درآمدزایی و پول‌سازی** (چه ایراداتی در محصول/کد فعلی جلوی فروش یا اعتماد کاربر را می‌گیرد؟)
- **بخش طراحی، استایل و تجربه موبایل** (آیا فونت فیلدهای ورودی باعث زوم خودکار در موبایل می‌شود؟ آیا هدر/ناوبری/اسکرول موبایل گیج‌کننده است؟)
- **ایرادات عمیق مهندسی که نباید جا بیفتند (بسیار مهم!):**
  1. **نقاط کور هوش مصنوعی / برش کانتکست**: هر جایی که کد با \`slice(0, ...)\`، \`perFileLimit\`، \`maxTotalChars\` یا \`deep: false\` بخشی از فایل‌های پروژه را قطع می‌کند و هوش مصنوعی را کور می‌کند.
  2. **ایزوله‌سازی چندریپازیتوری / چندپروژه و Race Condition**: هر جایی که وضعیت لودینگ مشترک، closure قدیمی یا نبود بررسی \`repoId\` باعث تداخل بین پروژه‌ها/ریپازیتوری‌ها می‌شود.
  3. **ذخیره‌سازی و محیط serverless**: نوشتن فایل در مسیر \`process.cwd()\` بدون fallback (\`EROFS\`)، دیسک موقت \`/tmp\`، یا \`catch\` خالی روی \`localStorage\`.
  4. **بلعیده شدن خطاها و نبود تست**: بلوک‌های \`catch {}\` خالی، فایل‌های بسیار بزرگ و یکپارچه (monolith) و نبود تست خودکار.
  5. **امنیت، معماری، عملکرد، سئو و باگ‌های واقعی** در کل سایت!

قوانین مهم:
1. فقط به شواهد، خطوط و فایل‌های واقعی همین ریپازیتوری (\`${identityLabel}\`) استناد کن؛ هرگز از ریپازیتوری یا پروژه دیگری نام نبر و هیچ ایراد ساختگی ننویس.
2. **هر یافته مهم در «گزارش اسکن استاتیک قطعی»** را با کد واقعی تطبیق بده و اگر واقعی است حتماً در \`issues\` گزارش کن (حتی با ذکر مسیر دقیق فایل و دلیل فنی).
3. خروجی باید فقط یک JSON معتبر باشد (بدون توضیح اضافه بیرون از JSON):
{
  "critique": {
    "overview": "نقد جامع و صریح فارسی از کل پروژه، هماهنگی کد با ایده‌ها و نقشه راه، پوشش دسترسی AI، پایداری چندپروژه/موبایل و آمادگی انتشار (۵ تا ۸ جمله)",
    "strengths": ["نقطه قوت واقعی ۱", "نقطه قوت واقعی ۲"],
    "weaknesses": ["نقطه ضعف ساختاری یا شکاف بین ایده‌ها و کد ۱ و چرا مهم است", "نقطه ضعف ۲"],
    "architectureNotes": "تحلیل فنی معماری پوشه‌ها، APIها، مدیریت داده/چندریپو، پوشش فایل‌های AI و بک‌اند/فرانت‌اند (۳ تا ۶ جمله)",
    "nextPriority": "مهم‌ترین اقدامی که باید همین الان انجام شود در ۱ تا ۲ جمله"
  },
  "issues": [
    {
      "id": "issue-1",
      "title": "عنوان دقیق ایراد",
      "severity": "critical",
      "category": "امنیت | معماری | دسترسی AI | چندپروژه | عملکرد | سئو | رابط کاربری | موبایل | کیفیت کد | نگهداری | تطبیق با ایده | درآمدزایی",
      "whyProblem": "توضیح دقیق به فارسی که چرا این بخش مشکل دارد و چه ریسک یا اثر واقعی روی سایت و اهداف کاربر می‌گذارد",
      "solution": "راه‌حل فنی دقیق و گام‌به‌گام به فارسی",
      "targetFiles": ["مسیر واقعی فایل"],
      "prompt": "پرامپت حرفه‌ای و کامل آماده کپی برای برطرف کردن همین ایراد (شامل مسیر فایل‌های واقعی، تغییر دقیق، نکات ایمنی و تست نهایی)",
      "commitMessage": "fix: short conventional commit message",
      "status": "open"
    }
  ]
}
4. مقدار \`severity\` فقط یکی از \`critical\`, \`high\`, \`medium\`, \`low\` باشد.
5. اگر ایراد قبلی با \`status: "resolved"\` قبلاً حل شده و هنوز مشکلی ندارد دوباره بازش نکن. اگر یک ایراد باز هنوز در کد وجود دارد نگهش دار و دقیق‌ترش کن.
6. بین ۸ تا ۱۵ ایراد واقعی، مهم و مستند برگردان (از بحرانی‌ترین به کم‌اهمیت‌ترین مرتب شده).`;

    const userPrompt = [
      `هویت ریپازیتوری فعال: ${identityLabel} (repoId: ${repoId})`,
      codeAuditReport,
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
      coverage: {
        totalFiles: repoCtx.totalFiles ?? codeAudit.totalFilesScanned,
        loadedFiles: repoCtx.referencedFiles.length,
        truncatedFiles: repoCtx.truncatedFiles || [],
        omittedCount: repoCtx.omittedFiles?.length || 0,
        staticFindingsCount: codeAudit.findings.length,
      },
      repoIdentity: repoCtx.repoIdentity,
    });
  } catch (err) {
    return jsonError(400, err);
  }

}
