import { mkdirSync } from "node:fs";
import { resolve } from "node:path";

const local = resolve(import.meta.dirname, "../.local");
const tmp = resolve(local, "tmp");
const cache = resolve(local, "cache");
const paths = {
  TEMP: tmp,
  TMP: tmp,
  TMPDIR: tmp,
  XDG_CACHE_HOME: cache,
  pnpm_config_cache_dir: resolve(cache, "pnpm"),
  npm_config_cache: resolve(cache, "npm"),
  PLAYWRIGHT_BROWSERS_PATH: resolve(cache, "playwright"),
  NODE_DISABLE_COMPILE_CACHE: "1",
};
for (const dir of [tmp, cache, resolve(local, "reports")])
  mkdirSync(dir, { recursive: true });

// PowerShell and the test processes use the same paths, regardless of cwd.
if (import.meta.main) console.log(JSON.stringify(paths));
else Object.assign(process.env, paths);
