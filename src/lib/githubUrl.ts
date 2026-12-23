const ZERO_WIDTH_RE = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;
const UNICODE_SPACES_RE = /[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]+/g;

export interface ParsedGitHubUrl {
  url: string;
  owner: string;
  repo: string;
}

const VALID_SEGMENT_RE = /^[A-Za-z0-9_.-]{1,100}$/;

function stripWrappingAndPunctuation(raw: string): string {
  let s = raw.trim();
  // Unwrap matching quotes/brackets/guillemets commonly copied from messengers
  const pairs: Array<[string, string]> = [
    ['"', '"'],
    ["'", "'"],
    ['`', '`'],
    ['“', '”'],
    ['‘', '’'],
    ['«', '»'],
    ['<', '>'],
    ['(', ')'],
    ['[', ']'],
  ];
  let changed = true;
  while (changed && s.length >= 2) {
    changed = false;
    for (const [open, close] of pairs) {
      if (s.startsWith(open) && s.endsWith(close)) {
        s = s.slice(open.length, s.length - close.length).trim();
        changed = true;
      }
    }
  }
  // Strip leading opening punctuation or trailing sentence punctuation (Persian/English)
  s = s.replace(/^[<(\["'`“‘«]+/, '');
  s = s.replace(/[.,;:!?،؛؛>)\]"'`”’»]+$/, '');
  return s.trim();
}

/**
 * Normalizes messy GitHub URLs copied from mobile browsers, share sheets,
 * GitHub app, messengers, or terminal commands into a clean canonical HTTPS clone URL:
 * `https://github.com/<owner>/<repo>.git`.
 *
 * Strictly restricts host to github.com to prevent SSRF / arbitrary host cloning.
 */
export function parseGitHubRepoUrl(rawInput: string): ParsedGitHubUrl | null {
  let cleaned = String(rawInput || '')
    .replace(ZERO_WIDTH_RE, '')
    .replace(UNICODE_SPACES_RE, ' ')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[／]/g, '/')
    .replace(/[：]/g, ':')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .trim();

  if (!cleaned) return null;

  // Extract URL from Markdown link syntax: [name](https://github.com/owner/repo)
  const markdownMatch = /\[[^\]]*\]\(\s*([^)]+?)\s*\)/.exec(cleaned);
  if (markdownMatch && markdownMatch[1]) {
    cleaned = markdownMatch[1].trim();
  }

  cleaned = stripWrappingAndPunctuation(cleaned);

  // Strip leading `git clone` command if pasted from terminal/README
  cleaned = cleaned.replace(/^git\s+clone\s+/i, '').trim();

  // If multiple tokens remain (e.g. share sheet text or `git clone --depth 1 https://...`), pick the GitHub token
  const tokens = cleaned
    .split(/\s+/)
    .map((t) => stripWrappingAndPunctuation(t))
    .filter(Boolean);
  if (tokens.length > 1) {
    const candidate =
      tokens.find((t) => /github\.com/i.test(t)) ||
      tokens.find((t) => /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(t));
    if (!candidate) return null;
    cleaned = candidate;
  } else if (tokens.length === 1) {
    cleaned = tokens[0];
  }

  // Support SSH shorthand & ssh:// URL: git@github.com:owner/repo(.git) or ssh://git@github.com/owner/repo(.git)
  const sshMatch = /^(?:ssh:\/\/)?git@github\.com[:/]([A-Za-z0-9_.-]{1,100})\/([A-Za-z0-9_.-]{1,100}?)(?:\.git)?\/?$/i.exec(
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
  if (shorthandMatch && !/^(?:www\.|m\.|api\.)?github\.com\//i.test(cleaned)) {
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
  if (/^git:\/\//i.test(withScheme)) {
    withScheme = withScheme.replace(/^git:\/\//i, 'https://');
  } else if (/^(?:https?:\/\/)/i.test(withScheme)) {
    withScheme = withScheme.replace(/^http:\/\//i, 'https://');
  } else if (/^(?:www\.|m\.|api\.)?github\.com\//i.test(withScheme)) {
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
  if (
    host !== 'github.com' &&
    host !== 'www.github.com' &&
    host !== 'm.github.com' &&
    host !== 'api.github.com'
  ) {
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

  // Support https://api.github.com/repos/<owner>/<repo>
  let ownerIdx = 0;
  let repoIdx = 1;
  if (host === 'api.github.com') {
    if (segments[0]?.toLowerCase() !== 'repos' || segments.length < 3) return null;
    ownerIdx = 1;
    repoIdx = 2;
  } else if (segments.length < 2) {
    return null;
  }

  const owner = segments[ownerIdx];
  const repo = segments[repoIdx].replace(/\.git$/i, '').replace(/[.,;:!?]+$/, '');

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
  return parsed
    ? parsed.url
    : String(rawInput || '').replace(ZERO_WIDTH_RE, '').replace(UNICODE_SPACES_RE, ' ').trim();
}
