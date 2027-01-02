# Native Marketing OS

The project and foundation routes under `/marketing-os` open the CMO Agent (`/chat`), Inbox (`/approvals`, also `/inbox`), Spaces (`/spaces`), Brand Book (`/spaces/brand-manager`, also `/brand-book`) and Files (`/files`) as LFX One pages. Access also controls Plans (`/plans`), saved work (`/artifacts` and `/presentations/:deckId`), Connections (`/connections`) and Admin (`/admin`). The sidebar groups these links under Marketing OS. The Agent Computer button is off. The LFX One server relays requests to the Marketing OS service through the V2 gateway and stores nothing. This page is separate from the agents under `/api/mktg-agents`.

The walkthroughs under `marketing-os-preview/` are internal notes for Dev testers. Keep them outside the public docs portal while access is restricted.

See the [component map](marketing-os-preview/component-map.md), [screen decisions](marketing-os-preview/screen-decisions.md), [plan walkthrough](marketing-os-preview/plans.md) and [chart data requirements](marketing-os-preview/figures.md).

## Turning it on

| Switch                            | Where   | Effect                                                                                                                               |
| --------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `marketing-os-native`             | Browser | Sidebar section and `marketingOsEnabledGuard`                                                                                        |
| `marketing-os-native`             | Server  | `requireMarketingOsNative` answers 404 for everyone else                                                                             |
| `LFX_MARKETING_OS_NATIVE_ENABLED` | Server  | Opens the routes on a local server. Ignored when `LD_SDK_KEY` is set or `NODE_ENV` is `production`. The browser flag is still needed |
| `LFX_V2_MARKETING_OS_SERVICE`     | Server  | Service address for local testing. Unset, calls use `LFX_V2_SERVICE`. The Helm chart refuses to render with it set                   |

## Requests

The server evaluates the flag with the effective LFID, name and verified email from the session. It ignores targeting attributes supplied by the browser. Without a username the server flag evaluation defaults to off.

Admin requests keep the LFID and search terms in the actual request. Request logs, incoming HTTP traces and Datadog resource and error URLs mask the LFID in person operations and the `search` parameter on admin routes. The relay skips outbound gateway spans for these operations and searches because the span or its error can include the request URL.

The workspace and its separate drawers mask private content in session replay and use fixed action names. New overlays mounted outside the workspace need their own protection.

`/api/marketing-os/projects/:projectUid/…` maps to `/projects/{uid}/marketing-os/…` on the gateway, with the signed-in person's bearer token. The gateway checks access to the project on every request. No M2M token is used.

