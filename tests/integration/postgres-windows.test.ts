import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { expect, it } from "vitest";

it.runIf(
  process.platform === "win32" && existsSync(".local/postgres/postmaster.pid"),
)(
  "project PostgreSQL workers share a console instead of opening their own",
  () => {
    const output = execFileSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        `
        $ErrorActionPreference = "Stop"
        $server = [int](Get-Content -LiteralPath .local/postgres/postmaster.pid -First 1)
        $workers = Get-CimInstance Win32_Process -Filter "Name='postgres.exe' AND ParentProcessId=$server"
        if (!$workers) { throw "No project PostgreSQL workers found" }
        $hosts = Get-CimInstance Win32_Process -Filter "Name='conhost.exe' OR Name='OpenConsole.exe'"
        @($hosts | Where-Object { $_.ParentProcessId -in $workers.ProcessId }).Count
        `,
      ],
      { encoding: "utf8", windowsHide: true },
    );
    expect(output.trim()).toBe("0");
  },
);
