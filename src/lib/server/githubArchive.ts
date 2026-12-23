import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import type { CommitChangedFile, CommitFileChangeStatus } from './gitService';

const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_TOTAL_BYTES = 45 * 1024 * 1024;
const GITHUB_API_BASE = 'https://api.github.com';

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

export interface StoredCommitEntry {
  hash: string;
  date: string;
  message: string;
}

export interface GitHubArchiveResult {
  branch: string;
  headSha: string;
  commits: StoredCommitEntry[];
  latestCommitFiles: CommitChangedFile[];
  tokenIgnored: boolean;
}

function buildGitHubHeaders(githubToken?: string, accept = 'application/vnd.github+json'): HeadersInit {
  const headers: Record<string, string> = {
    Accept: accept,
    'User-Agent': 'MasirSaz-Server/1.0',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (githubToken && githubToken.trim()) {
    headers.Authorization = `Bearer ${githubToken.trim()}`;
  }
  return headers;
}

async function fetchGitHubWithTokenFallback(
  url: string,
  opts: { githubToken?: string; accept?: string; timeoutMs?: number } = {}
): Promise<{ res: Response; tokenIgnored: boolean }> {
  const hadToken = Boolean(opts.githubToken && opts.githubToken.trim());
  const doFetch = async (token?: string) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 25_000);
    try {
      return await fetch(url, {
        headers: buildGitHubHeaders(token, opts.accept),
        redirect: 'follow',
        signal: controller.signal,
        cache: 'no-store',
      });
    } finally {
      clearTimeout(timer);
    }
  };

  let res = await doFetch(opts.githubToken);
  if (hadToken && (res.status === 401 || res.status === 403 || res.status === 404)) {
    const anonRes = await doFetch(undefined);
    if (anonRes.ok) {
      return { res: anonRes, tokenIgnored: true };
    }
  }
  return { res, tokenIgnored: false };
}

function mapGitHubFileStatus(raw?: string): CommitFileChangeStatus {
  const lower = String(raw || '').toLowerCase();
  if (lower === 'added') return 'added';
  if (lower === 'removed' || lower === 'deleted') return 'deleted';
  if (lower === 'renamed' || lower === 'copied') return 'renamed';
  return 'modified';
}

function formatGitHubApiError(status: number, hadToken: boolean, context: 'clone' | 'pull' | 'check'): Error {
  if (status === 401 || status === 403 || status === 404) {
    return new Error(
      hadToken
        ? 'دسترسی به ریپازیتوری رد شد یا مخزن پیدا نشد. توکن گیت‌هاب ذخیره‌شده در تنظیمات را بررسی/به‌روز کنید (یا اگر مخزن عمومی است آن را پاک کنید).'
        : 'دسترسی به ریپازیتوری رد شد یا مخزن پیدا نشد. اگر ریپازیتوری خصوصی (Private) است، یک توکن فقط‌خواندنی گیت‌هاب در بخش تنظیمات وارد کنید. اگر عمومی است، نام مالک و ریپازیتوری را چک کنید.'
    );
  }
  if (status === 429) {
    return new Error('محدودیت نرخ درخواست گیت‌هاب (Rate Limit) فعال شد. چند دقیقه بعد تلاش کنید یا یک توکن گیت‌هاب در تنظیمات وارد کنید.');
  }
  return new Error(
    context === 'clone'
      ? `خطا در دریافت ریپازیتوری از گیت‌هاب (کد ${status}).`
      : context === 'pull'
      ? `خطا در دریافت تغییرات جدید از گیت‌هاب (کد ${status}).`
      : `خطا در بررسی وضعیت گیت‌هاب (کد ${status}).`
  );
}

