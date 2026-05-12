# Enterprise Self-Hosted Sandbox Platform Plan

## Summary

Build an E2B-like platform as a TypeScript monorepo with:

- Next.js for dashboard, auth, and public REST API.
- A separate Node.js Gateway service for sandbox orchestration, command execution, file transfer, preview proxying, and future runtime adapters.
- Docker runtime first, Kubernetes later, Firecracker/microVM isolation later.
- Docker Compose only for v1 self-host deployment.
- Postgres only for state.
- Email/password auth, no email verification, API keys for agents.
- Ephemeral sandbox files only, no artifact persistence in v1.
- User-provided Docker images allowed, with validation and strict runtime limits.

## Target Interfaces

Public REST API, served through Next.js:

- `POST /api/v1/sandboxes`
  - Body: `{ template?: string, image?: string, port?: number, env?: object, ttlSeconds?: number }`
  - Returns: `{ id, status, image, port, previewUrl, createdAt, expiresAt }`
- `GET /api/v1/sandboxes`
- `GET /api/v1/sandboxes/:id`
- `DELETE /api/v1/sandboxes/:id`
- `POST /api/v1/sandboxes/:id/commands`
  - Body: `{ command: string, timeoutMs?: number }`
  - Returns: `{ commandId, exitCode, stdout, stderr, timedOut, startedAt, finishedAt }`
- `PUT /api/v1/sandboxes/:id/files?path=main.py`
  - Body: `{ content: string }`
- `GET /api/v1/sandboxes/:id/files?path=main.py`
  - Returns: `{ path, content }`

Internal Gateway API:

- Protected by `GATEWAY_INTERNAL_TOKEN`.
- Owns Docker operations and preview proxy.
- Next.js validates sessions/API keys, then calls Gateway internally.

Default limits:

- Memory: `512MB`
- CPU: `0.5`
- Sandbox TTL: `10 minutes`
- Command timeout: `60 seconds`
- Sandbox internet access: on by default
- One preview port per sandbox, default `3000`

## Phase Plan

### Phase 0: Preserve Current MVP

- `chore(repo): record current docker sandbox MVP baseline`
- Verify current endpoints still work before restructuring.
- Keep current code as reference while moving into the new monorepo.

### Phase 1: Monorepo Foundation

- `chore(monorepo): create npm workspace structure`
- Create `apps/web`, `services/gateway`, `packages/shared`, `packages/db`.
- Use TypeScript everywhere.
- Commit `package-lock.json` as canonical lockfile.
- Allow Bun only as optional local dev runner; do not commit `bun.lock`.
- `chore(tooling): add eslint prettier tsconfig and shared scripts`
- Add root scripts: `dev`, `build`, `lint`, `typecheck`, `test`.

### Phase 2: Docker Compose Self-Host Shell

- `chore(compose): add web gateway postgres reverse-proxy services`
- Add services: Next.js app, Node Gateway, Postgres, Caddy or Traefik.
- Gateway gets Docker socket access for sandbox creation.
- Create fixed Docker network for gateway-to-sandbox preview traffic.
- `chore(env): add documented env template`
- Add `.env.example` with database URL, internal token, preview domain, auth secret, sandbox defaults.

### Phase 3: Database Layer

- `feat(db): add postgres schema and migrations`
- Use Prisma in `packages/db`.
- Tables: users, sessions, projects, api_keys, templates, sandboxes, commands.
- Store API keys and passwords as hashes only.
- `feat(db): seed first admin user and default templates`
- Default templates: Python, Node, Ubuntu.
- Custom image flow uses raw user-provided public image names.

### Phase 4: Auth

- `feat(auth): add email password login without verification`
- Next.js login page and session cookie.
- Password hashing with bcrypt or argon2.
- First admin created through seed/env bootstrap.
- `feat(auth): add protected dashboard layout`
- Redirect unauthenticated users to login.
- Add logout.

### Phase 5: API Keys

- `feat(api-keys): create project scoped api keys`
- Dashboard page to create, list, revoke API keys.
- Keys use prefix like `spk_`.
- Store only hashed key value.
- `feat(api-auth): protect public v1 api with bearer keys`
- Public API accepts `Authorization: Bearer spk_...`.
- Resolve request to project/user context before calling Gateway.

### Phase 6: Gateway Service Foundation

- `feat(gateway): add fastify service with internal auth`
- Use Fastify TypeScript service.
- Add `/internal/health`.
- Reject requests without `GATEWAY_INTERNAL_TOKEN`.
- `feat(gateway): add runtime adapter interface`
- Define `RuntimeAdapter` with create, exec, putFile, getFile, delete, status.
- Add Docker adapter first.
- Keep Kubernetes adapter as a later interface-compatible implementation.

### Phase 7: Docker Runtime

- `feat(runtime-docker): create ephemeral sandbox containers`
- Use Docker Engine API through Dockerode, not shell commands.
- Container name format: `sandbox-{sandboxId}`.
- Apply CPU, memory, pids, non-root, no-new-privileges, and dropped capabilities.
- Attach sandbox to the fixed platform network.
- `feat(runtime-docker): support user provided images`
- Validate image string format.
- Pull image if missing.
- Require image to support shell command execution through `/bin/sh -lc`.
- Do not allow privileged containers, host mounts, host network, or Docker socket mounts inside sandboxes.

