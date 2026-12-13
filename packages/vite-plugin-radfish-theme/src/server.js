import fs from "fs";
import path from "path";
import {
  getCacheDir,
  getManifestIcons,
  createStaticAssetHandler,
  getUswdsAssetDirs,
} from "./utils.js";
import { loadThemeFiles } from "./scss.js";
import { precompileUswds, precompileThemeScss } from "./compile.js";

/**
 * Configure dev server middleware and SCSS watcher
 * @param {Object} server - Vite dev server instance
 * @param {Object} ctx - Plugin context { config, themeDir, themeName, base }
 */
export function configureServer(server, ctx) {
  const { config, themeDir, themeName, base = "/" } = ctx;

  // Serve USWDS-bundled static assets (icons, fonts).
  // Without this, requests like /uswds-img/usa-icons/expand_more.svg fall through to
  // Vite's SPA fallback and return index.html with a 200 status — icons silently
  // render blank and fonts fail with "OTS parsing error: invalid sfntVersion".
  // Vite's baseMiddleware strips `base` before middleware sees the URL, so we mount
  // at the plain prefix regardless of base.
  const { imgDir: uswdsImgDir, fontsDir: uswdsFontsDir } = getUswdsAssetDirs();
  if (uswdsImgDir) {
    server.middlewares.use("/uswds-img", createStaticAssetHandler(uswdsImgDir));
  }
  if (uswdsFontsDir) {
    server.middlewares.use("/uswds-fonts", createStaticAssetHandler(uswdsFontsDir));
  }

  // Serve manifest.json in dev mode
  server.middlewares.use("/manifest.json", (_req, res) => {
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
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(manifest, null, 2));
  });

  // Serve theme assets if theme directory exists
  if (!themeDir) return;

  const cacheDir = getCacheDir(themeName);

  // Serve pre-compiled CSS files at /radfish-theme/* (CSS only; the cache dir
  // also holds the generated entry SCSS and cache manifest)
  const serveCache = createStaticAssetHandler(cacheDir);
  server.middlewares.use("/radfish-theme", (req, res, next) => {
    if (!(req.url || "").split("?")[0].endsWith(".css")) return next();
    serveCache(req, res, next);
  });

  // Watch theme SCSS files for changes and recompile
  const uswdsConfigPath = path.join(themeDir, "styles", "uswds-config.scss");
  const themePath = path.join(themeDir, "styles", "theme.scss");
  const filesToWatch = [];

  // Add both files to watcher (whichever exist)
  if (fs.existsSync(uswdsConfigPath)) {
    server.watcher.add(uswdsConfigPath);
    filesToWatch.push(uswdsConfigPath);
  }
  if (fs.existsSync(themePath)) {
    server.watcher.add(themePath);
    filesToWatch.push(themePath);
  }

  server.watcher.on("change", (changedPath) => {
    if (filesToWatch.includes(changedPath)) {
      // Theme file(s) changed - recompile everything and restart
      const fileName = path.basename(changedPath);
      console.log(`[radfish-theme] ${fileName} changed, recompiling...`);
      try {
        const { uswdsTokens, isUswdsConfig } = loadThemeFiles(themeDir);
        precompileUswds(themeDir, themeName, uswdsTokens, isUswdsConfig, { base });
        precompileThemeScss(themeDir, themeName);
      } catch (error) {
        // Keep the dev server running so the user can fix the typo and save again.
        console.error(`[radfish-theme] Failed to compile ${fileName}:`, error.message);
        return;
      }
      console.log("[radfish-theme] Restarting server...");
      server.restart();
    }
  });

  const themeAssetsDir = path.join(themeDir, "assets");
  if (!fs.existsSync(themeAssetsDir)) return;

  // Serve /icons/* from themes/<themeName>/assets/ directory
  server.middlewares.use("/icons", createStaticAssetHandler(themeAssetsDir));

  console.log("[radfish-theme] Serving assets from:", themeAssetsDir);
}
