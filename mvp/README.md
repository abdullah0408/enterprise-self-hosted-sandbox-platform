# Sandbox Platform MVP

This is a small E2B-like sandbox platform built with plain Node.js and Docker.

It lets you:

- create short-lived Docker-backed sandboxes
- run commands inside a sandbox
- write files into the sandbox workspace
- read files back from the sandbox workspace
- delete sandboxes when finished

This is an MVP for local development. It is not production-grade isolation yet.

## Requirements

- Node.js 20+
- Docker

## Start

```bash
npm start
```

The API runs at:

```text
http://127.0.0.1:3000
```

## API Examples

Create a Python sandbox:

```bash
curl -X POST http://localhost:3000/sandboxes \
  -H "content-type: application/json" \
  -d '{"template":"python"}'
```

Write a file:

```bash
curl -X PUT "http://localhost:3000/sandboxes/SANDBOX_ID/files?path=main.py" \
  -H "content-type: application/json" \
  -d '{"content":"print(\"hello from sandbox\")"}'
```

Run a command:

```bash
curl -X POST http://localhost:3000/sandboxes/SANDBOX_ID/commands \
  -H "content-type: application/json" \
  -d '{"command":"python main.py"}'
```

Read a file:

```bash
curl "http://localhost:3000/sandboxes/SANDBOX_ID/files?path=main.py"
```

Delete a sandbox:

```bash
curl -X DELETE http://localhost:3000/sandboxes/SANDBOX_ID
```

## Templates

Supported templates:

- `python` uses `python:3.12-slim`
- `node` uses `node:22-slim`
- `ubuntu` uses `ubuntu:24.04`

## Configuration

Environment variables:

```text
PORT=3000
HOST=127.0.0.1
COMMAND_TIMEOUT_MS=30000
SANDBOX_TTL_MS=600000
SANDBOX_MEMORY=256m
SANDBOX_CPUS=0.5
SANDBOX_ALLOW_NETWORK=false
```

## Security Notes

This MVP applies basic Docker restrictions:

- non-root user
- memory limit
- CPU limit
- process limit
- dropped Linux capabilities
- `no-new-privileges`
- network disabled by default

For production, Docker alone is not enough for hostile arbitrary code execution.
The next step should be a stronger isolation layer such as Firecracker, gVisor,
Kata Containers, or a locked-down Kubernetes node pool.