function parseOctal(buf: Buffer): number {
  const str = buf.toString('ascii').replace(/\0.*$/, '').trim();
  if (!str) return 0;
  const parsed = Number.parseInt(str, 8);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

function parsePaxPath(data: Buffer): string | null {
  const text = data.toString('utf-8');
  let i = 0;
  while (i < text.length) {
    const spaceIdx = text.indexOf(' ', i);
    if (spaceIdx === -1) break;
    const len = Number.parseInt(text.slice(i, spaceIdx), 10);
    if (!Number.isFinite(len) || len <= 0) break;
    const record = text.slice(spaceIdx + 1, i + len).replace(/\n$/, '');
    if (record.startsWith('path=')) {
      return record.slice('path='.length);
    }
    i += len;
  }
  return null;
}

/**
 * Safely extracts a GitHub tarball (gzipped POSIX/ustar/GNU tar) into `targetDir`
 * with zero external dependencies, strict path traversal protection, and size caps.
 */
export async function extractTarGzSafe(gzBuffer: Buffer, targetDir: string): Promise<void> {
  const tar = zlib.gunzipSync(gzBuffer);
  const resolvedRoot = path.resolve(targetDir);
  await fs.mkdir(resolvedRoot, { recursive: true });

  let offset = 0;
  let totalWritten = 0;
  let pendingLongName: string | null = null;
  let pendingPaxPath: string | null = null;
  const createdDirs = new Set<string>();

  while (offset + 512 <= tar.length) {
    const header = tar.subarray(offset, offset + 512);
    offset += 512;

    // Two consecutive zero blocks mark end-of-archive
    let allZero = true;
    for (let i = 0; i < 512; i++) {
      if (header[i] !== 0) {
        allZero = false;
        break;
      }
    }
    if (allZero) break;

    const rawName = header.subarray(0, 100).toString('utf-8').replace(/\0.*$/, '');
    const size = parseOctal(header.subarray(124, 136));
    const typeFlag = header[156] === 0 ? '0' : String.fromCharCode(header[156]);
    const magic = header.subarray(257, 263).toString('ascii');
    const prefix = magic.startsWith('ustar')
      ? header.subarray(345, 500).toString('utf-8').replace(/\0.*$/, '')
      : '';

    const dataStart = offset;
    const dataEnd = Math.min(tar.length, dataStart + size);
    const paddedSize = Math.ceil(size / 512) * 512;
    offset = dataStart + paddedSize;

    // GNU long filename
    if (typeFlag === 'L') {
      pendingLongName = tar.subarray(dataStart, dataEnd).toString('utf-8').replace(/\0+$/, '');
      continue;
    }
    // POSIX PAX extended header
    if (typeFlag === 'x' || typeFlag === 'g') {
      const paxPath = parsePaxPath(tar.subarray(dataStart, dataEnd));
      if (typeFlag === 'x' && paxPath) {
        pendingPaxPath = paxPath;
      }
      continue;
    }

    const fullEntryName = pendingPaxPath || pendingLongName || (prefix ? `${prefix}/${rawName}` : rawName);
    pendingLongName = null;
    pendingPaxPath = null;

    // Only extract regular files (skip dirs implicitly created, symlinks, devices, PAX globals)
    if (typeFlag !== '0') continue;

    // Strip GitHub's single top-level wrapper folder (`owner-repo-sha/`)
    const normalized = fullEntryName.replace(/\\/g, '/').replace(/^\/+/, '');
    const slashIdx = normalized.indexOf('/');
    if (slashIdx === -1) continue;
    const relPath = normalized.slice(slashIdx + 1).trim();
    if (!relPath || relPath.includes('\0')) continue;

    const parts = relPath.split('/').filter(Boolean);
    if (parts.length === 0) continue;
    if (parts.some((p) => p === '..' || p === '.')) continue;
    if (parts.some((p) => IGNORED_DIRS.has(p))) continue;

    if (size > MAX_FILE_BYTES) continue;
    if (totalWritten + size > MAX_TOTAL_BYTES) break;

    const destPath = path.resolve(resolvedRoot, parts.join('/'));
    if (!destPath.startsWith(resolvedRoot + path.sep)) continue;

    const parentDir = path.dirname(destPath);
    if (!createdDirs.has(parentDir)) {
      await fs.mkdir(parentDir, { recursive: true });
      createdDirs.add(parentDir);
    }

    await fs.writeFile(destPath, tar.subarray(dataStart, dataEnd));
    totalWritten += size;
  }
}

export async function downloadRepoViaGitHubApi(
  owner: string,
  repo: string,
  targetDir: string,
  githubToken?: string,
  context: 'clone' | 'pull' = 'clone'
): Promise<GitHubArchiveResult> {
  const hadToken = Boolean(githubToken && githubToken.trim());
  let tokenIgnored = false;

  // 1. Repository metadata (default branch)
  const metaCall = await fetchGitHubWithTokenFallback(
    `${GITHUB_API_BASE}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
    { githubToken, timeoutMs: 15_000 }
  );
  tokenIgnored = tokenIgnored || metaCall.tokenIgnored;
  if (!metaCall.res.ok) {
    throw formatGitHubApiError(metaCall.res.status, hadToken && !tokenIgnored, context);
  }
  const repoInfo = (await metaCall.res.json().catch(() => ({}))) as { default_branch?: string };
  const branch = String(repoInfo.default_branch || 'main');
  const activeToken = tokenIgnored ? undefined : githubToken;

  // 2. Fetch recent commits + tarball in parallel
  const [commitsCall, tarballCall] = await Promise.all([
    fetchGitHubWithTokenFallback(
      `${GITHUB_API_BASE}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits?sha=${encodeURIComponent(branch)}&per_page=15`,
      { githubToken: activeToken, timeoutMs: 15_000 }
    ).catch(() => null),
    fetchGitHubWithTokenFallback(
      `${GITHUB_API_BASE}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/tarball/${encodeURIComponent(branch)}`,
      { githubToken: activeToken, accept: 'application/vnd.github+json', timeoutMs: 45_000 }
    ),
  ]);

  tokenIgnored = tokenIgnored || tarballCall.tokenIgnored;
  if (!tarballCall.res.ok) {
    // Empty repo on GitHub returns 404/422 on tarball
    if (tarballCall.res.status === 404 && commitsCall && !commitsCall.res.ok && commitsCall.res.status === 409) {
      await fs.mkdir(targetDir, { recursive: true });
      return { branch, headSha: '', commits: [], latestCommitFiles: [], tokenIgnored };
    }
    throw formatGitHubApiError(tarballCall.res.status, hadToken && !tokenIgnored, context);
  }

  const tarGzBytes = Buffer.from(await tarballCall.res.arrayBuffer());
  await extractTarGzSafe(tarGzBytes, targetDir);

  let commits: StoredCommitEntry[] = [];
  let headSha = '';
  if (commitsCall && commitsCall.res.ok) {
    tokenIgnored = tokenIgnored || commitsCall.tokenIgnored;
    const rawCommits = (await commitsCall.res.json().catch(() => [])) as Array<{
      sha?: string;
      commit?: {
        message?: string;
        committer?: { date?: string };
        author?: { date?: string };
      };
    }>;
    if (Array.isArray(rawCommits)) {
      headSha = String(rawCommits[0]?.sha || '');
      commits = rawCommits.slice(0, 15).map((c) => {
        const fullDate = c.commit?.committer?.date || c.commit?.author?.date || '';
        const shortDate = fullDate ? fullDate.slice(0, 10) : '';
        const firstLine = String(c.commit?.message || '').split('\n')[0]?.trim() || '';
        return {
          hash: String(c.sha || '').slice(0, 7),
          date: shortDate,
          message: firstLine,
        };
      });
    }
  }

  // 3. Fetch changed files for HEAD commit (best-effort)
  let latestCommitFiles: CommitChangedFile[] = [];
  if (headSha) {
    try {
      const detailCall = await fetchGitHubWithTokenFallback(
        `${GITHUB_API_BASE}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits/${encodeURIComponent(headSha)}`,
        { githubToken: activeToken, timeoutMs: 12_000 }
      );
      if (detailCall.res.ok) {
        const detail = (await detailCall.res.json().catch(() => ({}))) as {
          files?: Array<{ filename?: string; status?: string }>;
        };
        if (Array.isArray(detail.files)) {
          latestCommitFiles = detail.files
            .filter((f) => f && f.filename)
            .slice(0, 120)
            .map((f) => ({
              path: String(f.filename).replace(/\\/g, '/').replace(/^\/+/, ''),
              status: mapGitHubFileStatus(f.status),
            }));
        }
      }
    } catch {
      // best effort
    }
  }

  return { branch, headSha, commits, latestCommitFiles, tokenIgnored };
}

export async function fetchGitHubRemoteHeadSha(
  owner: string,
  repo: string,
  branch: string,
  githubToken?: string
): Promise<string | null> {
  const hadToken = Boolean(githubToken && githubToken.trim());
  const { res, tokenIgnored } = await fetchGitHubWithTokenFallback(
    `${GITHUB_API_BASE}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits/${encodeURIComponent(branch)}`,
    {
      githubToken,
      accept: 'application/vnd.github.sha',
      timeoutMs: 12_000,
    }
  );
  if (!res.ok) {
    throw formatGitHubApiError(res.status, hadToken && !tokenIgnored, 'check');
  }
  const sha = (await res.text()).trim();
  return /^[0-9a-f]{7,40}$/i.test(sha) ? sha : null;
}
