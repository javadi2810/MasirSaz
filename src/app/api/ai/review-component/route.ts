import { NextRequest, NextResponse } from 'next/server';
import { getRepoTree, readRepoFile, resolveLocalImports } from '@/lib/server/gitService';
import { extractAIConfigFromRequest, parseJsonFromAI, runAIText } from '@/lib/server/aiService';
import { headersToRecord, jsonError } from '@/lib/server/http';
import { computeLineDiff } from '@/lib/diff';

export const runtime = 'nodejs';

const VALID_SEVERITIES = new Set(['critical', 'high', 'medium', 'low']);

const THEME_CONTEXT_CANDIDATES = [
  'package.json',
  'src/app/globals.css',
  'app/globals.css',
  'src/index.css',
  'src/app/layout.tsx',
  'app/layout.tsx',
  'tailwind.config.ts',
  'tailwind.config.js',
  'tailwind.config.mjs',
];

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  try {
    const config = extractAIConfigFromRequest(headersToRecord(req.headers), body?.aiConfig);
    const projectName = String(body?.projectName || 'پروژه').slice(0, 120);
    const repoId = typeof body?.repoId === 'string' ? body.repoId.trim() : '';
    const filePath = String(body?.filePath || '').trim().replace(/\\/g, '/').replace(/^\/+/, '');
    const mode = body?.mode === 'restyle' ? 'restyle' : 'critique';
    const userRequest = String(body?.userRequest || '').trim().slice(0, 4000);

    if (!repoId) {
      return NextResponse.json(
        { error: 'ابتدا ریپازیتوری گیت‌هاب را از تب «ریپازیتوری» کلون کنید.' },
        { status: 400 }
      );
    }
    if (!filePath) {
      return NextResponse.json({ error: 'مسیر فایل/کامپوننت انتخاب نشده است.' }, { status: 400 });
    }
    if (mode === 'restyle' && !userRequest) {
      return NextResponse.json(
        { error: 'لطفاً توضیح دهید دقیقاً چه تغییر یا استایل جدیدی برای این بخش می‌خواهید.' },
        { status: 400 }
      );
    }

    const targetFile = await readRepoFile(repoId, filePath, 220_000);

    // Load full local repository tree, theme/config files, and all local files imported by targetFile
    const tree = await getRepoTree(repoId, 5000).catch(() => []);
    const allFileList = tree.filter((t) => t.type === 'file').map((t) => t.path);
    const allPaths = new Set(allFileList);

    const themeBlocks: string[] = [];
    for (const candidate of THEME_CONTEXT_CANDIDATES) {
      if (candidate === filePath || !allPaths.has(candidate)) continue;
      try {
        const f = await readRepoFile(repoId, candidate, 40_000);
        themeBlocks.push(`--- THEME/CONFIG: ${candidate} ---\n${f.content.slice(0, 30_000)}`);
      } catch {
        // skip
      }
    }

    const importedPaths = resolveLocalImports(filePath, targetFile.content, allPaths, 35);
    const importedBlocks: string[] = [];
    let importedChars = 0;
    const maxImportedChars = config.provider === 'custom' ? 80_000 : 280_000;
    for (const imp of importedPaths) {
      if (importedChars >= maxImportedChars) break;
      if (THEME_CONTEXT_CANDIDATES.includes(imp)) continue;
      try {
        const f = await readRepoFile(repoId, imp, 80_000);
        const piece = f.content.slice(0, Math.min(60_000, maxImportedChars - importedChars));
        importedBlocks.push(`--- IMPORTED FILE: ${imp}${f.truncated || f.content.length > piece.length ? ' [TRUNCATED]' : ' [FULL]'} ---\n${piece}`);
        importedChars += piece.length;
      } catch {
        // skip binary/unreadable
      }
    }

    const systemInstruction = `تو یک طراح ارشد UI/UX، مهندس فرانت‌اند و بازبین تخصصی کد برای پروژه «${projectName}» هستی.
وظیفه تو بررسی دقیق یک فایل/کامپوننت/صفحه مشخص و کمک به بهبود استایل، طراحی مدرن و تمیز، خوانایی، واکنش‌گرایی موبایل، کنتراست دارک/لایت و ساختار کد آن است.
تو هیچ تغییری روی گیت‌هاب اعمال یا Push نمی‌کنی؛ فقط نقد، پرامپت حرفه‌ای آماده کپی و در حالت restyle یک پیش‌نویس کامل از کد جدید تولید می‌کنی تا کاربر خودش بررسی و از کلاینتش Push کند.

قوانین خروجی:
1. خروجی باید **فقط یک JSON معتبر** (بدون متن خارج از JSON) با ساختار زیر باشد:
{
  "score": 3.5,
  "summary": "تحلیل جامع و صریح فارسی از ظاهر، UX، استایل و ساختار فعلی این بخش (۳ تا ۵ جمله)",
  "strengths": ["نقطه قوت واقعی در کد یا طراحی این فایل"],
  "styleIssues": [
    {
      "area": "سلسله‌مراتب بصری | فاصله‌گذاری | تایپوگرافی | موبایل | دارک/لایت | دسترسی‌پذیری | کدنویسی",
      "problem": "مشکل واقعی با اشاره دقیق به کلاس/تگ/بخش داخل همین فایل",
      "suggestion": "پیشنهاد دقیق و مدرن برای بهتر شدن",
      "severity": "critical" | "high" | "medium" | "low"
    }
  ],
  "modernizationIdeas": [
    "ایده مشخص و مدرن برای ارتقای ظاهر یا حس حرفه‌ای‌تر شدن همین کامپوننت"
  ],
  "changeExplanation": "در حالت restyle: توضیح واضح فارسی که چه بخش‌ها و استایل‌هایی در کد جدید عوض شدند (در حالت critique رشته خالی)",
  "prompt": "یک پرامپت بسیار حرفه‌ای، دقیق، ساختاریافته و آماده کپی برای ابزار کدنویس شامل: (۱) مسیر دقیق فایل و هدف تغییر، (۲) وضعیت/ایراد فعلی با اشاره به کلاس/تگ/بخش مشخص، (۳) تغییرات دقیق قدم‌به‌قدم (تایپوگرافی، فاصله‌گذاری، رنگ/کنتراست، ریسپانسیو موبایل، دارک/لایت و RTL)، (۴) لیست دقیق مواردی که نباید خراب شوند (props، state، exportها، منطق و importها)، (۵) چک‌لیست تست و پیام کامیت پیشنهادی",
  "commitMessage": "پیام کامیت کوتاه و استاندارد مثل style: modernize header spacing and hierarchy",
  "updatedCode": ${
    mode === 'restyle'
      ? '"کد کامل، تمیز، بدون کوتاه‌سازی (بدون // ... rest of code) و آماده جایگزینی همین فایل با اعمال دقیق تغییرات خواسته‌شده توسط کاربر"'
      : 'null'
  }
}
2. در حالت \`restyle\`:
   - منطق اصلی، نام exportها، props، importها و عملکرد فایل را حفظ کن تا پروژه نشکند.
   - فقط از پکیج‌ها و سیستم استایل موجود در پروژه (که در package.json و فایل‌های استایل آمده) استفاده کن؛ پکیج جدید اختراع نکن.
   - در \`changeExplanation\` خیلی واضح بنویس دقیقاً چه بخش‌هایی از کد تغییر کرد، چه خطوطی اضافه/حذف شدند و آیا فایل دیگری لازم است دست بخورد یا نه (تا کاربر بداند دقیقاً همین یک فایل را دانلود و جایگزین کند).
   - اگر فایل اصلی خیلی طولانی یا بریده‌شده بود (\`truncated: true\`)، این موضوع را در \`changeExplanation\` شفاف بگو و تا جای ممکن کد سالم و کامل برگردان.
3. در حالت \`critique\`: \`updatedCode\` را حتماً \`null\` بگذار و تمرکزت روی نقد عمیق، پیشنهادهای استایل مدرن‌تر و یک پرامپت فوق‌العاده دقیق و اجرایی برای ارتقای همین بخش باشد.
4. پرامپت نباید کلی‌گویی باشد (مثل «ظاهر را زیبا کن»). باید نام واقعی کلاس‌ها، بخش‌ها، رنگ‌ها/توکن‌ها و رفتار ریسپانسیو همین فایل را بنویسد تا هر ابزار کدنویسی دقیقاً و بدون ابهام آن را اجرا کند.`;

    const userPrompt = [
      `حالت درخواست: ${mode === 'restyle' ? 'بازطراحی / ویرایش استایل و تولید پرامپت + پیش‌نویس کد جدید' : 'نقد و بررسی تخصصی استایل، UI/UX و کد این بخش + تولید پرامپت بهبود'}`,
      `مسیر فایل انتخاب‌شده: ${filePath}${targetFile.truncated ? ' [توجه: این فایل خیلی بزرگ است و انتهای آن بریده شده]' : ''}`,
      userRequest ? `خواسته دقیق کاربر:\n${userRequest}` : '',
      `درخت کامل فایل‌های ریپازیتوری محلی (${allFileList.length} فایل — بدون دسترسی مستقیم به گیت‌هاب):\n${allFileList.slice(0, 1500).join('\n')}`,
      themeBlocks.length > 0 ? `تنظیمات و تم واقعی پروژه:\n${themeBlocks.join('\n\n')}` : '',
      importedBlocks.length > 0 ? `فایل‌های محلی import‌شده در این فایل (${importedBlocks.length} فایل):\n${importedBlocks.join('\n\n')}` : '',
      `محتوای کامل فایل انتخاب‌شده (${filePath}):\n\`\`\`\n${targetFile.content}\n\`\`\``,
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
      score?: number;
      summary?: string;
      strengths?: unknown[];
      styleIssues?: Array<Record<string, unknown>>;
      modernizationIdeas?: unknown[];
      changeExplanation?: string;
      prompt?: string;
      commitMessage?: string;
      updatedCode?: string | null;
    }>(raw);

    const scoreRaw = Number(parsed?.score);
    const score = Number.isFinite(scoreRaw)
      ? Math.max(1, Math.min(5, Math.round(scoreRaw * 2) / 2))
      : 3;

    const styleIssues = Array.isArray(parsed?.styleIssues)
      ? parsed.styleIssues.slice(0, 12).map((iss) => {
          const sev = String(iss?.severity || 'medium').toLowerCase();
          return {
            area: String(iss?.area || 'طراحی').slice(0, 50),
            problem: String(iss?.problem || '').slice(0, 600),
            suggestion: String(iss?.suggestion || '').slice(0, 600),
            severity: (VALID_SEVERITIES.has(sev) ? sev : 'medium') as
              | 'critical'
              | 'high'
              | 'medium'
              | 'low',
          };
        })
      : [];

    const updatedCode =
      mode === 'restyle' && typeof parsed?.updatedCode === 'string' && parsed.updatedCode.trim()
        ? parsed.updatedCode
        : undefined;

    const diffStats = updatedCode
      ? computeLineDiff(targetFile.content, updatedCode).stats
      : undefined;

    const result = {
      filePath,
      mode,
      userRequest: userRequest || undefined,
      score,
      summary: String(parsed?.summary || '').trim(),
      strengths: Array.isArray(parsed?.strengths)
        ? parsed.strengths.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 10)
        : [],
      styleIssues: styleIssues.filter((i) => i.problem || i.suggestion),
      modernizationIdeas: Array.isArray(parsed?.modernizationIdeas)
        ? parsed.modernizationIdeas.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 10)
        : [],
      changeExplanation: parsed?.changeExplanation ? String(parsed.changeExplanation).trim() : undefined,
      prompt: String(parsed?.prompt || '').trim(),
      commitMessage: String(parsed?.commitMessage || `style: refine ${filePath.split('/').pop() || 'component'}`).trim(),
      updatedCode,
      diffStats,
      updatedAt: new Date().toISOString(),
    };

    if (!result.summary && !result.prompt) {
      throw new Error('پاسخ هوش مصنوعی کامل نبود. لطفاً دوباره امتحان کنید.');
    }

    return NextResponse.json({
      review: result,
      originalTruncated: targetFile.truncated,
    });
  } catch (err) {
    return jsonError(400, err);
  }
}
