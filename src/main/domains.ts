export const YOUTUBE_HOME_URL = "https://www.youtube.com/";

export const FIREFOX_AUTH_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:136.0) Gecko/20100101 Firefox/136.0";

export const LINUX_FIREFOX_AUTH_UA =
  "Mozilla/5.0 (X11; Linux x86_64; rv:136.0) Gecko/20100101 Firefox/136.0";

export function getFirefoxAuthUserAgent(
  platform: NodeJS.Platform = process.platform,
): string {
  return platform === "linux" ? LINUX_FIREFOX_AUTH_UA : FIREFOX_AUTH_UA;
}

export const GOOGLE_SIGNIN_URL =
  "https://accounts.google.com/ServiceLogin?service=youtube&continue=https%3A%2F%2Fwww.youtube.com%2Fsignin%3Faction_handle_signin%3Dtrue%26app%3Ddesktop%26next%3Dhttps%253A%252F%252Fwww.youtube.com%252F";

export const GOOGLE_ACCOUNT_CHOOSER_URL =
  "https://accounts.google.com/AccountChooser?service=youtube&continue=https%3A%2F%2Fwww.youtube.com%2Fsignin%3Faction_handle_signin%3Dtrue%26app%3Ddesktop%26next%3Dhttps%253A%252F%252Fwww.youtube.com%252F";

const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "studio.youtube.com",
  "music.youtube.com",
  "tv.youtube.com",
  "consent.youtube.com",
  "accounts.youtube.com",
  "youtu.be",
]);

const STATIC_GOOGLE_AUTH_HOSTS = new Set([
  "gds.google.com",
  "ogs.google.com",
  "accounts.youtube.com",
]);

const SUPPORTED_GOOGLE_TLDS = new Set([
  ".google.com",
  ".google.ad",
  ".google.ae",
  ".google.com.af",
  ".google.com.ag",
  ".google.al",
  ".google.am",
  ".google.co.ao",
  ".google.com.ar",
  ".google.as",
  ".google.at",
  ".google.com.au",
  ".google.az",
  ".google.ba",
  ".google.com.bd",
  ".google.be",
  ".google.bf",
  ".google.bg",
  ".google.com.bh",
  ".google.bi",
  ".google.bj",
  ".google.com.bn",
  ".google.com.bo",
  ".google.com.br",
  ".google.bs",
  ".google.bt",
  ".google.co.bw",
  ".google.by",
  ".google.com.bz",
  ".google.ca",
  ".google.cd",
  ".google.cf",
  ".google.cg",
  ".google.ch",
  ".google.ci",
  ".google.co.ck",
  ".google.cl",
  ".google.cm",
  ".google.cn",
  ".google.com.co",
  ".google.co.cr",
  ".google.com.cu",
  ".google.cv",
  ".google.com.cy",
  ".google.cz",
  ".google.de",
  ".google.dj",
  ".google.dk",
  ".google.dm",
  ".google.com.do",
  ".google.dz",
  ".google.com.ec",
  ".google.ee",
  ".google.com.eg",
  ".google.es",
  ".google.com.et",
  ".google.fi",
  ".google.com.fj",
  ".google.fm",
  ".google.fr",
  ".google.ga",
  ".google.ge",
  ".google.gg",
  ".google.com.gh",
  ".google.com.gi",
  ".google.gl",
  ".google.gm",
  ".google.gr",
  ".google.com.gt",
  ".google.gy",
  ".google.com.hk",
  ".google.hn",
  ".google.hr",
  ".google.ht",
  ".google.hu",
  ".google.co.id",
  ".google.ie",
  ".google.co.il",
  ".google.im",
  ".google.co.in",
  ".google.iq",
  ".google.is",
  ".google.it",
  ".google.je",
  ".google.com.jm",
  ".google.jo",
  ".google.co.jp",
  ".google.co.ke",
  ".google.com.kh",
  ".google.ki",
  ".google.kg",
  ".google.co.kr",
  ".google.com.kw",
  ".google.kz",
  ".google.la",
  ".google.com.lb",
  ".google.li",
  ".google.lk",
  ".google.co.ls",
  ".google.lt",
  ".google.lu",
  ".google.lv",
  ".google.com.ly",
  ".google.co.ma",
  ".google.md",
  ".google.me",
  ".google.mg",
  ".google.mk",
  ".google.ml",
  ".google.com.mm",
  ".google.mn",
  ".google.com.mt",
  ".google.mu",
  ".google.mv",
  ".google.mw",
  ".google.com.mx",
  ".google.com.my",
  ".google.co.mz",
  ".google.com.na",
  ".google.com.ng",
  ".google.com.ni",
  ".google.ne",
  ".google.nl",
  ".google.no",
  ".google.com.np",
  ".google.nr",
  ".google.nu",
  ".google.co.nz",
  ".google.com.om",
  ".google.com.pa",
  ".google.com.pe",
  ".google.com.pg",
  ".google.com.ph",
  ".google.com.pk",
  ".google.pl",
  ".google.pn",
  ".google.com.pr",
  ".google.ps",
  ".google.pt",
  ".google.com.py",
  ".google.com.qa",
  ".google.ro",
  ".google.ru",
  ".google.rw",
  ".google.com.sa",
  ".google.com.sb",
  ".google.sc",
  ".google.se",
  ".google.com.sg",
  ".google.sh",
  ".google.si",
  ".google.sk",
  ".google.com.sl",
  ".google.sn",
  ".google.so",
  ".google.sm",
  ".google.sr",
  ".google.st",
  ".google.com.sv",
  ".google.td",
  ".google.tg",
  ".google.co.th",
  ".google.com.tj",
  ".google.tl",
  ".google.tm",
  ".google.tn",
  ".google.to",
  ".google.com.tr",
  ".google.tt",
  ".google.com.tw",
  ".google.co.tz",
  ".google.com.ua",
  ".google.co.ug",
  ".google.co.uk",
  ".google.com.uy",
  ".google.co.uz",
  ".google.com.vc",
  ".google.co.ve",
  ".google.co.vi",
  ".google.com.vn",
  ".google.vu",
  ".google.ws",
  ".google.rs",
  ".google.co.za",
  ".google.co.zm",
  ".google.co.zw",
  ".google.cat",
]);