- `GET …/session` returns the `MOS-Account` header, which names the person's current access. The page keeps it in memory and sends it on every later call.
- `GET …/chat/threads/:threadId/messages` needs `?agentId=`.
- `GET …/brand-book/brief?approvedId=` is a `POST` on the service.
- Chat threads come from `POST …/chat/threads`; the service refuses an ID the page made up.
- `POST …/brand-book/logo` returns the bytes of one logo of the approved book. See [Logos](#logos).
- A project UID must be in the service's canonical lowercase form, or the server answers 400.

`requireMarketingOsRequest` checks every request, reads included, before anything is sent on:

- **Own page.** `X-MOS-Request: 1` must be present, and `Sec-Fetch-Site`, when the browser sends it, must be `same-origin`. The page sets the header on `HttpClient` calls and on the stream's `fetch`. It is not passed on to the service.
- **Own origin.** Every method except `GET` needs an `Origin` equal to the origin of `PCC_BASE_URL`. Headers of the request itself never decide what that origin is.
- **Own identity.** An impersonated session is refused with 403. The service takes no token that acts for someone else, not even for a read, so the page opens nothing while a person views as someone else.

## When access changes

`MarketingOsService` gives every session a generation. Switching the project, a replaced grant, lost access and closing the page each end the current one: the generation moves, open requests and streams are cancelled, and the session, chat, approvals and Brand Book are cleared. An answer that still arrives for an earlier generation changes nothing. Foundations share Bot IDs, so a Bot ID never tells two projects apart.

| What the service says                                | What the page does                                                                                                  |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `ACCOUNT_CHANGED`, on a call or a stream             | Opens a new session once. Refusals of calls made before that are ignored. If the new grant is refused too, it stops |
| `MEMBERSHIP_REQUIRED`, or `ACCESS_ENDED` in a stream | Clears everything and shows that the person has no access                                                           |
| Any other 401 or 403                                 | Shows the refusal, keeps the page open, and reads the session again in case access is gone                          |

The page also reads the session again when it gets focus or becomes visible, and when a stream ends or breaks. A fault or no answer proves nothing, so the page stays as it is.

## Chat streams

`run` and `connect` are server-sent events in the AG-UI format, relayed piece by piece by `marketing-os-sse.helper.ts`. The relay ends when the browser leaves, after 260 seconds, or when the server shuts down. Closing it does not stop the reply; only `stop` does.

A broken stream is followed with `connect`, never by sending the message again. After three waits without anything new, the page shows the saved messages and offers to reconnect.

### Figures in replies

The [event picker](marketing-os-preview/event-questions.md) reads the current project’s `GET /journeys` through the existing project relay. Only the event ID, title and date reach the picker. The picker and each option in its separate popup mask event details in Session Replay and use fixed action names. An explicit selection for a CMO Agent question supplies `forwardedProps.page` with kind `initiative-event`, the selected UUID and section `briefing`. The gateway checks access again. The browser sends no registration figures. Changes to the project or account end the selection.

With checkpoint history enabled upstream, the reply can show dated cumulative observations or an exact comparison of the available dates. The [gateway change](https://github.com/linuxfoundation/lfx-mkt-osv2/blob/b6d80991ca30073e7f5fbf42899e9551f459989d/server/journeys/chat.ts#L70-L74) sends at most the latest 12 readings. A larger payload violates that contract and suppresses the figure. These observations do not measure registrations per week. The horizontal category chart and its sortable table require validated category rows. No channel attribution is inferred from the question or answer.

When a successful `read_initiative_event` result includes a dated `lastCount.confirmed` and a positive event goal, the Angular reply shows a registration meter. A confirmed zero counts. A single checkpoint matching the latest date and count shows the meter without a comparison. An empty or inconsistent history suppresses the figure. Without a dated reading the meter stays hidden. A cumulative count cannot supply weekly or channel totals.

The Angular client also accepts a proposed AG-UI `CUSTOM` event named `lfx.chat-data` with an assistant `messageId` and a snapshot in `value`. Saved assistant messages use `figure` for the same snapshot. A replacement updates the answer and figure together. Invalid or revoked snapshots clear both. When a history refresh omits `figure` for the same assistant message, the client keeps its current figure state, including any revocation. Only an explicit replacement can change that state. An explicit snapshot takes precedence over the event meter. The gateway must check access on every read. Weekly comparisons and channel breakdowns currently use Storybook samples only.

## Approvals

`GET …/approvals` lists only requests that wait for an answer, 100 at most. `?threadId=` lists every request of one conversation. Inbox lists pending requests in a compact queue. Opening a row shows the complete request in a drawer. The service has no list of answered requests, so Reviewed shows what the person answered since the session opened. Those receipts are kept in memory and cleared with the session.

## Changes that must not happen twice

- An approval is answered once, with the digest of the content on screen, and with the live value when there is one. After a lost answer the page reads the request again.
- Every Brand Book change names the approved version it was made against. A repeated save of the same text keeps its `requestId`, and a new row gets its ID when it is added, so the repeated request is identical.

## Model settings and website drafts

The [model settings](marketing-os-preview/model-settings.md) and [Brand Book](marketing-os-preview/brand-book.md) walkthroughs are for preview testers. Keep them outside the public docs portal while the feature is gated.

The Marketing OS session exposes `features.modelSettings` only to administrators on an enabled gateway. Under `/admin/model-settings`, an administrator can test a selection without sending a prompt. The service rechecks the selection on save and encrypts a replacement key. Only the service stores the credential. An omitted key retains the existing one.

Managers with `canGenerateFromWebsite` can prepare a Brand Manager conversation from the website form. The editable request includes the URL and any optional guide text. Express accepts an 8 MiB PDF or DOCX on the same-origin document route and checks management and generation access before extracting up to 6,000 characters. The original file stays out of chat.

**Send** checks the current version and existing private or pending work. Schema 7 sends `generate: true`, a request ID, the disclosed model, the HTTPS address and any notes to `POST …/brand-book/website`. The gateway restricts sources to the configured foundation. The client saves the proposal privately against the current base. A failed save can be retried without repeating model work while the proposal is in memory.

## Computer limits and compute usage

Under `/admin/computers`, a company administrator sets how many Agent computers may be awake at once, the monthly budget, the hours per person, the idle time and the warning level. They can also ask one computer to save and sleep. The Compute tab under `/admin/model-usage` shows awake time and cost by day, person or Agent.

Under `/api/marketing-os/projects/:projectUid/admin`:

| Route                                      | Use                                                                            |
| ------------------------------------------ | ------------------------------------------------------------------------------ |
| `GET /computer-limits`                     | Limits, the platform owner's maximums, who is awake and this month's use       |
| `PUT /computer-limits`                     | Save limits against the `revision` that was read. A stale revision returns 409 |
| `POST /computer-limits/computers/:id/stop` | Ask one computer to save and sleep. The ID must be a UUID                      |
| `GET /computer-usage?from=&to=`            | Use in a UTC date range. Both dates are required                               |
| `GET /computer-usage/export?from=&to=`     | The same range as a CSV file                                                   |

Express checks the shape of each request. The gateway checks the administrator role, the company and the maximums. It needs migration `computer_limits`. When no price is set, cost is unknown and the page says so; it is never shown as zero. No Agent computer reports to these records yet, so usage is empty until one does.

## Brand Book decisions

Readers can use the approved version and request edit access. A manager can respond to a request. Responses do not change project permissions. Editors can compare a private draft, keep individual approved values and explicitly update a stale draft against the current book. Restore creates a private copy through `draft/restore`.

When both features are available, the Inbox links to Brand Book revisions using `?review=`. Brand Book decisions come from the revision history. Requesting review shares the selected private revision. Approval is a separate action, including when the submitter approves. The client sends `reviewedRevisionId` matching the displayed revision and `expectedCurrentId` for the base. Rejection requires confirmation and sends the reason or an explicit null. The gateway needs migration 0076 for a rejection without a reason.

## Conversation controls

History searches the pages loaded for the selected agent. **Load more chats** fetches the next page and keeps the search active. Inbox opens a conversation only when its single agent is known and available. While Inbox is visible, Brand Book reviews refresh with the approval queue.

The CMO Agent and Brand Manager use the MOS-105 expressions. The welcome plays a gentle glance and nod once, then rests after 4.8 seconds. Hovering over a chat avatar triggers a wink. The header shows when the agent is working, and the latest reply reflects work, pending approvals and completion. Saved replies open at rest. The CMO Agent sidebar link uses a static SVG mask that inherits the link color. Reduced motion and forced colors follow system preferences. Properties uses the v2 Resources icon.

The composer identifies OpenRouter next to Send when an external message is ready. Brand Book requests retain their model and source notice. The gateway can still reject a provider change before sending.

## Logos

Approved materials refresh at UTC midnight and when the browser returns to the page. Reverse marks keep a dark background on screen and in the printed Brand Book.

The browser never asks a logo’s own website for it. TLF can display the four bundled Linux Foundation marks when the exact approved URL matches and the asset is available for unrestricted use. The header uses the first available logo and falls back to initials. For other approved images, the page asks `POST …/brand-book/logo` for each address the service can read, either all with `canDownloadLogos` or those in `previewLogos`. Responses retain their `Content-Security-Policy` and `Cross-Origin-Resource-Policy`. The relay accepts PNG, JPEG, GIF or WebP up to 1 MB. Unavailable images remain links.

## Files and saved work

Library shows completed replies in the open conversation, including saved chats opened from History. The conversation files endpoint supplies authorized saved outputs independently of the text of a reply. Details is available for outputs even if there were no tool steps.

The [Files page](marketing-os-preview/files.md) sends private uploads as raw bytes with an idempotency key. Express restores the permitted media type and forwards the bytes to the gateway. The size limit is 20,000,000 bytes. A download requires an attachment response and is served as a private, non-cacheable binary file. Text previews use a separate endpoint.

The upload carries the original filename in the `name` query parameter. Datadog resource URLs, server request logs and incoming trace URLs redact it on the project files route. The relay skips outbound gateway spans carrying a filename because those spans include the full URL.

The [document and presentation editor](marketing-os-preview/artifacts.md) opens from Files. Documents use `/artifacts` and a versioned PUT with `If-Match` and an idempotency key. Presentations use `/presentations/:deckId` and save a revision through `/brand-decks/:deckId/revisions`. The document grant and the manager-only presentation grant are independent. Listing presentations also needs creative work access. The service remains responsible for individual read and edit rights. A stale save requires reviewing the current version.

## Magazine Preview

Click the left or right page, use Prev or Next, press the left or right arrow key, or choose a chapter to turn the page. Selecting text and using controls inside a page leave the spread in place. The outgoing spread is inert during the turn. Narrow screens stack the pages and use a shorter transition. With reduced motion, the next spread appears immediately.

## Offline editions

`GET …/brand-book/export?approvedId=…&format=html` also accepts `format=pdf`. The same project read gate applies. The BFF rereads the current book and returns 409 if the requested version has changed. Both renderers use only the approved guidance, with no private draft, review evidence or bot configuration. They embed eligible bundled TLF artwork and keep external addresses as links. HTML is self-contained and script-free. PDFKit embeds fonts and adds bookmarks. The existing Markdown brief endpoint remains available for API clients.

Before a first approval, **Print draft** uses a document-only frame so the open event stream in the main window does not block Safari printing.

## Spaces and campaign playbooks

My Day and Playbooks require the session to report `features.playbooks === true` and the `admin` or `marketing_admin` role. Brand Book access is independent. For campaign managers, `/spaces` opens My Day and the former `/spaces/agntcon-event` placeholder redirects to `/spaces/playbooks`. For Brand Book readers without playbook access, both saved links open Brand Book. Choose a template to open `/spaces/playbooks/start/:slug`. A saved campaign reopens at `/spaces/campaigns/:runId`.

The four project-scoped `/playbooks` calls map to the gateway's `/api/journeys/playbooks` routes. The gateway checks the manager grant and requires migration `0078_journey_playbook_runs`. Concurrent overview requests share one read. The sidebar retains only campaign IDs and titles until the session ends. Switching projects or losing access clears those labels.

URL extraction is optional. Clear cancels any pending fetch and removes the extract while keeping the answers already filled in. Extracted titles allow up to 300 characters and excerpts up to 4,000. If the approved page reader is unavailable, paste the source or fill in the form manually. Only starting a campaign saves the intake, template, deliverables and dated calendar. While creation is pending, the form blocks navigation and asks the browser to warn before unloading. A lost response may still mean the campaign was saved. Check Active Playbook Runs before trying again. The workspace displays that snapshot without scheduling routines, publishing content or running connectors.

The gateway calculates milestone dates from the campaign's anchor date and the template offsets. Use the arrow keys to select the calendar tab among the campaign deliverables. The workspace renders the saved milestones as read-only Markdown. Individual dates cannot be selected or edited there.

## Plans

The sidebar and the `plans` route require `features.plans` in the current project session. The same default-off native flag covers both the page and Express. Every request carries the current account grant. The gateway checks the person's project, role, plan ownership and revision. The browser discards the editor on loss of access.

Under `/api/marketing-os/projects/:projectUid/plans`, GET lists available plans and POST creates one. GET `/:planId` retrieves the private or shared revision the caller may see. POST `/:planId/save` checks the expected revision and request ID. POST `/:planId/share` requires confirmation of the revision, audience and previous shared version. An edit never silently replaces a shared version. The service decides whether a repeated request is safe.

The owner can inspect existing suggestions through GET `/:planId/conversation`, decline one through POST `/:planId/conversation/:turnId/decline` and read available slide text through GET `/:planId/materials/:materialId/slides`. No model request, new source upload or publication follows from opening a plan. See [Working with Plans](marketing-os-preview/plans.md).

## Not in this slice

Website management, the Agent Computer and agent settings stay in the Marketing OS app.
