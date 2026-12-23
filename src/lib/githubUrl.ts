const ZERO_WIDTH_RE = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;

export interface ParsedGitHubUrl {
  url: string;
  owner: string;
  repo: string;
}

const VALID_SEGMENT_RE = /^[A-Za-z0-9_.-]{1,100}$/;

/**
 * Normalizes messy GitHub URLs copied from mobile browsers, share sheets,
 * GitHub app, or terminal commands into a clean canonical HTTPS clone URL:
 * `https://github.com/<owner>/<repo>.git`.
 *
 * Strictly restricts host to github.com to prevent SSRF / arbitrary host cloning.
 */
export function parseGitHubRepoUrl(rawInput: string): ParsedGitHubUrl | null {
  let cleaned = String(rawInput || '')
    .replace(ZERO_WIDTH_RE, '')
    .replace(/[\r\n\t]+/g, ' ')
    .trim();

  if (!cleaned) return null;

  // Strip surrounding quotes copied from docs/messengers
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'")) ||
    (cleaned.startsWith('`') && cleaned.endsWith('`'))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }

  // Strip leading `git clone` command if pasted from terminal/README
  cleaned = cleaned.replace(/^git\s+clone\s+/i, '').trim();

  // If multiple tokens remain (e.g. `git clone --depth 1 https://github.com/a/b`), find the URL token
  const tokens = cleaned.split(/\s+/).filter(Boolean);
  if (tokens.length > 1) {
    const candidate = tokens.find(
      (t) =>
        /github\.com/i.test(t) ||
        /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(t)
    );
    if (!candidate) return null;
    cleaned = candidate;
  }

  // Support SSH shorthand: git@github.com:owner/repo(.git)
  const sshMatch = /^git@github\.com:([A-Za-z0-9_.-]{1,100})\/([A-Za-z0-9_.-]{1,100}?)(?:\.git)?\/?$/i.exec(
    cleaned
  );
  if (sshMatch) {
    const owner = sshMatch[1];
    const repo = sshMatch[2].replace(/\.git$/i, '');
    if (!isValidOwnerAndRepo(owner, repo)) return null;
    return {
      owner,
      repo,
      url: `https://github.com/${owner}/${repo}.git`,
    };
  }

  // Support owner/repo shorthand (e.g. "javadi2810/MasirSaz")
  const shorthandMatch = /^([A-Za-z0-9_.-]{1,100})\/([A-Za-z0-9_.-]{1,100}?)(?:\.git)?\/?$/.exec(
    cleaned
  );
  if (shorthandMatch && !cleaned.toLowerCase().startsWith('github.com/')) {
    const owner = shorthandMatch[1];
    const repo = shorthandMatch[2].replace(/\.git$/i, '');
    if (!isValidOwnerAndRepo(owner, repo)) return null;
    return {
      owner,
      repo,
      url: `https://github.com/${owner}/${repo}.git`,
    };
  }

  // Ensure URL has a scheme so `new URL()` can parse github.com/owner/repo
  let withScheme = cleaned;
  if (/^(?:https?:\/\/)/i.test(withScheme)) {
    withScheme = withScheme.replace(/^http:\/\//i, 'https://');
  } else if (/^(?:www\.|m\.)?github\.com\//i.test(withScheme)) {
    withScheme = `https://${withScheme}`;
  } else {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (host !== 'github.com' && host !== 'www.github.com' && host !== 'm.github.com') {
    return null;
  }
  if (parsed.protocol !== 'https:') {
    return null;
  }

  const segments = parsed.pathname
    .split('/')
    .map((s) => {
      try {
        return decodeURIComponent(s).trim();
      } catch {
        return s.trim();
      }
    })
    .filter(Boolean);

  if (segments.length < 2) return null;

  const owner = segments[0];
  const repo = segments[1].replace(/\.git$/i, '');

  if (!isValidOwnerAndRepo(owner, repo)) return null;

  return {
    owner,
    repo,
    url: `https://github.com/${owner}/${repo}.git`,
  };
}

function isValidOwnerAndRepo(owner: string, repo: string): boolean {
  if (!owner || !repo) return false;
  if (owner === '.' || owner === '..' || repo === '.' || repo === '..') return false;
  if (!VALID_SEGMENT_RE.test(owner) || !VALID_SEGMENT_RE.test(repo)) return false;
  return true;
}

/**
 * Returns normalized canonical HTTPS URL if valid, otherwise returns the trimmed raw string.
 */
export function normalizeGitHubRepoUrl(rawInput: string): string {
  const parsed = parseGitHubRepoUrl(rawInput);
  return parsed ? parsed.url : String(rawInput || '').replace(ZERO_WIDTH_RE, '').trim();
}
