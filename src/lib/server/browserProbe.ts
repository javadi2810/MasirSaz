import dns from 'node:dns/promises';
import net from 'node:net';
import type { BrowserAssetCheck, BrowserProbeResult } from '@/types';

const MAX_REDIRECTS = 4;
const MAX_HTML_BYTES = 1_500_000;
const FETCH_TIMEOUT_MS = 10_000;
const ASSET_TIMEOUT_MS = 5_000;
const MAX_ASSET_CHECKS = 6;

function isPrivateOrBlockedIp(ip: string): boolean {
  const normalized = ip.trim().toLowerCase();
  if (!normalized) return true;

  // Handle IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1
  const mappedMatch = /^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/.exec(normalized);
  if (mappedMatch) {
    return isPrivateOrBlockedIp(mappedMatch[1]);
  }

  const family = net.isIP(normalized);
  if (family === 4) {
    const parts = normalized.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true; // unspecified, RFC1918, loopback
    if (a === 169 && b === 254) return true; // link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918
    if (a === 192 && b === 168) return true; // RFC1918
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast & reserved
    return false;
  }

  if (family === 6) {
    if (normalized === '::' || normalized === '::1') return true;
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true; // ULA
    if (
      normalized.startsWith('fe8') ||
      normalized.startsWith('fe9') ||
      normalized.startsWith('fea') ||
      normalized.startsWith('feb')
    ) {
      return true; // link-local fe80::/10
    }
    if (normalized.startsWith('ff')) return true; // multicast
    return false;
  }

  return true;
}

export async function validateSafePublicUrl(rawUrl: string): Promise<URL> {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error('لطفاً آدرس وب‌سایت را وارد کنید.');
  }
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    throw new Error('آدرس وب‌سایت نامعتبر است. مثال: https://example.com');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('فقط آدرس‌های http و https پشتیبانی می‌شوند.');
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error(
      'تست زنده سرور فقط روی آدرس‌های عمومی اینترنت مجاز است (localhost یا آدرس‌های داخلی مسدود هستند).'
    );
  }

  if (net.isIP(host)) {
    if (isPrivateOrBlockedIp(host)) {
      throw new Error('آدرس IP خصوصی یا لوکال قابل تست از روی سرور نیست.');
    }
    return parsed;
  }

  let addresses: Array<{ address: string }>;
  try {
    addresses = await dns.lookup(host, { all: true, verbatim: true });
  } catch {
    throw new Error(`دامنه «${host}» پیدا نشد. آدرس سایت را بررسی کنید.`);
  }

  if (!addresses.length || addresses.some((a) => isPrivateOrBlockedIp(a.address))) {
    throw new Error('آدرس مقصد به شبکه داخلی یا محدودشده اشاره می‌کند و قابل بررسی نیست.');
  }

  return parsed;
}

async function readTextLimited(res: Response, maxBytes: number): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) {
    const fallback = await res.text();
    return fallback.slice(0, maxBytes);
  }
  const decoder = new TextDecoder('utf-8');
  let total = 0;
  let out = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        const remaining = Math.max(0, value.byteLength - (total - maxBytes));
        out += decoder.decode(value.subarray(0, remaining), { stream: false });
        await reader.cancel().catch(() => {});
        break;
      }
      out += decoder.decode(value, { stream: true });
    }
    out += decoder.decode();
  } finally {
    reader.releaseLock();
  }
  return out;
}

function getAttr(tag: string, name: string): string {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const m = re.exec(tag);
  return (m?.[1] ?? m?.[2] ?? m?.[3] ?? '').trim();
}

function stripTags(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function checkIframeAllowed(xfo: string, csp: string, targetOrigin: string): boolean {
  const xfoLower = xfo.trim().toLowerCase();
  if (xfoLower.includes('deny') || xfoLower.includes('sameorigin')) {
    return false;
  }
  const faMatch = /frame-ancestors\s+([^;]+)/i.exec(csp);
  if (faMatch) {
    const directive = faMatch[1].trim().toLowerCase();
    if (directive.includes("'none'")) return false;
    const tokens = directive.split(/\s+/);
    if (!tokens.includes('*') && !tokens.includes('https:') && !tokens.includes(targetOrigin)) {
      // Often "'self'" only blocks cross-origin preview framing
      return false;
    }
  }
  return true;
}

async function fetchWithValidatedRedirects(initialUrl: URL): Promise<{
  res: Response;
  finalUrl: URL;
  redirectChain: string[];
}> {
  let current = initialUrl;
  const redirectChain: string[] = [];

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    let res: Response;
    try {
      res = await fetch(current.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'MasirSazLiveQA/1.0 (+browser-health-check)',
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'fa,en;q=0.8',
        },
      });
    } finally {
      clearTimeout(timer);
    }

    const location = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && location) {
      if (hop === MAX_REDIRECTS) {
        throw new Error('تعداد ریدایرکت‌های سایت بیش از حد مجاز است.');
      }
      const nextRaw = new URL(location, current).toString();
      const nextUrl = await validateSafePublicUrl(nextRaw);
      redirectChain.push(`${res.status} → ${nextUrl.toString()}`);
      current = nextUrl;
      continue;
    }

    return { res, finalUrl: current, redirectChain };
  }

  throw new Error('خطا در دنبال کردن مسیر ریدایرکت سایت.');
}

