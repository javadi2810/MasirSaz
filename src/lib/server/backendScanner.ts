import type {
  BackendConnectionStatus,
  BackendDetectedEndpoint,
  BackendDetectedPart,
  BackendPartKind,
  BackendScanFrontendFile,
  BackendScanSnapshot,
} from '@/types';
import { getRepoTree, readRepoFile } from '@/lib/server/gitService';

const CODE_EXTENSIONS = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs|py|go|php|rb|sql|prisma|graphql|gql)$/i;

function isNextApiRoute(filePath: string): boolean {
  return /(^|\/)(src\/)?app\/api\/.+\/route\.(ts|tsx|js|jsx|mjs)$/.test(filePath) ||
    /(^|\/)(src\/)?pages\/api\/.+\.(ts|tsx|js|jsx|mjs)$/.test(filePath);
}

function nextRoutePathFromFile(filePath: string): string {
  const appMatch = filePath.match(/(?:^|\/)(?:src\/)?app(\/api\/.+)\/route\.(?:ts|tsx|js|jsx|mjs)$/);
  if (appMatch) {
    return appMatch[1].replace(/\/+/g, '/');
  }
  const pagesMatch = filePath.match(/(?:^|\/)(?:src\/)?pages(\/api\/.+)\.(?:ts|tsx|js|jsx|mjs)$/);
  if (pagesMatch) {
    return pagesMatch[1].replace(/\/index$/, '').replace(/\/+/g, '/') || '/api';
  }
  return '/api';
}

function isDatabaseFile(filePath: string): boolean {
  return (
    /(^|\/)(schema|db|database|drizzle|prisma|models?|migrations?|seeds?|supabase|firestore)\b/i.test(filePath) ||
    /\.(prisma|sql)$/i.test(filePath)
  );
}

function isAuthFile(filePath: string): boolean {
  return /(^|\/)(auth|oauth|session|jwt|login|clerk|nextauth|passport)\b/i.test(filePath);
}

function isMiddlewareFile(filePath: string): boolean {
  return /(^|\/)(middleware|proxy)\.(ts|tsx|js|jsx|mjs)$/i.test(filePath);
}

function isBackendServiceFile(filePath: string): boolean {
  if (/\.(test|spec)\./i.test(filePath)) return false;
  if (/(^|\/)(src\/)?lib\/server\//.test(filePath)) return true;
  if (/(^|\/)(server|backend|api|controllers?|services?|routes?|repositories?|workers?|cron|jobs?)\//.test(filePath)) {
    return !isFrontendUiFile(filePath);
  }
  if (/(^|\/)(server|app\.server|index\.server|main\.py|app\.py|manage\.py|main\.go|artisan)\b/i.test(filePath)) {
    return true;
  }
  return false;
}

function isFrontendUiFile(filePath: string): boolean {
  if (isNextApiRoute(filePath)) return false;
  if (/\.(test|spec)\./i.test(filePath)) return false;
  if (/(^|\/)(src\/)?lib\/server\//.test(filePath)) return false;
  if (/(^|\/)(src\/)?(components|views|screens|pages)\//.test(filePath)) {
    return /\.(tsx|jsx|vue|svelte|astro)$/i.test(filePath);
  }
  if (/(^|\/)(src\/)?app\/.+\/(page|layout)\.(tsx|jsx|ts|js)$/i.test(filePath)) {
    return true;
  }
  if (/(^|\/)(src\/)?lib\/(api|client|storage|hooks?)\.(ts|tsx|js|jsx)$/i.test(filePath)) {
    return true;
  }
  if (/(^|\/)(src\/)?hooks\/.+\.(ts|tsx|js|jsx)$/i.test(filePath)) {
    return true;
  }
  return false;
}

function extractNextRouteMethods(content: string): string[] {
  const methods = new Set<string>();
  const regex = /export\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD)\b/g;
  const constRegex = /export\s+const\s+(GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD)\s*=/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(content))) methods.add(m[1]);
  while ((m = constRegex.exec(content))) methods.add(m[1]);
  if (methods.size === 0 && /export\s+default\s+/.test(content)) {
    methods.add('HANDLER');
  }
  return Array.from(methods);
}

