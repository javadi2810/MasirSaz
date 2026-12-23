import { NextRequest, NextResponse } from 'next/server';
import { buildRepoContext } from '@/lib/server/gitService';
import {
  formatBackendScanForAI,
  scanRepoBackendConnections,
} from '@/lib/server/backendScanner';
import { extractAIConfigFromRequest, parseJsonFromAI, runAIText } from '@/lib/server/aiService';
import { headersToRecord, jsonError } from '@/lib/server/http';
import { formatFullIdeasContext, formatFullRoadmapContext } from '@/lib/server/projectContext';
import type {
  BackendAnalysis,
  BackendConnectionStatus,
  BackendGuideStep,
  BackendSectionMapping,
  PriorityLevel,
} from '@/types';

export const runtime = 'nodejs';

const VALID_STATUS = new Set<BackendConnectionStatus>(['connected', 'partial', 'disconnected']);
const VALID_OVERALL = new Set(['full_backend', 'hybrid', 'mostly_frontend']);
const VALID_PRIORITY = new Set<PriorityLevel>(['critical', 'high', 'medium', 'low']);

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));

  try {
    const config = extractAIConfigFromRequest(headersToRecord(req.headers), body?.aiConfig);
    const projectName = String(body?.projectName || 'پروژه').slice(0, 120);
    const repoId = typeof body?.repoId === 'string' ? body.repoId.trim() : '';
    const ideas = String(body?.ideas || '').slice(0, 8000);
    const ideaItems = Array.isArray(body?.ideaItems) ? body.ideaItems.slice(0, 60) : [];
    const roadmap = body?.roadmap || null;

    if (!repoId) {
      return NextResponse.json(
        {
          error:
            'برای بررسی دقیق بخش‌های بک‌اند و اتصال صفحات سایت، ابتدا ریپازیتوری را از تب «ریپازیتوری» کلون کنید.',
        },
        { status: 400 }
      );
    }

    const [scan, repoCtx] = await Promise.all([
      scanRepoBackendConnections(repoId),
      buildRepoContext(repoId, {
        queryText: 'api route server backend database auth middleware storage gitService',
        deep: true,
        provider: config.provider,
        autoSync: false,
      }),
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

    const scanReport = formatBackendScanForAI(scan);
    const fullIdeas = formatFullIdeasContext(ideaItems).slice(0, 6000);
    const fullRoadmap = formatFullRoadmapContext(roadmap).slice(0, 8000);

    const systemInstruction = `تو یک معمار ارشد فول‌استک (Senior Full-Stack Architect) و مدرس دقیق فارسی‌زبان هستی.
وظیفه تو این است که پروژه «${projectName}» را **فقط بر اساس کد واقعی و گزارش اسکن واقعی ریپازیتوری** تحلیل کنی و با شفافیت کامل به کاربر بگویی:
1. دقیقاً چه بخش‌های بک‌اندی الان در پروژه وجود دارد (API routeها، سرویس‌ها، دیتابیس، احراز هویت، میان‌افزار و ذخیره‌سازی).
2. تک‌تک قسمت‌ها/صفحات/قابلیت‌های سایت (فرانت‌اند) الان به بک‌اند متصل‌اند یا نه:
   - \`connected\`: کامل به بک‌اند واقعی متصل است (دقیقاً بگو به کدام فایل بک‌اند و کدام endpoint وصل است)
   - \`partial\`: اتصال ناقص دارد (مثلاً بخشی با API است و بخشی با localStorage یا fallback/mock، یا نیاز به دیتابیس/اعتبارسنجی/auth دارد)
   - \`disconnected\`: اصلاً به بک‌اند واقعی وصل نیست (فقط state محلی، localStorage، داده ثابت یا ماک دارد)
3. برای **هر قسمت سایت** (هم بخش‌های متصل و هم بخش‌های ناقص/متصل‌نشده):
   - دقیقاً توضیح بده چطور به بک‌اند وصل است یا چرا هنوز وصل نیست.
   - یک **راهنمای مرحله‌به‌مرحله واقعی و کاربردی** (\`steps\`) بده که از طراحی داده/مدل شروع شود، به ساخت سرویس/API/اعتبارسنجی/امنیت برسد و در نهایت اتصال فرانت‌اند و تست آن را نشان دهد تا کاربر دقیقاً بفهمد «چجوری بک‌اندشو بزنه و وصلش کنه».
   - یک **پرامپت کامل و حرفه‌ای آماده کپی** (\`prompt\`) بنویس که شامل مسیر واقعی فایل‌ها، ساختار درخواست/پاسخ، خطاها، نکات امنیتی و تست باشد. (برای بخش‌های متصل، پرامپت کامل بازبینی/توسعه یا اتصالِ فعلی را بده؛ برای بخش‌های ناقص یا متصل‌نشده، پرامپت کامل ساخت بک‌اند و وصل‌کردن فرانت‌اند به آن را بده.)
   - یک \`commitMessage\` کوتاه انگلیسی استاندارد بده.

قوانین بسیار مهم:
- فقط به فایل‌ها، endpointها و فناوری‌هایی استناد کن که واقعاً در گزارش اسکن و کد وجود دارند. چیزی اختراع نکن؛ اگر فایل جدیدی لازم است بسازد، صریح بگو «فایل جدید پیشنهادی».
- خروجی باید **فقط یک JSON معتبر** (بدون هیچ متن بیرون از JSON) با ساختار زیر باشد:
{
  "overallStatus": "full_backend" | "hybrid" | "mostly_frontend",
  "overallStatusLabel": "تیتر کوتاه فارسی مثل: معماری ترکیبی (برخی بخش‌ها متصل، برخی محلی)",
  "summary": "جمع‌بندی صریح فارسی از وضعیت بک‌اند، میزان اتصال واقعی فرانت‌اند به سرور و مهم‌ترین شکاف‌ها (۳ تا ۵ جمله)",
  "recommendedNextSteps": [
    "اقدام اولویت‌دار ۱ به فارسی",
    "اقدام اولویت‌دار ۲ به فارسی"
  ],
  "sections": [
    {
      "id": "sec-1",
      "name": "نام واضح بخش سایت به فارسی",
      "status": "connected" | "partial" | "disconnected",
      "connectionSummary": "توضیح دقیق و صریح اتصال این بخش به بک‌اند (۲ تا ۳ جمله)",
      "frontendFiles": ["مسیر واقعی فایل فرانت‌اند"],
      "backendFiles": ["مسیر واقعی فایل بک‌اند (یا خالی اگر ندارد)"],
      "endpoints": ["GET /api/... یا POST /api/... (یا خالی اگر ندارد)"],
      "missingBackend": "کمبود بک‌اند یا پیشنهاد مقاوم‌سازی (۱ تا ۲ جمله)",
      "priority": "critical" | "high" | "medium" | "low",
      "steps": [
        {
          "title": "عنوان کوتاه گام",
          "detail": "توضیح واضح و قدم‌به‌قدم فارسی",
          "filePath": "مسیر فایل واقعی یا پیشنهادی"
        }
      ],
      "prompt": "پرامپت کامل، دقیق و آماده کپی شامل مسیر فایل‌ها، ساختار API، اعتبارسنجی، مدیریت خطا و چک‌لیست تست",
      "commitMessage": "feat(backend): short conventional commit message"
    }
  ]
}
- بین ۴ تا ۷ بخش مهم سایت را پوشش بده (هم متصل و هم ناقص/بی‌اتصال) و برای هر بخش ۳ تا ۴ گام شفاف بنویس تا پاسخ سریع و بدون قطع‌شدگی تولید شود.
- تمام متن‌ها (به‌جز مسیر فایل‌ها، نام متدهای HTTP و \`commitMessage\`) فارسی روان و دقیق باشند.`;

    const userPrompt = [
      `پروژه: ${projectName}`,
      ideas.trim() ? `یادداشت کاربر:\n${ideas.slice(0, 1500)}` : '',
      `ایده‌های ساختاریافته:\n${fullIdeas}`,
      `نقشه راه فعلی:\n${fullRoadmap}`,
      `گزارش اسکن واقعی بک‌اند و اتصالات:\n${scanReport}`,
      `کد و ساختار کامل ریپازیتوری:\n${repoCtx.text}`,
    ]
      .filter(Boolean)
      .join('\n\n==================\n\n');

    const raw = await runAIText({
      config,
      systemInstruction,
      messages: [{ role: 'user', content: userPrompt }],
      jsonMode: true,
      timeoutMs: 35_000,
    });

    const parsed = parseJsonFromAI<Record<string, unknown>>(raw);

    const overallRaw = String(parsed?.overallStatus || '').toLowerCase();
    const fallbackOverall: BackendAnalysis['overallStatus'] = !scan.hasApiRoutes && !scan.hasDatabase
      ? 'mostly_frontend'
      : scan.stats.disconnectedFrontendCount > scan.stats.connectedFrontendCount
      ? 'hybrid'
      : 'full_backend';
    const overallStatus = (
      VALID_OVERALL.has(overallRaw) ? overallRaw : fallbackOverall
    ) as BackendAnalysis['overallStatus'];

    const batchSeed = Date.now().toString(36);
    const sections: BackendSectionMapping[] = Array.isArray(parsed?.sections)
      ? parsed.sections
          .slice(0, 14)
          .map((item: unknown, idx: number): BackendSectionMapping | null => {
            if (!item || typeof item !== 'object') return null;
            const s = item as Record<string, unknown>;
            const name = String(s.name || '').trim();
            if (!name) return null;

            const statusRaw = String(s.status || 'disconnected').toLowerCase() as BackendConnectionStatus;
            const status: BackendConnectionStatus = VALID_STATUS.has(statusRaw)
              ? statusRaw
              : 'disconnected';

            const priRaw = String(s.priority || 'medium').toLowerCase() as PriorityLevel;
            const priority: PriorityLevel = VALID_PRIORITY.has(priRaw) ? priRaw : 'medium';

            const steps: BackendGuideStep[] = Array.isArray(s.steps)
              ? s.steps
                  .slice(0, 8)
                  .map((st: unknown): BackendGuideStep | null => {
                    if (!st || typeof st !== 'object') return null;
                    const row = st as Record<string, unknown>;
                    const title = String(row.title || '').trim();
                    const detail = String(row.detail || '').trim();
                    if (!title && !detail) return null;
                    const filePath = row.filePath ? String(row.filePath).trim() : undefined;
                    return { title: title || 'گام اجرایی', detail, filePath };
                  })
                  .filter((x): x is BackendGuideStep => x !== null)
              : [];

            return {
              id: String(s.id || `backend_sec_${batchSeed}_${idx + 1}`),
              name,
              status,
              connectionSummary: String(s.connectionSummary || '').trim(),
              frontendFiles: Array.isArray(s.frontendFiles)
                ? s.frontendFiles.map((f) => String(f || '').trim()).filter(Boolean).slice(0, 10)
                : [],
              backendFiles: Array.isArray(s.backendFiles)
                ? s.backendFiles.map((f) => String(f || '').trim()).filter(Boolean).slice(0, 10)
                : [],
              endpoints: Array.isArray(s.endpoints)
                ? s.endpoints.map((ep) => String(ep || '').trim()).filter(Boolean).slice(0, 12)
                : [],
              missingBackend: String(s.missingBackend || '').trim(),
              priority,
              steps,
              prompt: String(s.prompt || '').trim(),
              commitMessage: String(
                s.commitMessage || `feat(backend): connect ${name}`
              ).trim(),
              done: false,
            };
          })
          .filter((x): x is BackendSectionMapping => x !== null)
      : [];

    if (sections.length === 0 && !parsed?.summary) {
      throw new Error('پاسخ تحلیل بک‌اند کامل نبود. لطفاً دوباره امتحان کنید.');
    }

    const analysis: BackendAnalysis = {
      summary: String(parsed?.summary || '').trim(),
      overallStatus,
      overallStatusLabel: String(
        parsed?.overallStatusLabel ||
          (overallStatus === 'full_backend'
            ? 'متصل به بک‌اند واقعی'
            : overallStatus === 'hybrid'
            ? 'معماری ترکیبی (بخشی متصل، بخشی محلی)'
            : 'اکثراً فرانت‌اند / نیازمند ساخت بک‌اند')
      ).trim(),
      stack: scan.stack,
      detectedEndpoints: scan.endpoints,
      backendParts: scan.backendParts,
      sections,
      recommendedNextSteps: Array.isArray(parsed?.recommendedNextSteps)
        ? parsed.recommendedNextSteps
            .map((x) => String(x || '').trim())
            .filter(Boolean)
            .slice(0, 8)
        : [],
      analyzedAt: new Date().toISOString(),
      commitHash: repoCtx.headCommitHash,
      referencedFiles: repoCtx.referencedFiles,
    };

    return NextResponse.json({ analysis, scan });
  } catch (err) {
    return jsonError(400, err);
  }
}
