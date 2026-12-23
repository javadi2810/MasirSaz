import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { parseGitHubRepoUrl } from '@/lib/githubUrl';

const execFileAsync = promisify(execFile);

export const REPOS_BASE_DIR = path.resolve(process.cwd(), 'data', 'repos');

const IGNORED_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  'build',
  '.next',
  '.nuxt',
  '.output',
  '.cache',
  'coverage',
  '.turbo',
  '__pycache__',
  '.venv',
  'venv',
]);

const TEXT_EXTENSIONS = new Set([
  '.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs', '.json', '.md', '.mdx',
  '.css', '.scss', '.sass', '.less', '.html', '.htm', '.xml', '.svg', '.yml', '.yaml',
  '.toml', '.sql', '.prisma', '.sh', '.txt', '.py', '.go', '.rs', '.java', '.kt',
  '.swift', '.php', '.rb', '.vue', '.svelte', '.astro', '.graphql', '.gql', '.proto',
]);

export type CommitFileChangeStatus = 'added' | 'modified' | 'deleted' | 'renamed';

export interface CommitChangedFile {
  path: string;
  status: CommitFileChangeStatus;
}

export interface RepoSummary {
  id: string;
  url: string;
  owner: string;
  repo: string;
  branch: string;
  lastSyncedAt: string;
  fileCount: number;
  lastCommit: string;
  commits: Array<{ hash: string; date: string; message: string }>;
  latestCommitFiles?: CommitChangedFile[];
}

export interface TreeEntry {
  path: string;
  name: string;
  type: 'file' | 'dir';
  size?: number;
  changeStatus?: CommitFileChangeStatus;
}


export function parseAndValidateGitHubUrl(rawUrl: string): {
  url: string;
  owner: string;
  repo: string;
  id: string;
} {
  const parsed = parseGitHubRepoUrl(rawUrl);
  if (!parsed) {
    throw new Error(
      'آدرس ریپازیتوری نامعتبر است. مثلاً https://github.com/owner/repo یا owner/repo را وارد کنید.'
    );
  }
  const { url: normalizedUrl, owner, repo } = parsed;
  const id = `${owner}__${repo}`
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .slice(0, 80);
  const hash = crypto.createHash('sha256').update(normalizedUrl.toLowerCase()).digest('hex').slice(0, 8);
  return {
    url: normalizedUrl,
    owner,
    repo,
    id: `${id}_${hash}`,
  };
}

export function resolveSafeRepoDir(repoId: string): string {
  const safeId = String(repoId || '').trim();
  if (!/^[a-z0-9_-]{3,100}$/.test(safeId)) {
    throw new Error('شناسه ریپازیتوری نامعتبر است.');
  }
  const resolved = path.resolve(REPOS_BASE_DIR, safeId);
  if (!resolved.startsWith(REPOS_BASE_DIR + path.sep)) {
    throw new Error('مسیر ریپازیتوری غیرمجاز است.');
  }
  return resolved;
}

export function resolveSafeFileInRepo(repoId: string, relPath: string): {
  repoDir: string;
  filePath: string;
  normalizedRel: string;
} {
  const repoDir = resolveSafeRepoDir(repoId);
  const cleaned = String(relPath || '').replace(/\\/g, '/').replace(/^\/+/, '').trim();
  if (!cleaned || cleaned.includes('\0')) {
    throw new Error('مسیر فایل نامعتبر است.');
  }
  const parts = cleaned.split('/');
  if (parts.some((p) => p === '..' || p === '.git')) {
    throw new Error('دسترسی به این مسیر مجاز نیست.');
  }
  const filePath = path.resolve(repoDir, cleaned);
  if (!filePath.startsWith(repoDir + path.sep)) {
    throw new Error('دسترسی خارج از محدوده ریپازیتوری مجاز نیست.');
  }
  return { repoDir, filePath, normalizedRel: cleaned };
}

function buildGitEnv(githubToken?: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    GIT_TERMINAL_PROMPT: '0',
    GIT_ASKPASS: 'echo',
    LC_ALL: 'C',
  };
  if (githubToken && githubToken.trim()) {
    const cleanToken = githubToken.trim();
    const basic = Buffer.from(`x-access-token:${cleanToken}`).toString('base64');
    env.GIT_CONFIG_COUNT = '1';
    env.GIT_CONFIG_KEY_0 = 'http.https://github.com/.extraheader';
    env.GIT_CONFIG_VALUE_0 = `AUTHORIZATION: basic ${basic}`;
  }
  return env;
}

