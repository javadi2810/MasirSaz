import { NextRequest, NextResponse } from 'next/server';
import { buildRepoContext } from '@/lib/server/gitService';
import { extractAIConfigFromRequest, parseJsonFromAI, runAIText } from '@/lib/server/aiService';
import { headersToRecord, jsonError } from '@/lib/server/http';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  try {

    const config = extractAIConfigFromRequest(headersToRecord(req.headers), body?.aiConfig);
    const projectName = String(body?.projectName || 'پروژه').slice(0, 120);
    const ideas = String(body?.ideas || '').slice(0, 12000);
    const ideaItems = Array.isArray(body?.ideaItems) ? body.ideaItems.slice(0, 60) : [];
    const repoId = typeof body?.repoId === 'string' ? body.repoId : undefined;
    const mode = body?.mode === 'update' ? 'update' : 'create';
    const currentRoadmap = body?.currentRoadmap || null;

    if (!ideas.trim() && ideaItems.length === 0 && !repoId) {
      return NextResponse.json({ error: 'لطفاً حداقل ایده‌های پروژه یا یک ریپازیتوری کلون‌شده وارد کنید.' }, { status: 400 });
    }

    const normalizedIdeas: Array<{
      id: string;
      number: number;
      title: string;
      description: string;
      priority: string;
      status: string;
    }> = ideaItems.map((item: { id?: string; number?: number; title?: string; description?: string; priority?: string; status?: string }, idx: number) => ({
      id: String(item.id || ''),
      number:
        typeof item.number === 'number' && Number.isInteger(item.number) && item.number > 0
          ? item.number
          : idx + 1,
      title: String(item.title || ''),
      description: String(item.description || ''),
      priority: String(item.priority || 'medium'),
      status: String(item.status || 'idea'),
    }));

    const combinedIdeasText = [
      ideas.trim() ? `یادداشت و استراتژی کلی:\n${ideas.trim()}` : '',
      normalizedIdeas.length > 0
        ? `لیست ایده‌های ساختاریافته (شماره‌گذاری‌شده):\n${normalizedIdeas
            .map(
              (item) =>
                `- ایده #${item.number} [id: ${item.id}] [${item.status === 'done' ? 'انجام‌شده' : item.status === 'planned' ? 'در نقشه راه' : 'ایده'}] (${item.priority}) ${item.title}: ${item.description}`
            )
            .join('\n')}`
        : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    const repoCtx = await buildRepoContext(repoId, {
      queryText: combinedIdeasText,
      deep: true,
      provider: config.provider,
      autoSync: false,
    });

    const systemInstruction = `تو یک معمار نرم‌افزار ارشد و مشاور محصول هستی.
وظیفه تو ساخت یا به‌روزرسانی یک نقشه راه **بسیار عمیق، حرفه‌ای، دقیق و کاملاً اجرایی** به زبان فارسی برای پروژه «${projectName}» بر اساس کد واقعی ریپازیتوری و همه ایده‌های کاربر است.
اصلاً سطحی و خلاصه ننویس! هر مرحله باید دقیقاً طوری توضیح داده شود که یک برنامه‌نویس بداند چرا لازم است، کدام فایل‌ها تغییر می‌کنند، چه معیاری برای تمام شدن دارد، و با کپی کردن پرامپتش مستقیم بتواند آن را به هوش مصنوعی کدنویس بدهد.

