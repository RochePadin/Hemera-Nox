import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { spawnSync } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { ensurePostgres } from "./ensure-postgres.mjs";

// Keep demo data independent from any machine-wide PostgreSQL service.
const root = resolve(".local");
const data = join(root, "postgres");
const port = "55432";
const host = "127.0.0.1";
const bin =
  process.env.PG_BIN ??
  (process.platform === "win32" ? "C:/Program Files/PostgreSQL/19/bin" : "");
const command = process.argv[2] ?? "start";
const secret = () => randomBytes(32).toString("hex");
const file = (name, value) =>
  writeFileSync(name, value, { flag: "wx", mode: 0o600 });

function run(name, args, { directory = bin, ...options } = {}) {
  const exe = process.platform === "win32" ? name + ".exe" : name;
  const result = spawnSync(join(directory, exe), args, {
    encoding: "utf8",
    windowsHide: true,
    ...options,
  });
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error(name + " failed. " + (result.stderr || result.stdout));
  return result.stdout.trim();
}

if (command === "stop") {
  run("pg_ctl", ["-D", data, "-m", "fast", "-w", "stop"]);
  console.log("Stopped the Hemera Nox cluster.");
  process.exit(0);
}
if (command !== "start") throw new Error("Use start or stop.");
mkdirSync(root, { recursive: true, mode: 0o700 });
const config = join(root, "database.json");
if (!existsSync(config)) {
  if (existsSync(data) || existsSync(".env.local")) {
    throw new Error(
      "Existing database or environment detected. See docs/Architecture.md for local setup.",
    );
  }
  file(
    config,
    JSON.stringify({
      owner: secret(),
      migration: secret(),
      runtime: secret(),
      test: secret(),
    }),
  );
}
const credentials = JSON.parse(readFileSync(config, "utf8"));
const passwordFile = join(root, "cluster-password");
if (!existsSync(data)) {
  if (!existsSync(passwordFile)) file(passwordFile, credentials.owner + "\n");
  run("initdb", [
    "-D",
    data,
    "-U",
    "hn_owner",
    "-A",
    "scram-sha-256",
    "--pwfile",
    passwordFile,
    "-E",
    "UTF8",
    "--locale=C",
  ]);
}
if (!existsSync(join(data, "PG_VERSION")))
  throw new Error("Incomplete local cluster. Inspect .local/postgres.");
function startPostgres() {
  const log = join(root, "postgres.log");
  const args = [
    "-D",
    data,
    "-o",
    `-h ${host} -p ${port}`,
    "-l",
    log,
    "-w",
    "start",
  ];
  if (process.platform !== "win32") return run("pg_ctl", args);

  // Give workers one hidden console to inherit. Wait only for pg_ctl, not its server.
  run(
    "powershell",
    [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      `
      $ErrorActionPreference = "Stop"
      $ctl = Start-Process -WindowStyle Hidden -FilePath $env:HN_PG_CTL -ArgumentList $env:HN_PG_ARGS -PassThru
      if (!$ctl.WaitForExit(70000)) { throw "PostgreSQL startup timed out. Inspect .local/postgres.log." }
      if ($ctl.ExitCode -ne 0) { throw "PostgreSQL failed to start. Inspect .local/postgres.log." }
      `,
    ],
    {
      directory: join(
        process.env.SystemRoot,
        "System32",
        "WindowsPowerShell",
        "v1.0",
      ),
      env: {
        ...process.env,
        HN_PG_CTL: join(bin, "pg_ctl.exe"),
        HN_PG_ARGS: args.map((arg) => `"${arg}"`).join(" "),
      },
    },
  );
}

await ensurePostgres({ bin, data, host, port, start: startPostgres, sleep });

function sql(query, database = "postgres") {
  return run(
    "psql",
    [
      "-X",
      "-w",
      "-v",
      "ON_ERROR_STOP=1",
      "-At",
      "-h",
      host,
      "-p",
      port,
      "-U",
      "hn_owner",
      "-d",
      database,
    ],
    { input: query, env: { ...process.env, PGPASSWORD: credentials.owner } },
  );
}
for (const key of ["migration", "runtime", "test"]) {
  const password = credentials[key];
  if (!/^[a-f0-9]{64}$/.test(password))
    throw new Error("Unexpected local credential format.");
  if (!sql(`SELECT 1 FROM pg_roles WHERE rolname='hn_${key}'`)) {
    sql(`CREATE ROLE hn_${key} LOGIN PASSWORD '${password}'`);
  }
}
for (const [name, owner] of [
  ["hemera_nox", "hn_migration"],
  ["hemera_nox_test", "hn_test"],
]) {
  if (!sql(`SELECT 1 FROM pg_database WHERE datname='${name}'`)) {
    sql(`CREATE DATABASE ${name} OWNER ${owner}`);
  }
  sql(`REVOKE ALL ON DATABASE ${name} FROM PUBLIC`);
  sql("REVOKE CREATE ON SCHEMA public FROM PUBLIC", name);
}
sql("GRANT CONNECT ON DATABASE hemera_nox TO hn_runtime");
sql("GRANT USAGE ON SCHEMA public TO hn_runtime", "hemera_nox");

const url = (key, name) =>
  `postgresql://hn_${key}:${credentials[key]}@${host}:${port}/${name}`;
if (!existsSync(".env.local")) {
  file(
    ".env.local",
    [
      "DATABASE_URL=" + url("runtime", "hemera_nox"),
      "MIGRATION_DATABASE_URL=" + url("migration", "hemera_nox"),
      "TEST_DATABASE_URL=" + url("test", "hemera_nox_test"),
      "BETTER_AUTH_URL=http://localhost:3000",
      "BETTER_AUTH_SECRET=" + secret(),
      "",
    ].join("\n"),
  );
}
const seedFile = join(root, "seed.env");
if (!existsSync(seedFile))
  file(
    seedFile,
    "SEED_ADMIN_EMAIL=admin@hemera.test\nSEED_ADMIN_PASSWORD=" +
      secret() +
      "\n",
  );
console.log(
  "Local PostgreSQL ready on 127.0.0.1:55432. Existing environment files were preserved.",
);
