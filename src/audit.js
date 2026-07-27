import dns from 'node:dns/promises';
import net from 'node:net';

process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

const DEFAULT_TIMEOUT_MS = 8000;
const MAX_RESPONSE_BYTES = 2_000_000;
const BLOCKED_HOSTS = new Set(['localhost']);

export class AuditError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'AuditError';
    this.status = status;
    this.code = code;
  }
}

export function normalizeUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || rawUrl.trim().length === 0) {
    throw new AuditError(400, 'INVALID_URL', 'Please provide a URL to audit.');
  }

  let candidate = rawUrl.trim();
  if (!/^[a-z][a-z\d+\-.]*:\/\//i.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  let url;
  try {
    url = new URL(candidate);
  } catch {
    throw new AuditError(400, 'INVALID_URL', 'The URL is not valid.');
  }

  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new AuditError(400, 'UNSUPPORTED_PROTOCOL', 'Only HTTP and HTTPS URLs can be audited.');
  }

  if (!url.hostname || BLOCKED_HOSTS.has(url.hostname.toLowerCase())) {
    throw new AuditError(400, 'INVALID_HOST', 'Please provide a public website URL.');
  }

  return url;
}

export async function auditUrl(rawUrl, options = {}) {
  const url = normalizeUrl(rawUrl);
  const serverIp = await assertPublicHostname(url.hostname);

  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const startedAt = performance.now();

  let response;
  try {
    response = await fetch(url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'user-agent': 'Mozilla/5.0 (compatible; PagePulseAudit/1.0)'
      }
    });
  } catch (error) {
    if (error.name === 'AbortError') {
      throw new AuditError(504, 'TIMEOUT', `The page did not respond within ${timeoutMs / 1000} seconds.`);
    }
    console.error('Fetch error:', error.message);
    throw new AuditError(502, 'FETCH_FAILED', `The page could not be reached. (${error.cause?.code ?? error.message})`);
  } finally {
    clearTimeout(timeout);
  }

  const responseTimeMs = Math.round(performance.now() - startedAt);
  const contentType = response.headers.get('content-type') ?? '';

  if (!contentType.toLowerCase().includes('text/html') && !contentType.toLowerCase().includes('application/xhtml+xml')) {
    throw new AuditError(415, 'NON_HTML_RESPONSE', 'The URL did not return an HTML page.');
  }

  const html = await readLimitedText(response);
  const siteFiles = await fetchSiteFiles(new URL(response.url), timeoutMs);
  return buildReport({
    finalUrl: response.url,
    httpStatus: response.status,
    responseTimeMs,
    contentType,
    html,
    serverIp,
    siteFiles
  });
}