### Phase 8: Sandbox Public API

- `feat(api): add sandbox create list detail delete routes`
- Next.js public API validates API key and calls Gateway.
- Persist sandbox metadata in Postgres.
- Return `previewUrl` on create.
- `feat(cleanup): add ttl cleanup for expired sandboxes`
- Gateway periodically deletes expired Docker containers.
- Postgres marks sandboxes as deleted/expired.

### Phase 9: Command Execution

- `feat(commands): run synchronous sandbox commands`
- Add command endpoint with stdout/stderr capture.
- Persist command record in Postgres.
- Enforce timeout.
- Return completed result in the HTTP response.
- `test(commands): cover success failure and timeout cases`

### Phase 10: File API

- `feat(files): write and read utf8 files in sandbox`
- Use Docker archive/copy APIs where possible, not unsafe host path traversal.
- Validate relative paths.
- Reject absolute paths and `..`.
- `test(files): cover nested paths and path traversal rejection`

### Phase 11: Wildcard Preview URLs

- `feat(preview): add gateway host based sandbox proxy`
- Preview URL format: `https://{sandboxId}.{SANDBOX_BASE_DOMAIN}`.
- Gateway reads subdomain, finds sandbox, proxies to container port.
- Default exposed port is `3000`; create API can override one port.
- `chore(proxy): configure compose wildcard routing`
- Caddy/Traefik routes wildcard sandbox domains to Gateway preview handler.
- Document local testing with `nip.io` or configured wildcard DNS.

### Phase 12: Admin Dashboard

- `feat(dashboard): add admin console shell`
- Pages: overview, sandboxes, sandbox detail, API keys, templates, settings.
- `feat(dashboard): add sandbox create and delete UI`
- Create sandbox from template or custom image.
- Show status, image, port, TTL, preview URL.
- `feat(dashboard): add command and file panels`
- Run command from dashboard.
- Write/read simple text files.
- Show stdout/stderr clearly.

### Phase 13: Templates and Settings

- `feat(templates): manage default templates`
- Admin can view templates.
- Templates define name, image, default port, default command shell.
- `feat(settings): expose sandbox defaults`
- Dashboard shows default CPU, memory, TTL, timeout, network mode.
- Settings are read-only in v1 unless backed by env vars.

### Phase 14: Production Hardening for Compose

- `feat(security): add request validation and audit records`
- Use Zod schemas for all public/internal request bodies.
- Record user/project/sandbox actions in Postgres.
- `feat(limits): enforce project level sandbox limits`
- Basic limits: max active sandboxes per project, max command timeout, max TTL.
- `feat(errors): standardize api error responses`
- Use consistent `{ error: { code, message } }`.

### Phase 15: Testing and Documentation

- `test(e2e): add compose sandbox lifecycle smoke test`
- Test create sandbox, write file, run command, read file, preview URL, delete.
- `test(auth): add login and api key tests`
- `docs(self-host): write compose setup guide`
- Include Docker requirements, DNS/wildcard setup, env vars, first admin setup.
- `docs(api): document v1 rest api examples`

### Phase 16: Kubernetes Preparation, Not Implementation

- `docs(kubernetes): document future runtime adapter design`
- Explain Docker action to Kubernetes action mapping.
- Docker container becomes Kubernetes Pod.
- Preview proxy later becomes Ingress/Gateway route.
- Files remain ephemeral through pod filesystem or emptyDir.
- `chore(runtime): add kubernetes adapter placeholder`
- Interface only, no production Kubernetes runtime in v1.

### Phase 17: Future Streaming Phase

- `docs(streaming): plan sse command logs`
- Keep v1 synchronous.
- Later add `POST /commands` returning command ID and `GET /commands/:id/events` using SSE.
- No WebSocket dependency in v1.

## Test Plan

- Unit tests for shared validation schemas, auth helpers, API key hashing, image validation, and path validation.
- Integration tests for Next.js public API with mocked Gateway.
- Gateway tests with Docker available: create, exec, file write/read, delete, TTL cleanup.
- Compose smoke test for full stack startup and one complete sandbox lifecycle.
- Security tests for rejected path traversal, missing API key, invalid internal token, oversized TTL, and command timeout.
- Manual dashboard QA: login, create API key, create sandbox, run command, open preview URL, delete sandbox.

## Assumptions

- v1 is enterprise self-host but Compose-only, not Kubernetes deployment yet.
- Runtime starts with Docker and is designed so Kubernetes can be added later without changing public APIs.
- Firecracker/microVM isolation is not part of v1.
- User-provided images are allowed, but only as normal unprivileged containers.
- Private registry credentials are not included in v1.
- Files are ephemeral and disappear when the sandbox is deleted.
- REST API only in v1; no SDK package yet.
- Email verification is not required.
- Network access inside sandboxes is enabled by default.
