import http from "node:http";
import { config } from "./config.js";
import {
  cleanupIdleSandboxes,
  createSandbox,
  deleteSandbox,
  listSandboxes,
  readFile,
  runCommand,
  writeFile
} from "./sandbox-manager.js";
import { methodNotAllowed, notFound, readJson, sendJson, sendText } from "./http.js";

function getRouteParts(request) {
  const url = new URL(request.url, `http://${request.headers.host}`);
  const parts = url.pathname.split("/").filter(Boolean);
  return { url, parts };
}

async function handleRequest(request, response) {
  try {
    const { url, parts } = getRouteParts(request);

    if (request.method === "GET" && url.pathname === "/health") {
      return sendJson(response, 200, { ok: true });
    }

    if (url.pathname === "/") {
      return sendText(response, 200, "Sandbox Platform MVP is running\n");
    }

    if (parts.length === 1 && parts[0] === "sandboxes") {
      if (request.method === "GET") {
        return sendJson(response, 200, { sandboxes: listSandboxes() });
      }

      if (request.method === "POST") {
        const body = await readJson(request);
        const sandbox = await createSandbox(body.template || "python");
        return sendJson(response, 201, { sandbox });
      }

      return methodNotAllowed(response);
    }

    if (parts.length >= 2 && parts[0] === "sandboxes") {
      const sandboxId = parts[1];
      const action = parts[2];

      if (parts.length === 2 && request.method === "DELETE") {
        const result = await deleteSandbox(sandboxId);
        return sendJson(response, 200, result);
      }

      if (action === "commands" && request.method === "POST") {
        const body = await readJson(request);
        const result = await runCommand(sandboxId, body.command);
        return sendJson(response, 200, result);
      }

      if (action === "files" && request.method === "PUT") {
        const filePath = url.searchParams.get("path");
        const body = await readJson(request);
        const result = await writeFile(sandboxId, filePath, body.content);
        return sendJson(response, 200, result);
      }

      if (action === "files" && request.method === "GET") {
        const filePath = url.searchParams.get("path");
        const result = await readFile(sandboxId, filePath);
        return sendJson(response, 200, result);
      }

      return methodNotAllowed(response);
    }

    return notFound(response);
  } catch (error) {
    const statusCode = error.message?.includes("not found") ? 404 : 400;
    return sendJson(response, statusCode, {
      error: error.message || "Unexpected server error"
    });
  }
}

const server = http.createServer(handleRequest);

server.on("error", (error) => {
  console.error(`Failed to start server: ${error.message}`);
  process.exit(1);
});

server.listen(config.port, config.host, () => {
  console.log(`Sandbox Platform MVP listening on http://${config.host}:${config.port}`);
});

setInterval(() => {
  cleanupIdleSandboxes();
}, 60_000).unref();