export function buildReport({ finalUrl, httpStatus, responseTimeMs, contentType, html, serverIp = '', siteFiles = {} }) {
  const url = new URL(finalUrl);
  const title = extractFirstTagText(html, 'title');
  const metaDescription = extractMetaDescription(html);
  const headings = extractHeadings(html);
  const h1Count = headings.h1.length;
  const images = analyzeImages(html);
  const links = analyzeLinks(html, url);
  const wordCount = countVisibleWords(html);
  const canonical = extractLinkHref(html, 'canonical');
  const lang = extractHtmlAttribute(html, 'lang');
  const viewport = getMetaContent(html, 'viewport');
  const robots = getMetaContent(html, 'robots');
  const charset = extractCharset(html) || contentType.match(/charset=([^;]+)/i)?.[1] || '';
  const keywordSummary = extractKeywords(html, title, metaDescription, headings);
  const checks = buildChecks({
    finalUrl,
    httpStatus,
    responseTimeMs,
    title,
    metaDescription,
    h1Count,
    wordCount,
    images,
    links,
    canonical,
    lang,
    viewport,
    robots,
    siteFiles,
    html
  });
  const score = calculateScore(checks);

  return {
    url: finalUrl,
    httpStatus,
    ok: httpStatus >= 200 && httpStatus < 400,
    responseTimeMs,
    contentType,
    title,
    metaDescription,
    h1Count,
    imagesMissingAlt: images.missingAlt,
    wordCount,
    score,
    grade: scoreToGrade(score),
    generatedAt: new Date().toISOString(),
    page: {
      host: url.hostname,
      protocol: url.protocol.replace(':', ''),
      serverIp,
      htmlSizeBytes: new TextEncoder().encode(html).byteLength,
      charset,
      language: lang || '',
      canonical: canonical || '',
      noindex: /noindex/i.test(robots || ''),
      robotsMeta: robots || ''
    },
    seo: {
      titleLength: title.length,
      metaDescriptionLength: metaDescription.length,
      serp: {
        site: url.hostname,
        title: title || url.hostname,
        description: metaDescription || 'No meta description was found for this page.'
      },
      headings,
      keywordSummary,
      checks: checks.filter((check) => check.category === 'On-Page SEO')
    },
    links,
    images,
    usability: {
      hasViewport: Boolean(viewport),
      hasFavicon: Boolean(extractLinkHref(html, 'icon') || extractLinkHref(html, 'shortcut icon')),
      iframeCount: countTags(html, 'iframe'),
      emailCount: (html.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) ?? []).length,
      checks: checks.filter((check) => check.category === 'Usability')
    },
    performance: {
      responseTimeMs,
      htmlSizeBytes: new TextEncoder().encode(html).byteLength,
      inlineStyleCount: (html.match(/\sstyle\s*=/gi) ?? []).length,
      scriptCount: countTags(html, 'script'),
      stylesheetCount: (html.match(/<link\b[^>]*rel=["']?stylesheet/gi) ?? []).length,
      deprecatedTagCount: (html.match(/<(center|font|marquee|blink)\b/gi) ?? []).length,
      checks: checks.filter((check) => check.category === 'Performance')
    },
    social: analyzeSocial(html, links.all),
    technical: {
      canonical: canonical || '',
      hasRobotsTxt: Boolean(siteFiles.robotsTxt),
      hasSitemap: Boolean(siteFiles.sitemap),
      structuredDataCount: (html.match(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>/gi) ?? []).length,
      analytics: detectAnalytics(html),
      checks: checks.filter((check) => check.category === 'Technical')
    },
    recommendations: buildRecommendations(checks)
  };
}

async function assertPublicHostname(hostname) {
  if (net.isIP(hostname) && isPrivateIp(hostname)) {
    throw new AuditError(400, 'PRIVATE_HOST', 'Private network URLs cannot be audited.');
  }

  try {
    const records = await dns.lookup(hostname, { all: true, verbatim: true });
    if (records.some((record) => isPrivateIp(record.address))) {
      throw new AuditError(400, 'PRIVATE_HOST', 'Private network URLs cannot be audited.');
    }
    return records[0]?.address ?? '';
  } catch (error) {
    if (error instanceof AuditError) throw error;
    throw new AuditError(400, 'DNS_LOOKUP_FAILED', 'The hostname could not be resolved.');
  }
}

async function fetchSiteFiles(pageUrl, timeoutMs) {
  const origin = pageUrl.origin;
  const [robotsTxt, sitemap] = await Promise.all([
    fetchOptionalText(`${origin}/robots.txt`, timeoutMs),
    fetchOptionalText(`${origin}/sitemap.xml`, timeoutMs)
  ]);

  return {
    robotsTxt: robotsTxt.ok,
    sitemap: sitemap.ok || /sitemap:/i.test(robotsTxt.text),
    robotsTxtUrl: `${origin}/robots.txt`,
    sitemapUrl: `${origin}/sitemap.xml`
  };
}

async function fetchOptionalText(url, timeoutMs) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), Math.min(timeoutMs, 3500));

  try {
    const response = await fetch(url, { signal: controller.signal, redirect: 'follow' });
    const contentType = response.headers.get('content-type') ?? '';
    const text = contentType.includes('text') || contentType.includes('xml') ? await response.text() : '';
    return { ok: response.ok, text };
  } catch {
    return { ok: false, text: '' };
  } finally {
    clearTimeout(timeout);
  }
}

function isPrivateIp(address) {
  if (net.isIPv4(address)) {
    const parts = address.split('.').map(Number);
    const [a, b] = parts;
    return (
      a === 10 ||
      a === 127 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 169 && b === 254) ||
      a === 0
    );
  }

  if (net.isIPv6(address)) {
    const normalized = address.toLowerCase();
    return normalized === '::1' || normalized.startsWith('fc') || normalized.startsWith('fd') || normalized.startsWith('fe80');
  }

  return false;
}

