import assert from "node:assert/strict";
import fs from "node:fs";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import ts from "typescript";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      !specifier.endsWith(".ts") &&
      !specifier.endsWith(".mts") &&
      !specifier.endsWith(".js") &&
      context.parentURL
    ) {
      const candidate = new URL(`${specifier}.ts`, context.parentURL);
      if (fs.existsSync(fileURLToPath(candidate))) {
        return {
          shortCircuit: true,
          url: candidate.href,
        };
      }
    }
    return nextResolve(specifier, context);
  },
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
  GITHUB_RELEASES_PAGE_URL,
  isNewerVersion,
  parseGitHubReleaseResponse,
  parseSemver,
  selectLinuxDebDownloadUrl,
  selectMacDmgDownloadUrl,
} = await import("../src/main/version.ts");

describe("parseSemver and isNewerVersion", () => {
  it("parses valid semver strings with or without v prefix", () => {
    assert.deepEqual(parseSemver("v1.0.2"), [1, 0, 2]);
    assert.deepEqual(parseSemver("1.10.0-beta.1"), [1, 10, 0]);
    assert.equal(parseSemver("invalid"), null);
  });

  it("compares semantic versions numerically", () => {
    assert.equal(isNewerVersion("v1.0.2", "1.0.1"), true);
    assert.equal(isNewerVersion("v1.10.0", "1.2.9"), true);
    assert.equal(isNewerVersion("v1.0.1", "1.0.1"), false);
    assert.equal(isNewerVersion("v1.0.0", "1.0.1"), false);
  });
});

describe("selectMacDmgDownloadUrl", () => {
  it("prefers matching arch DMG and rejects unsafe or non-GitHub URLs", () => {
    const assets = [
      {
        name: "YouTube-Desktop-1.0.2-x64.dmg",
        browser_download_url: "https://github.com/example/x64.dmg",
      },
      {
        name: "YouTube-Desktop-1.0.2-arm64.dmg",
        browser_download_url: "https://github.com/example/arm64.dmg",
      },
      {
        name: "YouTube-Desktop-1.0.2-bad.dmg",
        browser_download_url: "javascript:alert(1)",
      },
    ];

    assert.equal(
      selectMacDmgDownloadUrl(assets, "arm64"),
      "https://github.com/example/arm64.dmg",
    );
    assert.equal(
      selectMacDmgDownloadUrl(assets, "x64"),
      "https://github.com/example/x64.dmg",
    );
    assert.equal(
      selectMacDmgDownloadUrl(
        [
          {
            name: "YouTube-Desktop-1.0.2-arm64.dmg",
            browser_download_url: "https://github.com/example/arm64.dmg",
          },
        ],
        "x64",
      ),
      null,
    );
    assert.equal(
      selectMacDmgDownloadUrl(
        [
          {
            name: "YouTube-Desktop-1.0.2-universal.dmg",
            browser_download_url: "https://github.com/example/universal.dmg",
          },
        ],
        "x64",
      ),
      "https://github.com/example/universal.dmg",
    );
    assert.equal(
      selectMacDmgDownloadUrl(
        [
          {
            name: "YouTube-Desktop-1.0.2.dmg",
            browser_download_url: "https://github.com/example/plain.dmg",
          },
        ],
        "x64",
      ),
      "https://github.com/example/plain.dmg",
    );
    assert.equal(
      selectMacDmgDownloadUrl(
        [
          {
            name: "YouTube-Desktop-1.0.2-arm64.dmg",
            browser_download_url: "http://github.com/example/arm64.dmg",
          },
          {
            name: "YouTube-Desktop-1.0.2-arm64.dmg",
            browser_download_url: "https://evil.com/example/arm64.dmg",
          },
        ],
        "arm64",
      ),
      null,
    );
    assert.equal(
      selectMacDmgDownloadUrl(
        [{ name: "evil.dmg", browser_download_url: "file:///tmp/evil.dmg" }],
        "arm64",
      ),
      null,
    );
  });
});

describe("selectLinuxDebDownloadUrl", () => {
  it("prefers matching arch DEB and rejects unsafe or non-GitHub URLs", () => {
    const assets = [
      {
        name: "YouTube-Desktop-1.0.3-amd64.deb",
        browser_download_url: "https://github.com/example/amd64.deb",
      },
      {
        name: "YouTube-Desktop-1.0.3-arm64.deb",
        browser_download_url: "https://github.com/example/arm64.deb",
      },
      {
        name: "YouTube-Desktop-1.0.3-bad.deb",
        browser_download_url: "javascript:alert(1)",
      },
    ];

    assert.equal(
      selectLinuxDebDownloadUrl(assets, "x64"),
      "https://github.com/example/amd64.deb",
    );
    assert.equal(
      selectLinuxDebDownloadUrl(assets, "arm64"),
      "https://github.com/example/arm64.deb",
    );
    assert.equal(
      selectLinuxDebDownloadUrl(
        [
          {
            name: "YouTube-Desktop-1.0.3-amd64.deb",
            browser_download_url: "https://github.com/example/amd64.deb",
          },
        ],
        "arm64",
      ),
      null,
    );
    assert.equal(
      selectLinuxDebDownloadUrl(
        [
          {
            name: "YouTube-Desktop-1.0.3.deb",
            browser_download_url: "https://github.com/example/plain.deb",
          },
        ],
        "arm64",
      ),
      "https://github.com/example/plain.deb",
    );
    assert.equal(
      selectLinuxDebDownloadUrl(
        [
          {
            name: "YouTube-Desktop-1.0.3-amd64.deb",
            browser_download_url: "http://github.com/example/amd64.deb",
          },
          {
            name: "YouTube-Desktop-1.0.3-amd64.deb",
            browser_download_url: "https://evil.com/example/amd64.deb",
          },
        ],
        "x64",
      ),
      null,
    );
    assert.equal(
      selectLinuxDebDownloadUrl(
        [{ name: "evil.deb", browser_download_url: "file:///tmp/evil.deb" }],
        "x64",
      ),
      null,
    );
  });
});

