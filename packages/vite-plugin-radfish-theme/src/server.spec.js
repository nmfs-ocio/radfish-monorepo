import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import { configureServer } from "./server.js";
import { getCacheDir } from "./utils.js";
import { precompileUswds, precompileThemeScss } from "./compile.js";

// Stub out Sass compilation so the watcher test can make it fail on demand.
vi.mock("./compile.js", () => ({
  precompileUswds: vi.fn(),
  precompileThemeScss: vi.fn(),
}));
vi.mock("./scss.js", () => ({
  loadThemeFiles: () => ({ uswdsTokens: {}, isUswdsConfig: true }),
}));

describe("configureServer theme middleware", () => {
  const themeName = "server-spec";
  const handlers = {};
  let tmpDir;
  let themeDir;
  let cacheDir;

  beforeAll(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "radfish-theme-server-"));
    // getCacheDir() is relative to process.cwd(); keep the cache inside tmpDir.
    vi.spyOn(process, "cwd").mockReturnValue(tmpDir);

    themeDir = path.join(tmpDir, "theme");
    fs.mkdirSync(path.join(themeDir, "assets"), { recursive: true });
    fs.writeFileSync(path.join(themeDir, "assets", "icon.png"), "png");
    // Sibling whose name starts with "assets", so a naive startsWith check would allow it.
    fs.mkdirSync(path.join(themeDir, "assets-leak"));
    fs.writeFileSync(path.join(themeDir, "assets-leak", "secret.txt"), "secret");

    cacheDir = getCacheDir(themeName);
    fs.mkdirSync(cacheDir, { recursive: true });
    fs.writeFileSync(path.join(cacheDir, "theme.css"), "body{}");
    fs.writeFileSync(path.join(cacheDir, ".uswds-cache.json"), "{}");
    fs.mkdirSync(`${cacheDir}-leak`);
    fs.writeFileSync(path.join(`${cacheDir}-leak`, "secret.css"), "secret");

    const server = {
      middlewares: {
        use(route, handler) {
          handlers[route] = handler;
        },
      },
      watcher: { add() {}, on() {} },
    };
    configureServer(server, { config: { pwa: {} }, themeDir, themeName });
  });

  afterAll(() => {
    vi.restoreAllMocks();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  // Send a request and wait until the handler either finishes the response or
  // calls next(), so no file stream is still open when the fixtures are removed.
  const request = (route, url) =>
    new Promise((resolve) => {
      const chunks = [];
      const res = {
        headers: {},
        setHeader(name, value) {
          this.headers[name.toLowerCase()] = value;
        },
        // Mimic the Writable surface that fs.createReadStream(...).pipe() uses.
        write(chunk) {
          chunks.push(chunk);
          return true;
        },
        end(chunk) {
          if (chunk) chunks.push(chunk);
          resolve({ res: this, body: Buffer.concat(chunks).toString(), nextCalled: false });
        },
        on() {},
        once() {},
        emit() {},
      };
      handlers[route]({ url }, res, () => resolve({ res, body: "", nextCalled: true }));
    });

  it("serves a file inside the theme assets directory", async () => {
    const { res, body, nextCalled } = await request("/icons", "/icon.png");
    expect(nextCalled).toBe(false);
    expect(res.headers["content-type"]).toBe("image/png");
    expect(body).toBe("png");
  });

  it("ignores a query string on icon requests", async () => {
    const { body, nextCalled } = await request("/icons", "/icon.png?v=2");
    expect(nextCalled).toBe(false);
    expect(body).toBe("png");
  });

  it("does not serve a sibling directory that shares the assets prefix", async () => {
    const { res, nextCalled } = await request("/icons", "/../assets-leak/secret.txt");
    expect(nextCalled).toBe(true);
    expect(res.headers["content-type"]).toBeUndefined();
  });

  it("serves pre-compiled CSS from the cache directory", async () => {
    const { res, body, nextCalled } = await request("/radfish-theme", "/theme.css?v=2");
    expect(nextCalled).toBe(false);
    expect(res.headers["content-type"]).toBe("text/css");
    expect(body).toBe("body{}");
  });

  it("only serves CSS from the cache directory", async () => {
    const { nextCalled } = await request("/radfish-theme", "/.uswds-cache.json");
    expect(nextCalled).toBe(true);
  });

  it("does not serve a sibling of the cache directory that shares its prefix", async () => {
    const { res, nextCalled } = await request("/radfish-theme", `/../${themeName}-leak/secret.css`);
    expect(nextCalled).toBe(true);
    expect(res.headers["content-type"]).toBeUndefined();
  });
});

describe("configureServer theme file watcher", () => {
  let tmpDir;
  let configPath;
  let onChange;
  let server;

  beforeAll(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "radfish-theme-watch-"));
    vi.spyOn(process, "cwd").mockReturnValue(tmpDir);
    const themeDir = path.join(tmpDir, "theme");
    fs.mkdirSync(path.join(themeDir, "styles"), { recursive: true });
    configPath = path.join(themeDir, "styles", "uswds-config.scss");
    fs.writeFileSync(configPath, "");

    server = {
      middlewares: { use() {} },
      watcher: {
        add() {},
        on(event, handler) {
          if (event === "change") onChange = handler;
        },
      },
      restart: vi.fn(),
    };
    configureServer(server, { config: { pwa: {} }, themeDir, themeName: "watch-spec" });
  });

  afterAll(() => {
    vi.restoreAllMocks();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("keeps the dev server running when the theme fails to compile, then recovers", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});

    // A Sass typo: compilation throws, the error is logged, and the server isn't restarted.
    precompileUswds.mockImplementationOnce(() => {
      throw new Error("Expected hex digit.");
    });
    expect(() => onChange(configPath)).not.toThrow();
    expect(consoleError).toHaveBeenCalledWith(
      expect.stringContaining("Failed to compile uswds-config.scss"),
      "Expected hex digit.",
    );
    expect(server.restart).not.toHaveBeenCalled();

    // The typo is fixed: the next save recompiles and restarts.
    onChange(configPath);
    expect(precompileThemeScss).toHaveBeenCalledTimes(1);
    expect(server.restart).toHaveBeenCalledTimes(1);
  });
});