function formatGitError(err: unknown, context: 'clone' | 'pull' | 'check'): Error {
  const e = err as { stderr?: string; stdout?: string; message?: string; killed?: boolean; code?: string };
  const raw = [e?.stderr, e?.stdout, e?.message].filter(Boolean).join('\n').toLowerCase();

  if (e?.killed || raw.includes('timed out') || raw.includes('etimedout')) {
    return new Error(
      context === 'clone'
        ? 'کلون کردن ریپازیتوری بیش از حد طول کشید. اینترنت یا حجم مخزن را بررسی کنید و دوباره تلاش کنید.'
        : 'ارتباط با گیت‌هاب بیش از حد طول کشید. لطفاً دوباره امتحان کنید.'
    );
  }
  if (
    raw.includes('repository not found') ||
    raw.includes('could not read username') ||
    raw.includes('authentication failed') ||
    raw.includes('invalid username or password') ||
    raw.includes('returned error: 401') ||
    raw.includes('returned error: 403') ||
    raw.includes('permission denied')
  ) {
    return new Error(
      'دسترسی به ریپازیتوری رد شد یا مخزن پیدا نشد. اگر ریپازیتوری خصوصی (Private) است، یک توکن فقط‌خواندنی گیت‌هاب در بخش تنظیمات وارد کنید. اگر عمومی است، نام مالک و ریپازیتوری را چک کنید.'
    );
  }
  if (
    raw.includes('could not resolve host') ||
    raw.includes('failed to connect') ||
    raw.includes('network is unreachable') ||
    raw.includes('connection reset') ||
    raw.includes('unable to access')
  ) {
    return new Error(
      'امکان اتصال سرور به گیت‌هاب وجود نداشت. لطفاً چند لحظه بعد دوباره تلاش کنید.'
    );
  }
  if (raw.includes('not found') && context === 'check') {
    return new Error('ریپازیتوری روی گیت‌هاب پیدا نشد.');
  }
  if (e?.code === 'ENOENT' || raw.includes('spawn git enoent')) {
    return new Error('ابزار git روی سرور در دسترس نیست.');
  }
  return new Error(
    context === 'clone'
      ? 'خطا در کلون کردن ریپازیتوری از گیت‌هاب. آدرس مخزن و دسترسی آن را بررسی کنید.'
      : context === 'pull'
      ? 'خطا در دریافت تغییرات جدید از گیت‌هاب.'
      : 'خطا در بررسی وضعیت گیت‌هاب.'
  );
}

async function runReadOnlyGit(
  args: string[],
  opts: { cwd?: string; githubToken?: string; timeoutMs?: number } = {}
): Promise<string> {
  const { stdout } = await execFileAsync('git', args, {
    cwd: opts.cwd,
    env: buildGitEnv(opts.githubToken),
    shell: false,
    timeout: opts.timeoutMs ?? 60_000,
    maxBuffer: 8 * 1024 * 1024,
  });
  return String(stdout || '').trim();
}

