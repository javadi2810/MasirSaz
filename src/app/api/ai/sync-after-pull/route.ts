import { NextRequest, NextResponse } from 'next/server';
import { buildRepoContext } from '@/lib/server/gitService';
import { extractAIConfigFromRequest, parseJsonFromAI, runAIText } from '@/lib/server/aiService';
import { headersToRecord, jsonError } from '@/lib/server/http';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  try {

    const config = extractAIConfigFromRequest(headersToRecord(req.headers), body?.aiConfig);
    const repoId = typeof body?.repoId === 'string' ? body.repoId : undefined;
    const projectName = String(body?.projectName || 'پروژه').slice(0, 120);
    const roadmap = body?.roadmap || null;
    const ideaItems = Array.isArray(body?.ideaItems) ? body.ideaItems : [];
    const issues = Array.isArray(body?.issues) ? body.issues : [];
    const monetizationSteps = Array.isArray(body?.monetizationSteps) ? body.monetizationSteps : [];

    if (!repoId) {
      return NextResponse.json({ error: 'ابتدا ریپازیتوری را کلون کنید تا امکان بررسی خودکار وجود داشته باشد.' }, { status: 400 });
    }

    const uncheckedStages: Array<{ id: string; title: string; targetFiles: string[]; description: string }> = [];
    for (const phase of roadmap?.phases || []) {
      for (const st of phase?.stages || []) {
        if (!st?.done) {
          uncheckedStages.push({
            id: String(st.id),
            title: String(st.title || ''),
            description: String(st.description || '').slice(0, 300),
            targetFiles: Array.isArray(st.targetFiles) ? st.targetFiles : [],
          });
        }
      }
    }

    const openIdeas = ideaItems
      .filter((i: { status?: string }) => i.status !== 'done')
      .map((i: { id?: string; number?: number; title?: string; description?: string }, idx: number) => ({
        id: String(i.id),
        number: typeof i.number === 'number' && i.number > 0 ? i.number : idx + 1,
        title: String(i.title || ''),
        description: String(i.description || '').slice(0, 250),
      }));

    const openIssues = issues
      .filter((i: { status?: string }) => i.status !== 'resolved')
      .map((i: { id?: string; title?: string; whyProblem?: string; targetFiles?: string[] }) => ({
        id: String(i.id),
        title: String(i.title || ''),
        whyProblem: String(i.whyProblem || '').slice(0, 250),
        targetFiles: Array.isArray(i.targetFiles) ? i.targetFiles : [],
      }));

    const openMonetizationSteps = monetizationSteps
      .filter((s: { done?: boolean; id?: string }) => !s.done && Boolean(s.id))
      .map((s: { id?: string; step?: string; detail?: string; targetFiles?: string[]; commitMessage?: string }) => ({
        id: String(s.id),
        step: String(s.step || ''),
        detail: String(s.detail || '').slice(0, 250),
        targetFiles: Array.isArray(s.targetFiles) ? s.targetFiles : [],
        commitMessage: String(s.commitMessage || ''),
      }));

    const allTargetFiles = [
      ...uncheckedStages.flatMap((s) => s.targetFiles),
      ...openIssues.flatMap((i: { targetFiles: string[] }) => i.targetFiles),
      ...openMonetizationSteps.flatMap((s: { targetFiles: string[] }) => s.targetFiles),
    ];

    const repoCtx = await buildRepoContext(repoId, {
      targetFiles: allTargetFiles,
      queryText: [
        ...uncheckedStages.map((s) => s.title),
        ...openIssues.map((i: { title: string }) => i.title),
        ...openMonetizationSteps.map((s: { step: string }) => s.step),
      ].join(' '),
      deep: true,
      provider: config.provider,
      autoSync: false,
    });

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

    const systemInstruction = `تو مسئول بررسی پیشرفت واقعی پروژه «${projectName}» بعد از Pull از گیت‌هاب هستی.
باید **فقط بر اساس شواهد قطعی در فایل‌ها و کامیت‌های جدید ریپازیتوری**:
1. بررسی کن کدام مراحل تیک‌نخورده نقشه راه واقعاً در کد انجام شده‌اند تا به‌صورت خودکار تیک بخورند.
2. بررسی کن کدام ایده‌های باز در لیست ایده‌ها واقعاً در کد پیاده‌سازی شده‌اند تا تیک بخورند.
3. بررسی کن کدام ایرادات باز واقعاً برطرف شده‌اند تا با برچسب «حله» بسته شوند.
4. بررسی کن کدام گام‌های انجام‌نشده «نقشه راه پول‌سازی و درآمدزایی» واقعاً در کد یا کامیت‌ها پیاده‌سازی شده‌اند تا به‌صورت خودکار تیک بخورند.
5. اگر موردی ناقص است یا هنوز باگ دارد، در \`flaggedNotes\` توضیح بده دقیقاً چه ایرادی دارد و چرا هنوز تیک نخورد.
6. اگر در آخرین تغییرات ایراد جدیدی دیدی، در \`newIssues\` گزارشش کن.

قوانین بسیار مهم:
- اگر شواهد کافی در کد نمی‌بینی، حدس نزن و تیک نزن!
- خروجی فقط JSON معتبر باشد:
{
  "summary": "خلاصه دقیق و صریح فارسی از پیشرفت واقعی بعد از Pull (۲ تا ۴ جمله)",
  "completedStageIds": [{ "id": "exact-stage-id", "note": "توضیح کوتاه فارسی که در کدام فایل/کامیت دیده شد" }],
  "completedIdeaIds": [{ "id": "exact-idea-id", "note": "توضیح کوتاه فارسی از دلیل تیک خوردن" }],
  "resolvedIssueIds": [{ "id": "exact-issue-id", "note": "حله! توضیح کوتاه فارسی که مشکل چطور رفع شده", "commit": "short hash اگر مشخص است" }],
  "completedMonetizationStepIds": [{ "id": "exact-monetization-step-id", "note": "تأیید! توضیح کوتاه فارسی که این گام درآمدزایی چطور در کد/کامیت اجرا شده", "commit": "short hash اگر مشخص است" }],
  "flaggedNotes": [{ "target": "نام مرحله یا ایراد ناقص", "note": "چه ایرادی هنوز باقی است" }],
  "newIssues": [
    {
      "title": "عنوان ایراد جدید",
      "severity": "high",
      "category": "امنیت | معماری | باگ",
      "whyProblem": "چرا مشکل دارد",
      "solution": "راه‌حل",
      "targetFiles": ["مسیر واقعی"],
      "prompt": "پرامپت آماده کپی",
      "commitMessage": "fix: short commit"
    }
  ]
}
فقط از \`id\`های واقعی داده‌شده در ورودی استفاده کن.`;

    const userPrompt = [
      `مراحل تیک‌نخورده نقشه راه:\n${JSON.stringify(uncheckedStages)}`,
      `ایده‌های انجام‌نشده:\n${JSON.stringify(openIdeas)}`,
      `ایرادات باز:\n${JSON.stringify(openIssues)}`,
      `گام‌های تیک‌نخورده نقشه راه پول‌سازی و درآمدزایی:\n${JSON.stringify(openMonetizationSteps)}`,
      `کد و کامیت‌های فعلی ریپازیتوری:\n${repoCtx.text}`,
    ].join('\n\n==================\n\n');

    const raw = await runAIText({
      config,
      systemInstruction,
      messages: [{ role: 'user', content: userPrompt }],
      jsonMode: true,
    });

    const parsed = parseJsonFromAI<{
      summary?: string;
      completedStageIds?: Array<{ id: string; note: string }>;
      completedIdeaIds?: Array<{ id: string; note: string }>;
      resolvedIssueIds?: Array<{ id: string; note: string; commit?: string }>;
      completedMonetizationStepIds?: Array<{ id: string; note: string; commit?: string }>;
      flaggedNotes?: Array<{ target: string; note: string }>;
      newIssues?: Array<{
        title: string;
        severity?: string;
        category?: string;
        whyProblem?: string;
        solution?: string;
        targetFiles?: string[];
        prompt?: string;
        commitMessage?: string;
      }>;
    }>(raw);

    return NextResponse.json({
      report: {
        summary: parsed.summary || 'بررسی خودکار ریپازیتوری انجام شد.',
        checkedAt: new Date().toISOString(),
        commitHash: repoCtx.headCommitHash,
        completedStageIds: Array.isArray(parsed.completedStageIds) ? parsed.completedStageIds : [],
        completedIdeaIds: Array.isArray(parsed.completedIdeaIds) ? parsed.completedIdeaIds : [],
        resolvedIssueIds: Array.isArray(parsed.resolvedIssueIds) ? parsed.resolvedIssueIds : [],
        completedMonetizationStepIds: Array.isArray(parsed.completedMonetizationStepIds)
          ? parsed.completedMonetizationStepIds
          : [],
        flaggedNotes: Array.isArray(parsed.flaggedNotes) ? parsed.flaggedNotes : [],
        newIssues: Array.isArray(parsed.newIssues) ? parsed.newIssues : [],
        referencedFiles: repoCtx.referencedFiles,
      },
    });
  } catch (err) {
    return jsonError(400, err);
  }
}
