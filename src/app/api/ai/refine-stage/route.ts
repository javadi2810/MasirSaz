import { NextRequest, NextResponse } from 'next/server';
import { buildRepoContext } from '@/lib/server/gitService';
import { extractAIConfigFromRequest, parseJsonFromAI, runAIText, type ChatMessageInput } from '@/lib/server/aiService';
import { headersToRecord, jsonError } from '@/lib/server/http';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  try {

    const config = extractAIConfigFromRequest(headersToRecord(req.headers), body?.aiConfig);
    const repoId = typeof body?.repoId === 'string' ? body.repoId : undefined;
    const ideas = String(body?.ideas || '').slice(0, 6000);
    const ideaItems = Array.isArray(body?.ideaItems) ? body.ideaItems.slice(0, 60) : [];
    const stage = body?.stage;
    const phaseTitle = String(body?.phaseTitle || '').slice(0, 200);
    const history = Array.isArray(body?.history)
      ? (body.history as ChatMessageInput[]).slice(-10)
      : [];

    if (!stage || history.length === 0) {
      return NextResponse.json({ error: 'اطلاعات مرحله یا پیام کاربر ارسال نشده است.' }, { status: 400 });
    }

    const latestMessage = history[history.length - 1]?.content || '';
    const repoCtx = await buildRepoContext(repoId, {
      queryText: `${stage.title || ''} ${stage.description || ''} ${latestMessage}`,
      targetFiles: Array.isArray(stage.targetFiles) ? stage.targetFiles : [],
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

    const normalizedIdeas: Array<{
      id: string;
      number: number;
      title: string;
      description: string;
    }> = ideaItems.map((item: { id?: string; number?: number; title?: string; description?: string }, idx: number) => ({
      id: String(item.id || ''),
      number:
        typeof item.number === 'number' && Number.isInteger(item.number) && item.number > 0
          ? item.number
          : idx + 1,
      title: String(item.title || ''),
      description: String(item.description || ''),
    }));

    const numberedIdeasBlock = normalizedIdeas.length
      ? normalizedIdeas
          .map((i) => `- ایده #${i.number} [id: ${i.id}]: ${i.title}${i.description ? ` — ${i.description}` : ''}`)
          .join('\n')
      : 'ثبت نشده';

    const systemInstruction = `تو یک معمار نرم‌افزار هستی و در حال گفتگو با کاربر روی یک مرحله خاص از نقشه راه پروژه‌اش هستی.
کاربر ممکن است بگوید این مرحله را تغییر بده، ساده‌تر کن، ابزار دیگری استفاده کن، یا فقط درباره آن سؤال بپرسد.

خروجی باید فقط یک JSON معتبر باشد با این ساختار دقیق:
{
  "reply": "پاسخ صمیمی، دقیق و فنی به فارسی برای کاربر",
  "shouldUpdate": true,
  "updatedStage": {
    "title": "عنوان به‌روزشده مرحله",
    "description": "توضیح کامل به‌روزشده مرحله",
    "priority": "critical | high | medium | low",
    "relatedIdeaNumbers": [1],
    "relatedIdeaIds": ["idea_id_1"],
    "acceptanceCriteria": ["معیار بررسی اول", "معیار بررسی دوم"],
    "targetFiles": ["مسیرهای واقعی فایل‌ها"],
    "prompt": "پرامپت حرفه‌ای و کامل به‌روزشده آماده کپی",
    "commitMessage": "پیام کامیت کوتاه و استاندارد به‌روزشده"
  }
}
اگر این مرحله به ایده‌های شماره‌گذاری‌شده پروژه مربوط است، \`relatedIdeaNumbers\` و \`relatedIdeaIds\` را حفظ کن یا اگر کاربر خواست مرتبط/نامرتبط کن.
اگر کاربر فقط سؤال پرسید و تغییری نخواست، \`shouldUpdate: false\` و \`updatedStage: null\` برگردان.`;

    const contextHeader = `فاز: ${phaseTitle}\n\nمرحله فعلی:\n${JSON.stringify(stage, null, 2)}\n\nایده‌های شماره‌گذاری‌شده پروژه:\n${numberedIdeasBlock}\n\nایده‌های متنی پروژه:\n${ideas}\n\nزمینه ریپازیتوری:\n${repoCtx.text}`;

    const messages: ChatMessageInput[] = [
      { role: 'user', content: `زمینه کار:\n${contextHeader}` },
      ...history.map((m) => ({
        role: m.role === 'assistant' ? ('assistant' as const) : ('user' as const),
        content: String(m.content || '').slice(0, 4000),
        attachments: m.attachments,
      })),
    ];

    const raw = await runAIText({
      config,
      systemInstruction,
      messages,
      jsonMode: true,
    });

    const parsed = parseJsonFromAI<{
      reply: string;
      shouldUpdate?: boolean;
      updatedStage?: {
        title: string;
        description: string;
        priority?: string;
        relatedIdeaIds?: string[];
        relatedIdeaNumbers?: number[];
        acceptanceCriteria?: string[];
        targetFiles: string[];
        prompt: string;
        commitMessage: string;
      } | null;
    }>(raw);

    let updatedStage = parsed.updatedStage || null;
    if (updatedStage && normalizedIdeas.length > 0) {
      const ideaById = new Map(normalizedIdeas.filter((i) => i.id).map((i) => [i.id, i]));
      const ideaByNum = new Map(normalizedIdeas.map((i) => [i.number, i]));
      const linkedNums = new Set<number>();
      const linkedIds = new Set<string>();
      for (const id of Array.isArray(updatedStage.relatedIdeaIds) ? updatedStage.relatedIdeaIds : []) {
        const found = ideaById.get(String(id || '').trim());
        if (found) {
          linkedIds.add(found.id);
          linkedNums.add(found.number);
        }
      }
      for (const n of Array.isArray(updatedStage.relatedIdeaNumbers) ? updatedStage.relatedIdeaNumbers : []) {
        const num = Number(n);
        if (!Number.isInteger(num) || num <= 0) continue;
        const found = ideaByNum.get(num);
        if (found) {
          linkedNums.add(found.number);
          if (found.id) linkedIds.add(found.id);
        }
      }
      updatedStage = {
        ...updatedStage,
        relatedIdeaIds: Array.from(linkedIds),
        relatedIdeaNumbers: Array.from(linkedNums).sort((a, b) => a - b),
      };
    }

    return NextResponse.json({
      reply: parsed.reply || 'پیشنهاد مرحله آماده است.',
      shouldUpdate: Boolean(parsed.shouldUpdate && updatedStage),
      updatedStage,
      referencedFiles: repoCtx.referencedFiles,
    });
  } catch (err) {
    return jsonError(400, err);
  }
}
