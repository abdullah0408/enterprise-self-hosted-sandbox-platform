import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { config } from "./config.js";
import { docker } from "./docker.js";
import { getTemplate } from "./templates.js";

const sandboxes = new Map();

function makeSandboxId() {
  return `sbx_${crypto.randomBytes(8).toString("hex")}`;
}

function assertSafeRelativePath(filePath) {
  if (!filePath || typeof filePath !== "string") {
    throw new Error("file path is required");
  }

  if (path.isAbsolute(filePath) || filePath.includes("..")) {
    throw new Error("file path must be a safe relative path");
  }
}

async function ensureDataDir() {
  await fs.mkdir(config.dataDir, { recursive: true });
}

export async function createSandbox(templateName = "python") {
  await ensureDataDir();

  const id = makeSandboxId();
  const template = getTemplate(templateName);
  const hostWorkspace = path.join(config.dataDir, id, "workspace");
  const containerName = `sandbox-platform-${id}`;

  await fs.mkdir(hostWorkspace, { recursive: true });

  // The sandbox process runs as UID 1000 instead of root. The host-created
  // workspace needs permissive mode so that non-root container users can write
  // generated files, test outputs, and package artifacts.
  await fs.chmod(hostWorkspace, 0o777);

  const dockerArgs = [
    "run",
    "-d",
    "--name",
    containerName,
    "--memory",
    config.memoryLimit,
    "--cpus",
    config.cpuLimit,
    "--pids-limit",
    "128",
    "--security-opt",
    "no-new-privileges",
    "--cap-drop",
    "ALL",
    "--user",
    "1000:1000",
    "-v",
    `${hostWorkspace}:${template.workdir}`,
    "-w",
    template.workdir
  ];

  if (!config.allowNetwork) {
    dockerArgs.push("--network", "none");
  }

  // The container stays alive and waits for commands through "docker exec".
  dockerArgs.push(template.image, "sleep", "infinity");

  const result = await docker(dockerArgs, { timeoutMs: config.commandTimeoutMs });

  if (result.exitCode !== 0) {
    throw new Error(result.stderr || "Failed to create Docker container");
  }

  const sandbox = {
    id,
    template: templateName,
    containerName,
    hostWorkspace,
    createdAt: new Date().toISOString(),
    lastUsedAt: Date.now()
  };

  sandboxes.set(id, sandbox);
  return publicSandbox(sandbox);
}

export function listSandboxes() {
  return Array.from(sandboxes.values()).map(publicSandbox);
}

export function getSandbox(id) {
  const sandbox = sandboxes.get(id);

  if (!sandbox) {
    throw new Error(`Sandbox "${id}" was not found`);
  }

  sandbox.lastUsedAt = Date.now();
  return sandbox;
}

export async function runCommand(id, command) {
  if (!command || typeof command !== "string") {
    throw new Error("command must be a non-empty string");
  }

  const sandbox = getSandbox(id);

  // Running through "sh -lc" gives callers a familiar shell environment.
  // In a production platform, you would also add per-command auditing here.
  const result = await docker(
    ["exec", sandbox.containerName, "sh", "-lc", command],
    { timeoutMs: config.commandTimeoutMs }
  );

  sandbox.lastUsedAt = Date.now();
  return result;
}

export async function writeFile(id, filePath, content = "") {
  assertSafeRelativePath(filePath);

  const sandbox = getSandbox(id);
  const targetPath = path.join(sandbox.hostWorkspace, filePath);

  await fs.mkdir(path.dirname(targetPath), { recursive: true });
  await fs.writeFile(targetPath, String(content), "utf8");

  sandbox.lastUsedAt = Date.now();
  return { path: filePath, bytes: Buffer.byteLength(String(content), "utf8") };
}

export async function readFile(id, filePath) {
  assertSafeRelativePath(filePath);

  const sandbox = getSandbox(id);
  const targetPath = path.join(sandbox.hostWorkspace, filePath);
  const content = await fs.readFile(targetPath, "utf8");

  sandbox.lastUsedAt = Date.now();
  return { path: filePath, content };
}

export async function deleteSandbox(id) {
  const sandbox = getSandbox(id);

  await docker(["rm", "-f", sandbox.containerName], {
    timeoutMs: config.commandTimeoutMs
  });

  await fs.rm(path.join(config.dataDir, id), {
    recursive: true,
    force: true
  });

  sandboxes.delete(id);
  return { id, deleted: true };
}

export async function cleanupIdleSandboxes() {
  const now = Date.now();

  for (const sandbox of sandboxes.values()) {
    if (now - sandbox.lastUsedAt > config.idleSandboxTtlMs) {
      await deleteSandbox(sandbox.id).catch(() => {
        sandboxes.delete(sandbox.id);
      });
    }
  }
}

function publicSandbox(sandbox) {
  return {
    id: sandbox.id,
    template: sandbox.template,
    createdAt: sandbox.createdAt,
    containerName: sandbox.containerName
  };
}
