import { defineConfig } from "vite";

// Node 25+ has a built-in localStorage that hides jsdom's under vitest 1.x/2.x,
// which breaks the storage tests. Turn it off in the test workers wherever the
// flag exists. Remove once the packages are on vitest 5.
const execArgv = process.allowedNodeEnvironmentFlags.has("--experimental-webstorage")
  ? ["--no-experimental-webstorage"]
  : [];

export default defineConfig({
  test: {
    globals: true,
    environment: "jsdom",
    poolOptions: {
      threads: { execArgv },
      forks: { execArgv },
    },
  },
});
