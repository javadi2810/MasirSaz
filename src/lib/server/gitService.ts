import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { parseGitHubRepoUrl } from '@/lib/githubUrl';
import {
  downloadRepoViaGitHubApi,
  fetchGitHubRemoteHeadSha,
  type StoredCommitEntry,
} from './githubArchive';

const execFileAsync = promisify(execFile);

function resolveInitialReposBaseDir(): string {
  const custom = process.env.MASIRSAZ_REPOS_DIR?.trim();
  if (custom) {
    return path.resolve(custom);
  }
  const isServerless = Boolean(
    process.env.VERCEL ||
      process.env.AWS_LAMBDA_FUNCTION_NAME ||
      process.env.LAMBDA_TASK_ROOT ||
      process.env.NETLIFY
  );
  if (isServerless) {
    return path.join(os.tmpdir(), 'masirsaz-repos');
  }
  const defaultDir = path.resolve(process.cwd(), 'data', 'repos');
  try {
    fsSync.mkdirSync(defaultDir, { recursive: true });
    fsSync.accessSync(defaultDir, fsSync.constants.W_OK);
    return defaultDir;
  } catch {
    return path.join(os.tmpdir(), 'masirsaz-repos');
  }
}

export let REPOS_BASE_DIR = resolveInitialReposBaseDir();

async function ensureWritableReposBaseDir(): Promise<string> {
  try {
    await fs.mkdir(REPOS_BASE_DIR, { recursive: true });
    await fs.access(REPOS_BASE_DIR, fsSync.constants.W_OK);
    return REPOS_BASE_DIR;
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === 'EROFS' || code === 'EACCES' || code === 'EPERM') {
      const tmpBase = path.join(os.tmpdir(), 'masirsaz-repos');
      await fs.mkdir(tmpBase, { recursive: true });
      REPOS_BASE_DIR = tmpBase;
      return REPOS_BASE_DIR;
    }
    throw err;
  }
}

interface StoredRepoMeta {
  id: string;
  url: string;
  owner: string;
  repo: string;
  lastSyncedAt?: string;
  mode?: 'git' | 'github_api';
  branch?: string;
  headSha?: string;
  commits?: StoredCommitEntry[];
  latestCommitFiles?: CommitChangedFile[];
}

function isGitUnavailableError(err: unknown): boolean {
  const e = err as { code?: string; message?: string };
  const raw = String(e?.message || '').toLowerCase();
  return e?.code === 'ENOENT' || raw.includes('spawn git enoent');
}

async function readStoredRepoMeta(repoDir: string): Promise<StoredRepoMeta | null> {
  try {
    const raw = await fs.readFile(path.join(repoDir, '.masirsaz-meta.json'), 'utf-8');
    return JSON.parse(raw) as StoredRepoMeta;
  } catch {
    return null;
  }
}

async function hasGitDirectory(repoDir: string): Promise<boolean> {
  try {
    const st = await fs.stat(/*turbopackIgnore: true*/ path.join(repoDir, '.git'));
    return st.isDirectory();
  } catch {
    return false;
  }
}

let cachedHasGitBinary: boolean | null = null;
async function isGitBinaryAvailable(): Promise<boolean> {
  if (cachedHasGitBinary !== null) return cachedHasGitBinary;
  try {
    await execFileAsync('git', ['--version'], { timeout: 5_000, shell: false });
    cachedHasGitBinary = true;
  } catch {
    cachedHasGitBinary = false;
  }
  return cachedHasGitBinary;
}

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

const repoLocks = new Map<string, Promise<unknown>>();

async function withRepoLock<T>(repoId: string, task: () => Promise<T>): Promise<T> {
  const previous = repoLocks.get(repoId) || Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const chained = previous.catch(() => undefined).then(() => gate);
  repoLocks.set(repoId, chained);
  await previous.catch(() => undefined);
  try {
    return await task();
  } finally {
    release();
    if (repoLocks.get(repoId) === chained) {
      repoLocks.delete(repoId);
    }
  }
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

function getRawGitErrorText(err: unknown): string {
  const e = err as { stderr?: string; stdout?: string; message?: string };
  return [e?.stderr, e?.stdout, e?.message].filter(Boolean).join('\n').toLowerCase();
}

function isAuthOrNotFoundGitError(err: unknown): boolean {
  const raw = getRawGitErrorText(err);
  return (
    raw.includes('repository not found') ||
    raw.includes('could not read username') ||
    raw.includes('authentication failed') ||
    raw.includes('invalid username or password') ||
    raw.includes('bad credentials') ||
    raw.includes('returned error: 401') ||
    raw.includes('returned error: 403') ||
    raw.includes('permission denied')
  );
}

function isHttp2OrTlsTransientError(err: unknown): boolean {
  const raw = getRawGitErrorText(err);
  return (
    raw.includes('http2 framing layer') ||
    raw.includes('curl 92') ||
    raw.includes('curl 56') ||
    raw.includes('curl 16') ||
    raw.includes('gnutls_handshake') ||
    raw.includes('rpc failed') ||
    raw.includes('early eof')
  );
}

function sanitizeGitStderr(err: unknown, githubToken?: string): string {
  const e = err as { stderr?: string; message?: string };
  let text = String(e?.stderr || e?.message || '')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('Cloning into') && !l.startsWith('Command failed:'))
    .slice(0, 2)
    .join(' | ');
  if (githubToken && githubToken.trim()) {
    text = text.split(githubToken.trim()).join('[TOKEN]');
  }
  text = text.replace(/AUTHORIZATION:\s*basic\s+[A-Za-z0-9+/=]+/gi, 'AUTHORIZATION: [REDACTED]');
  return text.slice(0, 180);
}

