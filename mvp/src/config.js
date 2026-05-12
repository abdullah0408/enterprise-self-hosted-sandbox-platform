import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export const config = {
  port: Number(process.env.PORT || 3000),
  host: process.env.HOST || "127.0.0.1",
  rootDir,
  dataDir: path.join(rootDir, "data"),

  // Keep limits small for an MVP. These are not a full security boundary,
  // but they reduce the blast radius of accidental heavy workloads.
  commandTimeoutMs: Number(process.env.COMMAND_TIMEOUT_MS || 30_000),
  idleSandboxTtlMs: Number(process.env.SANDBOX_TTL_MS || 10 * 60_000),
  memoryLimit: process.env.SANDBOX_MEMORY || "256m",
  cpuLimit: process.env.SANDBOX_CPUS || "0.5",

  // Network is disabled by default because arbitrary code execution plus
  // open internet access creates a much larger abuse surface.
  allowNetwork: process.env.SANDBOX_ALLOW_NETWORK === "true"
};
