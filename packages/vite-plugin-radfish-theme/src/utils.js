import fs from "fs";
import path from "path";
import crypto from "crypto";

/**
 * Get the cache directory path for compiled theme files
 * Uses node_modules/.cache/radfish-theme/<themeName>/ to keep project clean
 */
export function getCacheDir(themeName) {
  return path.join(process.cwd(), "node_modules", ".cache", "radfish-theme", themeName);
}

/**
 * Copy directory recursively
 */
export function copyDirSync(src, dest) {
  if (!fs.existsSync(dest)) {
    fs.mkdirSync(dest, { recursive: true });
  }
  const entries = fs.readdirSync(src, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirSync(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

/**
 * Insert markup into <head> just before the first stylesheet <link>, so the
 * theme CSS loads ahead of (and can be overridden by) the app's CSS. Falls
 * back to the end of <head> when there is no stylesheet <link>.
 *
 * In a build, Vite injects the app's bundled CSS <link> before plugin
 * transformIndexHtml hooks run, so appending at </head> would load the theme
 * after the app CSS. In dev, app CSS is injected at runtime, so the fallback
 * is used and the order is already theme -> app.
 */
export function injectBeforeStylesheets(html, markup) {
  const headEnd = html.indexOf("</head>");
  if (headEnd === -1) return html;

  const match = /<link\b[^>]*\brel=["']?stylesheet\b[^>]*>/i.exec(html);
  if (match && match.index < headEnd) {
    // Insert on its own line(s) above the stylesheet, keeping its indentation
    const lineStart = html.lastIndexOf("\n", match.index) + 1;
    const ownLine = /^[ \t]*$/.test(html.slice(lineStart, match.index));
    const at = ownLine ? lineStart : match.index;
    return `${html.slice(0, at)}${markup.replace(/^\n/, "")}\n${html.slice(at)}`;
  }

  return html.replace("</head>", `${markup}\n  </head>`);
}

/**
 * Get content type for file extension
 */
export function getContentType(ext) {
  const types = {
    ".png": "image/png",
    ".ico": "image/x-icon",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".svg": "image/svg+xml",
    ".webp": "image/webp",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".ttf": "font/ttf",
    ".otf": "font/otf",
    ".eot": "application/vnd.ms-fontobject",
  };
  return types[ext] || "application/octet-stream";
}

/**
 * Generate manifest icon array for PWA manifest
 * Uses generic filenames so developers can simply replace files in themes/<theme>/assets/
 */
export function getManifestIcons() {
  return [
    {
      src: "icons/favicon.ico",
      sizes: "64x64 32x32 24x24 16x16",
      type: "image/x-icon",
    },
    {
      src: "icons/icon-512.png",
      type: "image/png",
      sizes: "512x512",
      purpose: "any",
    },
    {
      src: "icons/icon-512.png",
      type: "image/png",
      sizes: "512x512",
      purpose: "maskable",
    },
  ];
}

/**
 * Build a connect-style middleware that serves files from a root directory.
 * Includes path-traversal protection and Content-Type detection.
 * Strips query strings from the request URL before resolving.
 */
export function createStaticAssetHandler(rootDir) {
  // Normalize root once so the traversal check below is robust against trailing
  // slashes and prefix-collision (e.g. /foo allowing /foobar through).
  const root = path.resolve(rootDir);
  const rootWithSep = root + path.sep;

  return (req, res, next) => {
    const url = (req.url || "").split("?")[0];
    const relative = url.replace(/^\//, "");
    const filePath = path.resolve(root, relative);

    // Prevent path traversal: filePath must be the root itself or a descendant.
    if (filePath !== root && !filePath.startsWith(rootWithSep)) {
      return next();
    }

    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      res.setHeader("Content-Type", getContentType(path.extname(filePath)));
      fs.createReadStream(filePath).on("error", next).pipe(res);
    } else {
      next();
    }
  };
}

/**
 * Resolve USWDS dist directories relative to the consumer's project.
 * Returns { imgDir, fontsDir } — either may be null if not installed.
 */
export function getUswdsAssetDirs(cwd = process.cwd()) {
  const distDir = path.join(cwd, "node_modules/@uswds/uswds/dist");
  const imgDir = path.join(distDir, "img");
  const fontsDir = path.join(distDir, "fonts");
  return {
    imgDir: fs.existsSync(imgDir) ? imgDir : null,
    fontsDir: fs.existsSync(fontsDir) ? fontsDir : null,
  };
}

/**
 * Compute MD5 hash of a file's content
 */
export function computeFileHash(filePath) {
  const content = fs.readFileSync(filePath, "utf-8");
  return crypto.createHash("md5").update(content).digest("hex");
}