async function readLimitedText(response) {
  const reader = response.body?.getReader();
  if (!reader) return response.text();

  const chunks = [];
  let received = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    received += value.byteLength;
    if (received > MAX_RESPONSE_BYTES) {
      throw new AuditError(413, 'RESPONSE_TOO_LARGE', 'The HTML response is too large to audit safely.');
    }

    chunks.push(value);
  }

  return new TextDecoder().decode(concatUint8Arrays(chunks, received));
}

function concatUint8Arrays(chunks, totalLength) {
  const merged = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

function extractFirstTagText(html, tagName) {
  const match = html.match(new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`, 'i'));
  return cleanText(match?.[1] ?? '');
}

function extractMetaDescription(html) {
  return getMetaContent(html, 'description') || getMetaProperty(html, 'og:description') || '';
}

function getMetaContent(html, wantedName) {
  const metaTagMatches = html.match(/<meta\b[^>]*>/gi) ?? [];

  for (const tag of metaTagMatches) {
    const attributes = parseAttributes(tag);
    const name = attributes.name?.toLowerCase();

    if (name === wantedName.toLowerCase()) {
      return cleanText(attributes.content ?? '');
    }
  }

  return '';
}

function getMetaProperty(html, wantedProperty) {
  const metaTagMatches = html.match(/<meta\b[^>]*>/gi) ?? [];

  for (const tag of metaTagMatches) {
    const attributes = parseAttributes(tag);
    const property = attributes.property?.toLowerCase();

    if (property === wantedProperty.toLowerCase()) {
      return cleanText(attributes.content ?? '');
    }
  }

  return '';
}

function countTags(html, tagName) {
  return (html.match(new RegExp(`<${tagName}\\b`, 'gi')) ?? []).length;
}

function countImagesMissingAlt(html) {
  const imageTags = html.match(/<img\b[^>]*>/gi) ?? [];
  return imageTags.filter((tag) => {
    const attributes = parseAttributes(tag);
    return !Object.hasOwn(attributes, 'alt') || attributes.alt.trim().length === 0;
  }).length;
}

function analyzeImages(html) {
  const imageTags = html.match(/<img\b[^>]*>/gi) ?? [];
  const missing = [];

  for (const tag of imageTags) {
    const attributes = parseAttributes(tag);
    if (!Object.hasOwn(attributes, 'alt') || attributes.alt.trim().length === 0) {
      missing.push(attributes.src || 'Inline/unknown image');
    }
  }

  return {
    total: imageTags.length,
    missingAlt: missing.length,
    withAlt: imageTags.length - missing.length,
    missingAltExamples: missing.slice(0, 6)
  };
}

function analyzeLinks(html, baseUrl) {
  const anchorTags = html.match(/<a\b[^>]*href\s*=\s*["'][^"']+["'][^>]*>/gi) ?? [];
  const all = [];
  let internal = 0;
  let externalFollow = 0;
  let externalNofollow = 0;
  let friendly = 0;

  for (const tag of anchorTags) {
    const attributes = parseAttributes(tag);
    const href = attributes.href || '';
    if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:')) continue;

    let linkUrl;
    try {
      linkUrl = new URL(href, baseUrl);
    } catch {
      continue;
    }

    const isInternal = linkUrl.hostname === baseUrl.hostname;
    const nofollow = /\bnofollow\b/i.test(attributes.rel || '');
    const item = { href: linkUrl.href, isInternal, nofollow };
    all.push(item);

    if (isInternal) internal += 1;
    else if (nofollow) externalNofollow += 1;
    else externalFollow += 1;

    if (isFriendlyUrl(linkUrl)) friendly += 1;
  }

  return {
    total: all.length,
    internal,
    externalFollow,
    externalNofollow,
    friendly,
    unfriendly: Math.max(all.length - friendly, 0),
    all: all.slice(0, 50)
  };
}

function isFriendlyUrl(url) {
  return url.pathname.length < 85 && !/[?&=_%]{2,}/.test(url.href) && !/\.(php|aspx|jsp)$/i.test(url.pathname);
}

function extractHeadings(html) {
  const headings = {};
  for (let level = 1; level <= 6; level += 1) {
    const matches = [...html.matchAll(new RegExp(`<h${level}\\b[^>]*>([\\s\\S]*?)<\\/h${level}>`, 'gi'))];
    headings[`h${level}`] = matches.map((match) => cleanText(match[1])).filter(Boolean);
  }
  return headings;
}

function extractLinkHref(html, relValue) {
  const linkTags = html.match(/<link\b[^>]*>/gi) ?? [];
  for (const tag of linkTags) {
    const attributes = parseAttributes(tag);
    const rel = attributes.rel?.toLowerCase() || '';
    if (rel.split(/\s+/).includes(relValue.toLowerCase())) {
      return attributes.href || '';
    }
  }
  return '';
}

function extractHtmlAttribute(html, attribute) {
  const match = html.match(/<html\b[^>]*>/i);
  if (!match) return '';
  return parseAttributes(match[0])[attribute.toLowerCase()] || '';
}

function extractCharset(html) {
  const metaTagMatches = html.match(/<meta\b[^>]*>/gi) ?? [];
  for (const tag of metaTagMatches) {
    const attributes = parseAttributes(tag);
    if (attributes.charset) return attributes.charset;
  }
  return '';
}

function extractKeywords(html, title, metaDescription, headings) {
  const text = decodeHtmlEntities(
    html
      .replace(/<head\b[\s\S]*?<\/head>/gi, ' ')
      .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
  ).toLowerCase();
  const stopWords = new Set(['the', 'and', 'for', 'with', 'that', 'this', 'your', 'you', 'are', 'from', 'have', 'has', 'into', 'will', 'can', 'our', 'not', 'but', 'all', 'more']);
  const counts = new Map();
  for (const word of text.match(/\b[a-z][a-z0-9-]{2,}\b/g) ?? []) {
    if (stopWords.has(word)) continue;
    counts.set(word, (counts.get(word) ?? 0) + 1);
  }

  const headingText = Object.values(headings).flat().join(' ').toLowerCase();
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([keyword, frequency]) => ({
      keyword,
      frequency,
      inTitle: title.toLowerCase().includes(keyword),
      inMeta: metaDescription.toLowerCase().includes(keyword),
      inHeadings: headingText.includes(keyword)
    }));
}

function analyzeSocial(html, links) {
  const socialHosts = {
    facebook: /facebook\.com/i,
    x: /(twitter\.com|x\.com)/i,
    instagram: /instagram\.com/i,
    linkedin: /linkedin\.com/i,
    youtube: /youtube\.com|youtu\.be/i
  };
  const profiles = {};
  for (const [name, pattern] of Object.entries(socialHosts)) {
    profiles[name] = links.find((link) => pattern.test(link.href))?.href || '';
  }

  return {
    profiles,
    openGraphTags: (html.match(/<meta\b[^>]*property=["']og:/gi) ?? []).length,
    twitterCardTags: (html.match(/<meta\b[^>]*name=["']twitter:/gi) ?? []).length
  };
}

function detectAnalytics(html) {
  const tools = [];
  const detectors = [
    ['Google Analytics', /google-analytics|gtag\(|UA-\d|G-[A-Z0-9]/i],
    ['Google Tag Manager', /googletagmanager|GTM-/i],
    ['Facebook Pixel', /fbq\(|facebook\.net\/signals/i],
    ['LinkedIn Insight', /snap\.licdn\.com|linkedin_partner_id/i],
    ['Hotjar', /hotjar|hj\(/i]
  ];
  for (const [name, pattern] of detectors) {
    if (pattern.test(html)) tools.push(name);
  }
  return tools;
}

function buildChecks(data) {
  const checks = [
    check('On-Page SEO', 'Title tag length', data.title.length >= 30 && data.title.length <= 60, `Length: ${data.title.length}`, 'Aim for 30-60 characters.'),
    check('On-Page SEO', 'Meta description length', data.metaDescription.length >= 120 && data.metaDescription.length <= 160, `Length: ${data.metaDescription.length}`, 'Aim for 120-160 characters.'),
    check('On-Page SEO', 'Single H1 tag', data.h1Count === 1, `${data.h1Count} found`, 'Use exactly one clear H1.'),
    check('On-Page SEO', 'Enough visible content', data.wordCount >= 300, `${data.wordCount} words`, 'Add more useful page copy.'),
    check('On-Page SEO', 'Image alt attributes', data.images.missingAlt === 0, `${data.images.missingAlt} missing`, 'Add descriptive alt text to images.'),
    check('On-Page SEO', 'Canonical tag', Boolean(data.canonical), data.canonical || 'Missing', 'Add a canonical URL.'),
    check('Technical', 'HTTPS enabled', data.finalUrl.startsWith('https://'), data.finalUrl.startsWith('https://') ? 'Secure URL' : 'Not HTTPS', 'Serve the page over HTTPS.'),
    check('Technical', 'No noindex directive', !/noindex/i.test(data.robots || ''), data.robots || 'No robots meta', 'Remove noindex if this page should rank.'),
    check('Technical', 'Robots.txt detected', Boolean(data.siteFiles.robotsTxt), data.siteFiles.robotsTxt ? 'Found' : 'Not found', 'Add a robots.txt file.'),
    check('Technical', 'Sitemap detected', Boolean(data.siteFiles.sitemap), data.siteFiles.sitemap ? 'Found' : 'Not found', 'Publish an XML sitemap.'),
    check('Usability', 'Mobile viewport', Boolean(data.viewport), data.viewport || 'Missing', 'Add a responsive viewport meta tag.'),
    check('Usability', 'Language declared', Boolean(data.lang), data.lang || 'Missing', 'Add a lang attribute on the html tag.'),
    check('Usability', 'No plain-text emails', !/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(data.html), 'Checked page HTML', 'Use forms or obfuscated contact methods.'),
    check('Performance', 'Fast server response', data.responseTimeMs < 1000, `${data.responseTimeMs} ms`, 'Improve hosting or caching.'),
    check('Performance', 'Lean HTML document', new TextEncoder().encode(data.html).byteLength < 500_000, `${formatBytes(new TextEncoder().encode(data.html).byteLength)}`, 'Reduce rendered HTML size.'),
    check('Performance', 'Limited inline styles', (data.html.match(/\sstyle\s*=/gi) ?? []).length < 20, `${(data.html.match(/\sstyle\s*=/gi) ?? []).length} found`, 'Move inline styles into CSS.'),
    check('Performance', 'No deprecated HTML tags', !/<(center|font|marquee|blink)\b/i.test(data.html), 'Checked HTML', 'Replace deprecated tags with modern HTML/CSS.')
  ];
  return checks;
}

function check(category, label, passed, value, advice) {
  return { category, label, status: passed ? 'pass' : 'warn', value, advice };
}

function calculateScore(checks) {
  const passed = checks.filter((item) => item.status === 'pass').length;
  return Math.round((passed / checks.length) * 100);
}

function scoreToGrade(score) {
  if (score >= 97) return 'A+';
  if (score >= 90) return 'A';
  if (score >= 82) return 'B+';
  if (score >= 75) return 'B';
  if (score >= 65) return 'C';
  if (score >= 50) return 'D';
  return 'F';
}

function buildRecommendations(checks) {
  const priority = {
    'Meta description length': 'High',
    'Single H1 tag': 'High',
    'Title tag length': 'High',
    'Image alt attributes': 'Medium',
    'Mobile viewport': 'Medium',
    'Sitemap detected': 'Medium'
  };

  return checks
    .filter((item) => item.status !== 'pass')
    .slice(0, 8)
    .map((item) => ({
      category: item.category,
      title: item.advice,
      priority: priority[item.label] || 'Low',
      detail: `${item.label}: ${item.value}`
    }));
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

function countVisibleWords(html) {
  const visibleText = html
    .replace(/<head\b[\s\S]*?<\/head>/gi, ' ')
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ');

  const decoded = decodeHtmlEntities(visibleText);
  const words = decoded.match(/\b[\p{L}\p{N}][\p{L}\p{N}'-]*\b/gu) ?? [];
  return words.length;
}

function parseAttributes(tag) {
  const attributes = {};
  const pattern = /([^\s"'=<>`]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match;

  while ((match = pattern.exec(tag))) {
    const [, rawName, doubleQuoted, singleQuoted, unquoted] = match;
    const name = rawName.toLowerCase();
    if (name.startsWith('<') || name === 'img' || name === 'meta') continue;
    attributes[name] = decodeHtmlEntities(doubleQuoted ?? singleQuoted ?? unquoted ?? '');
  }

  return attributes;
}

function cleanText(value) {
  return decodeHtmlEntities(value)
    .replace(/\s+/g, ' ')
    .trim();
}

function decodeHtmlEntities(value) {
  return value
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([\da-f]+);/gi, (_, code) => String.fromCodePoint(Number.parseInt(code, 16)));
}
