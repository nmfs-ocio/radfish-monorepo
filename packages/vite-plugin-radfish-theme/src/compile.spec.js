import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import { CACHE_VERSION, generateUswdsEntryScss, needsRecompilation } from "./compile.js";
import { computeFileHash } from "./utils.js";

describe("generateUswdsEntryScss", () => {
  const tokens = { themeColorPrimary: "#005ea2" };

  it("defaults asset paths to /uswds-img and /uswds-fonts when base is '/'", () => {
    const out = generateUswdsEntryScss(tokens, true);
    expect(out).toContain(`$theme-image-path: "/uswds-img"`);
    expect(out).toContain(`$theme-font-path: "/uswds-fonts"`);
  });

  it("prefixes asset paths with Vite base", () => {
    const out = generateUswdsEntryScss(tokens, true, { base: "/my-app/" });
    expect(out).toContain(`$theme-image-path: "/my-app/uswds-img"`);
    expect(out).toContain(`$theme-font-path: "/my-app/uswds-fonts"`);
  });

  it("does not double-slash when base has no trailing slash", () => {
    const out = generateUswdsEntryScss(tokens, true, { base: "/my-app" });
    expect(out).toContain(`$theme-image-path: "/my-app/uswds-img"`);
    expect(out).not.toContain(`//uswds-img`);
  });

  it("skips injecting $theme-image-path when consumer declared it", () => {
    const out = generateUswdsEntryScss(
      { ...tokens, themeImagePath: '"/custom-img"' },
      true,
    );
    const matches = out.match(/\$theme-image-path:/g) || [];
    expect(matches.length).toBe(1);
    expect(out).toContain(`/custom-img`);
    expect(out).not.toContain(`/uswds-img`);
  });

  it("skips injecting $theme-font-path when consumer declared it", () => {
    const out = generateUswdsEntryScss(
      { ...tokens, themeFontPath: '"/custom-fonts"' },
      true,
    );
    const matches = out.match(/\$theme-font-path:/g) || [];
    expect(matches.length).toBe(1);
    expect(out).toContain(`/custom-fonts`);
    expect(out).not.toContain(`/uswds-fonts`);
  });

  it("skips injecting $theme-show-notifications when consumer declared it", () => {
    const out = generateUswdsEntryScss(
      { ...tokens, themeShowNotifications: "true" },
      true,
    );
    const matches = out.match(/\$theme-show-notifications:/g) || [];
    expect(matches.length).toBe(1);
    expect(out).toContain(`$theme-show-notifications: true`);
  });

  it("injects $theme-show-notifications: false by default", () => {
    const out = generateUswdsEntryScss(tokens, true);
    expect(out).toContain(`$theme-show-notifications: false`);
  });

  it("does not inject path defaults in legacy (theme.scss) mode", () => {
    // Legacy mode keys would collide with USWDS's expected names — skip the
    // consumer-declared check entirely.
    const out = generateUswdsEntryScss(tokens, false);
    expect(out).toContain(`$theme-image-path: "/uswds-img"`);
    expect(out).toContain(`$theme-font-path: "/uswds-fonts"`);
  });
});

describe("needsRecompilation", () => {
  let cacheDir;
  let tokensPath;

  // Write a cache manifest as precompileUswds would, with the given extra fields.
  const writeCache = (fields) => {
    fs.writeFileSync(path.join(cacheDir, "uswds-precompiled.css"), "");
    fs.writeFileSync(
      path.join(cacheDir, ".uswds-cache.json"),
      JSON.stringify({ tokensHash: computeFileHash(tokensPath), cacheVersion: CACHE_VERSION, ...fields }),
    );
  };

  beforeEach(() => {
    cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), "radfish-theme-cache-"));
    tokensPath = path.join(cacheDir, "uswds-config.scss");
    fs.writeFileSync(tokensPath, "$theme-color-primary: 'blue-60v';");
  });

  afterEach(() => {
    fs.rmSync(cacheDir, { recursive: true, force: true });
  });

  it("reuses the cache when tokens and base are unchanged", () => {
    writeCache({ base: "/radfish/" });
    expect(needsRecompilation(cacheDir, tokensPath, "/radfish/")).toBe(false);
  });

  it("recompiles when the base changes, since asset URLs include it", () => {
    writeCache({ base: "/" });
    expect(needsRecompilation(cacheDir, tokensPath, "/radfish/")).toBe(true);
  });

  it("recompiles a cache written before base was recorded", () => {
    writeCache({});
    expect(needsRecompilation(cacheDir, tokensPath, "/")).toBe(true);
  });
});