async function pullOrResetReadOnlyClone(repoDir: string, githubToken?: string): Promise<void> {
  try {
    await runReadOnlyGit(['pull', '--ff-only', '--no-edit'], {
      cwd: repoDir,
      githubToken,
    });
  } catch (err) {
    const raw = [
      (err as { stderr?: string })?.stderr,
      (err as { message?: string })?.message,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();

    // If history diverged / force-pushed on remote, re-sync this read-only server mirror cleanly
    if (
      raw.includes('not possible to fast-forward') ||
      raw.includes('divergent branches') ||
      raw.includes('fatal: refusing to merge unrelated') ||
      raw.includes('couldn\'t find remote ref')
    ) {
      const branch = await runReadOnlyGit(['rev-parse', '--abbrev-ref', 'HEAD'], {
        cwd: repoDir,
        timeoutMs: 8_000,
      }).catch(() => 'HEAD');
      await runReadOnlyGit(['fetch', '--depth', '20', 'origin', branch === 'HEAD' ? 'HEAD' : branch], {
        cwd: repoDir,
        githubToken,
      });
      await runReadOnlyGit(['reset', '--hard', 'FETCH_HEAD'], {
        cwd: repoDir,
        timeoutMs: 15_000,
      });
      return;
    }
    throw err;
  }
}

export async function cloneOrPullRepo(
  rawUrl: string,
  githubToken?: string
): Promise<{ summary: RepoSummary; action: 'cloned' | 'pulled' }> {
  const parsed = parseAndValidateGitHubUrl(rawUrl);
  await fs.mkdir(REPOS_BASE_DIR, { recursive: true });
  const repoDir = resolveSafeRepoDir(parsed.id);

  let exists = false;
  try {
    const st = await fs.stat(path.join(repoDir, '.git'));
    exists = st.isDirectory();
  } catch {
    exists = false;
  }

  let action: 'cloned' | 'pulled' = 'cloned';
  if (exists) {
    action = 'pulled';
    try {
      await pullOrResetReadOnlyClone(repoDir, githubToken);
    } catch (err) {
      throw formatGitError(err, 'pull');
    }
  } else {
    // Ensure clean target dir before cloning
    await fs.rm(repoDir, { recursive: true, force: true });
    try {
      await runReadOnlyGit(
        ['clone', '--depth', '20', '--single-branch', '--', parsed.url, repoDir],
        { githubToken, timeoutMs: 75_000 }
      );
    } catch (err) {
      // Remove any broken partial folder so retry starts cleanly
      await fs.rm(repoDir, { recursive: true, force: true }).catch(() => {});
      throw formatGitError(err, 'clone');
    }
  }

  const summary = await buildRepoSummary(parsed.id, parsed.url, parsed.owner, parsed.repo);
  const metaPath = path.join(repoDir, '.masirsaz-meta.json');
  await fs.writeFile(
    metaPath,
    JSON.stringify(
      {
        id: summary.id,
        url: summary.url,
        owner: summary.owner,
        repo: summary.repo,
        lastSyncedAt: summary.lastSyncedAt,
      },
      null,
      2
    ),
    'utf-8'
  );
  return { summary, action };
}

export async function pullExistingRepo(
  repoId: string,
  githubToken?: string
): Promise<RepoSummary> {
  const repoDir = resolveSafeRepoDir(repoId);
  const metaPath = path.join(repoDir, '.masirsaz-meta.json');
  const metaRaw = await fs.readFile(metaPath, 'utf-8').catch(() => null);
  if (!metaRaw) {
    throw new Error('این ریپازیتوری روی سرور یافت نشد. لطفاً دوباره کلون کنید.');
  }
  const meta = JSON.parse(metaRaw) as {
    id: string;
    url: string;
    owner: string;
    repo: string;
  };

  // Validate stored URL before calling pull
  parseAndValidateGitHubUrl(meta.url);

  try {
    await pullOrResetReadOnlyClone(repoDir, githubToken);
  } catch (err) {
    throw formatGitError(err, 'pull');
  }

  const summary = await buildRepoSummary(meta.id, meta.url, meta.owner, meta.repo);
  await fs.writeFile(
    metaPath,
    JSON.stringify(
      {
        id: summary.id,
        url: summary.url,
        owner: summary.owner,
        repo: summary.repo,
        lastSyncedAt: summary.lastSyncedAt,
      },
      null,
      2
    ),
    'utf-8'
  );
  return summary;
}

export interface RemoteUpdateStatus {
  repoId: string;
  url: string;
  branch: string;
  localHash: string;
  remoteHash: string | null;
  hasUpdates: boolean;
  checkedAt: string;
}

/**
 * Strictly read-only remote check via `git ls-remote` — never modifies the working
 * tree, never merges, never pushes. Compares remote branch HEAD with local HEAD.
 */
export async function checkRepoRemoteUpdates(
  repoId: string,
  githubToken?: string
): Promise<RemoteUpdateStatus> {
  const repoDir = resolveSafeRepoDir(repoId);
  const metaPath = path.join(repoDir, '.masirsaz-meta.json');
  const metaRaw = await fs.readFile(/*turbopackIgnore: true*/ metaPath, 'utf-8').catch(() => null);
  if (!metaRaw) {
    throw new Error('این ریپازیتوری روی سرور یافت نشد. لطفاً دوباره کلون کنید.');
  }
  const meta = JSON.parse(metaRaw) as { id: string; url: string };
  parseAndValidateGitHubUrl(meta.url);

  const branch = await runReadOnlyGit(['rev-parse', '--abbrev-ref', 'HEAD'], {
    cwd: repoDir,
    timeoutMs: 8_000,
  }).catch(() => 'main');

  const localHash = await runReadOnlyGit(['rev-parse', 'HEAD'], {
    cwd: repoDir,
    timeoutMs: 8_000,
  });

  let remoteRaw: string;
  try {
    remoteRaw = await runReadOnlyGit(
      ['ls-remote', '--heads', 'origin', branch],
      {
        cwd: repoDir,
        githubToken,
        timeoutMs: 12_000,
      }
    );
  } catch (err) {
    throw formatGitError(err, 'check');
  }

  let remoteHash: string | null = null;
  const firstLine = remoteRaw.split('\n').map((l) => l.trim()).find(Boolean);
  if (firstLine) {
    const candidate = firstLine.split(/\s+/)[0]?.trim();
    if (candidate && /^[0-9a-f]{7,40}$/i.test(candidate)) {
      remoteHash = candidate;
    }
  }

  return {
    repoId: meta.id,
    url: meta.url,
    branch,
    localHash: localHash.slice(0, 7),
    remoteHash: remoteHash ? remoteHash.slice(0, 7) : null,
    hasUpdates: Boolean(remoteHash && localHash && remoteHash.toLowerCase() !== localHash.toLowerCase()),
    checkedAt: new Date().toISOString(),
  };
}

export async function listClonedRepos(): Promise<RepoSummary[]> {
  await fs.mkdir(REPOS_BASE_DIR, { recursive: true });
  const entries = await fs.readdir(REPOS_BASE_DIR, { withFileTypes: true });
  const results: RepoSummary[] = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    try {
      const repoDir = resolveSafeRepoDir(entry.name);
      const metaRaw = await fs.readFile(path.join(repoDir, '.masirsaz-meta.json'), 'utf-8');
      const meta = JSON.parse(metaRaw) as {
        id: string;
        url: string;
        owner: string;
        repo: string;
        lastSyncedAt?: string;
      };
      const summary = await buildRepoSummary(
        meta.id,
        meta.url,
        meta.owner,
        meta.repo,
        meta.lastSyncedAt
      );
      results.push(summary);
    } catch {
      // skip incomplete folders
    }
  }

  return results.sort((a, b) => b.lastSyncedAt.localeCompare(a.lastSyncedAt));
}