describe("parseGitHubReleaseResponse", () => {
  it("returns update-available with DMG url for newer stable releases", () => {
    const res = parseGitHubReleaseResponse(
      {
        tag_name: "v1.0.2",
        html_url: "https://github.com/yuehan1228/youtube-desktop/releases/tag/v1.0.2",
        body: "Fix focus & PiP",
        draft: false,
        prerelease: false,
        assets: [
          {
            name: "YouTube-Desktop-1.0.2-arm64.dmg",
            browser_download_url:
              "https://github.com/yuehan1228/youtube-desktop/releases/download/v1.0.2/YouTube-Desktop-1.0.2-arm64.dmg",
          },
        ],
      },
      "1.0.1",
      "arm64",
    );

    assert.equal(res.status, "update-available");
    if (res.status === "update-available") {
      assert.equal(res.info.version, "1.0.2");
      assert.equal(res.info.notes, "Fix focus & PiP");
      assert.match(res.info.downloadUrl, /YouTube-Desktop-1\.0\.2-arm64\.dmg$/);
    }
  });

  it("returns update-available with DEB url for newer stable Linux releases", () => {
    const res = parseGitHubReleaseResponse(
      {
        tag_name: "v1.0.4",
        html_url: "https://github.com/yuehan1228/youtube-desktop/releases/tag/v1.0.4",
        body: "Ubuntu DEB support",
        draft: false,
        prerelease: false,
        assets: [
          {
            name: "YouTube-Desktop-1.0.4-arm64.dmg",
            browser_download_url:
              "https://github.com/yuehan1228/youtube-desktop/releases/download/v1.0.4/YouTube-Desktop-1.0.4-arm64.dmg",
          },
          {
            name: "YouTube-Desktop-1.0.4-amd64.deb",
            browser_download_url:
              "https://github.com/yuehan1228/youtube-desktop/releases/download/v1.0.4/YouTube-Desktop-1.0.4-amd64.deb",
          },
        ],
      },
      "1.0.3",
      "x64",
      "linux",
    );

    assert.equal(res.status, "update-available");
    if (res.status === "update-available") {
      assert.equal(res.info.version, "1.0.4");
      assert.match(res.info.downloadUrl, /YouTube-Desktop-1\.0\.4-amd64\.deb$/);
    }
  });

  it("ignores draft/prerelease or non-newer versions", () => {
    assert.equal(
      parseGitHubReleaseResponse(
        { tag_name: "v1.0.1", draft: false, prerelease: false },
        "1.0.1",
        "arm64",
      ).status,
      "up-to-date",
    );
    assert.equal(
      parseGitHubReleaseResponse(
        { tag_name: "v2.0.0", draft: true, prerelease: false },
        "1.0.1",
        "arm64",
      ).status,
      "up-to-date",
    );
    assert.equal(
      parseGitHubReleaseResponse(
        { tag_name: "v2.0.0", draft: false, prerelease: true },
        "1.0.1",
        "arm64",
      ).status,
      "up-to-date",
    );
  });

  it("falls back to safe releases page URL if html_url or assets are unsafe", () => {
    const res = parseGitHubReleaseResponse(
      {
        tag_name: "v1.1.0",
        html_url: "javascript:alert(1)",
        assets: [],
      },
      "1.0.1",
      "arm64",
    );
    assert.equal(res.status, "update-available");
    if (res.status === "update-available") {
      assert.equal(res.info.releaseUrl, GITHUB_RELEASES_PAGE_URL);
      assert.equal(res.info.downloadUrl, GITHUB_RELEASES_PAGE_URL);
    }

    const nonGitHub = parseGitHubReleaseResponse(
      {
        tag_name: "v1.1.0",
        html_url: "https://evil.com/releases/v1.1.0",
        assets: [
          {
            name: "YouTube-Desktop-1.1.0-arm64.dmg",
            browser_download_url: "https://evil.com/app.dmg",
          },
        ],
      },
      "1.0.1",
      "arm64",
    );
    assert.equal(nonGitHub.status, "update-available");
    if (nonGitHub.status === "update-available") {
      assert.equal(nonGitHub.info.releaseUrl, GITHUB_RELEASES_PAGE_URL);
      assert.equal(nonGitHub.info.downloadUrl, GITHUB_RELEASES_PAGE_URL);
    }

    const insecureHttp = parseGitHubReleaseResponse(
      {
        tag_name: "v1.1.0",
        html_url: "http://github.com/yuehan1228/youtube-desktop/releases/tag/v1.1.0",
        assets: [
          {
            name: "YouTube-Desktop-1.1.0-arm64.dmg",
            browser_download_url:
              "http://github.com/yuehan1228/youtube-desktop/releases/download/v1.1.0/app.dmg",
          },
        ],
      },
      "1.0.1",
      "arm64",
    );
    assert.equal(insecureHttp.status, "update-available");
    if (insecureHttp.status === "update-available") {
      assert.equal(insecureHttp.info.releaseUrl, GITHUB_RELEASES_PAGE_URL);
      assert.equal(insecureHttp.info.downloadUrl, GITHUB_RELEASES_PAGE_URL);
    }
  });
});
