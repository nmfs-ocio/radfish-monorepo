import path from "path";
import { readFileSync } from "fs";
import { defineConfig } from "vite";
import cssInjectedByJsPlugin from "vite-plugin-css-injected-by-js";
import react from "@vitejs/plugin-react";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf-8"));

// Everything the app installs alongside react-radfish (dependencies and peers,
// plus subpaths such as react/jsx-runtime) stays out of the bundle. Bundling
// them makes Vite 8 inline CommonJS code that calls require("react") in the
// browser, and loads a second copy of React.
const installed = Object.keys({ ...pkg.dependencies, ...pkg.peerDependencies });
const external = (id) => installed.some((name) => id === name || id.startsWith(`${name}/`));

export default defineConfig({
  build: {
    // Same browser support as the Vite 5 builds (Vite 7+ raised the default).
    target: ["es2020", "edge88", "firefox78", "chrome87", "safari14"],
    lib: {
      entry: path.resolve(import.meta.dirname, "index.js"),
      name: "@nmfs-ocio/react-radfish",
      fileName: (format) => `index.${format}.js`,
    },
    rolldownOptions: {
      external,
      output: {
        globals: {
          react: "React",
          "react/jsx-runtime": "ReactJSXRuntime",
          "@nmfs-ocio/radfish": "RADFish",
          "@trussworks/react-uswds": "ReactUSWDS",
          "@tanstack/react-table": "ReactTable",
        },
      },
    },
  },
  plugins: [react(), cssInjectedByJsPlugin()],
  test: {
    environment: "jsdom",
    include: ["**/*.spec.{js,jsx}"],
    globals: true,
  },
});
