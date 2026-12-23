import { NextRequest, NextResponse } from 'next/server';
import { buildRepoContext } from '@/lib/server/gitService';
import { extractAIConfigFromRequest, parseJsonFromAI, runAIText } from '@/lib/server/aiService';
import { headersToRecord, jsonError } from '@/lib/server/http';
import {
  formatFullIdeasContext,
  formatFullReviewContext,
  formatFullRoadmapContext,
} from '@/lib/server/projectContext';

export const runtime = 'nodejs';

const VALID_PRIORITIES = new Set(['critical', 'high', 'medium', 'low']);
const VALID_FIT = new Set(['best', 'good', 'later']);
const VALID_EFFORT = new Set(['low', 'medium', 'high']);
const VALID_VERDICTS = new Set(['high', 'medium', 'low']);

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  try {
    const config = extractAIConfigFromRequest(headersToRecord(req.headers), body?.aiConfig);
    const projectName = String(body?.projectName || 'پروژه').slice(0, 120);
    const ideas = String(body?.ideas || '').slice(0, 12000);
    const ideaItems = Array.isArray(body?.ideaItems) ? body.ideaItems.slice(0, 80) : [];
    const roadmap = body?.roadmap || null;
    const review = body?.review || null;
    const repoId = typeof body?.repoId === 'string' ? body.repoId.trim() : '';

    // Read local cloned repo when connected; gracefully analyze ideas/roadmap/review otherwise
    const repoCtx = repoId
      ? await buildRepoContext(repoId, {
          queryText: [
            ideas,
            ideaItems.map((i: { title?: string }) => i.title || '').join(' '),
            'pricing billing payment subscription stripe zarinpal checkout auth landing seo',
          ].join(' '),
          deep: true,
          provider: config.provider,
          autoSync: false,
        })
      : {
          text: 'هنوز ریپازیتوری گیت‌هابی به این پروژه متصل نشده است. تحلیل را صادقانه بر اساس نام پروژه، توضیحات، لیست ایده‌ها، نقد و نقشه راه انجام بده و در blockers/actionPlan یادآوری کن که برای بررسی دقیق کد، ریپازیتوری متصل شود.',
          referencedFiles: [] as string[],
          headCommitHash: undefined as string | undefined,
          missing: false,
        };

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
    const fullReview = formatFullReviewContext(
      review && typeof review === 'object'
        ? {
            critique: (review as { critique?: unknown }).critique || null,
            issues: Array.isArray((review as { issues?: unknown }).issues)
              ? (review as { issues: unknown[] }).issues
              : [],
            audit: (review as { audit?: unknown }).audit || null,
          }
        : null
    );

    const systemInstruction = `تو یک استراتژیست ارشد محصول، بنیان‌گذار باتجربه SaaS و مشاور صادق کسب‌وکارهای آنلاین هستی.
وظیفه تو این است که پروژه «${projectName}» را **کاملاً از روی کد واقعی ریپازیتوری محلی** بررسی کنی و بی‌تعارف بگویی:
1. آیا این پروژه واقعاً پتانسیل پول‌سازی دارد یا نه؟ (تعارف و امید واهی ممنوع! صادقانه و منطقی تحلیل کن.)
2. دقیقاً چه کسانی حاضرند برای آن پول بدهند؟
3. بهترین مدل‌های درآمدزایی متناسب با همین پروژه و کد واقعی‌اش چیست؟ (هم بازار ایران و هم بین‌المللی را در صورت تناسب در نظر بگیر: اشتراک ماهانه، فریمیوم، پکیج اعتباری، فروش لایسنس/قالب، سرویس B2B، خدمات انجام‌شده، افیلیت یا اسپانسرینگ)
4. الان دقیقاً چه چیزهایی در کد یا محصول کم است که جلوی پول درآوردن را می‌گیرد؟
5. قدم‌به‌قدم چکار کند تا از حالت پروژه آزمایشی به یک سایت واقعی درآمدزا تبدیل شود؟
6. ایده‌های کاربردی و قابل پیاده‌سازی با **پرامپت دقیق آماده کپی** برای اضافه کردن قابلیت‌های پول‌ساز به همین کد!

خروجی باید **فقط یک JSON معتبر** (بدون هیچ متن اضافه بیرون از JSON) با این ساختار باشد:
{
  "isMonetizable": true,
  "verdict": "high" | "medium" | "low",
  "verdictLabel": "تیتر کوتاه و شفاف مثل: پتانسیل خوب برای درآمدزایی با تکمیل چند قابلیت کلیدی",
  "score": 3.5,
  "summary": "تحلیل جامع، صادقانه و صریح فارسی از ارزش واقعی محصول، شانس پول‌سازی، مزیت رقابتی و بزرگ‌ترین ریسک (۴ تا ۷ جمله)",
  "targetCustomers": [
    "دسته دقیق مشتریانی که حاضرند پول بدهند و دلیلش"
  ],
  "revenueModels": [
    {
      "title": "نام مدل درآمدی",
      "howItWorks": "توضیح دقیق نحوه اجرا روی همین سایت",
      "priceRange": "بازه قیمت پیشنهادی واقع‌بینانه",
      "fitLevel": "best" | "good" | "later",
      "effort": "low" | "medium" | "high"
    }
  ],
  "blockers": [
    "مانع واقعی و مشخص در کد یا محصول فعلی که باعث می‌شود کاربر الان پول ندهد"
  ],
  "ideaEvaluations": [
    {
      "ideaTitle": "عنوان ایده واقعی که کاربر ثبت کرده",
      "riskLevel": "high" | "medium" | "low",
      "verdict": "مثل: پرریسک | نیازمند اصلاح | قابل اجرا و سودآور",
      "reason": "توضیح صریح اینکه چرا این ایده الان پرریسک، کم‌بازده یا عالی است",
      "betterAlternative": "پیشنهاد عملی‌تر، کم‌ریسک‌تر یا سودآورتر به‌جای این ایده (یا روش هوشمندتر اجرای آن)"
    }
  ],
  "actionPlan": [
    {
      "step": "عنوان کوتاه و شفاف گام (نقشه راه رسیدن به سایت پول‌ساز)",
      "detail": "توضیح دقیق و عملی که چرا این گام مهم است و چطور پیاده‌سازی شود",
      "priority": "critical" | "high" | "medium" | "low",
      "timeframe": "مثل: هفته اول | هفته دوم | ماه اول",
      "targetFiles": ["مسیر واقعی فایل‌های مرتبط در ریپازیتوری یا فایل جدیدی که باید ساخته شود"],
      "prompt": "پرامپت حرفه‌ای، دقیق و کامل آماده کپی برای دستیار برنامه‌نویسی جهت پیاده‌سازی همین گام روی کد واقعی پروژه (با ذکر مسیر فایل‌ها، جزئیات UI/UX، منطق بک‌اند/فرانت‌اند و معیارهای پذیرش)",
      "commitMessage": "feat(monetization): short conventional git commit message in English"
    }
  ],
  "practicalIdeas": [
    {
      "title": "عنوان ایده پول‌ساز کاربردی",
      "description": "توضیح دقیق اینکه این قابلیت چطور باعث فروش/درآمد می‌شود",
      "expectedImpact": "اثر مورد انتظار روی تبدیل کاربر یا درآمد",
      "priority": "critical" | "high" | "medium" | "low",
      "prompt": "پرامپت حرفه‌ای و دقیق آماده کپی برای پیاده‌سازی همین ایده در کد واقعی پروژه"
    }
  ]
}

قوانین مهم:
- حتماً به نام فایل‌ها و قابلیت‌های واقعی که در کد ریپازیتوری دیدی استناد کن.
- تمام ایده‌های کاربر (چه در یادداشت کلی و چه در لیست ایده‌ها) را بی‌تعارف بررسی کن؛ اگر ایده‌ای پرریسک، پرهزینه، بدون تقاضا یا منحرف‌کننده از درآمدزایی است، صریح در \`ideaEvaluations\` هشدار بده و پیشنهاد بهتر بده. (اگر کاربر هنوز ایده‌ای ثبت نکرده، \`ideaEvaluations\` را آرایه خالی بگذار.)
- هیچ قابلیتی که در کد وجود ندارد را اختراع نکن؛ اگر چیزی نیست، آن را در blockers، actionPlan یا practicalIdeas بیاور.
- برای **تک‌تک گام‌های \`actionPlan\`** حتماً یک \`prompt\` کامل، دقیق و آماده کپی (با نام فایل‌های واقعی همین پروژه) و یک \`commitMessage\` انگلیسی استاندارد بنویس تا کاربر بعد از انجام هر گام، دقیقاً همان کامیت را بزند.
- تمام متن‌ها (به جز مسیر فایل‌ها و \`commitMessage\`) فارسی روان، حرفه‌ای و کاربردی باشد.
- خروجی را متمرکز و خلاصه نگه دار (حداکثر ۴ مدل درآمدی، ۵ مانع، ۶ گام در actionPlan و ۴ ایده در practicalIdeas) تا JSON سریع و بدون قطع‌شدگی تولید شود.`;

    const userPrompt = [
      `پروژه: ${projectName}`,
      `یادداشت و استراتژی کاربر:\n${ideas || 'ثبت نشده'}`,
      `لیست ایده‌های فعلی:\n${fullIdeas}`,
      `نقد و ایرادات فعلی:\n${fullReview}`,
      `نقشه راه فعلی:\n${fullRoadmap}`,
      repoId
        ? `کد واقعی ریپازیتوری محلی:\n${repoCtx.text}`
        : `وضعیت کد:\n${repoCtx.text}`,
    ].join('\n\n==================\n\n');

    const raw = await runAIText({
      config,
      systemInstruction,
      messages: [{ role: 'user', content: userPrompt }],
      jsonMode: true,
      timeoutMs: 45_000,
    });

    const parsed = parseJsonFromAI<Record<string, unknown>>(raw);

    const verdictRaw = String(parsed?.verdict || 'medium').toLowerCase();
    const verdict = (VALID_VERDICTS.has(verdictRaw) ? verdictRaw : 'medium') as
      | 'high'
      | 'medium'
      | 'low';

    const scoreNum = Number(parsed?.score);
    const score = Number.isFinite(scoreNum)
      ? Math.max(1, Math.min(5, Math.round(scoreNum * 2) / 2))
      : 3;

    const revenueModels = Array.isArray(parsed?.revenueModels)
      ? parsed.revenueModels.slice(0, 6).map((m: Record<string, unknown>) => {
          const fit = String(m?.fitLevel || 'good').toLowerCase();
          const eff = String(m?.effort || 'medium').toLowerCase();
          return {
            title: String(m?.title || '').trim(),
            howItWorks: String(m?.howItWorks || '').trim(),
            priceRange: String(m?.priceRange || 'توافقی').trim(),
            fitLevel: (VALID_FIT.has(fit) ? fit : 'good') as 'best' | 'good' | 'later',
            effort: (VALID_EFFORT.has(eff) ? eff : 'medium') as 'low' | 'medium' | 'high',
          };
        }).filter((m) => m.title)
      : [];

    const batchSeed = Date.now().toString(36);
    const actionPlan = Array.isArray(parsed?.actionPlan)
      ? parsed.actionPlan.slice(0, 10).map((a: Record<string, unknown>, idx: number) => {
          const pri = String(a?.priority || 'medium').toLowerCase();
          const stepTitle = String(a?.step || '').trim();
          const detailText = String(a?.detail || '').trim();
          const targetFiles = Array.isArray(a?.targetFiles)
            ? a.targetFiles.map((f) => String(f || '').trim()).filter(Boolean).slice(0, 10)
            : [];
          const rawPrompt = String(a?.prompt || '').trim();
          const fallbackPrompt = [
            `در پروژه «${projectName}» این گام از نقشه راه درآمدزایی را پیاده‌سازی کن:`,
            `هدف: ${stepTitle}`,
            detailText ? `جزئیات: ${detailText}` : '',
            targetFiles.length > 0 ? `فایل‌های مرتبط:\n${targetFiles.map((f) => `- ${f}`).join('\n')}` : '',
            'الزامات: معماری فعلی پروژه را حفظ کن، تغییر را کامل و تمیز پیاده‌سازی کن و بعد از انجام کار خطاهای TypeScript و build را بررسی کن.',
          ]
            .filter(Boolean)
            .join('\n');
          const rawCommit = String(a?.commitMessage || '').trim();
          return {
            id: `mstep_${batchSeed}_${idx}`,
            step: stepTitle,
            detail: detailText,
            priority: (VALID_PRIORITIES.has(pri) ? pri : 'medium') as
              | 'critical'
              | 'high'
              | 'medium'
              | 'low',
            timeframe: String(a?.timeframe || '').trim(),
            targetFiles,
            prompt: rawPrompt || fallbackPrompt,
            commitMessage: rawCommit || `feat(monetization): complete step ${idx + 1}`,
            done: false,
          };
        }).filter((a) => a.step)
      : [];

    const practicalIdeas = Array.isArray(parsed?.practicalIdeas)
      ? parsed.practicalIdeas.slice(0, 8).map((item: Record<string, unknown>) => {
          const pri = String(item?.priority || 'medium').toLowerCase();
          return {
            title: String(item?.title || '').trim(),
            description: String(item?.description || '').trim(),
            expectedImpact: String(item?.expectedImpact || '').trim(),
            priority: (VALID_PRIORITIES.has(pri) ? pri : 'medium') as
              | 'critical'
              | 'high'
              | 'medium'
              | 'low',
            prompt: item?.prompt ? String(item.prompt).trim() : undefined,
          };
        }).filter((i) => i.title)
      : [];

    const ideaEvaluations = Array.isArray(parsed?.ideaEvaluations)
      ? parsed.ideaEvaluations
          .slice(0, 12)
          .map((ev: Record<string, unknown>) => {
            const rl = String(ev?.riskLevel || 'medium').toLowerCase();
            return {
              ideaTitle: String(ev?.ideaTitle || '').trim(),
              riskLevel: (VALID_VERDICTS.has(rl) ? rl : 'medium') as 'high' | 'medium' | 'low',
              verdict: String(ev?.verdict || '').trim(),
              reason: String(ev?.reason || '').trim(),
              betterAlternative: String(ev?.betterAlternative || '').trim(),
            };
          })
          .filter((ev) => ev.ideaTitle && (ev.reason || ev.betterAlternative))
      : [];

    const analysis = {
      isMonetizable: Boolean(parsed?.isMonetizable ?? verdict !== 'low'),
      verdict,
      verdictLabel: String(
        parsed?.verdictLabel ||
          (verdict === 'high'
            ? 'پتانسیل بالای درآمدزایی'
            : verdict === 'medium'
            ? 'قابل تبدیل به درآمد با تکمیل محصول'
            : 'در وضعیت فعلی نیاز به بازنگری مدل ارزش دارد')
      ).trim(),
      score,
      summary: String(parsed?.summary || '').trim(),
      targetCustomers: Array.isArray(parsed?.targetCustomers)
        ? parsed.targetCustomers.map((c) => String(c || '').trim()).filter(Boolean).slice(0, 8)
        : [],
      revenueModels,
      blockers: Array.isArray(parsed?.blockers)
        ? parsed.blockers.map((b) => String(b || '').trim()).filter(Boolean).slice(0, 8)
        : [],
      ideaEvaluations,
      actionPlan,
      practicalIdeas,
      analyzedAt: new Date().toISOString(),
      commitHash: repoCtx.headCommitHash,
      referencedFiles: repoCtx.referencedFiles,
    };

    if (!analysis.summary) {
      throw new Error('پاسخ تحلیل درآمدزایی کامل نبود. لطفاً دوباره امتحان کنید.');
    }

    return NextResponse.json({ analysis });
  } catch (err) {
    return jsonError(400, err);
  }
}