export async function getRepoTree(
  repoId: string,
  maxEntries = 400
): Promise<TreeEntry[]> {
  const repoDir = resolveSafeRepoDir(repoId);
  const collected: TreeEntry[] = [];

  async function walk(currentDir: string, depth: number) {
    if (depth > 12 || collected.length >= maxEntries) return;
    const entries = await fs.readdir(currentDir, { withFileTypes: true });
    entries.sort((a, b) => {
      if (a.isDirectory() && !b.isDirectory()) return -1;
      if (!a.isDirectory() && b.isDirectory()) return 1;
      return a.name.localeCompare(b.name);
    });

    for (const entry of entries) {
      if (collected.length >= maxEntries) break;
      if (entry.name === '.masirsaz-meta.json') continue;
      if (entry.isDirectory()) {
        if (IGNORED_DIRS.has(entry.name)) continue;
        const full = path.join(currentDir, entry.name);
        const rel = path.relative(repoDir, full).replace(/\\/g, '/');
        collected.push({ path: rel, name: entry.name, type: 'dir' });
        await walk(full, depth + 1);
      } else if (entry.isFile()) {
        const full = path.join(currentDir, entry.name);
        const rel = path.relative(repoDir, full).replace(/\\/g, '/');
        const st = await fs.stat(full).catch(() => null);
        collected.push({
          path: rel,
          name: entry.name,
          type: 'file',
          size: st?.size,
        });
      }
    }
  }

  await walk(repoDir, 0);
  return collected;
}

export async function readRepoFile(
  repoId: string,
  relPath: string,
  maxBytes = 90_000
): Promise<{ path: string; content: string; truncated: boolean; size: number }> {
  const { filePath, normalizedRel } = resolveSafeFileInRepo(repoId, relPath);
  const st = await fs.stat(/*turbopackIgnore: true*/ filePath);
  if (!st.isFile()) {
    throw new Error('مسیر انتخاب‌شده یک فایل نیست.');
  }

  const readLen = Math.min(st.size, maxBytes);
  const handle = await fs.open(/*turbopackIgnore: true*/ filePath, 'r');
  try {
    const buffer = Buffer.alloc(readLen);
    await handle.read(buffer, 0, readLen, 0);
    if (buffer.includes(0)) {
      throw new Error('این فایل باینری است و قابل نمایش متنی نیست.');
    }
    return {
      path: normalizedRel,
      content: buffer.toString('utf-8'),
      truncated: st.size > maxBytes,
      size: st.size,
    };
  } finally {
    await handle.close();
  }
}

