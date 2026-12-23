import fs from 'node:fs/promises';
import path from 'node:path';
import { getRepoTree, readRepoFile, resolveSafeRepoDir } from './gitService';

export interface StaticAuditFinding {
  id: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  category:
    | 'AI Context'
    | 'Multi-Repo Isolation'
    | 'Persistence & Serverless'
    | 'Security'
    | 'Reliability'
    | 'Maintainability'
    | 'Mobile UX';
  title: string;
  file: string;
  line?: number;
  evidence: string;
  impact: string;
}

export interface RepoCodeAudit {
  repoId: string;
  totalFilesScanned: number;
  totalBytesScanned: number;
  totalLinesScanned: number;
  largestFiles: Array<{ path: string; bytes: number; lines: number }>;
  findings: StaticAuditFinding[];
  hasTestFiles: boolean;
  scannedAt: string;
}

const CODE_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.mts',
  '.cts',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.py',
  '.go',
  '.rs',
  '.php',
  '.rb',
  '.java',
  '.kt',
  '.vue',
  '.svelte',
  '.astro',
  '.css',
  '.scss',
]);

const TEST_FILE_PATTERN = /\.(test|spec)\.[a-z0-9]+$/i;

function findLineNumber(content: string, index: number): number {
  if (index <= 0) return 1;
  let lines = 1;
  for (let i = 0; i < index && i < content.length; i++) {
    if (content.charCodeAt(i) === 10) lines += 1;
  }
  return lines;
}

function isAuditCandidate(relPath: string): boolean {
  const lower = relPath.toLowerCase();
  if (
    lower.endsWith('.min.js') ||
    lower.endsWith('.min.css') ||
    lower.endsWith('.map') ||
    lower.endsWith('.d.ts') ||
    lower.includes('node_modules/') ||
    lower.includes('/dist/') ||
    lower.includes('/.next/')
  ) {
    return false;
  }
  const ext = path.extname(lower);
  return CODE_EXTENSIONS.has(ext);
}

/**
 * Fast, deterministic full-repository static code auditor.
 * Scans EVERY source file on disk (no token limits or truncation) and surfaces
 * concrete architectural, security, AI-context, multi-repo isolation, serverless
 * persistence, maintainability, and mobile UX risks with exact file paths & lines.
 */
