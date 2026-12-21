import { beforeEach, expect, it, vi } from "vitest";
import { Pool } from "pg";
import { migrateDatabase } from "../../../scripts/migrate.mjs";

vi.mock("pg", () => ({ Pool: vi.fn() }));
vi.mock("drizzle-orm/node-postgres/migrator", () => ({ migrate: vi.fn() }));
beforeEach(() => vi.clearAllMocks());

it.each([
  "postgres://127.0.0.1:5432/hemera_nox_test",
  "postgres://127.0.0.1/hemera_nox_test",
  "postgres://127.0.0.1:55432/hemera_nox",
  "postgres://127.0.0.1:55432/hemera_nox_test?port=5432",
  "postgres://example.org:55432/hemera_nox_test",
])("rejects %s before opening a test connection", async (url) => {
  await expect(migrateDatabase(url, true)).rejects.toThrow(/hemera_nox_test/);
  expect(Pool).not.toHaveBeenCalled();
});

it("stops before migration if the connected server reports another port", async () => {
  const query = vi.fn().mockResolvedValue({
    rows: [{ name: "hemera_nox_test", port: 5432 }],
  });
  const end = vi.fn();
  Pool.mockImplementationOnce(function () {
    return { query, end };
  });
  await expect(
    migrateDatabase("postgres://127.0.0.1:55432/hemera_nox_test", true),
  ).rejects.toThrow("Incorrect migration target.");
  expect(query).toHaveBeenCalledTimes(1);
  expect(end).toHaveBeenCalledOnce();
});

it("keeps audit, settlement and inspection history append-only for the runtime", async () => {
  const query = vi
    .fn()
    .mockResolvedValueOnce({ rows: [{ name: "hemera_nox", port: 55432 }] })
    .mockResolvedValueOnce({ rows: [{ ready: true }] })
    .mockResolvedValue({ rows: [] });
  Pool.mockImplementationOnce(function () {
    return { query, end: vi.fn() };
  });
  await migrateDatabase("postgres://127.0.0.1:55432/hemera_nox");
  const grants = query.mock.calls
    .at(-1)[0]
    .split(";")
    .map((s) => s.trim());
  for (const table of [
    "admin_activity",
    "refunds",
    "return_events",
    "inspection_lines",
    "stock_movements",
  ]) {
    const entries = grants.filter((s) => s.includes(table));
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatch(/^GRANT SELECT, INSERT ON /);
  }
  expect(grants).toContain(
    'GRANT SELECT, INSERT, UPDATE ("condition", "authorization", "settlement") ON return_units TO hn_runtime',
  );
  expect(grants).toContain("GRANT INSERT ON activity_reason TO hn_runtime");
  expect(grants.find((s) => s.includes('ON "user"'))).not.toMatch(/\brole\b/);
});