function formatGitError(
  err: unknown,
  context: 'clone' | 'pull' | 'check',
  opts?: { githubToken?: string; hadToken?: boolean }
): Error {
  const e = err as { stderr?: string; stdout?: string; message?: string; killed?: boolean; code?: string };
  const raw = getRawGitErrorText(err);

  if (e?.killed || raw.includes('timed out') || raw.includes('etimedout')) {
    return new Error(
      context === 'clone'
        ? 'کلون کردن ریپازیتوری بیش از حد طول کشید. اینترنت یا حجم مخزن را بررسی کنید و دوباره تلاش کنید.'
        : 'ارتباط با گیت‌هاب بیش از حد طول کشید. لطفاً دوباره امتحان کنید.'
    );
  }
  if (isAuthOrNotFoundGitError(err)) {
    return new Error(
      opts?.hadToken
        ? 'دسترسی به ریپازیتوری رد شد یا مخزن پیدا نشد. توکن گیت‌هاب ذخیره‌شده در تنظیمات را بررسی/به‌روز کنید (یا اگر مخزن عمومی است آن را پاک کنید).'
        : 'دسترسی به ریپازیتوری رد شد یا مخزن پیدا نشد. اگر ریپازیتوری خصوصی (Private) است، یک توکن فقط‌خواندنی گیت‌هاب در بخش تنظیمات وارد کنید. اگر عمومی است، نام مالک و ریپازیتوری را چک کنید.'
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
  const detail = sanitizeGitStderr(err, opts?.githubToken);
  const base =
    context === 'clone'
      ? 'خطا در کلون کردن ریپازیتوری از گیت‌هاب. آدرس مخزن و دسترسی آن را بررسی کنید.'
      : context === 'pull'
      ? 'خطا در دریافت تغییرات جدید از گیت‌هاب.'
      : 'خطا در بررسی وضعیت گیت‌هاب.';
  return new Error(detail ? `${base} (${detail})` : base);
}

async function runReadOnlyGit(
  args: string[],
  opts: { cwd?: string; githubToken?: string; timeoutMs?: number } = {}
): Promise<string> {
  const execOpts = {
    cwd: opts.cwd,
    env: buildGitEnv(opts.githubToken),
    shell: false as const,
    timeout: opts.timeoutMs ?? 60_000,
    maxBuffer: 8 * 1024 * 1024,
  };
  try {
    const { stdout } = await execFileAsync('git', args, execOpts);
    return String(stdout || '').trim();
  } catch (err) {
    if (isHttp2OrTlsTransientError(err) && !args.includes('http.version=HTTP/1.1')) {
      const { stdout } = await execFileAsync(
        'git',
        ['-c', 'http.version=HTTP/1.1', ...args],
        execOpts
      );
      return String(stdout || '').trim();
    }
    throw err;
  }
}

async function cloneIntoDir(
  url: string,
  targetDir: string,
  githubToken?: string
): Promise<{ tokenIgnored: boolean }> {
  try {
    await runReadOnlyGit(
      ['clone', '--depth', '20', '--single-branch', '--', url, targetDir],
      { githubToken, timeoutMs: 75_000 }
    );
    return { tokenIgnored: false };
  } catch (err) {
    // If a stale/expired token was saved locally (common on mobile), retry once anonymously for public repos
    if (githubToken && githubToken.trim() && isAuthOrNotFoundGitError(err)) {
      await fs.rm(targetDir, { recursive: true, force: true }).catch(() => {});
      try {
        await runReadOnlyGit(
          ['clone', '--depth', '20', '--single-branch', '--', url, targetDir],
          { timeoutMs: 75_000 }
        );
        return { tokenIgnored: true };
      } catch {
        throw err;
      }
    }
    throw err;
  }
}

async function pullOrResetReadOnlyClone(
  repoDir: string,
  githubToken?: string
): Promise<{ tokenIgnored: boolean }> {
  const attempt = async (token?: string) => {
    try {
      await runReadOnlyGit(['pull', '--ff-only', '--no-edit'], {
        cwd: repoDir,
        githubToken: token,
      });
    } catch (err) {
      const raw = getRawGitErrorText(err);

      // If history diverged / force-pushed on remote, re-sync this read-only server mirror cleanly
      if (
        raw.includes('not possible to fast-forward') ||
        raw.includes('divergent branches') ||
        raw.includes('fatal: refusing to merge unrelated') ||
        raw.includes("couldn't find remote ref")
      ) {
        const branch = await runReadOnlyGit(['rev-parse', '--abbrev-ref', 'HEAD'], {
          cwd: repoDir,
          timeoutMs: 8_000,
        }).catch(() => 'HEAD');
        await runReadOnlyGit(
          ['fetch', '--depth', '20', 'origin', branch === 'HEAD' ? 'HEAD' : branch],
          {
            cwd: repoDir,
            githubToken: token,
          }
        );
        await runReadOnlyGit(['reset', '--hard', 'FETCH_HEAD'], {
          cwd: repoDir,
          timeoutMs: 15_000,
        });
        return;
      }
      throw err;
    }
  };

  try {
    await attempt(githubToken);
    return { tokenIgnored: false };
  } catch (err) {
    if (githubToken && githubToken.trim() && isAuthOrNotFoundGitError(err)) {
      try {
        await attempt(undefined);
        return { tokenIgnored: true };
      } catch {
        throw err;
      }
    }
    throw err;
  }
}

async function writeRepoMeta(
  repoDir: string,
  summary: RepoSummary,
  extra?: Pick<StoredRepoMeta, 'mode' | 'branch' | 'headSha' | 'commits' | 'latestCommitFiles'>
): Promise<void> {
  const metaPath = path.join(repoDir, '.masirsaz-meta.json');
  const payload: StoredRepoMeta = {
    id: summary.id,
    url: summary.url,
    owner: summary.owner,
    repo: summary.repo,
    lastSyncedAt: summary.lastSyncedAt,
    ...(extra || {}),
  };
  await fs.writeFile(metaPath, JSON.stringify(payload, null, 2), 'utf-8');
}

async function recloneAtomically(
  url: string,
  repoDir: string,
  githubToken?: string
): Promise<{ tokenIgnored: boolean }> {
  const baseDir = await ensureWritableReposBaseDir();
  const tmpDir = path.join(
    baseDir,
    `.tmp_${path.basename(repoDir)}_${crypto.randomBytes(4).toString('hex')}`
  );
  await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  try {
    const res = await cloneIntoDir(url, tmpDir, githubToken);
    await fs.rm(repoDir, { recursive: true, force: true });
    await fs.rename(tmpDir, repoDir);
    return res;
  } catch (err) {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    throw err;
  }
}

async function syncViaGitHubArchiveAtomically(
  parsed: { id: string; url: string; owner: string; repo: string },
  repoDir: string,
  githubToken?: string,
  context: 'clone' | 'pull' = 'clone'
): Promise<{ summary: RepoSummary; tokenIgnored: boolean }> {
  const baseDir = await ensureWritableReposBaseDir();
  const tmpDir = path.join(
    baseDir,
    `.tmp_${path.basename(repoDir)}_${crypto.randomBytes(4).toString('hex')}`
  );
  await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  try {
    const archive = await downloadRepoViaGitHubApi(
      parsed.owner,
      parsed.repo,
      tmpDir,
      githubToken,
      context
    );
    await fs.rm(repoDir, { recursive: true, force: true });
    await fs.rename(tmpDir, repoDir);

    const tree = await getRepoTree(parsed.id, 5000).catch(() => []);
    const fileCount = tree.filter((t) => t.type === 'file').length;
    const summary: RepoSummary = {
      id: parsed.id,
      url: parsed.url,
      owner: parsed.owner,
      repo: parsed.repo,
      branch: archive.branch,
      lastSyncedAt: new Date().toISOString(),
      fileCount,
      lastCommit: archive.commits[0]
        ? `${archive.commits[0].hash} — ${archive.commits[0].message}`
        : 'بدون کامیت',
      commits: archive.commits,
      latestCommitFiles: archive.latestCommitFiles.slice(0, 120),
    };
    await writeRepoMeta(repoDir, summary, {
      mode: 'github_api',
      branch: archive.branch,
      headSha: archive.headSha,
      commits: archive.commits,
      latestCommitFiles: archive.latestCommitFiles.slice(0, 120),
    });
    return { summary, tokenIgnored: archive.tokenIgnored };
  } catch (err) {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    throw err;
  }
}

export async function cloneOrPullRepo(
  rawUrl: string,
  githubToken?: string
): Promise<{ summary: RepoSummary; action: 'cloned' | 'pulled'; tokenIgnored?: boolean }> {
  const parsed = parseAndValidateGitHubUrl(rawUrl);
  await ensureWritableReposBaseDir();
  const repoDir = resolveSafeRepoDir(parsed.id);
  const hadToken = Boolean(githubToken && githubToken.trim());

  return withRepoLock(parsed.id, async () => {
    const existingMeta = await readStoredRepoMeta(repoDir);
    const hasGitDir = await hasGitDirectory(repoDir);
    const gitAvailable = await isGitBinaryAvailable();

    // Serverless / read-only host without git binary → pure Node.js GitHub tarball API
    if (!gitAvailable) {
      const action: 'cloned' | 'pulled' = existingMeta ? 'pulled' : 'cloned';
      const { summary, tokenIgnored } = await syncViaGitHubArchiveAtomically(
        parsed,
        repoDir,
        githubToken,
        action === 'pulled' ? 'pull' : 'clone'
      );
      return { summary, action, ...(tokenIgnored ? { tokenIgnored: true } : {}) };
    }

    let action: 'cloned' | 'pulled' = 'cloned';
    let tokenIgnored = false;
    if (hasGitDir) {
      action = 'pulled';
      try {
        const pullRes = await pullOrResetReadOnlyClone(repoDir, githubToken);
        tokenIgnored = pullRes.tokenIgnored;
      } catch (pullErr) {
        if (isGitUnavailableError(pullErr)) {
          cachedHasGitBinary = false;
          const { summary, tokenIgnored: archIgnored } = await syncViaGitHubArchiveAtomically(
            parsed,
            repoDir,
            githubToken,
            'pull'
          );
          return { summary, action: 'pulled', ...(archIgnored ? { tokenIgnored: true } : {}) };
        }
        // Recover cleanly from corrupted local clones / deleted refs instead of failing forever
        if (!isAuthOrNotFoundGitError(pullErr)) {
          try {
            const recloneRes = await recloneAtomically(parsed.url, repoDir, githubToken);
            action = 'cloned';
            tokenIgnored = recloneRes.tokenIgnored;
          } catch (recloneErr) {
            throw formatGitError(recloneErr, 'clone', { githubToken, hadToken });
          }
        } else {
          throw formatGitError(pullErr, 'pull', { githubToken, hadToken });
        }
      }
    } else {
      try {
        const cloneRes = await recloneAtomically(parsed.url, repoDir, githubToken);
        tokenIgnored = cloneRes.tokenIgnored;
      } catch (err) {
        if (isGitUnavailableError(err)) {
          cachedHasGitBinary = false;
          const { summary, tokenIgnored: archIgnored } = await syncViaGitHubArchiveAtomically(
            parsed,
            repoDir,
            githubToken,
            'clone'
          );
          return { summary, action: 'cloned', ...(archIgnored ? { tokenIgnored: true } : {}) };
        }
        await fs.rm(repoDir, { recursive: true, force: true }).catch(() => {});
        throw formatGitError(err, 'clone', { githubToken, hadToken });
      }
    }

    const summary = await buildRepoSummary(parsed.id, parsed.url, parsed.owner, parsed.repo);
    await writeRepoMeta(repoDir, summary, { mode: 'git' });
    return { summary, action, ...(tokenIgnored ? { tokenIgnored: true } : {}) };
  });
}

export async function pullExistingRepoDetailed(
  repoId: string,
  githubToken?: string
): Promise<{ summary: RepoSummary; tokenIgnored?: boolean }> {
  await ensureWritableReposBaseDir();
  const repoDir = resolveSafeRepoDir(repoId);
  const hadToken = Boolean(githubToken && githubToken.trim());

  return withRepoLock(path.basename(repoDir), async () => {
    const meta = await readStoredRepoMeta(repoDir);
    if (!meta) {
      throw new Error('این ریپازیتوری روی سرور یافت نشد. لطفاً دوباره کلون کنید.');
    }

    // Validate stored URL before calling pull
    const parsed = parseAndValidateGitHubUrl(meta.url);
    const hasGitDir = await hasGitDirectory(repoDir);
    const gitAvailable = await isGitBinaryAvailable();

    if (!gitAvailable || meta.mode === 'github_api' || !hasGitDir) {
      const { summary, tokenIgnored } = await syncViaGitHubArchiveAtomically(
        { id: meta.id, url: parsed.url, owner: meta.owner, repo: meta.repo },
        repoDir,
        githubToken,
        'pull'
      );
      return { summary, ...(tokenIgnored ? { tokenIgnored: true } : {}) };
    }

    let tokenIgnored = false;
    try {
      const pullRes = await pullOrResetReadOnlyClone(repoDir, githubToken);
      tokenIgnored = pullRes.tokenIgnored;
    } catch (err) {
      if (isGitUnavailableError(err)) {
        cachedHasGitBinary = false;
        const { summary, tokenIgnored: archIgnored } = await syncViaGitHubArchiveAtomically(
          { id: meta.id, url: parsed.url, owner: meta.owner, repo: meta.repo },
          repoDir,
          githubToken,
          'pull'
        );
        return { summary, ...(archIgnored ? { tokenIgnored: true } : {}) };
      }
      throw formatGitError(err, 'pull', { githubToken, hadToken });
    }

    const summary = await buildRepoSummary(meta.id, meta.url, meta.owner, meta.repo);
    await writeRepoMeta(repoDir, summary, { mode: 'git' });
    return { summary, ...(tokenIgnored ? { tokenIgnored: true } : {}) };
  });
}

export async function pullExistingRepo(
  repoId: string,
  githubToken?: string
): Promise<RepoSummary> {
  const { summary } = await pullExistingRepoDetailed(repoId, githubToken);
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
 * Strictly read-only remote check via `git ls-remote` (or GitHub API fallback on serverless)
 * — never modifies the working tree, never merges, never pushes.
 */
export async function checkRepoRemoteUpdates(
  repoId: string,
  githubToken?: string
): Promise<RemoteUpdateStatus> {
  await ensureWritableReposBaseDir();
  const repoDir = resolveSafeRepoDir(repoId);
  const hadToken = Boolean(githubToken && githubToken.trim());
  const meta = await readStoredRepoMeta(repoDir);
  if (!meta) {
    throw new Error('این ریپازیتوری روی سرور یافت نشد. لطفاً دوباره کلون کنید.');
  }
  const parsed = parseAndValidateGitHubUrl(meta.url);
  const hasGitDir = await hasGitDirectory(repoDir);
  const gitAvailable = await isGitBinaryAvailable();

  if (!gitAvailable || meta.mode === 'github_api' || !hasGitDir) {
    const branch = meta.branch || 'main';
    const localHash = String(meta.headSha || meta.commits?.[0]?.hash || '');
    const remoteHash = await fetchGitHubRemoteHeadSha(
      parsed.owner,
      parsed.repo,
      branch,
      githubToken
    );
    return {
      repoId: meta.id,
      url: meta.url,
      branch,
      localHash: localHash.slice(0, 7),
      remoteHash: remoteHash ? remoteHash.slice(0, 7) : null,
      hasUpdates: Boolean(
        remoteHash &&
          localHash &&
          !remoteHash.toLowerCase().startsWith(localHash.toLowerCase().slice(0, 7))
      ),
      checkedAt: new Date().toISOString(),
    };
  }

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
    remoteRaw = await runReadOnlyGit(['ls-remote', '--heads', 'origin', branch], {
      cwd: repoDir,
      githubToken,
      timeoutMs: 12_000,
    });
  } catch (err) {
    if (hadToken && isAuthOrNotFoundGitError(err)) {
      try {
        remoteRaw = await runReadOnlyGit(['ls-remote', '--heads', 'origin', branch], {
          cwd: repoDir,
          timeoutMs: 12_000,
        });
      } catch {
        throw formatGitError(err, 'check', { githubToken, hadToken });
      }
    } else {
      throw formatGitError(err, 'check', { githubToken, hadToken });
    }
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
  let baseDir: string;
  try {
    baseDir = await ensureWritableReposBaseDir();
  } catch {
    return [];
  }
  const entries = await fs.readdir(baseDir, { withFileTypes: true }).catch(() => []);
  const results: RepoSummary[] = [];

  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('.tmp_')) continue;
    try {
      const repoDir = resolveSafeRepoDir(entry.name);
      const meta = await readStoredRepoMeta(repoDir);
      if (!meta) continue;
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
  const meta = await readStoredRepoMeta(repoDir);
  const hasGitDir = await hasGitDirectory(repoDir);
  if (meta?.mode === 'github_api' || !hasGitDir) {
    return {
      commitHash: meta?.headSha ? meta.headSha.slice(0, 7) : meta?.commits?.[0]?.hash,
      files: meta?.latestCommitFiles || [],
    };
  }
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
  const meta = await readStoredRepoMeta(repoDir);
  const hasGitDir = await hasGitDirectory(repoDir);

  let branch = meta?.branch || 'main';
  let commits: StoredCommitEntry[] = meta?.commits || [];
  let latestCommitFiles: CommitChangedFile[] = meta?.latestCommitFiles || [];

  if (hasGitDir && meta?.mode !== 'github_api') {
    branch = await runReadOnlyGit(['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: repoDir }).catch(
      () => 'main'
    );
    const logRaw = await runReadOnlyGit(
      ['log', '-n', '10', '--pretty=format:%h||%cs||%s'],
      { cwd: repoDir }
    ).catch(() => '');

    commits = logRaw
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        const [hash = '', date = '', ...msgParts] = line.split('||');
        return { hash, date, message: msgParts.join('||').trim() };
      });
    const latestChanges = await getLatestCommitChanges(id).catch(() => ({
      files: [] as CommitChangedFile[],
    }));
    latestCommitFiles = latestChanges.files;
  }

  const tree = await getRepoTree(id, 5000).catch(() => []);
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
    latestCommitFiles: latestCommitFiles.slice(0, 120),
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
      maxTotalChars: deep ? 220_000 : 140_000,
      maxFiles: deep ? 140 : 90,
      perFileLimit: 60_000,
      treeFetchLimit: 5000,
      treeShowLimit: 2500,
    };
  }
  if (p === 'openai') {
    return {
      maxTotalChars: deep ? 360_000 : 240_000,
      maxFiles: deep ? 220 : 140,
      perFileLimit: 110_000,
      treeFetchLimit: 5000,
      treeShowLimit: 3000,
    };
  }
  if (p === 'anthropic') {
    return {
      maxTotalChars: deep ? 550_000 : 360_000,
      maxFiles: deep ? 300 : 200,
      perFileLimit: 150_000,
      treeFetchLimit: 5000,
      treeShowLimit: 3500,
    };
  }
  // gemini, server_gemini — leverages large context window so small/medium/full apps load 100% verbatim
  return {
    maxTotalChars: deep ? 900_000 : 600_000,
    maxFiles: deep ? 400 : 260,
    perFileLimit: 200_000,
    treeFetchLimit: 5000,
    treeShowLimit: 4000,
  };
}