export async function getLatestCommitChanges(
  repoId: string
): Promise<{ commitHash?: string; files: CommitChangedFile[] }> {
  const repoDir = resolveSafeRepoDir(repoId);
  const commitHash = await runReadOnlyGit(['rev-parse', '--short', 'HEAD'], {
    cwd: repoDir,
    timeoutMs: 8_000,
  }).catch(() => undefined);

  if (!commitHash) {
    return { files: [] };
  }

  const hasParent = await runReadOnlyGit(['rev-parse', '--verify', '--quiet', 'HEAD~1'], {
    cwd: repoDir,
    timeoutMs: 6_000,
  })
    .then(() => true)
    .catch(() => false);

  const args = hasParent
    ? ['-c', 'core.quotepath=false', 'diff-tree', '--no-commit-id', '--name-status', '-r', '-m', '--first-parent', 'HEAD']
    : ['-c', 'core.quotepath=false', 'diff-tree', '--no-commit-id', '--name-status', '-r', '--root', 'HEAD'];

  const raw = await runReadOnlyGit(args, {
    cwd: repoDir,
    timeoutMs: 12_000,
  }).catch(() => '');

  const seen = new Map<string, CommitFileChangeStatus>();
  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const parts = trimmed.split('\t');
    const rawStatus = (parts[0] || '').trim().toUpperCase();
    let status: CommitFileChangeStatus;
    let filePath = '';

    if (rawStatus.startsWith('R') || rawStatus.startsWith('C')) {
      status = 'renamed';
      filePath = (parts[2] || parts[1] || '').trim();
    } else if (rawStatus.startsWith('A')) {
      status = 'added';
      filePath = (parts[1] || '').trim();
    } else if (rawStatus.startsWith('D')) {
      status = 'deleted';
      filePath = (parts[1] || '').trim();
    } else {
      status = 'modified';
      filePath = (parts[1] || '').trim();
    }

    const normalized = filePath.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!normalized || normalized === '.masirsaz-meta.json' || normalized.startsWith('.git/')) {
      continue;
    }
    seen.set(normalized, status);
  }

  const order: Record<CommitFileChangeStatus, number> = {
    modified: 0,
    added: 1,
    renamed: 2,
    deleted: 3,
  };

  const files: CommitChangedFile[] = [...seen.entries()]
    .map(([filePath, status]) => ({ path: filePath, status }))
    .sort((a, b) => order[a.status] - order[b.status] || a.path.localeCompare(b.path));

  return { commitHash, files };
}

async function buildRepoSummary(
  id: string,
  url: string,
  owner: string,
  repo: string,
  fallbackSyncedAt?: string
): Promise<RepoSummary> {
  const repoDir = resolveSafeRepoDir(id);
  const branch = await runReadOnlyGit(['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: repoDir }).catch(
    () => 'main'
  );
  const logRaw = await runReadOnlyGit(
    ['log', '-n', '10', '--pretty=format:%h||%cs||%s'],
    { cwd: repoDir }
  ).catch(() => '');

  const commits = logRaw
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [hash = '', date = '', ...msgParts] = line.split('||');
      return { hash, date, message: msgParts.join('||').trim() };
    });

  const [tree, latestChanges] = await Promise.all([
    getRepoTree(id, 5000).catch(() => []),
    getLatestCommitChanges(id).catch(() => ({ files: [] as CommitChangedFile[] })),
  ]);
  const fileCount = tree.filter((t) => t.type === 'file').length;

  return {
    id,
    url,
    owner,
    repo,
    branch,
    lastSyncedAt: fallbackSyncedAt || new Date().toISOString(),
    fileCount,
    lastCommit: commits[0] ? `${commits[0].hash} — ${commits[0].message}` : 'بدون کامیت',
    commits,
    latestCommitFiles: latestChanges.files.slice(0, 120),
  };
}

function isReadableTextFile(relPath: string): boolean {
  const lower = relPath.toLowerCase();
  const base = path.basename(lower);
  if (
    lower.endsWith('package-lock.json') ||
    lower.endsWith('yarn.lock') ||
    lower.endsWith('pnpm-lock.yaml') ||
    base.endsWith('.pem') ||
    base.endsWith('.key') ||
    base.endsWith('.p12') ||
    base.endsWith('.pfx')
  ) {
    return false;
  }
  if (base.startsWith('.env') && base !== '.env.example' && base !== '.env.local.example') {
    return false;
  }
  if (
    base === 'dockerfile' ||
    base === 'readme' ||
    base === '.env.example' ||
    base === '.env.local.example' ||
    base === '.gitignore' ||
    base === '.editorconfig'
  ) {
    return true;
  }
  const ext = path.extname(lower);
  return TEXT_EXTENSIONS.has(ext);
}