const GOOGLE_AUTH_SUBDOMAINS = ["accounts", "myaccount", "consent"] as const;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Strip Electron and app-specific tokens from Chromium's User-Agent string so
 * Google services treat the session as a standard desktop Chrome browser.
 */
export function cleanUserAgent(
  rawUA: string,
  appNames: string[] = ["youtube-desktop", "YouTube Desktop", "YouTubeDesktop"],
): string {
  let result = rawUA.replace(/\s*Electron\/\S+/g, "");
  for (const appName of appNames) {
    if (!appName) continue;
    const candidates = [appName, encodeURIComponent(appName)];
    for (const candidate of candidates) {
      const tokenPattern = new RegExp(`\\s*${escapeRegex(candidate)}\\/\\S+`, "g");
      result = result.replace(tokenPattern, "");
    }
  }
  result = result.replace(
    /(\(KHTML, like Gecko\))\s+.*?\s+(Chrome\/\S+)/g,
    "$1 $2",
  );
  return result.replace(/\s{2,}/g, " ").trim();
}

export function buildChromeClientHints(chromeVersion: string): {
  secChUa: string;
  secChUaFullVersionList: string;
} {
  const cleaned = chromeVersion.trim() || "136.0.0.0";
  const major = cleaned.split(".")[0] || "136";
  return {
    secChUa: `"Not(A:Brand";v="24", "Chromium";v="${major}", "Google Chrome";v="${major}"`,
    secChUaFullVersionList: `"Not(A:Brand";v="24.0.0.0", "Chromium";v="${cleaned}", "Google Chrome";v="${cleaned}"`,
  };
}

/**
 * Strip Chromium Sec-CH-UA* Client Hints and force the platform-appropriate
 * Firefox UA for dedicated Google Account sign-in requests.
 */
export function applyAuthRequestHeaders(
  headers: Record<string, string>,
  userAgent: string = FIREFOX_AUTH_UA,
): Record<string, string> {
  const next: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    const lower = key.toLowerCase();
    if (lower === "user-agent" || lower.startsWith("sec-ch-ua")) {
      continue;
    }
    next[key] = value;
  }
  next["User-Agent"] = userAgent;
  return next;
}

/**
 * Ensure outgoing requests from standard YouTube views use the cleaned Chrome
 * User-Agent and matching Chrome Client Hints.
 */
export function applyChromeRequestHeaders(
  headers: Record<string, string>,
  userAgent: string,
  chromeVersion: string,
): Record<string, string> {
  const { secChUa, secChUaFullVersionList } =
    buildChromeClientHints(chromeVersion);
  const next: Record<string, string> = {};
  let hasSecChUa = false;

  for (const [key, value] of Object.entries(headers)) {
    const lower = key.toLowerCase();
    if (lower === "user-agent") {
      continue;
    }
    if (lower === "sec-ch-ua") {
      next[key] = secChUa;
      hasSecChUa = true;
      continue;
    }
    if (lower === "sec-ch-ua-full-version-list") {
      next[key] = secChUaFullVersionList;
      continue;
    }
    next[key] = value;
  }

  next["User-Agent"] = userAgent;
  if (!hasSecChUa && Object.keys(headers).some((k) => k.toLowerCase().startsWith("sec-ch-ua"))) {
    next["Sec-CH-UA"] = secChUa;
  }
  return next;
}