function extractExpressRoutes(content: string): Array<{ method: string; path: string }> {
  const found: Array<{ method: string; path: string }> = [];
  const regex = /\b(?:app|router|server)\.(get|post|put|patch|delete|all)\s*\(\s*['"`]([^'"`]+)['"`]/gi;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(content))) {
    const method = m[1].toUpperCase();
    const routePath = m[2].trim();
    if (routePath.startsWith('/')) {
      found.push({ method, path: routePath });
    }
  }
  return found;
}

function extractCalledApiPaths(content: string): string[] {
  const found = new Set<string>();
  // Match fetch('/api/...'), fetch(`/api/...`), axios.get('/api/...')
  const regex = /['"`](\/api\/[a-zA-Z0-9_\-/${}[\]:.]*?)['"`]/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(content))) {
    const raw = m[1].split('?')[0].replace(/\/+$/, '');
    if (raw.length > 4) {
      found.add(raw);
    }
  }
  return Array.from(found);
}

function normalizeEndpointForMatch(ep: string): string {
  return ep
    .replace(/\$\{[^}]+\}/g, '*')
    .replace(/\[[^\]]+\]/g, '*')
    .replace(/:[a-zA-Z0-9_]+/g, '*')
    .replace(/\/+$/, '')
    .toLowerCase();
}

function endpointMatches(called: string, declared: string): boolean {
  const c = normalizeEndpointForMatch(called);
  const d = normalizeEndpointForMatch(declared);
  if (c === d) return true;
  const cParts = c.split('/').filter(Boolean);
  const dParts = d.split('/').filter(Boolean);
  if (cParts.length !== dParts.length) return false;
  return cParts.every((part, i) => part === '*' || dParts[i] === '*' || part === dParts[i]);
}

function detectExternalBackendUsage(content: string): boolean {
  return /\b(supabase|firebase|firestore|getDocs|setDoc|addDoc|onSnapshot|prisma|drizzle|mongoose|convex|appwrite|trpc|useQuery|useMutation)\b/.test(
    content
  );
}

function detectLocalStorageUsage(content: string): boolean {
  return /\b(localStorage|sessionStorage|indexedDB)\b/.test(content);
}

function detectStackFromPackageJson(pkgContent: string, allFiles: string[]): string[] {
  const stack = new Set<string>();
  let deps: Record<string, string> = {};
  try {
    const parsed = JSON.parse(pkgContent) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    deps = { ...(parsed.dependencies || {}), ...(parsed.devDependencies || {}) };
  } catch {
    // ignore invalid json
  }

  if (deps.next) stack.add('Next.js');
  if (deps.react && !deps.next) stack.add('React');
  if (deps.vite) stack.add('Vite');
  if (deps.express) stack.add('Express');
  if (deps.fastify) stack.add('Fastify');
  if (deps.hono) stack.add('Hono');
  if (deps.koa) stack.add('Koa');
  if (deps['@nestjs/core']) stack.add('NestJS');
  if (deps.prisma || deps['@prisma/client']) stack.add('Prisma ORM');
  if (deps['drizzle-orm']) stack.add('Drizzle ORM');
  if (deps.mongoose || deps.mongodb) stack.add('MongoDB');
  if (deps.pg || deps.postgres) stack.add('PostgreSQL');
  if (deps.mysql2 || deps.mysql) stack.add('MySQL');
  if (deps['better-sqlite3'] || deps.sqlite3) stack.add('SQLite');
  if (deps['@supabase/supabase-js']) stack.add('Supabase');
  if (deps.firebase || deps['firebase-admin']) stack.add('Firebase');
  if (deps['@trpc/server'] || deps['@trpc/client']) stack.add('tRPC');
  if (deps.graphql) stack.add('GraphQL');
  if (deps['next-auth'] || deps['@auth/core']) stack.add('NextAuth / Auth.js');
  if (deps['@clerk/nextjs']) stack.add('Clerk Auth');
  if (deps['socket.io'] || deps.ws) stack.add('WebSocket');
  if (deps.zod) stack.add('Zod');
  if (deps['@google/genai'] || deps.openai || deps['@anthropic-ai/sdk']) stack.add('AI SDK');

  if (allFiles.some((f) => /\.py$/i.test(f))) stack.add('Python');
  if (allFiles.some((f) => /\.go$/i.test(f))) stack.add('Go');
  if (allFiles.some((f) => /\.php$/i.test(f))) stack.add('PHP');
  if (allFiles.some((f) => /\.prisma$/i.test(f))) stack.add('Prisma Schema');
  if (allFiles.some((f) => /\.sql$/i.test(f))) stack.add('SQL');

  return Array.from(stack);
}