const lastAutoSyncAt = new Map<string, number>();
const AUTO_SYNC_INTERVAL_MS = 90_000;

function getContextBudget(provider?: string, deep = true): {
  maxTotalChars: number;
  maxFiles: number;
  perFileLimit: number;
  treeFetchLimit: number;
  treeShowLimit: number;
} {
  const p = String(provider || 'server_gemini').toLowerCase();
  if (p === 'custom') {
    return {
      maxTotalChars: deep ? 100_000 : 70_000,
      maxFiles: deep ? 60 : 40,
      perFileLimit: 15_000,
      treeFetchLimit: 3000,
      treeShowLimit: 1500,
    };
  }
  if (p === 'openai') {
    return {
      maxTotalChars: deep ? 160_000 : 120_000,
      maxFiles: deep ? 100 : 70,
      perFileLimit: 22_000,
      treeFetchLimit: 5000,
      treeShowLimit: 2500,
    };
  }
  if (p === 'anthropic') {
    return {
      maxTotalChars: deep ? 240_000 : 180_000,
      maxFiles: deep ? 150 : 100,
      perFileLimit: 30_000,
      treeFetchLimit: 5000,
      treeShowLimit: 2500,
    };
  }
  // gemini, server_gemini (fast, full small/medium repo coverage without blowing Free Tier TPM)
  return {
    maxTotalChars: deep ? 280_000 : 200_000,
    maxFiles: deep ? 180 : 120,
    perFileLimit: 35_000,
    treeFetchLimit: 5000,
    treeShowLimit: 2500,
  };
}

function isUsefulSourceFile(relPath: string): boolean {
  if (!isReadableTextFile(relPath)) return false;
  const lower = relPath.toLowerCase();
  if (
    lower.endsWith('.min.js') ||
    lower.endsWith('.min.css') ||
    lower.endsWith('.map') ||
    lower.endsWith('.svg') ||
    lower.endsWith('bun.lock') ||
    lower.endsWith('bun.lockb') ||
    lower.endsWith('next-env.d.ts')
  ) {
    return false;
  }
  return true;
}

/**
 * Builds a comprehensive, grounded, and optionally freshly-pulled repository
 * context snapshot for AI calls, scaling automatically with the active provider.
 */
