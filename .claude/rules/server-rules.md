---
description: Server rules — user tokens vs M2M tokens, upstream API contracts, AI service
paths:
  - '**/server/**'
  - '**/ai.constants*.ts'
---

# Server Rules

## Authentication: User Tokens vs M2M Tokens

**Default: Prefer user bearer tokens.** The vast majority of endpoints must use the authenticated user's bearer token (`req.bearerToken` from the OIDC session). This is the normal auth flow — do NOT reach for M2M tokens unless you are in a public endpoint context or performing an explicit privileged upstream call that cannot be made with a user token.

**M2M tokens represent the application, not a user.** They should be used only for:

- **Public-facing endpoints where no user session exists** (e.g. the anonymous reads behind a public meeting page — the meeting itself, its occurrences, a past meeting, a join URL)
  - Being mounted under `/public/api` is not the test; having no session is. `POST /public/api/meetings/register` sits on that surface and still requires a session and the caller's own bearer token, because it registers the caller **as themselves** and upstream reads their identity off their token. It uses an M2M token only for the meeting lookup that decides whether the meeting is public and unrestricted — the privileged-upstream-call case below, not this one
- **Explicit privileged upstream calls** from an authenticated route, _after_ the route has validated the user's access/authorization in-app, and only for the specific upstream request that requires application-level credentials (e.g. certain meeting registrant or invitation checks)

In the authenticated-route case, always:

- Keep enforcing user-level authorization and checks in-app
- Limit the M2M token usage to the minimal upstream call scope
- Pass the M2M token as `{ bearerToken: m2mToken }` via the `ApiRequestOptions` parameter that `MicroserviceProxyService.proxyRequest` / `proxyRequestWithResponse` and most service methods accept — never mutate `req.bearerToken` directly. A save/swap/restore on `req.bearerToken` races any other work in flight on the same request and is easy to leave unrestored on an exception path; `ApiRequestOptions.bearerToken` scopes the override to the single call (see `packages/shared/src/interfaces/api.interface.ts`, and `linuxfoundation/lfx-self-serve#1903`)

**Do NOT use M2M tokens when:**

- Replacing the user's identity or permissions for normal in-app operations
- Building a new protected API endpoint (`/api/...`) where user identity and permissions should drive behavior
- Skipping or weakening per-user authorization checks because "the service has M2M access"
- Attributing user actions in a way that cannot be tied back to the initiating user in audit logs

**Why this matters:** M2M tokens lose all user identity, permissions, and audit trail. Misusing them (for example, instead of user tokens for normal authenticated flows, or by mutating the shared `req.bearerToken` instead of scoping the override to one call) means the backend cannot reliably enforce per-user authorization, and audit logs cannot attribute actions to the correct user.

## External Microservice Repos

When building or modifying API integrations, always check the upstream microservice repo to verify the actual API contract before writing proxy calls or defining interfaces.

See the `/lfx` skill's `references/repo-map.md` for the upstream microservice repo list (each entry includes the owning repo path, ownership scope, and default peers).

- These are Go microservices using the Goa framework, API contracts are in `design/` (Goa DSL) and `gen/http/` (generated OpenAPI specs)
- To check the API contract, read the OpenAPI spec: `gh api repos/linuxfoundation/<repo>/contents/gen/http/openapi3.yaml --jq '.content' | base64 -d`
- To browse the Goa DSL definitions: `gh api repos/linuxfoundation/<repo>/contents/design --jq '.[].name'`
- The LFX One backend is a thin proxy layer, request/response shapes must match upstream

## AI Service

- **AI Service Integration**: a Claude model via LiteLLM proxy for AI generation features (meeting agendas and newsletter content). The model is the `AI_MODEL` env var (chart `environment.AI_MODEL`), read by `getAiModel()` in `apps/lfx-one/src/server/helpers/ai-model.helper.ts` and falling back to `AI_MODEL` in `packages/shared/src/constants/ai.constants.ts` — so a model swap is an argocd values change, not a release. It must be one of the short names the proxy publishes — never a provider-prefixed Bedrock id nor a bare inference-profile id (#4333; `ai.constants.spec.ts` rejects both spellings of a Bedrock routing id in the default, though a well-formed name the proxy does not publish still passes). Send sites never set `temperature` themselves: they spread `getAiSamplingParams()`, which sends it only to a family `AI_SAMPLING_COMPATIBILITY` allows. Claude Opus 4.7 or later, any 5-series Claude model, and any unknown name get no sampling parameter, because those reject `temperature`/`top_p`/`top_k` with a `400` (#4460)
- **AI Environment Variables**: `AI_PROXY_URL` and `AI_API_KEY` required for AI functionality; `AI_MODEL` optional
- **M2M Environment Variables**: `M2M_AUTH_CLIENT_ID`, `M2M_AUTH_CLIENT_SECRET` for machine-to-machine auth
