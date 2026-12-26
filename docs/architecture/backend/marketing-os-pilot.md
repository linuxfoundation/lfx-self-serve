<!-- Copyright The Linux Foundation and each contributor to LFX. -->
<!-- SPDX-License-Identifier: MIT -->

# Marketing OS Site Health pilot

LFX One hosts one Marketing OS page, Site Health, at `/marketing-os?project=tlf`. Angular owns that page and the navigation around it. Marketing OS renders inside a same-origin frame, and Express relays the frame's requests through the LFX gateway with the signed-in user's own token.

## Routes

`P` is `/projects/{TLF project UID}/marketing-os/site-health` on `LFX_V2_SERVICE`.

| Browser request                                                                     | Upstream                     |
| ----------------------------------------------------------------------------------- | ---------------------------- |
| `GET /marketing-os/site-health?project=tlf`                                         | `GET P/page`                 |
| `GET /marketing-os/assets/{hashed file}`                                            | `GET P/assets/{hashed file}` |
| `GET /marketing-os/api/site-health?project=tlf`                                     | `GET P`                      |
| `POST /marketing-os/api/site-health/requests?project=tlf`                           | `POST P/requests`            |
| `GET /marketing-os/api/site-health/requests/{id}?project=tlf`                       | `GET P/requests/{id}`        |
| `POST /marketing-os/api/site-health/requests/{id}/{approve,deny,brief}?project=tlf` | Same suffix below `P`        |

`matchMarketingOsPilotOperation` compares the raw request target with this list. Anything else under those prefixes is a 404: encoded aliases below the prefix, extra query parameters, other methods and source maps included. A prefix written with escapes still needs a session, is never proxied and ends at Angular's not-found page. `/marketing-os` itself falls through to Angular.

## Checks, in order

1. **Session.** `auth.middleware.ts` requires a session and bearer token for the three prefixes and answers a JSON 401, not a login redirect.
2. **Caller.** Impersonated sessions and sessions without an LFID get 403.
3. **Browser boundary.** A browser `Authorization` header or a cross-site fetch gets 403. API calls need `X-MOS-Request: 1`, and a POST also needs the exact `PCC_BASE_URL` origin and a JSON body of at most 4,096 bytes.
4. **Pilot.** The `marketing-os-site-health` LaunchDarkly flag is evaluated on the server by LFID username. Off, or not evaluable, is 404.
5. **Project.** `ProjectService.getProjectBySlug` runs as the user. The slug must be `tlf` and the UID must equal `MARKETING_OS_PILOT_PROJECT_UID`. A mismatch or refusal is 404 and a failed lookup is 503.

These decide who may ask. The gateway (Heimdall and OpenFGA) authorizes the project, and Marketing OS checks membership, role and site access again on every call.

## What crosses the proxy

- **Out:** the path rebuilt from validated parts, the JSON body and `Authorization: Bearer <user token>`. No cookies, browser headers, query string or M2M token. `MicroserviceProxyService.proxyExactRequest` skips the default `v` parameter, does not follow redirects and never retries.
- **Back:** the status, the bytes and a content type from a fixed list. Express sets the caching, CSP and download headers itself. Errors are reduced to `{ code, message? }`, and wording that did not come from Marketing OS is dropped.
- Documents, JSON and briefs are `private, no-store`. Assets are `private, no-cache`, so the browser may keep the bytes but every reuse passes the checks above.

## The host page

`SiteHealthComponent` reads the list once before mounting the frame, and again whenever the tab is shown. A refusal removes the frame. A recheck that gets no answer leaves it open. Selecting another foundation or leaving the page removes it.

The frame's `sandbox` stops it from navigating LFX One or opening windows. It is not an isolation boundary, because the frame shares the LFX One origin: review Marketing OS frame code as LFX One code.

## Turning it off

Turn off `marketing-os-site-health`. The page, its nav entry and all proxied routes stop, and the existing Marketing OS kit is unaffected.