async function checkLinkedAsset(urlStr: string, kind: BrowserAssetCheck['kind']): Promise<BrowserAssetCheck> {
  const start = Date.now();
  try {
    const safeUrl = await validateSafePublicUrl(urlStr);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ASSET_TIMEOUT_MS);
    try {
      let res = await fetch(safeUrl.toString(), {
        method: 'HEAD',
        redirect: 'manual',
        signal: controller.signal,
        headers: { 'User-Agent': 'MasirSazLiveQA/1.0' },
      });
      if (res.status === 405 || res.status === 403) {
        res = await fetch(safeUrl.toString(), {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          headers: { 'User-Agent': 'MasirSazLiveQA/1.0' },
        });
      }
      return {
        url: safeUrl.pathname + safeUrl.search,
        kind,
        status: res.status,
        ok: res.status >= 200 && res.status < 400,
        latencyMs: Date.now() - start,
      };
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return {
      url: urlStr,
      kind,
      status: 0,
      ok: false,
      latencyMs: Date.now() - start,
    };
  }
}

export async function probeLiveUrl(rawUrl: string): Promise<BrowserProbeResult> {
  const initialUrl = await validateSafePublicUrl(rawUrl);
  const start = Date.now();
  const { res, finalUrl, redirectChain } = await fetchWithValidatedRedirects(initialUrl);
  const latencyMs = Date.now() - start;
  const contentType = res.headers.get('content-type') || '';
  const html = await readTextLimited(res, MAX_HTML_BYTES);

  const h = res.headers;
  const xFrameOptions = h.get('x-frame-options') || '';
  const csp = h.get('content-security-policy') || '';
  const canEmbedInIframe = checkIframeAllowed(xFrameOptions, csp, finalUrl.origin);

  // Strip scripts & styles before structural checks so string templates don't skew counts
  const cleanHtml = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');

  const htmlTag = /<html\b[^>]*>/i.exec(html)?.[0] || '';
  const lang = getAttr(htmlTag, 'lang');
  const dir = getAttr(htmlTag, 'dir');

  const titleMatch = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const title = titleMatch ? stripTags(titleMatch[1]).slice(0, 200) : '';

  const metaTags = html.match(/<meta\b[^>]*>/gi) || [];
  let description = '';
  let viewport = '';
  let hasOpenGraph = false;
  for (const tag of metaTags) {
    const name = getAttr(tag, 'name').toLowerCase();
    const prop = getAttr(tag, 'property').toLowerCase();
    const content = getAttr(tag, 'content');
    if (name === 'description' && content) description = content.slice(0, 300);
    if (name === 'viewport' && content) viewport = content.slice(0, 200);
    if ((prop === 'og:title' || prop === 'og:description' || prop === 'og:image') && content) {
      hasOpenGraph = true;
    }
  }

  const linkTags = html.match(/<link\b[^>]*>/gi) || [];
  let hasCanonical = false;
  let hasManifest = false;
  const assetCandidates: Array<{ url: string; kind: BrowserAssetCheck['kind'] }> = [];
  for (const tag of linkTags) {
    const rel = getAttr(tag, 'rel').toLowerCase();
    const href = getAttr(tag, 'href');
    if (!href || href.startsWith('data:')) continue;
    if (rel.includes('canonical')) hasCanonical = true;
    try {
      const resolved = new URL(href, finalUrl).toString();
      if (rel.includes('manifest')) {
        hasManifest = true;
        assetCandidates.push({ url: resolved, kind: 'manifest' });
      } else if (rel.includes('stylesheet')) {
        assetCandidates.push({ url: resolved, kind: 'stylesheet' });
      } else if (rel.includes('icon')) {
        assetCandidates.push({ url: resolved, kind: 'icon' });
      }
    } catch {
      if (rel.includes('manifest')) hasManifest = true;
    }
  }

  const scriptTags = html.match(/<script\b[^>]*>/gi) || [];
  let externalScriptCount = 0;
  for (const tag of scriptTags) {
    const src = getAttr(tag, 'src');
    if (src && !src.startsWith('data:')) {
      externalScriptCount += 1;
      try {
        const resolved = new URL(src, finalUrl);
        if (resolved.origin === finalUrl.origin) {
          assetCandidates.push({ url: resolved.toString(), kind: 'script' });
        }
      } catch {
        // ignore invalid script src
      }
    }
  }

  // Headings
  const h1Count = (cleanHtml.match(/<h1\b[^>]*>/gi) || []).length;

  // Images
  const imgTags = cleanHtml.match(/<img\b[^>]*>/gi) || [];
  let imagesMissingAlt = 0;
  for (const tag of imgTags) {
    const hasAltAttr = /\balt\s*=/i.test(tag);
    if (!hasAltAttr) imagesMissingAlt += 1;
  }

  // Buttons & unlabeled buttons
  const buttonMatches = [...cleanHtml.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/gi)];
  let emptyButtons = 0;
  for (const m of buttonMatches) {
    const attrs = m[1] || '';
    const inner = stripTags(m[2] || '');
    const aria = getAttr(`<button ${attrs}>`, 'aria-label');
    const titleAttr = getAttr(`<button ${attrs}>`, 'title');
    if (!inner && !aria && !titleAttr) emptyButtons += 1;
  }

  // Links
  const anchorTags = cleanHtml.match(/<a\b[^>]*>/gi) || [];
  let deadLinks = 0;
  for (const tag of anchorTags) {
    const href = getAttr(tag, 'href').toLowerCase();
    if (!href || href === '#' || href.startsWith('javascript:')) deadLinks += 1;
  }

  // Forms & inputs
  const formCount = (cleanHtml.match(/<form\b[^>]*>/gi) || []).length;
  const inputTags = cleanHtml.match(/<(input|textarea|select)\b[^>]*>/gi) || [];

  // Duplicate IDs
  const idCounts = new Map<string, number>();
  for (const m of cleanHtml.matchAll(/\bid\s*=\s*(?:"([^"]+)"|'([^']+)')/gi)) {
    const id = (m[1] || m[2] || '').trim();
    if (id) idCounts.set(id, (idCounts.get(id) || 0) + 1);
  }
  const duplicateIds = [...idCounts.entries()].filter(([, count]) => count > 1).map(([id]) => id).slice(0, 10);

  // Sample same-origin linked assets (unique, capped)
  const seenAssets = new Set<string>();
  const uniqueSameOriginAssets: Array<{ url: string; kind: BrowserAssetCheck['kind'] }> = [];
  for (const cand of assetCandidates) {
    try {
      const parsed = new URL(cand.url);
      if (parsed.origin !== finalUrl.origin) continue;
      if (seenAssets.has(parsed.toString())) continue;
      seenAssets.add(parsed.toString());
      uniqueSameOriginAssets.push({ url: parsed.toString(), kind: cand.kind });
      if (uniqueSameOriginAssets.length >= MAX_ASSET_CHECKS) break;
    } catch {
      // ignore invalid URL
    }
  }
  const assetChecks = await Promise.all(
    uniqueSameOriginAssets.map((a) => checkLinkedAsset(a.url, a.kind))
  );
  const brokenAssets = assetChecks.filter((a) => !a.ok);

  const hints: string[] = [];
  const lowerHtml = html.toLowerCase();
  const isLikelySPA =
    (lowerHtml.includes('__next_data__') ||
      lowerHtml.includes('self.__next_f') ||
      lowerHtml.includes('id="root"') ||
      lowerHtml.includes('id="app"')) &&
    stripTags(cleanHtml).length < 400;
  if (isLikelySPA) {
    hints.push('بخش بزرگی از رابط کاربری با جاوااسکریپت سمت مرورگر رندر می‌شود؛ برای بررسی دقیق ظاهر و دکمه‌ها، اسکرین‌شات صفحه را هم پیوست کنید.');
  }
  if (finalUrl.protocol !== 'https:') {
    hints.push('سایت روی HTTP ناامن اجرا شده و HTTPS فعال نیست.');
  }
  if (!viewport) {
    hints.push('تگ meta viewport پیدا نشد؛ احتمال به‌هم‌ریختگی نمایش موبایل زیاد است.');
  }
  if (brokenAssets.length > 0) {
    hints.push(`${brokenAssets.length} فایل متصل‌شده (JS/CSS/Manifest/آیکون) با خطا پاسخ دادند.`);
  }
  if (!canEmbedInIframe) {
    hints.push('سایت با هدر امنیتی X-Frame-Options/CSP اجازه نمایش داخل iframe را نمی‌دهد، اما بررسی زنده سرور و تحلیل کد کامل انجام شد.');
  }
  if (duplicateIds.length > 0) {
    hints.push(`شناسه (id) تکراری در HTML دیده شد: ${duplicateIds.slice(0, 5).join(', ')}`);
  }

  return {
    requestedUrl: initialUrl.toString(),
    finalUrl: finalUrl.toString(),
    status: res.status,
    ok: res.status >= 200 && res.status < 400,
    latencyMs,
    isHttps: finalUrl.protocol === 'https:',
    contentType,
    redirectChain,
    canEmbedInIframe,
    securityHeaders: {
      hasCsp: Boolean(csp),
      hasHsts: Boolean(h.get('strict-transport-security')),
      hasXContentTypeOptions: Boolean(h.get('x-content-type-options')),
      hasReferrerPolicy: Boolean(h.get('referrer-policy')),
      xFrameOptions: xFrameOptions || undefined,
    },
    dom: {
      lang,
      dir,
      title,
      description,
      viewport,
      hasCanonical,
      hasOpenGraph,
      hasManifest,
      h1Count,
      buttonCount: buttonMatches.length,
      emptyButtons,
      linkCount: anchorTags.length,
      deadLinks,
      formCount,
      inputCount: inputTags.length,
      imageCount: imgTags.length,
      imagesMissingAlt,
      externalScriptCount,
      duplicateIds,
      visibleTextChars: stripTags(cleanHtml).length,
    },
    assetChecks,
    hints,
    probedAt: new Date().toISOString(),
  };
}