قوانین خروجی:
1. خروجی باید فقط یک JSON معتبر باشد (بدون توضیح اضافه بیرون از JSON).
2. ساختار JSON دقیقاً این باشد:
{
  "summary": "تحلیل جامع و شفاف فارسی از وضعیت واقعی پروژه، نقاط قوت/ضعف فعلی و مسیر رسیدن به هدف (۴ تا ۶ جمله)",
  "visionNotes": "جمع‌بندی استراتژی محصول، اولویت‌بندی فازها و نکات کلیدی که نباید فراموش شوند",
  "phases": [
    {
      "id": "phase-1",
      "title": "فاز ۱: نام کوتاه و دقیق فاز",
      "description": "هدف دقیق این فاز و دلیل ترتیبش در نقشه راه (۲ جمله)",
      "stages": [
        {
          "id": "stage-1-1",
          "title": "عنوان دقیق و عملیاتی این مرحله",
          "description": "توضیح کامل فارسی (۳ تا ۵ جمله): وضعیت فعلی در کد چیست، چرا این کار ضروری است و بعد از انجام دقیقاً چه تغییری رخ می‌دهد.",
          "priority": "critical",
          "relatedIdeaNumbers": [1, 3],
          "relatedIdeaIds": ["idea_id_1", "idea_id_3"],
          "acceptanceCriteria": [
            "شرط قابل بررسی اول که نشان می‌دهد این مرحله واقعاً انجام شده است",
            "شرط قابل بررسی دوم (مثلاً تست یا رفتار واقعی در مرورگر/API)"
          ],
          "targetFiles": ["مسیر واقعی فایل از ریپازیتوری اگر موجود است"],
          "prompt": "یک پرامپت بسیار حرفه‌ای، کامل و ساختاریافته آماده کپی برای هوش مصنوعی کدنویس شامل:\\n1) هدف دقیق\\n2) فایل‌های واقعی که باید بررسی/ویرایش شوند\\n3) تغییرات دقیق فنی قدم‌به‌قدم\\n4) نکات امنیتی و جلوگیری از خطا\\n5) نحوه تست و بررسی نهایی قبل از کامیت",
          "commitMessage": "پیام کامیت کوتاه استاندارد مثل feat: add auth guard",
          "done": false
        }
      ]
    }
  ]
}
3. مقدار \`priority\` فقط یکی از \`critical\`, \`high\`, \`medium\`, \`low\` باشد.
4. برای **هر مرحله‌ای** که یکی یا چند مورد از ایده‌های شماره‌گذاری‌شده کاربر را پیاده‌سازی می‌کند، حتماً شماره و شناسه واقعی آن‌ها را در \`relatedIdeaNumbers\` و \`relatedIdeaIds\` بگذار و در متن \`description\` هم اشاره کن که این مرحله مربوط به کدام ایده (مثلاً «ایده #۲») است. برای مراحل زیرساختی که به هیچ ایده خاصی مرتبط نیستند آرایه خالی \`[]\` بگذار.
5. مطمئن شو هر ایده شماره‌گذاری‌شده حداقل در یک مرحله از نقشه راه پوشش داده شده باشد و هیچ ایده‌ای جا نیفتد.
6. در حالت update (به‌روزرسانی)، حتماً مراحل قبلی که \`done: true\` هستند را با همان \`id\` و \`done: true\` حفظ کن و اگر ایده جدیدی اضافه شده مراحل جدید و دقیق برایش بساز.
7. اگر ریپازیتوری کلون شده، مسیرهای \`targetFiles\` را فقط از فایل‌های واقعی درخت ریپازیتوری انتخاب کن و اگر مرحله‌ای به نظر می‌رسد قبلاً در کد پیاده‌سازی شده آن را واقعی بررسی کن.
8. برای هر مرحله حتماً \`commitMessage\` کوتاه، واضح و استاندارد انگلیسی (Conventional Commits) بنویس.
9. بین ۳ تا ۶ فاز بساز و هر فاز ۲ تا ۴ مرحله باکیفیت و واقعی داشته باشد.`;

    const userPrompt = [
      `حالت درخواست: ${mode === 'update' ? 'به‌روزرسانی نقشه راه فعلی با حفظ مراحل انجام‌شده' : 'ساخت نقشه راه کامل و حرفه‌ای از صفر'}`,
      `ایده‌ها و اهداف کاربر:\n${combinedIdeasText || '(هنوز ایده‌ای نوشته نشده؛ بر اساس خود ریپازیتوری یک نقشه راه حرفه‌ای بساز)'}`,
      currentRoadmap && mode === 'update'
        ? `نقشه راه فعلی (مراحل done: true حفظ شوند):\n${JSON.stringify(currentRoadmap).slice(0, 14000)}`
        : '',
      `اطلاعات واقعی ریپازیتوری:\n${repoCtx.text}`,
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
      summary?: string;
      visionNotes?: string;
      phases?: Array<{
        id?: string;
        title?: string;
        description?: string;
        stages?: Array<Record<string, unknown>>;
      }>;
    }>(raw);

    if (!parsed || !Array.isArray(parsed.phases) || parsed.phases.length === 0) {
      throw new Error('نقشه راه تولیدشده کامل نبود. لطفاً دوباره امتحان کنید.');
    }

    const ideaById = new Map(normalizedIdeas.filter((i) => i.id).map((i) => [i.id, i]));
    const ideaByNum = new Map(normalizedIdeas.map((i) => [i.number, i]));

    const normalizeStageLinks = (stage: Record<string, unknown>) => {
      const rawIds = Array.isArray(stage.relatedIdeaIds) ? stage.relatedIdeaIds : [];
      const rawNums = Array.isArray(stage.relatedIdeaNumbers) ? stage.relatedIdeaNumbers : [];
      const linkedNums = new Set<number>();
      const linkedIds = new Set<string>();
      for (const id of rawIds) {
        const key = String(id || '').trim();
        const found = ideaById.get(key);
        if (found) {
          linkedIds.add(found.id);
          linkedNums.add(found.number);
        }
      }
      for (const n of rawNums) {
        const num = Number(n);
        if (!Number.isInteger(num) || num <= 0) continue;
        const found = ideaByNum.get(num);
        if (found) {
          linkedNums.add(found.number);
          if (found.id) linkedIds.add(found.id);
        }
      }
      return {
        relatedIdeaIds: Array.from(linkedIds),
        relatedIdeaNumbers: Array.from(linkedNums).sort((a, b) => a - b),
      };
    };

    const allowedPriorities = new Set(['critical', 'high', 'medium', 'low']);
    const previouslyDoneIds = new Set<string>();
    if (
      mode === 'update' &&
      currentRoadmap &&
      typeof currentRoadmap === 'object' &&
      Array.isArray((currentRoadmap as { phases?: unknown }).phases)
    ) {
      for (const p of (currentRoadmap as { phases: Array<{ stages?: unknown }> }).phases) {
        if (!p || !Array.isArray(p.stages)) continue;
        for (const s of p.stages) {
          if (
            s &&
            typeof s === 'object' &&
            (s as { done?: unknown }).done === true &&
            typeof (s as { id?: unknown }).id === 'string'
          ) {
            previouslyDoneIds.add(String((s as { id: string }).id).trim());
          }
        }
      }
    }

    const usedPhaseIds = new Set<string>();
    const usedStageIds = new Set<string>();

    const makeUniqueId = (rawId: unknown, fallback: string, used: Set<string>) => {
      const base =
        typeof rawId === 'string' && rawId.trim()
          ? rawId.trim().slice(0, 80)
          : fallback;
      let candidate = base;
      let suffix = 2;
      while (used.has(candidate)) {
        candidate = `${base}-${suffix}`;
        suffix += 1;
      }
      used.add(candidate);
      return candidate;
    };

    const sanitizeStringArray = (val: unknown, limit = 12): string[] => {
      if (!Array.isArray(val)) return [];
      return val
        .map((item) => String(item ?? '').trim())
        .filter(Boolean)
        .slice(0, limit);
    };

    const sanitizedRoadmap = {
      summary: typeof parsed.summary === 'string' ? parsed.summary.trim() : '',
      visionNotes: typeof parsed.visionNotes === 'string' ? parsed.visionNotes.trim() : '',
      updatedAt: new Date().toISOString(),
      phases: parsed.phases.map((phase, phaseIdx) => {
        const phaseId = makeUniqueId(phase?.id, `phase-${phaseIdx + 1}`, usedPhaseIds);
        const rawStages = Array.isArray(phase?.stages) ? phase.stages : [];
        return {
          id: phaseId,
          title:
            typeof phase?.title === 'string' && phase.title.trim()
              ? phase.title.trim()
              : `فاز ${phaseIdx + 1}`,
          description: typeof phase?.description === 'string' ? phase.description.trim() : '',
          stages: rawStages.map((st, stageIdx) => {
            const stageId = makeUniqueId(
              st?.id,
              `stage-${phaseIdx + 1}-${stageIdx + 1}`,
              usedStageIds
            );
            const rawPriority = String(st?.priority || 'medium').toLowerCase();
            const priority = allowedPriorities.has(rawPriority) ? rawPriority : 'medium';
            const rawTitle = typeof st?.title === 'string' ? st.title.trim() : '';
            return {
              id: stageId,
              title: rawTitle || `مرحله ${stageIdx + 1}`,
              description: typeof st?.description === 'string' ? st.description.trim() : '',
              priority,
              acceptanceCriteria: sanitizeStringArray(st?.acceptanceCriteria, 10),
              targetFiles: sanitizeStringArray(st?.targetFiles, 20),
              prompt: typeof st?.prompt === 'string' ? st.prompt.trim() : '',
              commitMessage:
                typeof st?.commitMessage === 'string' && st.commitMessage.trim()
                  ? st.commitMessage.trim().slice(0, 160)
                  : `feat: implement ${stageId}`,
              done: Boolean(st?.done === true || previouslyDoneIds.has(stageId)),
              ...normalizeStageLinks(st || {}),
            };
          }),
        };
      }),
    };

    return NextResponse.json({
      roadmap: sanitizedRoadmap,
      referencedFiles: repoCtx.referencedFiles,
    });
  } catch (err) {
    return jsonError(400, err);
  }
}