export async function buildRepoContext(
  repoId: string | undefined,
  opts: {
    queryText?: string;
    targetFiles?: string[];
    deep?: boolean;
    provider?: string;
    githubToken?: string;
    autoSync?: boolean;
  } = {}
): Promise<{ text: string; referencedFiles: string[]; headCommitHash?: string }> {
  if (!repoId) {
    return { text: 'هنوز هیچ ریپازیتوری گیت‌هابی کلون نشده است.', referencedFiles: [] };
  }
  let repoDir: string;
  try {
    repoDir = resolveSafeRepoDir(repoId);
    await fs.stat(/*turbopackIgnore: true*/ path.join(repoDir, '.git'));
  } catch {
    return { text: 'ریپازیتوری انتخاب‌شده روی سرور موجود نیست.', referencedFiles: [] };
  }

  // Strictly read the local cloned repository on disk unless caller explicitly opts into autoSync.
  let autoSyncNote = 'خوانده‌شده فقط از نسخه محلی ریپازیتوری (بدون دسترسی مستقیم به گیت‌هاب).';
  if (opts.autoSync === true) {
    const prevSync = lastAutoSyncAt.get(repoId) || 0;
    if (Date.now() - prevSync > AUTO_SYNC_INTERVAL_MS) {
      lastAutoSyncAt.set(repoId, Date.now());
      try {
        await pullExistingRepo(repoId, opts.githubToken);
        autoSyncNote = 'آخرین تغییرات از گیت‌هاب بررسی و همگام‌سازی شد.';
      } catch {
        // Offline, rate-limited, or private repo without token — keep using local clone
      }
    }
  }

  const deep = opts.deep !== false;
  const budget = getContextBudget(opts.provider, deep);
  const tree = await getRepoTree(repoId, budget.treeFetchLimit);
  const files = tree.filter((t) => t.type === 'file').map((t) => t.path);

  const commitsRaw = await runReadOnlyGit(
    ['log', '-n', deep ? '25' : '15', '--pretty=format:%h (%cs) %s'],
    { cwd: repoDir }
  ).catch(() => '');

  const headCommitHash = await runReadOnlyGit(['rev-parse', '--short', 'HEAD'], {
    cwd: repoDir,
  }).catch(() => undefined);

  const recentChangedRaw = await runReadOnlyGit(
    ['log', '-n', deep ? '10' : '6', '--name-only', '--pretty=format:---COMMIT %h %s---'],
    { cwd: repoDir }
  ).catch(() => '');

  const branch = await runReadOnlyGit(['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: repoDir }).catch(
    () => 'main'
  );

  // Ordered priority selection so critical, queried, and changed files always fit first
  const candidateSet = new Set<string>();
  const referencedFiles: string[] = [];

  const tryAdd = (rel: string) => {
    if (candidateSet.size >= budget.maxFiles) return;
    if (files.includes(rel) && isUsefulSourceFile(rel)) {
      candidateSet.add(rel);
    }
  };

  // 1. Explicitly requested target files
  for (const tf of opts.targetFiles || []) {
    const clean = tf.replace(/\\/g, '/').replace(/^\/+/, '').trim();
    if (clean) tryAdd(clean);
  }

  // 2. Exact path / basename matches mentioned in the user's prompt/query
  const query = String(opts.queryText || '').toLowerCase();
  if (query) {
    for (const f of files) {
      if (candidateSet.size >= budget.maxFiles) break;
      const lowerF = f.toLowerCase();
      const base = path.basename(lowerF);
      if (query.includes(lowerF) || (base.length >= 5 && query.includes(base))) {
        tryAdd(f);
      }
    }
  }

  // 3. Core project config, schemas, entry points, and rules
  const priorityFiles = [
    'package.json',
    'README.md',
    'next.config.ts',
    'next.config.js',
    'next.config.mjs',
    'postcss.config.mjs',
    'postcss.config.js',
    'vite.config.ts',
    'tsconfig.json',
    '.env.example',
    'firestore.rules',
    'src/db/schema.ts',
    'prisma/schema.prisma',
    'src/types.ts',
    'src/app/layout.tsx',
    'src/app/page.tsx',
    'src/app/globals.css',
    'src/App.tsx',
    'server.ts',
  ];
  for (const pf of priorityFiles) {
    tryAdd(pf);
  }

  // 4. Recently modified files in latest commits
  if (recentChangedRaw) {
    const changedLines = recentChangedRaw
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('---COMMIT '));
    for (const rel of changedLines) {
      tryAdd(rel);
    }
  }

  // 5. Keyword-matched files from user query
  if (query) {
    const tokens = query
      .split(/[\s,،.:;()\[\]"'`/\\?!؟]+/)
      .map((t) => t.trim())
      .filter((t) => t.length >= 3);
    for (const f of files) {
      if (candidateSet.size >= budget.maxFiles) break;
      if (!isUsefulSourceFile(f)) continue;
      const lowerF = f.toLowerCase();
      if (tokens.some((tok) => lowerF.includes(tok))) {
        candidateSet.add(f);
      }
    }
  }

  // 6. High-value architectural files (API routes, server helpers, auth, security, middleware, schemas)
  for (const f of files) {
    if (candidateSet.size >= budget.maxFiles) break;
    const lower = f.toLowerCase();
    if (
      isUsefulSourceFile(f) &&
      (lower.includes('/api/') ||
        lower.includes('/server/') ||
        lower.includes('auth') ||
        lower.includes('middleware') ||
        lower.includes('schema') ||
        lower.includes('security') ||
        lower.includes('rules') ||
        lower.includes('sitemap') ||
        lower.includes('robots') ||
        lower.includes('/lib/'))
    ) {
      candidateSet.add(f);
    }
  }

  // 7. Primary application directories & root files
  for (const f of files) {
    if (candidateSet.size >= budget.maxFiles) break;
    if (
      isUsefulSourceFile(f) &&
      (f.startsWith('src/') ||
        f.startsWith('app/') ||
        f.startsWith('pages/') ||
        f.startsWith('components/') ||
        f.startsWith('lib/') ||
        f.startsWith('server/') ||
        !f.includes('/'))
    ) {
      candidateSet.add(f);
    }
  }

  // 8. Every remaining readable source file anywhere in the repo (100% coverage)
  for (const f of files) {
    if (candidateSet.size >= budget.maxFiles) break;
    if (isUsefulSourceFile(f)) {
      candidateSet.add(f);
    }
  }

  const snippets: string[] = [];
  const truncatedFiles: string[] = [];
  let totalChars = 0;

  for (const rel of candidateSet) {
    if (!isUsefulSourceFile(rel) || totalChars >= budget.maxTotalChars) continue;
    try {
      const f = await readRepoFile(repoId, rel, Math.min(120_000, budget.perFileLimit + 4_000));
      const allowed = Math.min(budget.perFileLimit, budget.maxTotalChars - totalChars);
      const piece = f.content.slice(0, allowed);
      const isCut = f.truncated || f.content.length > allowed;
      if (isCut) truncatedFiles.push(rel);
      snippets.push(
        `--- FILE: ${rel}${isCut ? ' [TRUNCATED]' : ' [FULL]'} ---\n${piece}`
      );
      referencedFiles.push(rel);
      totalChars += piece.length;
    } catch {
      // skip unreadable/binary
    }
  }

  const unreadableOrOmittedCount = Math.max(0, files.length - referencedFiles.length);

  const text = [
    `Branch: ${branch}`,
    headCommitHash ? `HEAD Commit: ${headCommitHash}` : '',
    autoSyncNote ? `Source: ${autoSyncNote}` : '',
    `Coverage: ${files.length} files discovered${tree.length >= budget.treeFetchLimit ? ' (tree capped)' : ''} | ${referencedFiles.length} files loaded with code (${totalChars.toLocaleString('en-US')} chars)${unreadableOrOmittedCount > 0 ? ` | ${unreadableOrOmittedCount} files listed in tree only` : ' | 100% of readable files loaded'}`,
    truncatedFiles.length > 0 ? `Truncated large files: ${truncatedFiles.slice(0, 20).join(', ')}` : '',
    `Recent commits:\n${commitsRaw || 'N/A'}`,
    recentChangedRaw ? `Recently modified files in latest commits:\n${recentChangedRaw.slice(0, 6_000)}` : '',
    `Full file tree:\n${files.slice(0, budget.treeShowLimit).join('\n')}`,
    snippets.length > 0 ? `\nActual source files:\n${snippets.join('\n\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  return { text, referencedFiles, headCommitHash };
}

/**
 * Parses relative and `@/`/`~/` imports from a source file and resolves them
 * against the local cloned repository file list (no external/GitHub access).
 */
export function resolveLocalImports(
  sourceFilePath: string,
  sourceContent: string,
  allFilePaths: Set<string>,
  maxImports = 25
): string[] {
  const importRegex =
    /(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
  const specifiers = new Set<string>();
  let match: RegExpExecArray | null;
  while ((match = importRegex.exec(sourceContent)) !== null) {
    const spec = (match[1] || match[2] || '').trim();
    if (spec.startsWith('./') || spec.startsWith('../') || spec.startsWith('@/') || spec.startsWith('~/')) {
      specifiers.add(spec);
    }
  }

  const dir = path.posix.dirname(sourceFilePath.replace(/\\/g, '/'));
  const candidateExts = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.css', '.scss', '.json'];
  const indexExts = ['/index.ts', '/index.tsx', '/index.js', '/index.jsx'];
  const resolved: string[] = [];
  const seen = new Set<string>();

  for (const spec of specifiers) {
    if (resolved.length >= maxImports) break;
    const baseCandidates: string[] = [];
    if (spec.startsWith('@/') || spec.startsWith('~/')) {
      const stripped = spec.slice(2);
      baseCandidates.push(`src/${stripped}`, stripped);
    } else {
      baseCandidates.push(path.posix.normalize(path.posix.join(dir, spec)));
    }

    let found: string | null = null;
    for (const base of baseCandidates) {
      for (const ext of candidateExts) {
        const cand = base + ext;
        if (allFilePaths.has(cand)) {
          found = cand;
          break;
        }
      }
      if (found) break;
      for (const idx of indexExts) {
        const cand = base + idx;
        if (allFilePaths.has(cand)) {
          found = cand;
          break;
        }
      }
      if (found) break;
    }

    if (found && found !== sourceFilePath && !seen.has(found)) {
      seen.add(found);
      resolved.push(found);
    }
  }

  return resolved;
}
