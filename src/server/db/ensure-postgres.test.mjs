import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import { ensurePostgres } from "../../../scripts/ensure-postgres.mjs";

vi.mock("node:child_process", () => ({ spawnSync: vi.fn() }));
vi.mock("node:fs", () => ({ readFileSync: vi.fn() }));

afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
});

function fixture({ running, ready, port = "55432", host = "127.0.0.1" }) {
  let active = running;
  const start = vi.fn(() => {
    active = true;
  });
  const sleep = vi.fn(async () => {});
  spawnSync.mockImplementation((tool, args) => {
    if (tool.includes("pg_ctl")) {
      expect(args).toEqual(["-D", "project-data", "status"]);
      return { status: active ? 0 : 3 };
    }
    expect(tool).toContain("pg_isready");
    expect(args).toEqual(["-h", "127.0.0.1", "-p", "55432", "-t", "1"]);
    return { status: ready.shift() };
  });
  readFileSync.mockReturnValue(
    `42\r\nproject-data\r\n123456\r\n${port}\r\n\r\n${host}\r\n`,
  );
  const check = () =>
    ensurePostgres({
      bin: "mock-bin",
      data: "project-data",
      host: "127.0.0.1",
      port: "55432",
      start,
      sleep,
    });
  return { check, start, sleep };
}

it("starts a stopped cluster despite an old PID file and waits for recovery", async () => {
  const db = fixture({ running: false, ready: [2, 1, 0] });
  await db.check();
  expect(db.start).toHaveBeenCalledOnce();
  expect(db.sleep).toHaveBeenCalledOnce();
});

it("waits for an existing server without starting a second copy", async () => {
  const db = fixture({ running: true, ready: [2, 0] });
  await db.check();
  expect(db.start).not.toHaveBeenCalled();
  expect(db.sleep).toHaveBeenCalledOnce();
});

it("refuses a port already occupied by a different server", async () => {
  const db = fixture({ running: false, ready: [0] });
  await expect(db.check()).rejects.toThrow("Another server");
  expect(db.start).not.toHaveBeenCalled();
});

it("checks the project port before allowing SQL setup", async () => {
  const db = fixture({ running: true, ready: [0], port: "5432" });
  await expect(db.check()).rejects.toThrow("mismatch");
});

it("rejects a server bound outside the project loopback address", async () => {
  const db = fixture({ running: true, ready: [0], host: "0.0.0.0" });
  await expect(db.check()).rejects.toThrow("mismatch");
});

it("stops before SQL when an existing cluster never becomes ready", async () => {
  vi.useFakeTimers();
  const db = fixture({ running: true, ready: [2] });
  db.sleep.mockImplementationOnce(async () => {
    vi.advanceTimersByTime(60_000);
  });
  await expect(db.check()).rejects.toThrow("not ready");
  expect(db.start).not.toHaveBeenCalled();
});