export function formatBrowserProbeForAI(probe: BrowserProbeResult): string {
  const lines = [
    '=== LIVE BROWSER / HTTP PROBE RESULT (REAL SERVER CHECK) ===',
    `URL: ${probe.requestedUrl} -> Final: ${probe.finalUrl}`,
    `HTTP Status: ${probe.status} (${probe.ok ? 'OK' : 'ERROR'}) | Latency: ${probe.latencyMs}ms | HTTPS: ${probe.isHttps ? 'YES' : 'NO'}`,
    `Content-Type: ${probe.contentType || 'unknown'} | Iframe Embed Allowed: ${probe.canEmbedInIframe ? 'YES' : 'NO'}`,
    `Redirects: ${probe.redirectChain.length ? probe.redirectChain.join(' ; ') : 'none'}`,
    `Security Headers: CSP=${probe.securityHeaders.hasCsp}, HSTS=${probe.securityHeaders.hasHsts}, X-Content-Type-Options=${probe.securityHeaders.hasXContentTypeOptions}, Referrer-Policy=${probe.securityHeaders.hasReferrerPolicy}, X-Frame-Options=${probe.securityHeaders.xFrameOptions || 'unset'}`,
    `DOM: lang="${probe.dom.lang}" dir="${probe.dom.dir}" title="${probe.dom.title}" description="${probe.dom.description}" viewport="${probe.dom.viewport}"`,
    `SEO/PWA: canonical=${probe.dom.hasCanonical}, openGraph=${probe.dom.hasOpenGraph}, manifest=${probe.dom.hasManifest}, h1Count=${probe.dom.h1Count}`,
    `Interactive: buttons=${probe.dom.buttonCount} (empty/unlabeled=${probe.dom.emptyButtons}), links=${probe.dom.linkCount} (dead=#/js=${probe.dom.deadLinks}), forms=${probe.dom.formCount}, inputs=${probe.dom.inputCount}, images=${probe.dom.imageCount} (missingAlt=${probe.dom.imagesMissingAlt}), externalScripts=${probe.dom.externalScriptCount}, visibleTextChars=${probe.dom.visibleTextChars}`,
    `Duplicate IDs: ${probe.dom.duplicateIds.length ? probe.dom.duplicateIds.join(', ') : 'none'}`,
    `Asset Checks: ${
      probe.assetChecks.length
        ? probe.assetChecks.map((a) => `${a.kind}:${a.url} -> ${a.status || 'ERR'} (${a.latencyMs}ms)`).join(' | ')
        : 'none checked'
    }`,
    `Automated Hints: ${probe.hints.length ? probe.hints.join(' | ') : 'none'}`,
  ];
  return lines.join('\n');
}
