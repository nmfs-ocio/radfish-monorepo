import fs from "fs";
import path from "path";
import {
  getCacheDir,
  copyDirSync,
  getManifestIcons,
  getUswdsAssetDirs,
} from "./utils.js";

/**
 * closeBundle hook - write manifest.json, copy assets and CSS to dist
 * @param {Object} ctx - Plugin context { config, resolvedViteConfig, themeDir, themeName }
 */
export function closeBundle(ctx) {
  const { config, resolvedViteConfig, themeDir, themeName } = ctx;

  // Only write manifest for build, not serve (Vite also calls closeBundle when
  // the dev server or vitest shuts down)
  if (!config || !resolvedViteConfig || resolvedViteConfig.command !== "build") return;

  const outDir = resolvedViteConfig.build?.outDir || "dist";
  const outDirPath = path.resolve(resolvedViteConfig.root, outDir);
  const manifestPath = path.resolve(outDirPath, "manifest.json");

  // Ensure output directory exists
  if (!fs.existsSync(outDirPath)) {
    return; // Build hasn't created output dir yet
  }

  // Copy USWDS-bundled img and fonts to dist/uswds-img and dist/uswds-fonts so
  // the URLs baked into the precompiled CSS resolve in production builds.
  const { imgDir: uswdsImgDir, fontsDir: uswdsFontsDir } = getUswdsAssetDirs();
  if (uswdsImgDir) {
    const dest = path.join(outDirPath, "uswds-img");
    copyDirSync(uswdsImgDir, dest);
    console.log("[radfish-theme] Copied USWDS img to:", dest);
  }
  if (uswdsFontsDir) {
    const dest = path.join(outDirPath, "uswds-fonts");
    copyDirSync(uswdsFontsDir, dest);
    console.log("[radfish-theme] Copied USWDS fonts to:", dest);
  }

  // Copy theme assets to dist/icons if using theme directory
  if (themeDir) {
    const themeAssetsDir = path.join(themeDir, "assets");
    const distIconsDir = path.join(outDirPath, "icons");
    if (fs.existsSync(themeAssetsDir)) {
      copyDirSync(themeAssetsDir, distIconsDir);
      console.log("[radfish-theme] Copied theme assets to:", distIconsDir);
    }

    // Copy pre-compiled CSS files to dist/radfish-theme/
    const cacheDir = getCacheDir(themeName);
    const distThemeDir = path.join(outDirPath, "radfish-theme");
    if (fs.existsSync(cacheDir)) {
      if (!fs.existsSync(distThemeDir)) {
        fs.mkdirSync(distThemeDir, { recursive: true });
      }
      const cssFiles = ["uswds-precompiled.css", "theme.css"];
      for (const cssFile of cssFiles) {
        const srcPath = path.join(cacheDir, cssFile);
        const destPath = path.join(distThemeDir, cssFile);
        if (fs.existsSync(srcPath)) {
          fs.copyFileSync(srcPath, destPath);
        }
      }
      console.log("[radfish-theme] Copied CSS files to:", distThemeDir);
    }
  }

  const manifest = {
    short_name: config.shortName,
    name: config.name,
    description: config.description,
    icons: getManifestIcons(),
    start_url: ".",
    display: "standalone",
    theme_color: config.pwa.themeColor,
    background_color: config.pwa.backgroundColor,
  };

  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  console.log("[radfish-theme] Wrote manifest.json to", manifestPath);
}