export function isYouTubeHost(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase();
  return YOUTUBE_HOSTS.has(normalized);
}

/**
 * Match Google Accounts auth hosts across supported ccTLDs (with an optional
 * single leading dot from cookie domains), excluding other auth subdomains.
 */
export function isGoogleAccountsHost(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase().replace(/^\./, "");
  return (
    normalized.startsWith("accounts") &&
    SUPPORTED_GOOGLE_TLDS.has(normalized.slice("accounts".length))
  );
}

/**
 * Match Google Account management hosts (`myaccount.*`) across supported
 * ccTLDs so they can open in the system browser instead of the compact sign-in window.
 */
export function isGoogleAccountManagementHost(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase().replace(/^\./, "");
  return (
    normalized.startsWith("myaccount") &&
    SUPPORTED_GOOGLE_TLDS.has(normalized.slice("myaccount".length))
  );
}

/**
 * Validate Google auth/account/consent hosts with strict prefix + ccTLD checks
 * so spoofed hostnames like `accounts.google.com.evil.com` are rejected.
 */
export function isGoogleAuthHost(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase();
  if (!normalized) return false;
  if (STATIC_GOOGLE_AUTH_HOSTS.has(normalized)) {
    return true;
  }

  for (const prefix of GOOGLE_AUTH_SUBDOMAINS) {
    if (normalized.startsWith(prefix)) {
      const suffix = normalized.slice(prefix.length);
      if (SUPPORTED_GOOGLE_TLDS.has(suffix)) {
        return true;
      }
    }
  }

  return false;
}

export function isAllowedInAppUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return false;
    }
    return isYouTubeHost(parsed.hostname) || isGoogleAuthHost(parsed.hostname);
  } catch {
    return false;
  }
}

export function isGoogleAuthUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    if (isGoogleAuthHost(host)) {
      return true;
    }
    if (
      (host === "www.youtube.com" || host === "youtube.com") &&
      (parsed.pathname.startsWith("/signin") ||
        parsed.pathname.startsWith("/logout"))
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function isSafeExternalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

/**
 * Convert incoming `youtubedesktop://...` or YouTube URLs into a safe in-app
 * `https://` target, rejecting invalid protocols or non-YouTube hosts.
 */
export function normalizeYouTubeDeepLink(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    let candidate: string | null = null;
    if (parsed.protocol === "youtubedesktop:") {
      const target = trimmed
        .replace(/^youtubedesktop:\/{0,2}/i, "")
        .replace(/^\/+/, "");
      candidate = `https://www.youtube.com/${target}`;
    } else if (parsed.protocol === "https:" && isYouTubeHost(parsed.hostname)) {
      candidate = parsed.toString();
    }

    if (!candidate || !isAllowedInAppUrl(candidate)) {
      return null;
    }

    const normalized = new URL(candidate);
    if (
      normalized.protocol !== "https:" ||
      !isYouTubeHost(normalized.hostname) ||
      isGoogleAuthUrl(normalized.toString())
    ) {
      return null;
    }

    return normalized.toString();
  } catch {
    return null;
  }
}

const NON_BROWSE_YOUTUBE_PREFIXES = [
  "/watch",
  "/shorts",
  "/signin",
  "/logout",
  "/embed",
  "/live_chat",
  "/redirect",
];

/**
 * Check whether a URL is a YouTube browse/list page (creator channel, home,
 * subscriptions, search, playlist, etc.) whose scroll/DOM state should stay
 * preserved when opening a video.
 */
export function isYouTubeBrowsePageUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (host !== "www.youtube.com" && host !== "youtube.com") {
      return false;
    }
    const pathname = parsed.pathname.toLowerCase();
    return !NON_BROWSE_YOUTUBE_PREFIXES.some(
      (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
    );
  } catch {
    return false;
  }
}

/**
 * Check whether a URL targets an individual YouTube watch video or Short.
 */
export function isYouTubeVideoUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (host !== "www.youtube.com" && host !== "youtube.com") {
      return false;
    }
    const pathname = parsed.pathname;
    if (pathname === "/watch") {
      const videoId = parsed.searchParams.get("v");
      return Boolean(videoId && videoId.trim().length > 0);
    }
    if (pathname.startsWith("/shorts/")) {
      const rest = pathname.slice("/shorts/".length).split("/")[0];
      return Boolean(rest && rest.trim().length > 0);
    }
    return false;
  } catch {
    return false;
  }
}

export function shouldOpenVideoInLayer(
  currentPageUrl: string,
  targetUrl: string,
): boolean {
  return isYouTubeBrowsePageUrl(currentPageUrl) && isYouTubeVideoUrl(targetUrl);
}
