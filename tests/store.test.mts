import assert from "node:assert/strict";
import fs from "node:fs";
import { registerHooks } from "node:module";
import os from "node:os";
import path from "node:path";
import { after, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import ts from "typescript";

interface TestDisplay {
  workArea: { x: number; y: number; width: number; height: number };
}

interface StoreTestState {
  userDataDir: string;
  displays: TestDisplay[];
}

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "ytd-store-test-"));
const stateKey = "__ytdStoreTestState__";
const testState: StoreTestState = {
  userDataDir: tempRoot,
  displays: [{ workArea: { x: 0, y: 0, width: 1920, height: 1080 } }],
};
(globalThis as Record<string, unknown>)[stateKey] = testState;

const electronStubUrl = `data:text/javascript,${encodeURIComponent(`
  const getState = () => globalThis.${stateKey};
  export const app = {
    getPath: (name) => {
      if (name === "userData") return getState().userDataDir;
      return getState().userDataDir;
    },
  };
  export const screen = {
    getAllDisplays: () => getState().displays,
  };
`)}`;

const electronLogStubUrl = `data:text/javascript,${encodeURIComponent(`
  export default {
    warn: () => {},
    error: () => {},
    info: () => {},
  };
`)}`;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "electron") {
      return { shortCircuit: true, url: electronStubUrl };
    }
    if (specifier === "electron-log") {
      return { shortCircuit: true, url: electronLogStubUrl };
    }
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

const { getSafeWindowBounds, loadConfig, saveConfig, shouldPersistUrl } =
  await import("../src/main/store.ts");

function writeRawConfig(content: string): void {
  fs.mkdirSync(testState.userDataDir, { recursive: true });
  fs.writeFileSync(
    path.join(testState.userDataDir, "config.json"),
    content,
    "utf8",
  );
}

beforeEach(() => {
  testState.userDataDir = fs.mkdtempSync(path.join(tempRoot, "case-"));
  testState.displays = [
    { workArea: { x: 0, y: 0, width: 1920, height: 1080 } },
  ];
});

after(() => {
  fs.rmSync(tempRoot, { recursive: true, force: true });
});

describe("loadConfig and saveConfig", () => {
  it("returns defaults when config file is missing", () => {
    assert.deepEqual(loadConfig(), {
      zoomFactor: 1,
      restoreLastUrl: true,
      alwaysOnTop: false,
    });
  });

  it("round-trips valid persisted configuration", () => {
    const config = {
      zoomFactor: 1.3,
      restoreLastUrl: false,
      alwaysOnTop: true,
      lastUrl: "https://www.youtube.com/watch?v=abc123",
      ignoredUpdateVersion: "1.2.3",
      windowBounds: {
        x: 120,
        y: 80,
        width: 1440,
        height: 900,
        isMaximized: true,
      },
    };
    saveConfig(config);
    assert.deepEqual(loadConfig(), config);
  });

  it("falls back cleanly on corrupted or non-object JSON", () => {
    for (const raw of ["{bad json", "[]", '"hello"', "null", "42"]) {
      writeRawConfig(raw);
      assert.deepEqual(loadConfig(), {
        zoomFactor: 1,
        restoreLastUrl: true,
        alwaysOnTop: false,
      });
    }
  });

  it("rejects out-of-range zoomFactor and invalid field types", () => {
    writeRawConfig(
      JSON.stringify({
        zoomFactor: 5,
        restoreLastUrl: "yes",
        alwaysOnTop: 1,
        lastUrl: 123,
        ignoredUpdateVersion: false,
        windowBounds: { x: "bad", y: 10, width: 1200, height: 800, isMaximized: "no" },
        extraJunk: "ignored",
      }),
    );
    assert.deepEqual(loadConfig(), {
      zoomFactor: 1,
      restoreLastUrl: true,
      alwaysOnTop: false,
      windowBounds: { y: 10, width: 1200, height: 800 },
    });

    writeRawConfig(JSON.stringify({ windowBounds: [1, 2, 3] }));
    assert.deepEqual(loadConfig(), {
      zoomFactor: 1,
      restoreLastUrl: true,
      alwaysOnTop: false,
    });
  });
});

describe("shouldPersistUrl", () => {
  it("persists only non-auth HTTPS YouTube URLs", () => {
    assert.equal(
      shouldPersistUrl("https://www.youtube.com/watch?v=abc123"),
      true,
    );
    assert.equal(
      shouldPersistUrl("http://www.youtube.com/watch?v=abc123"),
      false,
    );
    assert.equal(
      shouldPersistUrl("https://www.youtube.com/signin?action_handle_signin=true"),
      false,
    );
    assert.equal(shouldPersistUrl("https://accounts.google.com/ServiceLogin"), false);
    assert.equal(shouldPersistUrl("https://example.com/"), false);
  });
});

describe("getSafeWindowBounds", () => {
  it("preserves visible on-screen bounds and enforces minimums", () => {
    assert.deepEqual(
      getSafeWindowBounds({ x: 100, y: 120, width: 1200, height: 760 }),
      { x: 100, y: 120, width: 1200, height: 760 },
    );
    assert.deepEqual(
      getSafeWindowBounds({ x: 100, y: 120, width: 400, height: 300 }),
      { x: 100, y: 120, width: 1280, height: 820 },
    );
  });

  it("drops off-screen coordinates when an external monitor is disconnected", () => {
    assert.deepEqual(
      getSafeWindowBounds({ x: 2500, y: 100, width: 1200, height: 800 }),
      { width: 1200, height: 800 },
    );
  });
});