function buildTruncatedTailOutline(fullContent: string, cutoffIndex: number): string {
  const tail = fullContent.slice(cutoffIndex);
  if (!tail.trim()) return '';
  const symbolRe =
    /^\s*(?:export\s+(?:default\s+)?)?(?:async\s+)?(?:function|const|class|interface|type)\s+([A-Za-z_][A-Za-z0-9_]*)\b/gm;
  const found: string[] = [];
  const seen = new Set<string>();
  let match: RegExpExecArray | null;
  while ((match = symbolRe.exec(tail)) !== null && found.length < 40) {
    const name = match[1];
    if (seen.has(name)) continue;
    seen.add(name);
    const beforeTail = fullContent.slice(0, cutoffIndex + match.index);
    const lineNum = beforeTail.split('\n').length;
    found.push(`L${lineNum}: ${name}`);
  }
  if (found.length === 0) return '';
  return `\n[... ادامه فایل (${Math.round(tail.length / 1024)} KB) بریده شد — نمادهای موجود در ادامه: ${found.join(', ')} ...]`;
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

export interface RepoContextResult {
  text: string;
  referencedFiles: string[];
  headCommitHash?: string;
  missing?: boolean;
  totalFiles?: number;
  truncatedFiles?: string[];
  omittedFiles?: string[];
  repoIdentity?: {
    repoId: string;
    owner?: string;
    repo?: string;
    url?: string;
    branch?: string;
  };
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
): Promise<RepoContextResult> {
  if (!repoId) {
    return {
      text: 'هنوز هیچ ریپازیتوری گیت‌هابی کلون نشده است.',
      referencedFiles: [],
      missing: false,
      totalFiles: 0,
      truncatedFiles: [],
      omittedFiles: [],
    };
  }
  let repoDir: string;
  let storedMeta: StoredRepoMeta | null = null;
  let hasGitDir = false;
  try {
    repoDir = resolveSafeRepoDir(repoId);
    hasGitDir = await hasGitDirectory(repoDir);
    storedMeta = await readStoredRepoMeta(repoDir);
    if (!hasGitDir && !storedMeta) {
      return {
        text: `خطا: ریپازیتوری انتخاب‌شده (repoId: ${repoId}) روی سرور یافت نشد. احتمالاً سرور ری‌استارت شده یا هنوز کلون نشده است؛ لازم است دوباره کلون شود.`,
        referencedFiles: [],
        missing: true,
        totalFiles: 0,
        truncatedFiles: [],
        omittedFiles: [],
        repoIdentity: { repoId },
      };
    }
  } catch {
    return {
      text: `خطا: شناسه ریپازیتوری انتخاب‌شده (${repoId}) نامعتبر است یا روی سرور موجود نیست.`,
      referencedFiles: [],
      missing: true,
      totalFiles: 0,
      truncatedFiles: [],
      omittedFiles: [],
      repoIdentity: { repoId },
    };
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

  const useGitHistory = hasGitDir && storedMeta?.mode !== 'github_api';

  const commitsRaw = useGitHistory
    ? await runReadOnlyGit(['log', '-n', deep ? '25' : '15', '--pretty=format:%h (%cs) %s'], {
        cwd: repoDir,
      }).catch(() => '')
    : (storedMeta?.commits || [])
        .map((c) => `${c.hash} (${c.date}) ${c.message}`)
        .join('\n');

  const headCommitHash = useGitHistory
    ? await runReadOnlyGit(['rev-parse', '--short', 'HEAD'], { cwd: repoDir }).catch(
        () => undefined
      )
    : storedMeta?.headSha
    ? storedMeta.headSha.slice(0, 7)
    : storedMeta?.commits?.[0]?.hash;

  const recentChangedRaw = useGitHistory
    ? await runReadOnlyGit(
        ['log', '-n', deep ? '10' : '6', '--name-only', '--pretty=format:---COMMIT %h %s---'],
        { cwd: repoDir }
      ).catch(() => '')
    : (storedMeta?.latestCommitFiles || []).map((f) => f.path).join('\n');

  const branch = useGitHistory
    ? await runReadOnlyGit(['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: repoDir }).catch(
        () => 'main'
      )
    : storedMeta?.branch || 'main';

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
  const omittedFiles: string[] = [];
  let totalChars = 0;

  for (const rel of candidateSet) {
    if (!isUsefulSourceFile(rel)) continue;
    if (totalChars >= budget.maxTotalChars) {
      omittedFiles.push(rel);
      continue;
    }
    try {
      const f = await readRepoFile(repoId, rel, Math.min(350_000, budget.perFileLimit + 120_000));
      const allowed = Math.min(budget.perFileLimit, budget.maxTotalChars - totalChars);
      const piece = f.content.slice(0, allowed);
      const isCut = f.truncated || f.content.length > allowed;
      let tailOutline = '';
      if (isCut) {
        truncatedFiles.push(rel);
        tailOutline = buildTruncatedTailOutline(f.content, allowed);
      }
      snippets.push(
        `--- FILE: ${rel}${isCut ? ' [TRUNCATED]' : ' [FULL]'} (${f.size.toLocaleString('en-US')} bytes) ---\n${piece}${tailOutline}`
      );
      referencedFiles.push(rel);
      totalChars += piece.length;
    } catch {
      // skip unreadable/binary
    }
  }

  const loadedSet = new Set(referencedFiles);
  for (const f of files) {
    if (isUsefulSourceFile(f) && !loadedSet.has(f) && !omittedFiles.includes(f)) {
      omittedFiles.push(f);
    }
  }

  const repoIdentity = {
    repoId,
    owner: storedMeta?.owner,
    repo: storedMeta?.repo,
    url: storedMeta?.url,
    branch,
  };
  const identityLabel =
    storedMeta?.owner && storedMeta?.repo
      ? `${storedMeta.owner}/${storedMeta.repo}`
      : repoId;

  const text = [
    `=== ACTIVE REPOSITORY IDENTITY (STRICTLY ISOLATED) ===`,
    `Repository: ${identityLabel}`,
    storedMeta?.url ? `URL: ${storedMeta.url}` : '',
    `Repo ID: ${repoId}`,
    `Branch: ${branch}`,
    headCommitHash ? `HEAD Commit: ${headCommitHash}` : '',
    `Source: ${autoSyncNote}`,
    `Rule: ONLY analyze, critique, and reference files from THIS repository (${identityLabel}). NEVER mix facts or filenames from any other repository.`,
    `Coverage: ${files.length} files discovered${tree.length >= budget.treeFetchLimit ? ' (tree capped)' : ''} | ${referencedFiles.length} readable source files loaded with code (${totalChars.toLocaleString('en-US')} chars)${omittedFiles.length > 0 ? ` | ${omittedFiles.length} readable files NOT loaded in body` : ' | 100% of readable source files loaded'}`,
    truncatedFiles.length > 0
      ? `Truncated large files (${truncatedFiles.length}): ${truncatedFiles.slice(0, 20).join(', ')}`
      : 'Truncation: NONE — every loaded file is 100% verbatim.',
    omittedFiles.length > 0
      ? `Omitted readable files (tree-only): ${omittedFiles.slice(0, 25).join(', ')}`
      : '',
    `Recent commits:\n${commitsRaw || 'N/A'}`,
    recentChangedRaw ? `Recently modified files in latest commits:\n${recentChangedRaw.slice(0, 6_000)}` : '',
    `Full file tree:\n${files.slice(0, budget.treeShowLimit).join('\n')}`,
    snippets.length > 0 ? `\nActual source files:\n${snippets.join('\n\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  return {
    text,
    referencedFiles,
    headCommitHash,
    missing: false,
    totalFiles: files.length,
    truncatedFiles,
    omittedFiles,
    repoIdentity,
  };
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

/**
 * Safely deletes a cloned repository folder from disk (strictly inside REPOS_BASE_DIR).
 */
export async function deleteClonedRepo(repoId: string): Promise<{ deleted: boolean }> {
  const repoDir = resolveSafeRepoDir(repoId);
  return withRepoLock(path.basename(repoDir), async () => {
    try {
      await fs.access(repoDir);
    } catch {
      return { deleted: false };
    }
    await fs.rm(repoDir, { recursive: true, force: true });
    return { deleted: true };
  });
}

/**
 * Token-efficient whole-project context builder: provides the full file tree,
 * recent commits, package.json summary, and targeted short snippets only for the
 * files relevant to the current query — minimizing token usage while keeping full visibility.
 */
export async function buildCompactRepoContext(
  repoId: string | undefined,
  opts: {
    queryText?: string;
    maxSnippets?: number;
    maxCharsPerSnippet?: number;
    maxTotalChars?: number;
  } = {}
): Promise<RepoContextResult> {
  if (!repoId) {
    return {
      text: 'این پروژه مستقل است و هنوز ریپازیتوری گیت‌هابی متصل نشده است (حالت ساخت از صفر).',
      referencedFiles: [],
      missing: false,
      totalFiles: 0,
      truncatedFiles: [],
      omittedFiles: [],
    };
  }

  let repoDir: string;
  let storedMeta: StoredRepoMeta | null = null;
  let hasGitDir = false;
  try {
    repoDir = resolveSafeRepoDir(repoId);
    hasGitDir = await hasGitDirectory(repoDir);
    storedMeta = await readStoredRepoMeta(repoDir);
    if (!hasGitDir && !storedMeta) {
      return {
        text: `ریپازیتوری ${repoId} روی سرور یافت نشد.`,
        referencedFiles: [],
        missing: true,
        totalFiles: 0,
        truncatedFiles: [],
        omittedFiles: [],
        repoIdentity: { repoId },
      };
    }
  } catch {
    return {
      text: `شناسه ریپازیتوری ${repoId} نامعتبر است.`,
      referencedFiles: [],
      missing: true,
      totalFiles: 0,
      truncatedFiles: [],
      omittedFiles: [],
      repoIdentity: { repoId },
    };
  }

  const maxSnippets = opts.maxSnippets ?? 10;
  const maxCharsPerSnippet = opts.maxCharsPerSnippet ?? 3_200;
  const maxTotalChars = opts.maxTotalChars ?? 28_000;

  const tree = await getRepoTree(repoId, 1500);
  const files = tree.filter((t) => t.type === 'file').map((t) => t.path);
  const commits = (storedMeta?.commits || [])
    .slice(0, 6)
    .map((c) => `${c.hash}: ${c.message}`)
    .join(' | ');

  const queryTokens = String(opts.queryText || '')
    .toLowerCase()
    .split(/[\s,،.:;()\[\]"'`/\\?!؟]+/)
    .filter((t) => t.length >= 3);

  const picked: string[] = [];
  const tryPick = (rel: string) => {
    if (picked.length >= maxSnippets || picked.includes(rel)) return;
    if (files.includes(rel) && isUsefulSourceFile(rel)) picked.push(rel);
  };

  // Core metadata & entry points first
  for (const core of [
    'package.json',
    'README.md',
    'src/types.ts',
    'src/app/layout.tsx',
    'src/app/page.tsx',
    'src/App.tsx',
    'server.ts',
  ]) {
    tryPick(core);
  }

  // Query-matched files
  if (queryTokens.length > 0) {
    for (const f of files) {
      if (picked.length >= maxSnippets) break;
      const lower = f.toLowerCase();
      if (queryTokens.some((tok) => lower.includes(tok))) {
        tryPick(f);
      }
    }
  }

  // Recent commit files
  for (const cf of storedMeta?.latestCommitFiles || []) {
    if (picked.length >= maxSnippets) break;
    tryPick(cf.path);
  }

  const snippets: string[] = [];
  const referencedFiles: string[] = [];
  let usedChars = 0;

  for (const rel of picked) {
    if (usedChars >= maxTotalChars) break;
    try {
      const f = await readRepoFile(repoId, rel, maxCharsPerSnippet + 500);
      const allowance = Math.min(maxCharsPerSnippet, maxTotalChars - usedChars);
      const excerpt = f.content.slice(0, allowance);
      const cutNote = f.content.length > allowance || f.truncated ? '\n[...ادامه فایل خلاصه شد...]' : '';
      snippets.push(`--- ${rel} ---\n${excerpt}${cutNote}`);
      referencedFiles.push(rel);
      usedChars += excerpt.length;
    } catch {
      // skip unreadable
    }
  }

  const identityLabel =
    storedMeta?.owner && storedMeta?.repo ? `${storedMeta.owner}/${storedMeta.repo}` : repoId;

  const text = [
    `ریپازیتوری فعال (خلاصه بهینه‌شده توکن): ${identityLabel} (${files.length} فایل)`,
    commits ? `آخرین کامیت‌ها: ${commits}` : '',
    `درخت فایل‌ها (ساختار کامل):\n${files.slice(0, 600).join('\n')}`,
    snippets.length > 0 ? `نمونه کدهای کلیدی و مرتبط:\n${snippets.join('\n\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  return {
    text,
    referencedFiles,
    headCommitHash: storedMeta?.headSha?.slice(0, 7) || storedMeta?.commits?.[0]?.hash,
    missing: false,
    totalFiles: files.length,
    truncatedFiles: [],
    omittedFiles: [],
    repoIdentity: {
      repoId,
      owner: storedMeta?.owner,
      repo: storedMeta?.repo,
      url: storedMeta?.url,
      branch: storedMeta?.branch,
    },
  };
}
