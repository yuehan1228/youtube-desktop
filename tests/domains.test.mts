import assert from "node:assert/strict";
import fs from "node:fs";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import ts from "typescript";

registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".ts")) {
      const source = fs.readFileSync(fileURLToPath(url), "utf8");
      const transpiled = ts.transpileModule(source, {
        fileName: fileURLToPath(url),
        compilerOptions: {
          module: ts.ModuleKind.ESNext,
          target: ts.ScriptTarget.ES2022,
        },
      });
      return {
        format: "module",
        shortCircuit: true,
        source: transpiled.outputText,
      };
    }
    return nextLoad(url, context);
  },
});

const {
  applyAuthRequestHeaders,
  applyChromeRequestHeaders,
  cleanUserAgent,
  FIREFOX_AUTH_UA,
  getFirefoxAuthUserAgent,
  GOOGLE_ACCOUNT_CHOOSER_URL,
  GOOGLE_SIGNIN_URL,
  isAllowedInAppUrl,
  isGoogleAccountsHost,
  isGoogleAuthHost,
  isGoogleAuthUrl,
  isSafeExternalUrl,
  isYouTubeBrowsePageUrl,
  isYouTubeHost,
  isYouTubeVideoUrl,
  LINUX_FIREFOX_AUTH_UA,
  normalizeYouTubeDeepLink,
  shouldOpenVideoInLayer,
} = await import("../src/main/domains.ts");

describe("cleanUserAgent", () => {
  it("strips Electron and app tokens while preserving Chrome/Safari tokens", () => {
    const raw =
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) youtube-desktop/1.0.0 Chrome/136.0.0.0 Electron/45.2.2 Safari/537.36";
    const cleaned = cleanUserAgent(raw);
    assert.equal(
      cleaned,
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36",
    );
  });

  it("strips URL-encoded, spaced, and arbitrary custom tokens before Chrome/", () => {
    const rawSpaced =
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) YouTube Desktop/1.0.0 Chrome/146.0.0.0 Electron/45.2.2 Safari/537.36";
    const rawEncoded =
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) YouTube%20Desktop/1.0.0 Chrome/146.0.0.0 Electron/45.2.2 Safari/537.36";
    const expected =
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36";

    assert.equal(cleanUserAgent(rawSpaced), expected);
    assert.equal(cleanUserAgent(rawEncoded), expected);
  });

  it("strips Electron and app tokens from Linux Chrome User-Agent", () => {
    const rawLinux =
      "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) youtube-desktop/1.0.3 Chrome/146.0.0.0 Electron/45.2.2 Safari/537.36";
    assert.equal(
      cleanUserAgent(rawLinux),
      "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36",
    );
  });
});

describe("getFirefoxAuthUserAgent", () => {
  it("returns platform-appropriate Firefox auth User-Agent", () => {
    assert.equal(getFirefoxAuthUserAgent("darwin"), FIREFOX_AUTH_UA);
    assert.equal(getFirefoxAuthUserAgent("linux"), LINUX_FIREFOX_AUTH_UA);
  });
});

describe("Request header helpers", () => {
  it("strips all Sec-CH-UA* headers and applies Firefox auth UA", () => {
    const result = applyAuthRequestHeaders({
      "User-Agent": "Mozilla/5.0 Chrome/146.0.0.0 Electron/45.2.2",
      "user-agent": "duplicate",
      "Sec-CH-UA": '"Chromium";v="146"',
      "sec-ch-ua-platform": '"macOS"',
      "Sec-CH-UA-Mobile": "?0",
      "Accept-Language": "zh-CN,zh;q=0.9",
      Cookie: "SID=abc",
    });

    assert.equal(result["User-Agent"], FIREFOX_AUTH_UA);
    assert.equal(result["user-agent"], undefined);
    assert.equal(result["Sec-CH-UA"], undefined);
    assert.equal(result["sec-ch-ua-platform"], undefined);
    assert.equal(result["Sec-CH-UA-Mobile"], undefined);
    assert.equal(result["Accept-Language"], "zh-CN,zh;q=0.9");
    assert.equal(result.Cookie, "SID=abc");
  });

  it("updates Sec-CH-UA and Sec-CH-UA-Full-Version-List to include Google Chrome", () => {
    const chromeUA =
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.7680.100 Safari/537.36";
    const result = applyChromeRequestHeaders(
      {
        "user-agent": "stale",
        "sec-ch-ua": '"Not:A-Brand";v="99", "Chromium";v="146"',
        "sec-ch-ua-full-version-list": '"Chromium";v="146.0.7680.100"',
        Accept: "text/html",
      },
      chromeUA,
      "146.0.7680.100",
    );

    assert.equal(result["User-Agent"], chromeUA);
    assert.equal(result["user-agent"], undefined);
    assert.match(result["sec-ch-ua"], /"Google Chrome";v="146"/);
    assert.match(
      result["sec-ch-ua-full-version-list"],
      /"Google Chrome";v="146\.0\.7680\.100"/,
    );
    assert.equal(result.Accept, "text/html");
  });
});