export async function auditRepoCode(repoId: string): Promise<RepoCodeAudit> {
  const scannedAt = new Date().toISOString();
  const empty: RepoCodeAudit = {
    repoId,
    totalFilesScanned: 0,
    totalBytesScanned: 0,
    totalLinesScanned: 0,
    largestFiles: [],
    findings: [],
    hasTestFiles: false,
    scannedAt,
  };

  if (!repoId) return empty;
  try {
    resolveSafeRepoDir(repoId);
  } catch {
    return empty;
  }

  const tree = await getRepoTree(repoId, 5000).catch(() => []);
  const allFiles = tree.filter((t) => t.type === 'file').map((t) => t.path);
  const candidates = allFiles.filter(isAuditCandidate);
  const hasTestFiles = allFiles.some((f) => TEST_FILE_PATTERN.test(f));

  const findings: StaticAuditFinding[] = [];
  const fileSizes: Array<{ path: string; bytes: number; lines: number }> = [];
  let totalBytesScanned = 0;
  let totalLinesScanned = 0;
  let totalFilesScanned = 0;
  let findingSeq = 1;

  const pushFinding = (f: Omit<StaticAuditFinding, 'id'>) => {
    if (findings.length >= 45) return;
    // Deduplicate same category + file + title
    if (
      findings.some(
        (existing) =>
          existing.category === f.category &&
          existing.file === f.file &&
          existing.title === f.title
      )
    ) {
      return;
    }
    findings.push({ id: `static-${findingSeq++}`, ...f });
  };

  // Track AI context caps across files to compare against actual largest source files
  const detectedPerFileCaps: Array<{ file: string; line: number; value: number }> = [];
  const detectedTotalCaps: Array<{ file: string; line: number; value: number }> = [];
  let hasServerlessTmpFallback = false;

  for (const rel of candidates) {
    let content = '';
    let size = 0;
    try {
      const fileData = await readRepoFile(repoId, rel, 350_000);
      content = fileData.content;
      size = fileData.size;
    } catch {
      continue;
    }

    totalFilesScanned += 1;
    totalBytesScanned += size;
    const lineCount = content.split('\n').length;
    totalLinesScanned += lineCount;
    fileSizes.push({ path: rel, bytes: size, lines: lineCount });

    const isServerOrApi =
      rel.includes('/api/') ||
      rel.includes('/server/') ||
      rel.endsWith('server.ts') ||
      rel.endsWith('server.js');
    const isUI = /\.(tsx|jsx|vue|svelte)$/i.test(rel);
    const isTest = TEST_FILE_PATTERN.test(rel);

    if (isTest) continue;

    // 1. Track AI context truncation / blind spots
    if (isServerOrApi) {
      const perFileMatch = /perFileLimit\s*[:=]\s*([\d_]+)/g;
      let m: RegExpExecArray | null;
      while ((m = perFileMatch.exec(content)) !== null) {
        const val = Number(m[1].replace(/_/g, ''));
        if (Number.isFinite(val) && val > 0 && val < 100_000) {
          detectedPerFileCaps.push({
            file: rel,
            line: findLineNumber(content, m.index),
            value: val,
          });
        }
      }

      const totalCapMatch = /maxTotalChars\s*[:=]\s*[^\n,]*?([\d_]{5,})/g;
      while ((m = totalCapMatch.exec(content)) !== null) {
        const val = Number(m[1].replace(/_/g, ''));
        if (Number.isFinite(val) && val > 0 && val < 400_000) {
          detectedTotalCaps.push({
            file: rel,
            line: findLineNumber(content, m.index),
            value: val,
          });
        }
      }

      const sliceCtxMatch = /repoCtx\.text\.slice\(\s*0\s*,\s*([\d_]+)/g;
      while ((m = sliceCtxMatch.exec(content)) !== null) {
        const val = Number(m[1].replace(/_/g, ''));
        if (Number.isFinite(val) && val < 60_000) {
          pushFinding({
            severity: 'critical',
            category: 'AI Context',
            title: 'برش شدید کد ریپازیتوری قبل از ارسال به هوش مصنوعی',
            file: rel,
            line: findLineNumber(content, m.index),
            evidence: m[0],
            impact: `این مسیر تنها ${val.toLocaleString('en-US')} کاراکتر اول کد را به AI می‌دهد و بیشتر فایل‌های واقعی پروژه برای هوش مصنوعی نامرئی می‌شوند.`,
          });
        }
      }

      const deepFalseMatch = /buildRepoContext\([^)]*deep\s*:\s*false/g;
      if ((m = deepFalseMatch.exec(content)) !== null) {
        pushFinding({
          severity: 'high',
          category: 'AI Context',
          title: 'خواندن سطحی ریپازیتوری (deep: false) در مسیر AI',
          file: rel,
          line: findLineNumber(content, m.index),
          evidence: 'buildRepoContext(..., { deep: false })',
          impact: 'هوش مصنوعی در این بخش به نسخه عمیق تمام فایل‌های پروژه دسترسی ندارد و ممکن است تحلیل ناقص یا اشتباه بدهد.',
        });
      }
    }

    // 2. Serverless / read-only filesystem persistence risks
    if (isServerOrApi) {
      if (content.includes('os.tmpdir()') || content.includes('/tmp')) {
        hasServerlessTmpFallback = true;
      }
      const cwdWriteMatch =
        /(?:mkdir|mkdirSync|writeFile|writeFileSync)[\s\S]{0,120}process\.cwd\(\)|process\.cwd\(\)[\s\S]{0,120}(?:mkdir|mkdirSync|writeFile|writeFileSync)/;
      const cm = cwdWriteMatch.exec(content);
      if (cm && !content.includes('EROFS') && !content.includes('os.tmpdir()')) {
        pushFinding({
          severity: 'critical',
          category: 'Persistence & Serverless',
          title: 'نوشتن فایل در مسیر process.cwd() بدون fallback برای هاست فقط‌خواندنی',
          file: rel,
          line: findLineNumber(content, cm.index),
          evidence: cm[0].replace(/\s+/g, ' ').slice(0, 100),
          impact: 'روی محیط‌های serverless (مثل Vercel/Lambda) نوشتن در پوشه برنامه باعث خطای EROFS می‌شود.',
        });
      }
    }

    // 3. Multi-repo / multi-project isolation & async state risks
    if (isUI) {
      // Detect handlers using activeProject inside async calls after await
      if (content.includes('activeProject') && content.includes('setActiveProjectId')) {
        const sharedFlagRegex = /const\s+\[(generatingRoadmap|linkingIdeas|quickPulling)\s*,/g;
        let sm: RegExpExecArray | null;
        while ((sm = sharedFlagRegex.exec(content)) !== null) {
          pushFinding({
            severity: 'high',
            category: 'Multi-Repo Isolation',
            title: `وضعیت بارگذاری سراسری (${sm[1]}) به‌جای وضعیت مجزا برای هر پروژه`,
            file: rel,
            line: findLineNumber(content, sm.index),
            evidence: sm[0],
            impact: 'هنگام جابه‌جایی بین چند ریپازیتوری، وضعیت لودینگ یک ریپو روی ریپازیتوری دیگر نمایش داده می‌شود یا دکمه را قفل می‌کند.',
          });
        }

        // Check handleRepoSynced reading activeProject instead of sourceProjectId
        const repoSyncedMatch = /const\s+handleRepoSynced\s*=\s*\(([^)]*)\)\s*=>/;
        const rm = repoSyncedMatch.exec(content);
        if (rm && !rm[1].includes('ProjectId') && !rm[1].includes('projectId')) {
          pushFinding({
            severity: 'critical',
            category: 'Multi-Repo Isolation',
            title: 'اتصال نتیجه کلون (handleRepoSynced) به activeProject لحظه‌ای بدون شناسه مبدأ',
            file: rel,
            line: findLineNumber(content, rm.index),
            evidence: rm[0],
            impact: 'اگر کاربر حین کلون کردن ریپوی جدید روی پروژه دیگری کلیک کند، ممکن است نتیجه کلون به پروژه اشتباه وصل شود.',
          });
        }
      }
    }

    // 4. Security checks
    const secRules: Array<{
      re: RegExp;
      severity: StaticAuditFinding['severity'];
      title: string;
      impact: string;
    }> = [
      {
        re: /dangerouslySetInnerHTML/,
        severity: 'high',
        title: 'استفاده از dangerouslySetInnerHTML (ریسک XSS)',
        impact: 'در صورت نبود sanitize دقیق، امکان تزریق اسکریپت مخرب وجود دارد.',
      },
      {
        re: /\beval\s*\(|new\s+Function\s*\(/,
        severity: 'critical',
        title: 'اجرای کد پویا با eval / new Function',
        impact: 'ریسک بحرانی امنیتی (Code Injection).',
      },
      {
        re: /shell\s*:\s*true/,
        severity: 'critical',
        title: 'اجرای دستور سیستم با shell: true (ریسک Command Injection)',
        impact: 'ورودی کاربر می‌تواند دستور دلخواه روی سرور اجرا کند.',
      },
      {
        re: /(?:AIza[0-9A-Za-z_-]{30,}|sk-[a-zA-Z0-9]{24,}|ghp_[A-Za-z0-9]{30,})/,
        severity: 'critical',
        title: 'احتمال وجود کلید API یا توکن hardcoded در کد',
        impact: 'افشای اعتبارنامه در سورس‌کد و ریسک سوءاستفاده.',
      },
    ];
    for (const rule of secRules) {
      const sm = rule.re.exec(content);
      if (sm) {
        pushFinding({
          severity: rule.severity,
          category: 'Security',
          title: rule.title,
          file: rel,
          line: findLineNumber(content, sm.index),
          evidence: sm[0].slice(0, 60),
          impact: rule.impact,
        });
      }
    }

    // 5. Silent error swallowing
    const emptyCatchMatches = content.match(/catch\s*(?:\([^)]*\))?\s*\{\s*(?:\/\/[^\n]*)?\s*\}/g);
    if (emptyCatchMatches && emptyCatchMatches.length >= 3) {
      pushFinding({
        severity: 'medium',
        category: 'Reliability',
        title: `بلعیده شدن بی‌صدای خطاها (${emptyCatchMatches.length} بلوک catch خالی)`,
        file: rel,
        evidence: `${emptyCatchMatches.length}x empty catch {}`,
        impact: 'خطاهای واقعی شبکه، ذخیره‌سازی یا سرور بدون هیچ بازخوردی به کاربر پنهان می‌شوند و عیب‌یابی سخت می‌شود.',
      });
    }

    // 6. Mobile UX checks (small text in inputs causing iOS auto-zoom)
    if (isUI) {
      const inputRegex = /<(?:input|textarea|select)\b[^>]*className=["'`]([^"'`]*)["'`]/g;
      let im: RegExpExecArray | null;
      let smallInputCount = 0;
      let firstSmallLine = 0;
      while ((im = inputRegex.exec(content)) !== null) {
        const cls = im[1];
        const hasMobileSmall =
          /(?:^|\s)(?:text-xs|text-\[1[0-5](?:\.\d+)?px\])(?:\s|$)/.test(cls) &&
          !/(?:^|\s)text-base(?:\s|$)/.test(cls);
        if (hasMobileSmall) {
          smallInputCount += 1;
          if (!firstSmallLine) firstSmallLine = findLineNumber(content, im.index);
        }
      }
      if (smallInputCount > 0) {
        pushFinding({
          severity: 'medium',
          category: 'Mobile UX',
          title: `فونت کوچک‌تر از 16px در فیلد ورودی (${smallInputCount} مورد)`,
          file: rel,
          line: firstSmallLine,
          evidence: 'text-xs / text-[12-15px] روی input/textarea بدون text-base در موبایل',
          impact: 'در مرورگر iOS Safari هنگام فوکوس روی فیلد، صفحه به‌طور خودکار زوم می‌شود و تجربه موبایل را به هم می‌ریزد.',
        });
      }
    }
  }

  // 7. Sort largest files & flag oversized monoliths + AI perFileLimit blindness
  fileSizes.sort((a, b) => b.bytes - a.bytes);
  const largestFiles = fileSizes.slice(0, 10);

  for (const lf of largestFiles) {
    if (lf.lines >= 900 || lf.bytes >= 45_000) {
      pushFinding({
        severity: lf.bytes >= 80_000 ? 'high' : 'medium',
        category: 'Maintainability',
        title: `فایل بسیار بزرگ و یکپارچه (${Math.round(lf.bytes / 1024)} KB، ${lf.lines} خط)`,
        file: lf.path,
        evidence: `${lf.lines} lines / ${lf.bytes.toLocaleString('en-US')} bytes`,
        impact: 'نگهداری، تست، مرور کد و ارسال کامل فایل به هوش مصنوعی در این ابعاد سخت است و احتمال باگ و تداخل state بالا می‌رود.',
      });
    }
  }

  // Cross-check detected AI perFileLimit against largest actual files in the repo!
  if (detectedPerFileCaps.length > 0 && largestFiles.length > 0) {
    const smallestCap = detectedPerFileCaps.reduce((min, c) => (c.value < min.value ? c : min));
    const truncatedByCap = fileSizes.filter((f) => f.bytes > smallestCap.value);
    if (truncatedByCap.length > 0) {
      pushFinding({
        severity: 'critical',
        category: 'AI Context',
        title: `محدودیت perFileLimit (${smallestCap.value.toLocaleString('en-US')} کاراکتر) باعث برش ${truncatedByCap.length} فایل اصلی می‌شود`,
        file: smallestCap.file,
        line: smallestCap.line,
        evidence: `فایل‌های بریده‌شونده: ${truncatedByCap
          .slice(0, 5)
          .map((f) => `${f.path} (${Math.round(f.bytes / 1024)}KB)`)
          .join(', ')}`,
        impact: 'بخش‌های انتهایی این فایل‌ها هنگام نقد و بررسی، چت و تولید نقشه راه اصلاً توسط هوش مصنوعی خوانده نمی‌شوند!',
      });
    }
  }

  if (detectedTotalCaps.length > 0 && totalBytesScanned > 0) {
    const smallestTotal = detectedTotalCaps.reduce((min, c) => (c.value < min.value ? c : min));
    if (totalBytesScanned > smallestTotal.value) {
      pushFinding({
        severity: 'high',
        category: 'AI Context',
        title: `سقف maxTotalChars (${Math.round(smallestTotal.value / 1024)}KB) کوچک‌تر از حجم کل سورس (${Math.round(totalBytesScanned / 1024)}KB) است`,
        file: smallestTotal.file,
        line: smallestTotal.line,
        evidence: `totalSource=${Math.round(totalBytesScanned / 1024)}KB vs cap=${Math.round(smallestTotal.value / 1024)}KB`,
        impact: 'در این تنظیمات بخشی از فایل‌های پروژه به‌طور خودکار از کانتکست هوش مصنوعی حذف می‌شوند.',
      });
    }
  }

  // 8. Check serverless /tmp ephemerality if used
  if (hasServerlessTmpFallback) {
    const gitSvc = fileSizes.find((f) => f.path.includes('gitService'));
    if (gitSvc) {
      pushFinding({
        severity: 'medium',
        category: 'Persistence & Serverless',
        title: 'ذخیره‌سازی کلون ریپازیتوری‌ها روی دیسک موقت سرور (/tmp)',
        file: gitSvc.path,
        evidence: 'os.tmpdir() / /tmp fallback for cloned repos',
        impact: 'در محیط‌های serverless ممکن است بعد از ری‌استارت/سرد شدن سرور، ریپوی کلون‌شده ناپدید شود و لازم باشد پیام واضح «دوباره کلون کنید» نمایش داده شود.',
      });
    }
  }

  // 9. Missing automated tests check
  if (!hasTestFiles && totalFilesScanned >= 5) {
    pushFinding({
      severity: 'medium',
      category: 'Reliability',
      title: 'نبود تست خودکار در کل ریپازیتوری',
      file: 'package.json',
      evidence: 'No *.test.* or *.spec.* files detected',
      impact: 'تغییرات جدید می‌توانند بدون هشدار باعث شکست جریان‌های حیاتی (مثل کلون یا تعویض پروژه) شوند.',
    });
  }

  // Check if localStorage saves fail silently (if storage file exists)
  const storageCandidate = allFiles.find((f) => f.endsWith('storage.ts') || f.endsWith('storage.js'));
  if (storageCandidate) {
    const storageData = await readRepoFile(repoId, storageCandidate, 40_000).catch(() => null);
    if (storageData && /localStorage\.setItem/.test(storageData.content)) {
      const m = /catch\s*\{\s*\/\/[^\n]*quota/i.exec(storageData.content);
      if (m) {
        pushFinding({
          severity: 'high',
          category: 'Persistence & Serverless',
          title: 'نادیده گرفتن بی‌صدای خطای پر شدن حافظه مرورگر (localStorage quota)',
          file: storageCandidate,
          line: findLineNumber(storageData.content, m.index),
          evidence: m[0],
          impact: 'اگر حجم پروژه‌ها، ایده‌ها و تاریخچه چت چند ریپازیتوری زیاد شود، ذخیره‌سازی بی‌صدا شکست می‌خورد و اطلاعات کاربر از بین می‌رود.',
        });
      }
    }
  }

  // Check repos directory existence cleanly
  const dirExists = await fs
    .stat(resolveSafeRepoDir(repoId))
    .then((s) => s.isDirectory())
    .catch(() => false);
  if (!dirExists) return empty;

  const sevRank: Record<StaticAuditFinding['severity'], number> = {
    critical: 0,
    high: 1,
    medium: 2,
    low: 3,
  };
  findings.sort((a, b) => sevRank[a.severity] - sevRank[b.severity]);

  return {
    repoId,
    totalFilesScanned,
    totalBytesScanned,
    totalLinesScanned,
    largestFiles,
    findings,
    hasTestFiles,
    scannedAt,
  };
}

export function formatCodeAuditForAI(audit: RepoCodeAudit): string {
  if (!audit || audit.totalFilesScanned === 0) {
    return 'گزارش اسکن استاتیک در دسترس نیست.';
  }
  const lines: string[] = [
    `گزارش اسکن قطعی (استاتیک) روی 100% فایل‌های کد (${audit.totalFilesScanned} فایل | ${audit.totalLinesScanned.toLocaleString('en-US')} خط | ${Math.round(audit.totalBytesScanned / 1024)} KB):`,
    audit.largestFiles.length > 0
      ? `بزرگ‌ترین فایل‌ها:\n${audit.largestFiles
          .slice(0, 8)
          .map((f) => `- ${f.path}: ${Math.round(f.bytes / 1024)} KB (${f.lines} خط)`)
          .join('\n')}`
      : '',
  ];

  if (audit.findings.length === 0) {
    lines.push('یافته‌های استاتیک: الگوی پرریسک مشخصی شناسایی نشد.');
  } else {
    lines.push(
      `یافته‌های قطعی کد (${audit.findings.length} مورد — حتماً با بررسی دقیق کد واقعی تأیید و در لیست ایرادات بیاور):`
    );
    for (const f of audit.findings) {
      const loc = f.line ? `${f.file}:${f.line}` : f.file;
      lines.push(
        `- [${f.severity.toUpperCase()} | ${f.category}] ${f.title} (${loc})\n  شاهد: ${f.evidence}\n  تأثیر: ${f.impact}`
      );
    }
  }

  return lines.filter(Boolean).join('\n\n');
}
