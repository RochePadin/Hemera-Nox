import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

export async function ensurePostgres({ bin, data, host, port, start, sleep }) {
  function probe(name, args) {
    const tool = process.platform === "win32" ? name + ".exe" : name;
    const result = spawnSync(join(bin, tool), args, {
      windowsHide: true,
      stdio: "ignore",
    });
    if (result.error) throw result.error;
    return result.status;
  }

  function running() {
    const code = probe("pg_ctl", ["-D", data, "status"]);
    if (code === 0) return true;
    if (code === 3) return false;
    throw new Error(`Cannot check project cluster (pg_ctl status ${code}).`);
  }

  function readiness() {
    const code = probe("pg_isready", ["-h", host, "-p", port, "-t", "1"]);
    if (code === 0 || code === 1 || code === 2) return code;
    throw new Error(`Cannot check PostgreSQL readiness (pg_isready ${code}).`);
  }

  const endpoint = `${host}:${port}`;
  // PostgreSQL handles any leftover lock file during startup.
  if (!running()) {
    if (readiness() !== 2) {
      throw new Error(`Another server answered on ${endpoint}. Setup stopped.`);
    }
    start();
  }

  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (readiness() === 0) {
      // A port probe alone cannot identify the cluster that answered.
      if (!running()) break;
      const lock = readFileSync(join(data, "postmaster.pid"), "utf8");
      const [, , , boundPort, , address] = lock.split(/\r?\n/);
      if (boundPort !== String(port) || address !== host) {
        throw new Error(`Cluster mismatch on ${endpoint}. Setup stopped.`);
      }
      return;
    }
    await sleep(250);
  }
  throw new Error(
    `Project PostgreSQL is not ready on ${endpoint}. Inspect .local/postgres.log.`,
  );
}