describe("YouTube & Google Auth domain validation", () => {
  it("recognizes valid YouTube hosts", () => {
    assert.equal(isYouTubeHost("www.youtube.com"), true);
    assert.equal(isYouTubeHost("youtube.com"), true);
    assert.equal(isYouTubeHost("studio.youtube.com"), true);
    assert.equal(isYouTubeHost("youtu.be"), true);
    assert.equal(isYouTubeHost("youtube.com.evil.com"), false);
  });

  it("allows Google auth and consent ccTLDs and rejects spoofed subdomains", () => {
    assert.equal(isGoogleAuthHost("accounts.google.com"), true);
    assert.equal(isGoogleAuthHost("accounts.google.com.hk"), true);
    assert.equal(isGoogleAuthHost("accounts.google.co.jp"), true);
    assert.equal(isGoogleAuthHost("myaccount.google.com"), true);
    assert.equal(isGoogleAuthHost("consent.google.com"), true);
    assert.equal(isGoogleAuthHost("gds.google.com"), true);
    assert.equal(isGoogleAuthHost("ogs.google.com"), true);
    assert.equal(isGoogleAuthHost("accounts.youtube.com"), true);

    assert.equal(isGoogleAuthHost("accounts.google.com.evil.com"), false);
    assert.equal(isGoogleAuthHost("evil-google.com"), false);
    assert.equal(isGoogleAuthHost("example.com"), false);
  });

  it("matches only Google accounts ccTLD hosts for cookie cleanup", () => {
    assert.equal(isGoogleAccountsHost("accounts.google.com"), true);
    assert.equal(isGoogleAccountsHost(".accounts.google.com"), true);
    assert.equal(isGoogleAccountsHost("accounts.google.com.hk"), true);
    assert.equal(isGoogleAccountsHost(".accounts.google.co.jp"), true);
    assert.equal(isGoogleAccountsHost("myaccount.google.com"), false);
    assert.equal(isGoogleAccountsHost("consent.google.com"), false);
    assert.equal(isGoogleAccountsHost("accounts.youtube.com"), false);
    assert.equal(isGoogleAccountsHost("accounts.google.com.evil.com"), false);
    assert.equal(isGoogleAccountsHost("..accounts.google.com"), false);
  });

  it("validates in-app URLs and auth URLs accurately", () => {
    assert.equal(isAllowedInAppUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ"), true);
    assert.equal(isAllowedInAppUrl(GOOGLE_SIGNIN_URL), true);
    assert.equal(isAllowedInAppUrl(GOOGLE_ACCOUNT_CHOOSER_URL), true);
    assert.equal(isAllowedInAppUrl("https://github.com/"), false);
    assert.equal(isAllowedInAppUrl("javascript:alert(1)"), false);

    assert.equal(isGoogleAuthUrl(GOOGLE_SIGNIN_URL), true);
    assert.equal(isGoogleAuthUrl(GOOGLE_ACCOUNT_CHOOSER_URL), true);
    assert.equal(
      isGoogleAuthUrl("https://www.youtube.com/signin?action_handle_signin=true"),
      true,
    );
    assert.equal(isGoogleAuthUrl("https://www.youtube.com/watch?v=abc"), false);
  });
});

describe("isSafeExternalUrl", () => {
  it("allows only http/https schemes", () => {
    assert.equal(isSafeExternalUrl("https://example.com"), true);
    assert.equal(isSafeExternalUrl("http://example.com"), true);
    assert.equal(isSafeExternalUrl("file:///etc/passwd"), false);
    assert.equal(isSafeExternalUrl("javascript:alert(1)"), false);
    assert.equal(isSafeExternalUrl("data:text/html,hi"), false);
  });
});

describe("normalizeYouTubeDeepLink", () => {
  it("normalizes custom scheme and standard YouTube URLs", () => {
    assert.equal(
      normalizeYouTubeDeepLink("youtubedesktop://watch?v=abc123"),
      "https://www.youtube.com/watch?v=abc123",
    );
    assert.equal(
      normalizeYouTubeDeepLink("youtubedesktop:watch?v=abc123"),
      "https://www.youtube.com/watch?v=abc123",
    );
    assert.equal(
      normalizeYouTubeDeepLink("  YOUTUBEDESKTOP://watch?v=abc123  "),
      "https://www.youtube.com/watch?v=abc123",
    );
    assert.equal(
      normalizeYouTubeDeepLink("https://www.youtube.com/watch?v=abc123"),
      "https://www.youtube.com/watch?v=abc123",
    );
    assert.equal(
      normalizeYouTubeDeepLink("https://youtu.be/abc123"),
      "https://youtu.be/abc123",
    );
    assert.equal(normalizeYouTubeDeepLink("youtubedesktop://logout"), null);
    assert.equal(normalizeYouTubeDeepLink("youtubedesktop://signin"), null);
    assert.equal(
      normalizeYouTubeDeepLink("https://www.youtube.com/logout"),
      null,
    );
    assert.equal(normalizeYouTubeDeepLink("https://example.com/watch"), null);
  });
});

describe("YouTube browse/video layer classifiers", () => {
  it("classifies browse pages and watch/shorts URLs accurately", () => {
    assert.equal(isYouTubeBrowsePageUrl("https://www.youtube.com/"), true);
    assert.equal(isYouTubeBrowsePageUrl("https://www.youtube.com/@MrBeast/videos"), true);
    assert.equal(isYouTubeBrowsePageUrl("https://www.youtube.com/feed/subscriptions"), true);
    assert.equal(isYouTubeBrowsePageUrl("https://www.youtube.com/watch?v=abc"), false);
    assert.equal(isYouTubeBrowsePageUrl("https://www.youtube.com/shorts/xyz"), false);

    assert.equal(isYouTubeVideoUrl("https://www.youtube.com/watch?v=abc"), true);
    assert.equal(isYouTubeVideoUrl("https://www.youtube.com/shorts/xyz"), true);
    assert.equal(isYouTubeVideoUrl("https://www.youtube.com/watch"), false);
    assert.equal(isYouTubeVideoUrl("https://www.youtube.com/shorts/"), false);
    assert.equal(isYouTubeVideoUrl("https://www.youtube.com/@MrBeast"), false);
  });

  it("opens video in layer only when navigating from a browse page to a video", () => {
    assert.equal(
      shouldOpenVideoInLayer(
        "https://www.youtube.com/@MrBeast/videos",
        "https://www.youtube.com/watch?v=abc",
      ),
      true,
    );
    assert.equal(
      shouldOpenVideoInLayer(
        "https://www.youtube.com/@MrBeast/shorts",
        "https://www.youtube.com/shorts/xyz",
      ),
      true,
    );
    assert.equal(
      shouldOpenVideoInLayer(
        "https://www.youtube.com/",
        "https://www.youtube.com/watch?v=abc",
      ),
      true,
    );
    assert.equal(
      shouldOpenVideoInLayer(
        "https://www.youtube.com/feed/subscriptions",
        "https://www.youtube.com/watch?v=abc",
      ),
      true,
    );
    assert.equal(
      shouldOpenVideoInLayer(
        "https://www.youtube.com/@MrBeast/videos",
        "https://www.youtube.com/@OtherCreator",
      ),
      false,
    );
    assert.equal(
      shouldOpenVideoInLayer(
        "https://www.youtube.com/watch?v=abc",
        "https://www.youtube.com/watch?v=def",
      ),
      false,
    );
    assert.equal(
      shouldOpenVideoInLayer(
        "https://www.youtube.com/@MrBeast/videos",
        "https://www.youtube.com/watch",
      ),
      false,
    );
  });
});