function summarizeBackendFile(kind: BackendPartKind, filePath: string, methods?: string[]): string {
  if (kind === 'api_route') {
    const route = nextRoutePathFromFile(filePath);
    return methods && methods.length > 0
      ? `Endpoint ${methods.join(', ')} روی مسیر ${route}`
      : `مسیر API در ${route}`;
  }
  if (kind === 'database') return 'تعریف اسکیما، مدل داده یا اتصال پایگاه‌داده';
  if (kind === 'auth') return 'احراز هویت، نشست کاربر یا مدیریت دسترسی';
  if (kind === 'middleware') return 'میان‌افزار بررسی درخواست‌ها، مسیرها یا دسترسی‌ها';
  if (kind === 'service') return 'منطق سمت سرور، سرویس یا ارتباط با ابزارهای خارجی';
  if (kind === 'storage') return 'مدیریت فایل، آپلود یا ذخیره‌سازی داده';
  return 'فایل پیکربندی یا اتصال سمت سرور';
}

export async function scanRepoBackendConnections(repoId: string): Promise<BackendScanSnapshot> {
  const tree = await getRepoTree(repoId, 5000);
  const allFiles = tree.filter((entry) => entry.type === 'file').map((entry) => entry.path);
  const allPaths = new Set(allFiles);

  let pkgContent = '';
  if (allPaths.has('package.json')) {
    try {
      pkgContent = (await readRepoFile(repoId, 'package.json', 30_000)).content;
    } catch {
      // ignore
    }
  }

  const stack = detectStackFromPackageJson(pkgContent, allFiles);
  const endpoints: BackendDetectedEndpoint[] = [];
  const backendParts: BackendDetectedPart[] = [];
  const backendPartMap = new Map<string, BackendDetectedPart>();
  const frontendRaw: Array<{
    filePath: string;
    calledEndpoints: string[];
    usesLocalStorage: boolean;
    usesExternalBackend: boolean;
  }> = [];

  // 1. Inspect backend files (bounded for speed)
  const codeFiles = allFiles.filter((f) => CODE_EXTENSIONS.test(f));
  const candidateBackendFiles = codeFiles.filter(
    (f) =>
      isNextApiRoute(f) ||
      isDatabaseFile(f) ||
      isAuthFile(f) ||
      isMiddlewareFile(f) ||
      isBackendServiceFile(f)
  );

  for (const filePath of candidateBackendFiles.slice(0, 120)) {
    let content = '';
    try {
      content = (await readRepoFile(repoId, filePath, 40_000)).content;
    } catch {
      continue;
    }

    let kind: BackendPartKind = 'service';
    let methods: string[] | undefined;

    if (isNextApiRoute(filePath)) {
      kind = 'api_route';
      methods = extractNextRouteMethods(content);
      const routePath = nextRoutePathFromFile(filePath);
      for (const method of methods) {
        endpoints.push({ method, path: routePath, filePath, calledBy: [] });
      }
    } else if (isDatabaseFile(filePath)) {
      kind = 'database';
    } else if (isAuthFile(filePath)) {
      kind = 'auth';
    } else if (isMiddlewareFile(filePath)) {
      kind = 'middleware';
    } else {
      const expressRoutes = extractExpressRoutes(content);
      if (expressRoutes.length > 0) {
        kind = 'api_route';
        methods = Array.from(new Set(expressRoutes.map((r) => r.method)));
        for (const r of expressRoutes) {
          endpoints.push({ method: r.method, path: r.path, filePath, calledBy: [] });
        }
      }
    }

    const label = filePath.split('/').pop() || filePath;
    const part: BackendDetectedPart = {
      id: `bp_${backendParts.length + 1}`,
      kind,
      label,
      filePath,
      summary: summarizeBackendFile(kind, filePath, methods),
      methods,
      connectedFrontends: [],
    };
    backendParts.push(part);
    backendPartMap.set(filePath, part);
  }

  // 2. Inspect frontend files (UI + client API helpers)
  const candidateFrontendFiles = codeFiles.filter((f) => isFrontendUiFile(f)).slice(0, 140);
  const apiHelperCalls = new Map<string, string[]>(); // helper file -> endpoints called

  // Also track which frontend files import a client api helper like lib/api.ts
  const frontendContents = new Map<string, string>();
  for (const filePath of candidateFrontendFiles) {
    try {
      const content = (await readRepoFile(repoId, filePath, 40_000)).content;
      frontendContents.set(filePath, content);
      const called = extractCalledApiPaths(content);
      if (/(^|\/)(src\/)?lib\/(api|client)\.(ts|tsx|js|jsx)$/.test(filePath) && called.length > 0) {
        apiHelperCalls.set(filePath, called);
      }
    } catch {
      // ignore
    }
  }

  // Map exported helper function names from lib/api.ts so components importing them show real connections
  const helperFnToEndpoint = new Map<string, string[]>();
  for (const [helperPath, content] of frontendContents.entries()) {
    if (!apiHelperCalls.has(helperPath)) continue;
    const fnRegex = /export\s+(?:async\s+)?function\s+([a-zA-Z0-9_]+)\s*\([^)]*\)[\s\S]{0,600}?(['"`]\/api\/[^'"`?]+)/g;
    let m: RegExpExecArray | null;
    while ((m = fnRegex.exec(content))) {
      const fnName = m[1];
      const ep = m[2].replace(/^['"`]/, '').replace(/\/+$/, '');
      const existing = helperFnToEndpoint.get(fnName) || [];
      if (!existing.includes(ep)) existing.push(ep);
      helperFnToEndpoint.set(fnName, existing);
    }
  }

  for (const [filePath, content] of frontendContents.entries()) {
    const calledSet = new Set(extractCalledApiPaths(content));
    // Resolve indirect calls through exported helper functions (e.g., lib/api.ts)
    for (const [fnName, eps] of helperFnToEndpoint.entries()) {
      if (new RegExp(`\\b${fnName}\\s*\\(`).test(content)) {
        eps.forEach((ep) => calledSet.add(ep));
      }
    }
    const calledEndpoints = Array.from(calledSet);
    const usesLocalStorage = detectLocalStorageUsage(content);
    const usesExternalBackend = detectExternalBackendUsage(content);

    frontendRaw.push({
      filePath,
      calledEndpoints,
      usesLocalStorage,
      usesExternalBackend,
    });

    // Attach callers back onto matching detected endpoints & backend parts
    for (const calledEp of calledEndpoints) {
      for (const ep of endpoints) {
        if (endpointMatches(calledEp, ep.path)) {
          if (!ep.calledBy.includes(filePath)) {
            ep.calledBy.push(filePath);
          }
          const bp = backendPartMap.get(ep.filePath);
          if (bp && !bp.connectedFrontends.includes(filePath)) {
            bp.connectedFrontends.push(filePath);
          }
        }
      }
    }
  }

  const frontendFiles: BackendScanFrontendFile[] = frontendRaw.map((f) => {
    const hasServerCall = f.calledEndpoints.length > 0 || f.usesExternalBackend;
    let status: BackendConnectionStatus = 'disconnected';
    if (hasServerCall && !f.usesLocalStorage) {
      status = 'connected';
    } else if (hasServerCall && f.usesLocalStorage) {
      status = 'partial';
    }
    return { ...f, status };
  });

  const hasDatabase = backendParts.some((p) => p.kind === 'database');
  const hasAuth = backendParts.some((p) => p.kind === 'auth');
  const hasApiRoutes = endpoints.length > 0;

  return {
    stack,
    hasDatabase,
    hasAuth,
    hasApiRoutes,
    endpoints: endpoints.slice(0, 120),
    backendParts: backendParts.slice(0, 120),
    frontendFiles: frontendFiles.slice(0, 120),
    stats: {
      endpointCount: endpoints.length,
      backendFileCount: backendParts.length,
      connectedFrontendCount: frontendFiles.filter((f) => f.status === 'connected').length,
      partialFrontendCount: frontendFiles.filter((f) => f.status === 'partial').length,
      disconnectedFrontendCount: frontendFiles.filter((f) => f.status === 'disconnected').length,
    },
    scannedAt: new Date().toISOString(),
  };
}

export function formatBackendScanForAI(scan: BackendScanSnapshot): string {
  const lines: string[] = [];
  lines.push(`پشته فنی شناسایی‌شده: ${scan.stack.length > 0 ? scan.stack.join(', ') : 'نامشخص'}`);
  lines.push(
    `آمار واقعی اسکن کد: ${scan.stats.backendFileCount} فایل بک‌اند | ${scan.stats.endpointCount} اندپوینت API | دیتابیس: ${scan.hasDatabase ? 'دارد' : 'ندارد'} | احراز هویت: ${scan.hasAuth ? 'دارد' : 'ندارد'}`
  );
  lines.push(
    `وضعیت اتصال فایل‌های فرانت‌اند: ${scan.stats.connectedFrontendCount} متصل | ${scan.stats.partialFrontendCount} ناقص/ترکیبی با localStorage | ${scan.stats.disconnectedFrontendCount} بدون اتصال به بک‌اند`
  );

  if (scan.endpoints.length > 0) {
    lines.push('\n--- اندپوینت‌های واقعی بک‌اند ---');
    for (const ep of scan.endpoints.slice(0, 60)) {
      const callers = ep.calledBy.length > 0 ? ` ← صدا زده شده توسط: ${ep.calledBy.slice(0, 5).join(', ')}` : ' ← هنوز توسط فرانت‌اند صدا زده نشده';
      lines.push(`- ${ep.method} ${ep.path} (${ep.filePath})${callers}`);
    }
  }

  const nonRouteParts = scan.backendParts.filter((p) => p.kind !== 'api_route');
  if (nonRouteParts.length > 0) {
    lines.push('\n--- سایر فایل‌های بک‌اند (دیتابیس/سرویس/احراز هویت/میان‌افزار) ---');
    for (const p of nonRouteParts.slice(0, 50)) {
      lines.push(`- [${p.kind}] ${p.filePath} — ${p.summary}`);
    }
  }

  if (scan.frontendFiles.length > 0) {
    lines.push('\n--- وضعیت اتصال صفحات و کامپوننت‌های فرانت‌اند ---');
    for (const ff of scan.frontendFiles.slice(0, 60)) {
      const tags: string[] = [];
      if (ff.calledEndpoints.length > 0) tags.push(`API: ${ff.calledEndpoints.slice(0, 5).join(', ')}`);
      if (ff.usesExternalBackend) tags.push('SDK دیتابیس/بک‌اند خارجی');
      if (ff.usesLocalStorage) tags.push('localStorage/ذخیره محلی');
      lines.push(`- [${ff.status}] ${ff.filePath}${tags.length > 0 ? ` (${tags.join(' | ')})` : ' (بدون اتصال سروری)'}`);
    }
  }

  return lines.join('\n');
}
