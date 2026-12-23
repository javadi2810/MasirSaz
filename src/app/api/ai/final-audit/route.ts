import { NextRequest, NextResponse } from 'next/server';
import { buildRepoContext } from '@/lib/server/gitService';
import { auditRepoCode, formatCodeAuditForAI } from '@/lib/server/codeAuditor';
import { extractAIConfigFromRequest, parseJsonFromAI, runAIText } from '@/lib/server/aiService';
import { headersToRecord, jsonError } from '@/lib/server/http';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  try {

    const config = extractAIConfigFromRequest(headersToRecord(req.headers), body?.aiConfig);
    const projectName = String(body?.projectName || 'پروژه').slice(0, 120);
    const ideas = String(body?.ideas || '').slice(0, 8000);
    const ideaItems = Array.isArray(body?.ideaItems) ? body.ideaItems.slice(0, 60) : [];
    const roadmap = body?.roadmap || null;
    const issues = Array.isArray(body?.issues) ? body.issues.slice(0, 60) : [];
    const repoId = typeof body?.repoId === 'string' ? body.repoId.trim() : undefined;

    if (!repoId) {
      return NextResponse.json({
        error: 'برای بررسی نهایی کامل بودن پروژه، ابتدا ریپازیتوری گیت‌هاب را کلون کنید.',
      }, { status: 400 });
    }

    const [repoCtx, codeAudit] = await Promise.all([
      buildRepoContext(repoId, {
        queryText: ideas + ' ' + ideaItems.map((i: { title?: string }) => i.title || '').join(' '),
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
            'فایل‌های این ریپازیتوری روی سرور یافت نشد. لطفاً از تب «ریپازیتوری» دوباره کلون یا Pull کنید.',
          repoMissing: true,
        },
        { status: 404 }
      );
    }

    const codeAuditReport = formatCodeAuditForAI(codeAudit);

    const compactRoadmap = roadmap?.phases
      ? JSON.stringify(
          roadmap.phases.map(
            (p: { title?: string; stages?: Array<{ title?: string; done?: boolean }> }) => ({
              title: p.title,
              stages: (p.stages || []).map((s) => `${s.done ? '[x]' : '[ ]'} ${s.title}`),
            })
          )
        )
      : 'هنوز نقشه راهی ساخته نشده است.';

    const compactIdeas = ideaItems.length
      ? ideaItems
          .map(
            (i: { number?: number; title?: string; description?: string; status?: string; priority?: string }, idx: number) =>
              `- ایده #${typeof i.number === 'number' && i.number > 0 ? i.number : idx + 1} [${i.status === 'done' ? 'انجام‌شده' : i.status === 'planned' ? 'برنامه‌ریزی‌شده' : 'باز'}] (${i.priority || 'medium'}) ${i.title || ''}: ${i.description || ''}`
          )
          .join('\n')
      : 'ایده ساختاریافته‌ای ثبت نشده است.';

    const compactIssues = issues.length
      ? issues
          .map(
            (i: { title?: string; status?: string; severity?: string }) =>
              `- [${i.status === 'resolved' ? 'حله' : 'باز'}] (${i.severity || 'medium'}) ${i.title || ''}`
          )
          .join('\n')
      : 'ایراد ثبت‌شده‌ای وجود ندارد.';

    const systemInstruction = `تو یک مدیر محصول ارشد، معمار نرم‌افزار، متخصص سئو/امنیت و مشاور کسب‌وکار و درآمدزایی هستی.
کاربر می‌خواهد بداند آیا پروژه «${projectName}» واقعاً **تکمیل و آماده لانچ واقعی** است یا نه — حتی اگر همه تیک‌های نقشه راه، ایده‌ها و ایرادات خورده شده باشند!

وظیفه تو یک **ممیزی نهایی صادقانه، سخت‌گیر و کامل از همه زاویه‌ها** بر اساس کد واقعی ریپازیتوری، گزارش اسکن استاتیک قطعی و همه ایده‌های کاربر است:
1. واقعاً بررسی کن آیا تمام ایده‌ها در کد پیاده‌سازی شده‌اند یا هنوز کمبودی هست؟
2. از هر زاویه به سایت نمره ستاره‌ای بده (۱ تا ۵):
   - \`functionality\`: کارکرد و تکمیل ایده‌ها
   - \`ux\`: رابط کاربری، تجربه موبایل و حس حرفه‌ای
   - \`security\`: امنیت و پایداری فنی
   - \`performance_seo\`: سرعت، عملکرد و سئو
   - \`monetization\`: آمادگی درآمدزایی و مدل کسب‌وکار
   - \`code_quality\`: کیفیت کد و قابلیت نگهداری
3. امتیاز کلی \`overallScore\` از ۱.۰ تا ۵.۰ (می‌تواند اعشاری مثل 3.8 باشد).
4. صادقانه همه **چیزهایی که کم دارد** (\`missingItems\`) را لیست کن (حتی چیزهایی مثل قوانین حریم خصوصی، درگاه/قیمت‌گذاری، تحلیل کاربر، بکاپ، تست، سئو، دسترسی‌پذیری، ایرادات موبایل، ایزوله‌سازی چندپروژه یا پوشش کامل AI).
5. همه **ضعف‌های پروژه** (\`weaknesses\`) را از هر لحاظ (فنی، محصولی، UX، رشد، درآمدزایی، امنیت، یافته‌های اسکن استاتیک) با تأثیر و راه‌حل دقیق لیست کن.
6. تحلیل واقعی **درآمدزایی** (\`monetizationNotes\`) بنویس: چطور این پروژه می‌تواند پول دربیاورد، الان چه موانعی جلوی درآمدش را می‌گیرد و بهترین قدم بعدی برای درآمدزایی چیست.
7. **ایده‌های جدید و کاربردی** (\`suggestedIdeas\`) پیشنهاد بده که اگر اضافه شوند سایت خیلی بهتر، کامل‌تر و پردرآمدتر می‌شود.

قوانین مهم:
- فقط به شواهد واقعی ریپازیتوری استناد کن؛ تعارف نکن و اگر چیزی واقعاً کامل نیست صریح بگو.
- خروجی باید فقط یک JSON معتبر باشد (بدون متن اضافه بیرون از JSON):
{
  "isComplete": false,
  "verdict": "ready | almost_ready | incomplete",
  "verdictLabel": "آماده انتشار واقعی | تقریباً آماده (چند نکته باقی مانده) | هنوز تکمیل نیست",
  "overallScore": 3.8,
  "summary": "جمع‌بندی صریح و کامل فارسی (۴ تا ۶ جمله) درباره اینکه پروژه واقعاً در چه سطحی است",
  "scores": [
    { "id": "functionality", "label": "کارکرد و تکمیل ایده‌ها", "score": 4, "reason": "دلیل کوتاه و واقعی ۱ تا ۲ جمله" },
    { "id": "ux", "label": "رابط کاربری و تجربه کاربری", "score": 4, "reason": "دلیل کوتاه و واقعی" },
    { "id": "security", "label": "امنیت و پایداری فنی", "score": 3, "reason": "دلیل کوتاه و واقعی" },
    { "id": "performance_seo", "label": "عملکرد، سرعت و سئو", "score": 3, "reason": "دلیل کوتاه و واقعی" },
    { "id": "monetization", "label": "آمادگی درآمدزایی و کسب‌وکار", "score": 2, "reason": "دلیل کوتاه و واقعی" },
    { "id": "code_quality", "label": "کیفیت کد و نگهداری", "score": 4, "reason": "دلیل کوتاه و واقعی" }
  ],
  "monetizationNotes": "تحلیل جامع و عملی درآمدزایی، موانع فروش/تبدیل کاربر و پیشنهاد مدل درآمدی مناسب (۳ تا ۵ جمله)",
  "missingItems": [
    { "title": "نام مورد جاافتاده", "category": "محصول | سئو | امنیت | درآمدزایی | UX | فنی", "whyNeeded": "چرا بودنش ضروری است", "priority": "critical | high | medium | low" }
  ],
  "weaknesses": [
    { "area": "حوزه ضعف", "problem": "توضیح دقیق ضعف", "impact": "چه ضربه‌ای به کاربر/کسب‌وکار می‌زند", "fix": "راه‌حل عملی و کوتاه" }
  ],
  "suggestedIdeas": [
    { "title": "عنوان ایده جدید", "description": "توضیح دقیق و اجرایی ایده", "impact": "اثر روی رشد، کیفیت یا درآمد", "priority": "critical | high | medium | low" }
  ]
}`;

    const userPrompt = [
      `استراتژی و هدف کلی کاربر:\n${ideas || 'ثبت نشده'}`,
      `ایده‌های ثبت‌شده:\n${compactIdeas}`,
      `وضعیت نقشه راه:\n${compactRoadmap}`,
      `وضعیت ایرادات:\n${compactIssues}`,
      codeAuditReport,
      `کد و ساختار واقعی ریپازیتوری:\n${repoCtx.text}`,
    ].join('\n\n==================\n\n');

    const raw = await runAIText({
      config,
      systemInstruction,
      messages: [{ role: 'user', content: userPrompt }],
      jsonMode: true,
    });

    const parsed = parseJsonFromAI<{
      isComplete?: boolean;
      verdict?: string;
      verdictLabel?: string;
      overallScore?: number;
      summary?: string;
      scores?: Array<{ id?: string; label?: string; score?: number; reason?: string }>;
      monetizationNotes?: string;
      missingItems?: Array<{ title?: string; category?: string; whyNeeded?: string; priority?: string }>;
      weaknesses?: Array<{ area?: string; problem?: string; impact?: string; fix?: string }>;
      suggestedIdeas?: Array<{ title?: string; description?: string; impact?: string; priority?: string }>;
    }>(raw);

    const clamp = (n: unknown, min: number, max: number) => {
      const val = Number(n);
      if (!Number.isFinite(val)) return 3;
      return Math.min(max, Math.max(min, Math.round(val * 10) / 10));
    };
    const normPriority = (p: unknown): 'critical' | 'high' | 'medium' | 'low' =>
      p === 'critical' || p === 'high' || p === 'medium' || p === 'low' ? p : 'medium';

    const verdict =
      parsed.verdict === 'ready' ||
      parsed.verdict === 'almost_ready' ||
      parsed.verdict === 'incomplete'
        ? parsed.verdict
        : parsed.isComplete
        ? 'ready'
        : 'almost_ready';

    return NextResponse.json({
      audit: {
        isComplete: Boolean(parsed.isComplete || verdict === 'ready'),
        verdict,
        verdictLabel:
          parsed.verdictLabel ||
          (verdict === 'ready'
            ? 'آماده انتشار واقعی'
            : verdict === 'almost_ready'
            ? 'تقریباً آماده (چند نکته باقی مانده)'
            : 'هنوز تکمیل نیست'),
        overallScore: clamp(parsed.overallScore, 1, 5),
        summary: String(parsed.summary || ''),
        scores: Array.isArray(parsed.scores)
          ? parsed.scores.map((s, idx) => ({
              id: String(s.id || `dim-${idx}`),
              label: String(s.label || 'معیار'),
              score: Math.round(clamp(s.score, 1, 5)),
              reason: String(s.reason || ''),
            }))
          : [],
        monetizationNotes: String(parsed.monetizationNotes || ''),
        missingItems: Array.isArray(parsed.missingItems)
          ? parsed.missingItems.map((m) => ({
              title: String(m.title || ''),
              category: String(m.category || 'محصول'),
              whyNeeded: String(m.whyNeeded || ''),
              priority: normPriority(m.priority),
            }))
          : [],
        weaknesses: Array.isArray(parsed.weaknesses)
          ? parsed.weaknesses.map((w) => ({
              area: String(w.area || 'عمومی'),
              problem: String(w.problem || ''),
              impact: String(w.impact || ''),
              fix: String(w.fix || ''),
            }))
          : [],
        suggestedIdeas: Array.isArray(parsed.suggestedIdeas)
          ? parsed.suggestedIdeas.map((si) => ({
              title: String(si.title || ''),
              description: String(si.description || ''),
              impact: String(si.impact || ''),
              priority: normPriority(si.priority),
            }))
          : [],
        auditedAt: new Date().toISOString(),
        commitHash: repoCtx.headCommitHash,
        repoId,
        referencedFiles: repoCtx.referencedFiles,
      },
    });
  } catch (err) {
    return jsonError(400, err);
  }
}
