import "./local.mjs";
import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { migrateDatabase } from "./migrate.mjs";

const [suite, ...args] = process.argv.slice(2);
if (!["integration", "e2e", "prebuilt", "visual"].includes(suite))
  throw new Error("Choose a test suite.");
const test = process.env.TEST_DATABASE_URL;
if (!test || test === process.env.DATABASE_URL)
  throw new Error("Use the isolated test database.");
await migrateDatabase(test, true);
const env = { ...process.env, DATABASE_URL: test };
if (suite === "prebuilt" || suite === "visual") env.E2E_PREBUILT = "1";
const grouped = suite !== "integration" && !args.length;
const blobs =
  grouped && suite === "visual" ? mkdtempSync(".local/tmp/visual-") : null;
const reportDir =
  suite === "visual" ? mkdtempSync(".local/reports/visual-") : null;
if (reportDir) {
  env.HN_VISUAL = "1";
  env.PLAYWRIGHT_HTML_OUTPUT_DIR = reportDir;
  env.PLAYWRIGHT_HTML_OPEN = "never";
  args.unshift(
    "access.spec.ts",
    "media.spec.ts",
    "returns.spec.ts",
    "commerce.spec.ts",
    "comparison.spec.ts",
    "discovery.spec.ts",
    blobs ? "--reporter=list,blob" : "--reporter=list,html",
  );
}
const playwright = "node_modules/@playwright/test/cli.js";
const runner =
  suite === "integration"
    ? [
        "node_modules/vitest/vitest.mjs",
        "run",
        "--no-file-parallelism",
        "--dir",
        "tests/integration",
      ]
    : [playwright, "test"];
// Keep each browser group within one local server request window.
const commerce = "commerce\\.spec\\.ts";
const operations =
  "(access|media|returns)\\.spec\\.ts|keeps the payment method|twelve distinct portraits";
const groups = grouped
  ? [
      [
        "--grep",
        commerce,
        "--grep-invert",
        operations,
        "--output=.local/test-results/commerce",
      ],
      ["--grep", operations, "--output=.local/test-results/operations"],
      [
        "--grep-invert",
        commerce + "|" + operations,
        "--output=.local/test-results/other",
      ],
    ]
  : [[]];
function run(command) {
  const result = spawnSync(process.execPath, command, {
    env,
    stdio: "inherit",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exitCode = result.status ?? 1;
}
for (const [index, group] of groups.entries()) {
  if (blobs)
    env.PLAYWRIGHT_BLOB_OUTPUT_FILE = blobs + "/group-" + index + ".zip";
  run([...runner, ...args, ...group]);
}
if (blobs) run([playwright, "merge-reports", "--reporter=html", blobs]);
if (reportDir) console.log("Visual report", reportDir + "/index.html");
