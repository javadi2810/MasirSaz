import { NextRequest, NextResponse } from 'next/server';
import { extractAIConfigFromRequest, parseJsonFromAI, runAIText } from '@/lib/server/aiService';
import { headersToRecord, jsonError } from '@/lib/server/http';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  try {

    const config = extractAIConfigFromRequest(headersToRecord(req.headers), body?.aiConfig);
    const projectName = String(body?.projectName || 'پروژه').slice(0, 120);
    const ideaItems = Array.isArray(body?.ideaItems) ? body.ideaItems.slice(0, 80) : [];
    const roadmap = body?.roadmap || null;

    if (ideaItems.length === 0) {
      return NextResponse.json({ error: 'هنوز هیچ ایده‌ای ثبت نشده است.' }, { status: 400 });
    }

    const stages: Array<{ id: string; title: string; description: string; phaseTitle: string }> = [];
    for (const ph of roadmap?.phases || []) {
      for (const st of ph?.stages || []) {
        if (st?.id) {
          stages.push({
            id: String(st.id),
            phaseTitle: String(ph.title || ''),
            title: String(st.title || ''),
            description: String(st.description || '').slice(0, 300),
          });
        }
      }
    }

    if (stages.length === 0) {
      return NextResponse.json({ error: 'هنوز مرحله‌ای در نقشه راه وجود ندارد.' }, { status: 400 });
    }

    const normalizedIdeas: Array<{
      id: string;
      number: number;
      title: string;
      description: string;
    }> = ideaItems.map(
      (item: { id?: string; number?: number; title?: string; description?: string }, idx: number) => ({
        id: String(item.id || ''),
        number:
          typeof item.number === 'number' && Number.isInteger(item.number) && item.number > 0
            ? item.number
            : idx + 1,
        title: String(item.title || ''),
        description: String(item.description || '').slice(0, 260),
      })
    );

    const systemInstruction = `تو مسئول تطبیق مراحل فعلی نقشه راه پروژه «${projectName}» با ایده‌های شماره‌گذاری‌شده کاربر هستی.
برای هر مرحله، فقط ایده‌هایی که آن مرحله **واقعاً** در پیاده‌سازی یا پیشبردشان نقش دارد را انتخاب کن.
اگر یک مرحله صرفاً زیرساختی یا نامرتبط به همه ایده‌ها است، \`ideaNumbers: []\` بگذار.
یک مرحله می‌تواند به چند ایده و یک ایده می‌تواند به چند مرحله مرتبط باشد.

خروجی باید فقط یک JSON معتبر باشد (بدون توضیح اضافه):
{
  "links": [
    { "stageId": "exact-stage-id", "ideaNumbers": [1, 3] }
  ],
  "missingIdeaNumbers": [2]
}
در \`missingIdeaNumbers\` فقط شماره ایده‌هایی را بنویس که هیچ مرحله‌ای از نقشه راه فعلی آن‌ها را پوشش نمی‌دهد.`;

    const userPrompt = [
      `ایده‌های شماره‌گذاری‌شده:\n${normalizedIdeas
        .map((i) => `- ایده #${i.number}: ${i.title}${i.description ? ` — ${i.description}` : ''}`)
        .join('\n')}`,
      `مراحل فعلی نقشه راه:\n${JSON.stringify(stages)}`,
    ].join('\n\n==================\n\n');

    const raw = await runAIText({
      config,
      systemInstruction,
      messages: [{ role: 'user', content: userPrompt }],
      jsonMode: true,
    });

    const parsed = parseJsonFromAI<{
      links?: Array<{ stageId?: string; ideaNumbers?: number[] }>;
      missingIdeaNumbers?: number[];
    }>(raw);

    const validStageIds = new Set(stages.map((s) => s.id));
    const ideaByNum = new Map(normalizedIdeas.map((i) => [i.number, i]));
    const linksMap: Record<string, { relatedIdeaIds: string[]; relatedIdeaNumbers: number[] }> = {};
    const coveredNums = new Set<number>();

    for (const entry of Array.isArray(parsed?.links) ? parsed.links : []) {
      const sid = String(entry?.stageId || '').trim();
      if (!validStageIds.has(sid)) continue;
      const ids = new Set<string>();
      const nums = new Set<number>();
      for (const n of Array.isArray(entry?.ideaNumbers) ? entry.ideaNumbers : []) {
        const num = Number(n);
        if (!Number.isInteger(num) || num <= 0) continue;
        const found = ideaByNum.get(num);
        if (found) {
          nums.add(found.number);
          coveredNums.add(found.number);
          if (found.id) ids.add(found.id);
        }
      }
      linksMap[sid] = {
        relatedIdeaIds: Array.from(ids),
        relatedIdeaNumbers: Array.from(nums).sort((a, b) => a - b),
      };
    }

    const missingIdeaNumbers = normalizedIdeas
      .map((i) => i.number)
      .filter((num) => !coveredNums.has(num))
      .sort((a, b) => a - b);

    return NextResponse.json({
      links: linksMap,
      linkedStageCount: Object.values(linksMap).filter((l) => l.relatedIdeaNumbers.length > 0).length,
      missingIdeaNumbers,
    });
  } catch (err) {
    return jsonError(400, err);
  }
}
