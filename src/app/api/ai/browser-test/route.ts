import { NextRequest, NextResponse } from 'next/server';
import { formatBrowserProbeForAI, probeLiveUrl } from '@/lib/server/browserProbe';
import { buildRepoContext } from '@/lib/server/gitService';
import { auditRepoCode, formatCodeAuditForAI } from '@/lib/server/codeAuditor';
import {
  extractAIConfigFromRequest,
  parseJsonFromAI,
  runAIText,
  type ChatAttachmentInput,
} from '@/lib/server/aiService';
import { headersToRecord, jsonError } from '@/lib/server/http';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));

  try {
    const config = extractAIConfigFromRequest(headersToRecord(req.headers), body?.aiConfig);
    const projectName = String(body?.projectName || 'پروژه').slice(0, 120);
    const url = typeof body?.url === 'string' ? body.url.trim() : '';
    const viewport =
      body?.viewport === 'mobile' || body?.viewport === 'tablet' || body?.viewport === 'desktop'
        ? body.viewport
        : 'mobile';
    const notes = typeof body?.notes === 'string' ? body.notes.trim().slice(0, 2000) : '';
    const repoId = typeof body?.repoId === 'string' && body.repoId.trim() ? body.repoId.trim() : undefined;
    const rawAttachments = Array.isArray(body?.attachments)
      ? (body.attachments.slice(0, 3) as ChatAttachmentInput[])
      : [];

    if (!url) {
      return NextResponse.json(
        { error: 'لطفاً آدرس زنده وب‌سایت را وارد کنید.' },
        { status: 400 }
      );
    }

    const [probe, repoCtx, codeAudit] = await Promise.all([
      probeLiveUrl(url),
      repoId
        ? buildRepoContext(repoId, {
            queryText: `button onClick disabled modal drawer mobile responsive ${notes}`,
            deep: true,
            provider: config.provider,
            autoSync: false,
          })
        : Promise.resolve(null),
      repoId ? auditRepoCode(repoId) : Promise.resolve(null),
    ]);

    const probeReport = formatBrowserProbeForAI(probe);
    const codeAuditReport = codeAudit ? formatCodeAuditForAI(codeAudit) : '';

    const systemInstruction = `تو یک مهندس ارشد تست مرورگر و QA (Frontend + Runtime + Mobile UX) هستی.
وظیفه تو بررسی واقعی سایت زنده «${projectName}» بر اساس:
۱) نتیجه واقعی درخواست HTTP، هدرهای امنیتی، HTML/DOM و وضعیت فایل‌های JS/CSS/Manifest که همین الان از سرور دریافت شده،
۲) اسکرین‌شات پیوست‌شده (اگر کاربر فرستاده باشد) برای تشخیص مشکلات بصری/چیدمان/موبایل/RTL،
۳) کد کامل ریپازیتوری (اگر متصل باشد) تا دقیقا بفهمی چرا بعضی دکمه‌ها، فرم‌ها یا بخش‌ها روی مرورگر کار نمی‌کنند یا ریسک خطا دارند.

قوانین بسیار مهم:
- کاملاً صادق باش: اگر بخشی فقط سمت کلاینت با جاوااسکریپت اجرا می‌شود و با HTTP probe قابل کلیک خودکار نیست، صریح بگو و به‌جای حدس زدن، آن را در manualChecklist بیاور تا کاربر در پیش‌نمایش زنده همان بخش تستش کند.
- به دکمه‌های بی‌اثر، disabled بی‌دلیل، لینک‌های مرده (#)، تداخل overlay/z-index در موبایل، خطاهای کنسول محتمل، نبود meta viewport، دارایی‌های 404، هدرهای امنیتی و مشکلات RTL دقت ویژه کن.
- تمام توضیحات، راه‌حل‌ها و پرامپت‌ها به فارسی روشن و بدون اغراق باشد.
- خروجی فقط JSON معتبر با ساختار زیر:
{
  "score": 1 تا 5,
  "summary": "خلاصه دقیق و صادقانه از وضعیت اجرای سایت روی مرورگر",
  "workingWell": ["مورد واقعی که سالم کار می‌کند"],
  "manualChecklist": ["تست‌های دقیق که کاربر در پیش‌نمایش مرورگر کلیک کند تا مطمئن شود"],
  "issues": [
    {
      "title": "عنوان دقیق ایراد",
      "severity": "critical|high|medium|low",
      "category": "دکمه‌ها و تعامل|موبایل و چیدمان|سرعت و دارایی‌ها|سئو و متا|امنیت و هدرها|RTL و دسترس‌پذیری",
      "whyProblem": "دلیل واقعی مشکل با ارجاع به نتیجه تست یا فایل",
      "solution": "راه‌حل دقیق و عملی",
      "targetFiles": ["مسیر فایل واقعی اگر کد متصل است"],
      "prompt": "پرامپت آماده برای رفع کامل مشکل",
      "commitMessage": "fix: ..."
    }
  ]
}`;

    const userPrompt = [
      `پروژه: ${projectName}`,
      `نمای هدف: ${viewport}`,
      notes ? `توضیح/مشکل گزارش‌شده کاربر: ${notes}` : '',
      probeReport,
      rawAttachments.length > 0
        ? `کاربر ${rawAttachments.length} اسکرین‌شات از صفحه مرورگر پیوست کرده است. حتماً چیدمان، کنتراست، هم‌پوشانی دکمه‌ها، بریده‌شدن متن و مشکلات موبایل/RTL را از روی تصویر هم بررسی کن.`
        : 'اسکرین‌شاتی پیوست نشده است.',
      codeAuditReport,
      repoCtx && !repoCtx.missing
        ? `کد واقعی ریپازیتوری متصل:\n${repoCtx.text}`
        : repoCtx?.missing
        ? 'توجه: فایل‌های کلون ریپازیتوری روی سرور یافت نشدند؛ تحلیل را فقط بر اساس تست زنده URL و تصویر انجام بده.'
        : 'ریپازیتوری به این پروژه متصل نیست؛ تحلیل بر اساس تست زنده URL و تصویر انجام می‌شود.',
    ]
      .filter(Boolean)
      .join('\n\n==================\n\n');

    const raw = await runAIText({
      config,
      systemInstruction,
      messages: [
        {
          role: 'user',
          content: userPrompt,
          attachments: rawAttachments.length > 0 ? rawAttachments : undefined,
        },
      ],
      jsonMode: true,
    });

    const parsed = parseJsonFromAI<{
      score?: number;
      summary?: string;
      workingWell?: string[];
      manualChecklist?: string[];
      issues?: unknown[];
    }>(raw);

    const score = Math.min(5, Math.max(1, Math.round(Number(parsed?.score || 3))));

    return NextResponse.json({
      report: {
        url: probe.finalUrl,
        viewport,
        score,
        summary: String(parsed?.summary || 'تست زنده انجام شد.'),
        workingWell: Array.isArray(parsed?.workingWell) ? parsed.workingWell.map(String) : [],
        manualChecklist: Array.isArray(parsed?.manualChecklist)
          ? parsed.manualChecklist.map(String)
          : [],
        issues: Array.isArray(parsed?.issues) ? parsed.issues : [],
        probe,
        hasScreenshot: rawAttachments.length > 0,
        usedRepoContext: Boolean(repoCtx && !repoCtx.missing),
        analyzedAt: new Date().toISOString(),
      },
    });
  } catch (err) {
    return jsonError(400, err);
  }
}
