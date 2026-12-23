<!-- Copyright The Linux Foundation and each contributor to LFX. -->
<!-- SPDX-License-Identifier: MIT -->

# Marketing OS document revisions

`MktgDocumentStoreService` owns document history over the private object-store
purpose `marketing-os-artifacts`. The existing project writer entitlement and
server-resolved project partition still gate every route.

## Intake size boundary

The Brand Kit, Messaging Framework, Boilerplates, FAQ and ICP generate endpoints
validate intake answer lengths in the shared validators before parsing attached
framework JSON or calling a generation service. Oversized answers return HTTP 400
through the existing `ServiceValidationError` path; no Guild session is created.
The policy lives in `packages/shared/src/constants/mktg-intake.constants.ts`.

Limits count submitted UTF-16 code units **before trimming**, including whitespace:
project names take up to 200 characters, individual URLs 2,048, and descriptions,
notes and short ICP answers 4,000. The Messaging Framework's `links` answer keeps
its existing link-count limit, with a per-URL cap and an aggregate budget allowing
CRLF separators. Whole ICP sibling documents take up to 400,000 characters each;
attached messaging-framework JSON keeps the existing 400,000-character limit.
Uploaded document text and logo payloads retain their separate existing budgets.
These intake limits do not change the chat-message or ICP-feedback size gates.

## Run outcomes

Catalog result controllers, except Member 360, await `GuildService.resolveRunOutcome`
after authorization and before logging or recording their response. It only adds failure to pending/questions;
validated ready/refused and already-returned failed results are unchanged. The request's existing raw-event read is reused.
The existing idle-runtime completion path uses failed/failureText for a final plain
reply without an asset. Provider error events add failed/failure when no output
arrives; both fields are additive, and terminal outcomes are never replaced.
An error outside a tool task must settle for 30 seconds without recovery. Only
explicit new work (`llm_start`, `runtime_start`, `llm_done`, `tool_*`) or trusted
agent text, including progress/questions, proves recovery. Status, heartbeat,
unknown and lifecycle/completion events leave the error standing at any age.
Tool-task errors are excluded using the `isMktgToolTaskEvent` metadata predicate.
Queued-turn boundaries discard prior-turn errors; capped pages
remain inconclusive rather than proving a terminal outcome.
Slides shares this strict recovery rule too. Its undated-error policy is unchanged;
the five-second constant remains exported for compatibility, not recovery evidence.
The recorded healthy stream supports immediate new-work recovery and long silent
model turns; a recorded failed stream is still unavailable. No unverified session
metadata probe is used. Lookup failures log a warning and preserve the result.
Generic browser history retains versions/answers/Q&A on failure, marks session reuse
invalid, and retries the exact failed request including feedback on a new session.

Member 360's result controller is excluded from `GuildService.resolveRunOutcome`.
Without a valid result, its terminal classifier uses root `runtime_done` or an ended
session status; error events alone remain pending. A questions turn stays
`needs_input` through its own root `runtime_done`; only a later reply, a newer turn's
completion or a session end recognized by the shared questions-precedence helper
supersedes it. A status-only ended event does not currently supersede unanswered
questions under that helper. See the
[Member 360 lifecycle](../frontend/marketing-os-member-360.md) for polling and recovery.

## Current is not newest

Revision bundles remain immutable JSON at
`documents/{project}/{agentKey}/{documentId}/{sequence}-{sha256}.json`.
`current.json` in the same document prefix selects current, which is not
necessarily approved. Without that record, the newest historical revision is
current: existing documents need no migration, and no approval is invented.

Make current (the compatibility HTTP endpoint remains `POST …/restore`) changes
only `current.json`. It does not copy a bundle or add history. One-off run
documents refuse this action. New runs append through `recordRevision`, which
records their current base. When current is approved, a new Draft extends the
manifest without moving the pointer or its selection attribution. Otherwise the
newest generation becomes the preview selection. A comment redraft uses that
same writer with its actual selected `basedOnId`, origin `revised`, and no automatic
approval. Host revision `comments` stays `[]`: frozen comment IDs and resolutions
are joined through the private descriptor and the validated agent sidecar, not
copied into new hashed host fields. Optional `redraft-run-id` and `comment-count`
object metadata do not change the revision's content hash.

## Conditional publication

The current record also holds the IDs of committed revisions. Appends and Make
current preserve every previously committed ID even if its object is temporarily
missing or unreadable; restoring the object makes it visible again. An immutable
bundle is first created with `If-None-Match: *`, then a compare-and-swap of the
current record atomically publishes its ID and the chosen selection. Generation
can preserve approved current while publishing a newer Draft. An interrupted or
losing write can leave an immutable object, but it is not visible history.
New objects carry `managed` metadata so an interrupted first save is not mistaken
for historical data when no current record exists yet. First publication initializes
the manifest from all valid, eligible historical keys without validating their bodies;
managed orphan objects and malformed keys stay out. Display summaries still require
readable historical bodies, so repair restores visibility without rewriting the manifest.

A bounded retry handles competing new writers. Each attempt derives an automatic
base from its fresh committed snapshot and sequence listing. A caller's explicit
`basedOnId`, including null, remains stable because it names the writer's actual
base. The generation token in revision metadata deduplicates overlapping result
polls, including one-off run polls.
Historical revisions without that token are matched by session and content hash.
A failed revision write drops the receipt so a later poll retries. Pre-revision
artifacts become revision 1 on the next run, excluding that run's own artifact.
Make current never retries a stale comparison: it returns 409
`MKTG_APPROVED_CURRENT_CHANGED` (see "Approval and consumers") rather than
silently overwrite a concurrent choice. The file backend
uses an exclusive per-key directory across processes for the same comparison;
a crash leaves that lock for operator recovery rather than stealing it from a
possibly live writer. All file puts take the lock, so unconditional writes cannot
bypass a conditional comparison; unlike S3, an overlapping unconditional put can
return 412. For recovery, first confirm no writer is active, then remove the
`<key>.lock.partial` directory under the purpose folder. Never remove a live
writer's lock. S3 passes the original ETag through `If-Match`.

## Approval and consumers

The optional `approvals` map on the same current record stores each revision's
`approvedAt` and opaque effective-sub `approvedBy`; it is never part of hashed
revision bytes. Missing or malformed optional annotations mean no approvals,
not a corrupt critical pointer. Since the brand kit's report v2, a brand kit
approval also records `accepted` beside them: the stable keys of what the
revision's sidecar report showed at that moment (`mktgAcceptedSnapshotOf`:
failed sources by `source`, or the v1 `name`; missing assets by `asset`;
warnings by `code|text`; gaps by their exact text; colour conflicts by
`name`), empty lists when the sidecar has no report. Other documents'
approvals are unchanged: no `accepted` is written or returned for them. The
read is tolerant (`readMktgRevisionAccepted`): a malformed snapshot is dropped
and the approval kept, as for approvals made before it existed, and the view
then derives what it can. Approve uses the existing `writeCurrent` CAS to
add an annotation and select that revision atomically. Already approved and
current is a no-op; selecting an earlier approval preserves its original
approval time and actor. Make current only moves selection: it never approves
a Draft.

Both operations take an optional expectation in the request body: the current
selection the writer reviewed, as `expectedCurrentId` (its revision id) and
`expectedCurrentChangedAt` (the `current.changedAt` it was read with). The
server compares them with the stored record before the CAS. The instant catches
a change that leaves the id alone, such as an approval of the current revision
itself; a generation that keeps the selection keeps its instant. A request
without them behaves as before (older clients): only the CAS guards it.

A mismatch, or a lost CAS, fails fast without retries and without writing:
409 with `code: MKTG_APPROVED_CURRENT_CHANGED` and `current`, the selection
that is current now: `revisionId`, `number`, who made it current and when
(`selectedBy`, `selectedAt`), and `approvedBy`/`approvedAt` only when that
selection was the revision's approval (null for a Draft, or for a revision
approved earlier and made current later). Names are display names; no stored
subject or manifest crosses. `current` is null when no selection can be named.
These two paths no longer answer 412. The caller does not replay the write: it
re-reads the document's metadata and shows the reader what changed
(`describeMktgCurrentConflict`).
One-off run documents cannot be approved. A true pre-revision document must have
a stored revision before approval; the API returns a field validation error
and the UI omits Approve rather than migrating it.

Public summaries and revision responses expose nullable name-only `approval`.
Detail and listing expose nullable `approvedCurrent: { revisionId, number }`,
derived only when the current revision has an annotation, using the same
current snapshot already read for the document. Directory resolution never
substitutes the generator or pointer mover for an approver.

All dependent attachments and actual PDF/Slides bytes use approved current:
plain and sidecar `readLatest` return null when none is approved. Read failures
propagate rather than being mislabeled as missing approval. Only the server's
true pre-revision plain fallback remains; browser runs never supply attachments.
Explicit export selectors must match approved current or fail instead of
silently changing bytes. Asset export freshness compares the last deck's content
hash with approved current via `readApprovedCurrentSummary`, not the newest Draft.
The existing `latestRevision` response field carries that approved identity, or
null when none is approved (no stale badge). Selecting older approved content can
also mark a deck out of date; revision number alone never determines freshness.

### Family exports

Family exports have their own scope under `/api/mktg-agents/slides-export/family`:
`POST /start` selects each catalog member's approved current, `POST /result` polls
that immutable selection using an owner token, and `GET /last` reports the last
family deck and its approved-current freshness. Freshness reads approved summaries
in parallel. Revisions with content-sha metadata need no body read for this lookup;
historical revisions without it are hydrated by the normal listing path. Export start
explicitly loads and integrity-checks each selected approved body for composition;
last-export lookup does not perform that additional export-body load.
All require project writer access;
every family route, including last-export reads, is blocked during impersonation. Members without approval are
listed as skipped; a family with none is refused with 409 (`FAMILY_NOTHING_APPROVED`).
An approved asset that cannot be composed is refused with `FAMILY_ASSET_UNREADABLE`;
FAQ groups are flattened to answered `{q, a}` entries, omitting unanswered rows and
refusing an FAQ with no exportable answers before calling Guild. Storage failures
are not misreported as missing approval. The deployed exporter supports framework, kit,
boilerplates and FAQ; the kit's full book and tokens provide branding.

Family records use `slides-exports/{project}/families/{familyId}/{time}-{sha}.json`,
separate from document records, with the deck id/link, mode/date and each member's
revision id, number and content hash. Update uses only the stored family's last deck
id; Create makes a new deck. Polling keeps the originally selected revisions even
if approval moves, and the server finishes polling when the browser leaves.
Recording a finished document or family export integrity-checks its start revision without requiring today's approved current to be readable; last-family freshness still fails closed if approved current is unreadable.
Freshness compares exact approved member/ref sets, including lost or newly gained
approvals and restored older revisions. A new Draft alone does not stale a family
export. No personal identity is written into export records.

A family exports one at a time, and the first start wins. Before it reads or sends
anything, `POST /start` takes the family's in-flight marker
(`slides-export-active/{project}/{familyId}.json`, private and never sent to a
browser) with a conditional write: created only when absent (`If-None-Match: *`),
or written over the exact version read (`If-Match`) when that one holds nothing any
more (released, past its deadline, or unreadable). A start that finds a live marker,
or loses the write to another start, is answered 409 `MKTG_FAMILY_EXPORT_ACTIVE`
with `startedBy` (a display name, or null), `startedByViewer` and `startedAt` at the
top level of the body, read from the marker that won, so it names only an export
that already holds the family. Nothing was read or sent. A start that loses every
attempt without a holder it can read gets the same code and names nobody. Update
therefore reads the last deck with no other export in flight. The marker stores
the opaque effective subject; the name is resolved only for a response and is
neither stored nor logged, and an email or the subject is never returned as a name.

The marker is released, by setting its deadline to 0 over the version read, on every
way an export ends with a known outcome: a start that fails before anything is sent
(nothing approved, no deck to update, an unreadable asset, a storage failure) or
that Guild refused (`redraftWasNotAccepted`: a 4xx other than 408 and 429, a 501, a
refused connection); a result that is ready (after its record is kept), failed, or
whose signed revisions are gone; and this server's own poll giving up at its
deadline. A pending result, or a poll that throws on something the next one may
read, keeps it. So does a ready result whose record could not be written: the poll
answers 503 `MKTG_FAMILY_EXPORT_RECORD_NOT_KEPT`, which the browser's and the
server's polls retry, and the marker goes only once a poll keeps the record. A send
with no certain outcome (a timeout, a 2xx without a session id, a 5xx) may be an
export Guild accepted that nobody can follow: the start still answers the error, and
its marker is kept, cut to the poll deadline of an export sent then
(`MKTG_SLIDES_EXPORT_POLL.timeoutMs`). A result poll releases by the session
id bound to the marker once the session exists, so any replica can; the server that
started the export also holds the start's claim, for a marker that could not be
bound. A release never frees a newer export's marker and never fails a response.
Whatever is left holds nothing after `MKTG_FAMILY_EXPORT_ACTIVE_TTL_MS` (the export's
poll deadline plus two minutes for the start's own work), so no start waits on a
marker whose server is gone. `GET /last` reads the marker before the records and
reports the export in flight as `running` (the same three facts, null when none):
an answer with `running: null` always carries a finished export's deck.

The Family page eagerly checks last export independently of its document-list read.
A failed check disables export rather than guessing Create. Download PDF composes
the approved-current framework, brand kit, boilerplates and FAQ in exporter order,
with one family cover and contents. The family print body class selects a shared
portrait layout. Family and standalone kit PDFs use the same portrait-book component
(fixed portrait frames; see [the brand kit's portrait book](../frontend/marketing-kit.md#the-brand-kits-portrait-book-download-pdf)),
not scaled landscape artwork; the existing kit JSON/book view model supplies its
text and embedded logo assets without new API fields.
Slides exports the same supported approved assets.
Neither export changes the on-screen asset rendering or grants Google Drive access.

### Asset approval UI

Approval and the board's approval attribution live on the document Asset view.
Standalone results are Draft previews with Open in Documents: an available
canonical receipt key selects its exact revision; otherwise the document default
opens. Receipt keys retained in memory never expand persisted run schemas, and
content hashes never infer revision identity or approval.

## Framework provenance and rebuilds

Downstream generation captures the approved current framework's exact revision ID,
number and content SHA before creating its Guild session. The capture is accepted
only when the submitted framework content matches the integrity-checked stored
content. A private, immutable project/agent/session capture is committed before the
session capability is returned; a failed write fails the generation request. The
result writer copies this server-owned `upstreamFramework` into the dependent
sidecar, not the content bytes. It removes any agent-supplied value of that field.
Historical sessions and mismatched submitted content retain unknown provenance.
A run-page generation also retains unknown provenance if project entitlement or
framework reads cannot be verified, rather than changing its existing start
behavior. Rebuilds pass an expected identity and fail those checks instead.

New revision HEAD metadata also carries this small reference. The project listing
projects `needsRebuild` using each dependent's **current** summary and the framework's
**approved current** summary, without adding revision-body reads. Only boilerplates,
FAQ and brand kit are eligible. An ID or content-hash mismatch marks them; revision
numbers are display-only. Missing assets remain Missing; unknown provenance,
Draft frameworks, historical noncurrent approvals and one-off runs never mark.
The Kit, Family and framework Downstream card consume this same server projection.
Existing historical summary fallbacks remain unchanged.

The [rebuild chain](./mktg-rebuild.md) runs only stale downstream agents, preserving
approved selection through the existing CAS writer. Family Slides-export freshness
belongs to the separate family-export flow, not this projection.

## Reads and attribution

Listings provide IDs, sequence and time; bounded metadata-only HEAD requests
provide new revision summaries. Opening a revision downloads and integrity-checks
only that revision's body. Status metadata is capped at 200 characters (with an
ellipsis); opening the body supplies the full status. Historical writers stored
only origin/sequence metadata; after the HEADs, those entries load their
immutable bodies one at a time to preserve date, intake mode, status, comments,
and restoration provenance without migration. The listing keeps only those
summary fields, never the body or sidecar. Missing intake modes render a neutral
label, not an invented form run. Project listings read at most four documents
concurrently with serial reads inside each; individual document histories also
cap metadata/body and directory lookups at four. Dependent reads reuse one current
snapshot. A corrupt current never silently selects a different revision for
dependent agents; listings warn and omit an unreadable document without hiding
authentication or permission failures.

New revision metadata stores only an opaque effective user ID in `author-id`.
The mutable current record stores the selector's opaque ID in `changedBy` plus
a timestamp. If an impersonation target has no effective subject, generation and
Make current still succeed with `author-id` absent and `changedBy: null`; neither
the impersonator's subject nor any username is a fallback. These writes remain
unattributed and use the existing absent-author label on reads. Ordinary writers
without a subject still receive an authentication error. No names, usernames or
emails are persisted as attribution in these objects, and no personal attribution
is embedded in immutable revision bytes.
Names are resolved at read time through `UserService.getUserInfo` and the existing
NATS `USER_METADATA_READ` directory lookup, which accepts Auth0 subjects. Lookups
are memoized per request and bounded like revision reads. On top of that memo,
`MktgDocumentAuthorService` keeps one process-wide map of the last display name
the directory returned per subject, shared by every consumer in the process
(revisions, comments, runs, redrafts), so the revision GET and the poll cycle a
client interleaves agree about an approver instead of flipping between a name and
none. The map is stale-if-error (RFC 5861 §4): only a successful lookup writes it,
and a failed lookup — one that throws (a timeout, a 503, an invalid body) or one
the directory answers with `success: false`, which lfx-v2-auth-service does for
any upstream error (an M2M token failure, an Auth0 rate limit or 5xx), not only a
miss — serves the subject's last known name while that name is within
`MKTG_DOCUMENT_AUTHOR_CACHE_TTL_MS` (one hour) of its last success, logging
`served_stale: true`, never the name. It holds at most
`MKTG_DOCUMENT_AUTHOR_CACHE_LIMIT` (500) subjects, the least recently resolved
dropped first, and sweeps expired entries whenever it writes. A successful answer
with an empty display name clears the entry and renders no name; the one-hour
window is the privacy bound for a user removed from the directory, whose name
lingers at most that long. A failure is never remembered. The cache is per
process, so each BFF replica, an evicted subject or an expired entry answers with
no name until a lookup succeeds; a shared cache, or the revision storing the
approver's display name at approval time, is the follow-up, as is a typed
not-found code from lfx-v2-auth-service so a removed user clears at once (error
strings are never matched).
A stored author whose name is empty, or whose lookup failed with no name to serve,
renders “name unavailable”; only an absent author record renders the historical
no-name label. Failures warn once per ID and request and never fail a document
read. There is no username fallback.

Detail, revision, and Make current responses expose `revisionId`, `changedAt` and
name-only `changedBy` as `current`; neither stored user IDs nor the internal
revision manifest cross the API. A successful Make current returns attribution
from the committed CAS itself; a no-op keeps the original selection time and
actor. No record means `current` is null and no selection attribution is invented.
The document-view list shows “Current since” only on the current row, separately
from revision authorship. No client body can choose either identity. The UI labels
the selected current revision even when it is not newest, and shows a
nonsequential base and comment count only when stored data supplies them.
In-flight Make current writes are not cancelled by page destruction; late
acknowledgements cannot update another project or view.

The pre-revision artifact compatibility write carries `revision-managed`
metadata. Failed new saves therefore cannot manufacture a pre-revision v1 from
their leftover artifact.

## Last scalar intake

A separate private snapshot remembers the registered scalar fields of the latest accepted
Generate. Active living agents keep the shared per-project key
`document-last-intake/{project}/{agentKey}.json`: another writer of the same project
can restore those inputs, including existing records, with no migration or extra subject
check beyond the project-writer grant. LinkedIn instead uses
`document-last-intake/{project}/linkedin-post/{sha256(effectiveSub)}.json`: only that writer's
record is read, the subject is hashed (never raw in the key), and a missing subject cannot
read a snapshot. Older per-project LinkedIn records are ignored, never read, shown or
migrated. LinkedIn's explicit `lastIntakeFields` allowlist contains source kind, selected
pasted text or URL, and share link; see [LinkedIn](./mktg-linkedin-post.md).
Both schemes use the existing `marketing-os-artifacts` purpose and server-resolved project partition.
Per-writer last intake is kept 30 days; expired siblings are deleted on every LinkedIn read or write of the project, using listing timestamps without reading their bodies. All of a writer's snapshots are deleted when the writer deletes their LinkedIn profile. Cleanup is best-effort with count-only warnings. The existing `startedAt` expiry on read remains for every supported agent, including shared per-project records.
The BFF starts this best-effort write only after sending the Generate acknowledgement;
a stalled or rejected snapshot never delays that acknowledgement. Explicitly submitted
blank fields are retained; absent fields are not invented as last-run answers.
Dependency attachment answer keys are excluded and dependencies must be resolved afresh,
not replayed from this snapshot. If LinkedIn's projected record exceeds
`MKTG_LAST_INTAKE_MAX_BYTES`, the service writes the current metadata without
`content_text` (never truncated text), replacing older inputs rather than restoring run N-1.
The source page asks the writer to paste that omitted text again; uploads are never retained.

This mutable key is deliberately last-PUT-wins, without CAS, LIST or chronological
conflict resolution. It holds run ID and start time, scalar answers, and document/logo
counts only; the body does not retain an author identifier because there is no audit consumer.
Existing living-agent snapshots with the former author field remain readable, but that field is ignored
and never projected in the response; this does not permit reading old per-project LinkedIn records. It never stores uploaded bytes,
extracted source text, source filenames, Guild sessions or capability tokens.
`GET /api/mktg-agents/intakes/:agentKey/last?project=<uid>` is writer-gated and
`private, no-store`; its explicit DTO exposes answers and counts only. Confirmed
absence returns `{ intake: null }`; failed or malformed reads return an error,
not absence. A failed post-start snapshot write warns without rejecting the
already accepted Generate, avoiding a retry that could create a second session.
There is no historical backfill, new source-file store or attachment-reuse claim.

## Answers validation

The shared `mktgAnswerProblem` guard rejects blank text and the existing non-answer tokens for
kit, LinkedIn and AEO/GEO answer transports. One stable question id per agent accepts literal
`none`, listed in `MKTG_NONE_ALLOWED_QUESTION_IDS`: LinkedIn's `avoid` and AEO/GEO's `exclude`
(since aeo-geo 2.1.2 the question about what to leave out of the audit always has that id, and
no other question does). Each client applies the exemption to that question, not the whole
route; the AEO/GEO run page passes it under the stepper's key, `aeo-exclude`. Validators
retain their origin/id/uniqueness and length limits; invalid answers return a plain 400 before
sending or resuming a session.
The HTTP guard `isAeoGeoSubmittedAnswers` is separate from the agent-protocol shape guard
`isAeoGeoAnswers`: empty frames/text remain valid for byte-exact rendering and internal retry handling.
Member 360's questions branch carries a companion schema patch and retains its exact-key coverage.
Complete-turn coverage for kit, LinkedIn and AEO/GEO answers is enforced by the tracked claim below: the run record
stores the asked questions, and the claim requires exactly one answer per asked question, with no extras.

## Durable started runs

Starts use the same private purpose, at
`document-runs/{project}/{sha256(sessionId)}.json`. The body binds the resolved
project, registered agent, document, private Guild session and opaque `creatorSubject`.
Owner tokens are never written; legacy missing subjects mean unattributed writes.
Mutable metadata holds attempt id, a bounded accepted-attempt ledger, original Started date,
retry/answers budget origin, answered questions id, prior revision, persist retry count,
`failure-text`, optional `failure-reason` (an allow-listed server-classified code, never agent prose),
`revision-id` and state. Result transitions now use the ETag captured with the record GET and a
conditional replacement of both body and metadata. The transition predicate is rechecked against current metadata before the ETag write, so a closure observed during a result read cannot be overwritten by its stale snapshot. State/budget changes also change the JSON bytes,
so a metadata-only S3 update cannot leave a stale claim token valid. A losing result poll re-reads the
winner instead of replacing its completion or reopening answered questions. Existing-session ACK renewals also conditionally replace the observed body/ETag, advancing attempt/budget bytes so a held older result cannot overwrite the renewed attempt or ledger after its last metadata check. Initial session admission retains its separate reservation limitation; this does not make the one-active-run guard atomic.
The record's identity stays bound; the optional `pendingQuestions` body field captures the private run's
current `{ questionsId, questions: MktgRunQuestion[], askedAt }` turn, including each question's
`suggestedAnswer` and `basis`, and is cleared when leaving questions. Absent-field legacy records retain
the existing schema and acquire the field on their next observed question turn. Question-body writes
retain the existing transition predicate and use the same conditional record replacement as result transitions.
Any typed one-off turn supplied by its domain adapter shares this private capture, including turns
with an empty basis; only living-kit writer progress exposes the payload. That writer check is strict: when it cannot
be completed (project or access-check outage), the row is returned without the block and the read is marked
`progressUnavailable`, logged as `mktg_run_questions_access`, so clients keep the questions they already hold rather
than reading "no questions"; only a verified non-writer gets a complete answer without the block. One-offs retain their dedicated creator path.
The 384-byte ASCII ACK ledger never evicts an accepted id: a full ledger
rejects a new turn and requires a new session rather than allowing an old ACK to reopen it.
Public progress is an explicit projection: opaque run id, project/agent/document,
Started, state, optional filtered public activity, optional `failureReason` on failed runs only,
and plain-text failure text (agent reply or server-authored deadline / storage-exhaustion reason);
no session capability, starter identity or private completion context is exposed.
Activity is read from the domain result's existing sanitized feed, not retained raw events or reasoning,
and is projected only when the effective reader is the stored original creator. Other project writers
see the same progress card without activity. Member 360 also applies its stored-envelope contact/email
redactor to activity labels/details before returning them, including to the creator.

`POST /api/mktg-agents/runs/:runId/answers` accepts `{ project, questionsId, answers: MktgRunAnswer[] }`.
A canonical project writer may answer another writer's **living kit-document** run: the BFF resolves the
private session from the project-scoped record and validates the answers through the registered intake.
Before sending to Guild it checks the canonical active slot, then conditionally claims the exact `questions` state and matching questions id. On that same claim snapshot, answers must cover every stored question key exactly once with no extras; a bad set returns a field validation error without writing or consuming the turn. The claim is committed by
writing `state: 'writing'`, `answeredQuestionsId`, private effective-subject `answeredBy` and ISO `answeredAt`.
Only one observed ETag wins. A lost/stale claim is 409 `MKTG_RUN_ANSWERED`, with response-only
`{ runId, questionsId, answeredBy, answeredAt }`: `answeredBy` is a resolved display name or null, never
the stored subject, and `answeredAt` is ISO or null for unknown legacy attribution. The message is
“Already answered by <name>”, or “Already answered” when no name is available. Public progress immediately
reads `writing`; an old questions result cannot reopen the answered block. A send failure does not roll
back the claim because delivery may be uncertain; it must not invite a second answers message. The one-off
creator result (`ownedOneOffResult`, LinkedIn and AEO/GEO) holds to that too: a `questions` result whose
`questionsId` the record has claimed is answered `pending` (with its activity), so a page that re-reads the
run after a failed answers POST is not handed a turn its next send could only get 409 for; an unclaimed turn
and a later turn with a new id are returned as `questions`. Only a poll that could not read the record (the
transient-storage fallback) returns what Guild reports unchanged.
The four kit creator-token answer endpoints require project and questions id and use this same claim
before their existing domain senders, passing the validated answers into the same stored-key coverage check. LinkedIn's dedicated route requires the recorded one-off creator and performs read-only event/turn/key validation plus rendering before the claim; only delivery follows it, with no second events lookup. AEO/GEO's dedicated route does the same with its own questions check: a turn Guild no longer waits on goes to the claim unsent, so a stale window gets the 409 rather than a 400. A preparation failure leaves the questions unclaimed, while uncertain delivery retains the claim. The public writer route still refuses one-offs.
No client owner token or session id is trusted or returned by the public route; the ACK is
only `{ runId, state: 'writing' }`. Viewers are refused (403), and one-offs always receive the plain
creator-only reason (403) and keep their dedicated answer routes. Public progress includes the stored
question turn only after a current canonical writer grant, never for a viewer or a one-off; creator
identity alone is not a grant. Unknown access omits the payload rather than disclosing it.

The server `start` method's trailing argument is a typed `MktgDocumentRunStartOptions`
object, with DISTINCT optional `oneOff` and `basedOnId` fields. `startForOneOff` passes
`{ oneOff: context }`; the comments redraft service passes `{ basedOnId: revisionId }`
on both initial submission and ACK replay. A revision ID is never parsed as one-off
completion data. The captured one-off body and the existing redraft
`prior-revision-id` semantics stay separate; neither field populates the other.

Dedicated one-offs opt in with `tracksDocumentRun` on their registered intake.
LinkedIn Post, Member 360 and AEO/GEO Generate preflight tracking storage before creating a Guild session,
then call `startForOneOff` before returning an opaque `runId` alongside their existing response.
The destination is the exact session-derived `run-…` document ID, never `living`;
separate one-off sessions cannot supersede each other's progress. Plain writer-entitled
Documents reads dispatch to the existing domain result service and persist the same revision
without any browser cache or owner token. Completion checks the exact receipt's project,
agent and document. The domain writer receives the original opaque creator attribution,
not the reading visitor's identity.

LinkedIn's immutable private start also retains validated link answers, source word count and
whether profile initialization was allowed at Generate. Reconciliation initializes only the
original creator's profile, never a visitor's; impersonation still disables initialization.
No profile inputs are stored in tracking or projected with progress. Answers ACK renews the same
tracked session. Member 360 maps `needs_input` to questions without failure text: its question text is
never exposed and it has no answers endpoint. A Member 360 pause never expires by the clock;
writing also stays open until Guild reports a session end. Only that session end fails the run,
not the local writing deadline. The automatic poll window still stops checks without marking
failure; a plain refresh/reopen read checks Guild again, so the run remains readable.
Its ready result carries the shared exact persistence receipt as well as the existing `stored`
flag; existing clients remain compatible.

Every Generate or new catalog chat checks stored `writing`/`questions`/`storing` records: living slots use project + type + documentId; one-off slots use creator + type within the project, never another creator's run. A 409 `MKTG_RUN_ACTIVE` returns `activeRunId`, `state`, `agentKey`, `documentId`, `message`, `startedBy` (resolved only on conflict, fallback 'Another writer', response-only); stale discard ids get the same conflict.
Only `discard: <current activeRunId>` settles any comment send and closes that run as `discarded`; a non-blocking best-effort interrupt mirrors `guild session interrupt <id>`: POST `/sessions/{id}/interrupt` with `{}` (`@guildai/cli src/commands/session/interrupt.ts`). Each successful discard writes an INFO `mktg_run_discard` audit with the project/run/document/agent IDs, opaque actor and creator subjects, a self-discard flag and closure time; names, emails and session capabilities are excluded. The known actor is persisted as private `closed-by` metadata with `closed-at`, never copied into the public display-name field; a discard made while impersonating persists `closed-at` only. A refused/replayed metadata transition does not emit a new discard audit. No replacement ID is known at this pre-create step. Discarded runs are excluded from listing progress and skipped before body/Guild reads during reconciliation.
A start that creates a Guild session (a Generate, a new catalog chat, a one-off, a comments redraft) reserves its slot first, so two simultaneous starts give one session and one 409. `MktgDocumentRunService.withActiveSlot` wraps the whole start: `MktgRunSlotService.claim` writes the slot's one reservation (`document-run-slots/<project>/<agentKey>/<slot hash>.json`, private bucket, outside the started-run prefix) with a conditional write, created only when absent (`ifNoneMatch`) or written over the exact version read (`ifMatch`) when that one holds nothing any more (released, expired, unreadable). Only with the slot held are its stored runs checked and a `discard` applied; the start callback then creates the session and publishes the run record, and the reservation is released once that record holds the slot. A release is fenced by the start's random claim and the version read, so a late one never frees a newer start's reservation. How a start ends decides the reservation: a failure before anything is sent, or a refusal Guild confirmed (`redraftWasNotAccepted`; `GuildService.createSession` records per request whether the call was sent or answered with a session id), releases it at once; a send with no certain outcome (a timeout, a 2xx with no session id, a 5xx) or a session whose record could not be written keeps it until it expires, because Guild may hold a run nobody can follow. No reservation outlives `MKTG_RUN_SLOT_TTL_MS` (two minutes from its claim).

A start that finds the slot reserved is refused at once and discards nothing. A published active run answers first, with the 409 above. Otherwise the 409 `MKTG_RUN_ACTIVE` is about the reservation: it carries `agentKey`, `startedBy`, `startedByViewer` and `startedAt` (who is starting and since when; none of the three when the holder could not be read) and deliberately no `activeRunId`, `state` or `documentId`, because a start with no run record yet is not a run a page can open or discard. Its message is "<Whose> <label> run is starting. Try again in a moment." The browser's conflict reader requires a run id, so the pages show their ordinary could-not-start line for it, and the next attempt gets the named dialog once the record is published.

The full-list check itself still uses bounded read batches and the terminal cache: individual read failures (including transient errors) warn and fail open, and a start that outlives its reservation can be overtaken, so `retireOlderRuns` remains the same-document safety net, not a type-wide net for different one-off document ids. An explicitly selected active run is read and reconciled independently of the 128-entry navigation window, so Open it can reach an older uncached active record. A row already reconciled in the current snapshot avoids a duplicate Guild call; selected closed markers retain the lightweight metadata-only result path. After a selected run's result reconciliation, a newly observed discarded/superseded state wins over the old active snapshot, including when a pending result did not need a metadata write.
Refusal uses stored state without reconciling deadlines; Discard is the escape for an unreconciled dead run. Discard commits before createSession: if creation fails, the old run stays closed and the person starts again (no orphan session).
Retry of a failed run uses the same slot pre-check before returning to writing (no discard on Retry); another active run yields 409. Explicit null creators remain in the unknown-creator slot, never the retrying writer's slot. Catalog chat follow-ups check the stored session before sending: discarded/superseded sessions return `MKTG_RUN_CLOSED` (409), and a different active run in the slot returns `MKTG_RUN_ACTIVE`. Only the verified continuing session is exempt from its own slot check. The same pre-send check protects Brand Kit, Framework, Boilerplates, FAQ, LinkedIn and AEO/GEO answers, with required project authorization; omitting project cannot skip it. The shared check recognizes creator-scoped tracked one-offs as well as living documents. The companion #4592 exact-turn answer claim remains the stronger conditional-write belt. Turn tracking also rejects retired records and excludes retired metadata from its write predicate, so a late follow-up cannot reopen them. Retry and a catalog chat follow-up create no Guild session and take no reservation: each still re-occupies a slot with the check followed by its conditional record write, so one racing a new start can leave two active runs for `retireOlderRuns` to settle. A comments-redraft send holds the same living-slot reservation as a Generate (see "Reserved comment sends and release"), so it never starts over an active Generate or redraft, or beside one that is still starting.

A result poll stores the document it reads, so a closed run's poll is refused before anything is read. The living-document result endpoints (`/brand-kit/result`, `/foundation-message/result`, `/boilerplates/result`, `/icp/result`, `/faq/result`) call `MktgDocumentRunService.assertResultOpen` after the owner proof: a session whose run record is discarded or superseded gets 409 `MKTG_RUN_CLOSED`, so a stale tab cannot store a late revision of a closed run (the one-offs refuse the same poll inside `ownedOneOffResult`). The record is read in the partition the poll would store into, the caller's writable project, resolved as the write path resolves it; with no such partition nothing is stored and nothing is refused, and a session with no record reads as before. The check is paid on every poll that carries a project scope, `pending` ones included: one project lookup with its writer check (`getProjectById`, not cached) and, for a writer, one run-record read. The write path's own project resolution stays lazy (only once a ready envelope exists), so before this check a `pending` poll made no project lookup. A project lookup that fails lets that one poll through unchecked (the write path resolves the project the same way and stores nothing without it), and so does a record read that fails for a moment, as in `ownedOneOffResult`; any other read error fails the poll. The check and the write are not one conditional write: a run closed between them can still store. The browser takes the answer as final and not as a failure (`isMktgRunClosedError`). `MktgAgentRunService` leaves the stored attempt as it is, because a discarded or replaced run did not fail and marking it would write this window's copy over a newer run's attempt that another window stored under the same key, and it ends its persistence retry. The run page follows the run's record, whose reader shows the closed-run line and the link to the current run; the document page ends on the record's closed-run line; a comments redraft ends as failed with "This redraft was closed. The comments are reopened; send again explicitly."

`POST /api/mktg-agents/documents/:agentKey/:documentId/runs/:runId/dismiss` with `{ project }` takes a failed run off Started runs for everyone. Any canonical project writer may dismiss any writer's failed run (as with Retry); the route is blocked while impersonating, and a discard made while impersonating ("Discard and start over") records `closed-at` with no `closed-by`, so the recorded closer is never the impersonated user, for a dismiss or a discard. Only a `failed` record can be dismissed, and the first answer wins: a dismiss that finds the run already closed or retried by a recorded writer, on its read or after losing the write, returns 409 `MKTG_RUN_NOT_FAILED` with response-only `{ runId, change, changedBy, changedByViewer, changedAt }`. `change` is `closed` for a `discarded` run whose private `closed-by` is another writer (with `closed-at`), and `retried` for a run in `writing`, `questions`, `storing` or `completed` whose latest Retry is on record. Retry writes the retrying writer's opaque subject and the time as private `retried-by`/`retried-at` metadata, carried through every later state write except `failed` (a retry made while impersonating records the time only, so it names nobody); a `failed` write drops both, so only a retry made after the run's latest failure is on record and a run that failed again and was then completed by a late result names nobody; `retried-at` does not move when an answers continuation renews `retry-at`, and a new turn that rewrites the record's metadata drops both. `changedBy` is the directory display name, resolved only on the conflict and never stored or logged: an email, the subject or markup is returned as `null`, and the viewer's own retry is `changedByViewer: true` with no lookup. `changedAt` is `null` when the record has no usable time. An open run with no retry on record keeps the unnamed 409 with only `{ runId }`. A closed run with nobody else to name (the caller's own dismiss, `superseded`, a `discarded` run with no recorded closer, a `completed` run with no retry on record) answers 204 again with no write and no audit. Dismiss settles any comment send as failed ("This run was dismissed."), then reuses the `discarded` state with the same private `closed-by`/`closed-at` metadata, so no new state exists and every listing already omits it; no document, revision or Guild session is touched. A successful dismiss writes an INFO `mktg_run_dismiss_audit` (instead of `mktg_run_discard`) with the same opaque-subject payload. The 204 has no body. A direct `?run=` link to a dismissed run then shows the ordinary closed marker, "This run was discarded by … at …". The Documents page offers Dismiss on failed Started runs rows only, removes the row locally before re-reading the list, and hides the control while impersonating. It validates the 409 body against the run it dismissed (`readMktgRunNotFailedConflict`) before naming anyone, then shows one line in the Started runs section, "<name> already closed the <label> run started at <started> (closed at <time>)." or "<name> already retried the <label> run started at <started> (retried at <time>).", with "You" for the viewer and "Someone on your team" when there is no display name. The line names the run as its Dismiss button does, by the document's label and the started time, and leaves the bracket out when the record has no time. A closed run's row leaves as a dismissed one does; a retried run's row stays and the list is read again. A 409 that does not validate keeps the unnamed line under the row.

A validated Generate 409 opens a scoped confirmation: living intakes name the starter; dedicated LinkedIn, Member 360 and AEO/GEO intakes say "Your … run is in progress". "Open it" navigates to the returned document/run; "Discard and start over" resends the exact submitted body with only `discard: activeRunId` added. Catalog bodies and conflict handoffs are same-visit memory only, never persisted as future discard permission or uploaded bytes. If that body cannot be replayed safely after reload, the intake asks for review/reattachment and another explicit Create. Context or identity changes invalidate the old dialog's actions. The shared guard re-sends the retained start without `discard` on open, visible timer checks and focus: a fresh 409 updates the same dialog's ownership/time and choices; an accepted start closes it, announces “The earlier run has finished — yours started.” and follows the normal start flow. Choices stay disabled while checking; focus never overlaps or cancels an in-flight start POST, and an uncertain non-409 ACK stops automatic retries rather than risking a second start.

Document and run-page detail reads forward the optional validated `run` selector to read that record's closed marker without a Guild lookup, on navigation and timer reads. Only selected details project `discarded`/`superseded`, with `closedAt` from closure metadata when recorded. A selected `completed` run with a valid matching stored receipt instead projects `producedRevisionId`, taken from the tracker's `revision-id` metadata, so a public follower can identify the exact produced revision rather than infer it from the document's current selection. Completion markers contain no identity enrichment, activity, questions or failure prose; ordinary listings still omit them. No destination is projected before completion or without a matching stored receipt. Both surfaces use one closure-message component. A closed Member 360 run never gets its period title, so the document page titles it with the type label (“Member 360”) instead of leaving the title placeholder, which is announced as “Loading…”, over the closure message. `closedBy` is a cheaply resolved display name or null, never the private subject/email; legacy unknown actors remain null. The raw scoped closure-marker helper remains attribution-free; only selected HTTP progress enriches its display-name field. `replacedBy` is supplied only when the already-read progress contains a newer run of the same type and document, without extra listing/Guild work or a guessed replacement. The document link opens that exact replacement when supplied; otherwise it says “View started runs” and opens the project's Documents/Started runs list. Closed views have no polling, feed, stepper or retry; the run page does not infer completion from a discarded row. Listings continue to omit closed records. A selected closed marker also cancels the document receiver's matching prepared/recovery stream and prevents late questions or result events from navigating away from that closed view. Both the shared living reader and the direct one-off receiver process closure metadata before attempting a revision-body read, so a body 503 cannot restore the previous active snapshot.

The revision write and the later tracker-completed transition are separate, non-atomic writes (an observed hand-test interval was approximately 0.56 seconds). `producedRevisionId` is available only after the tracker records completion; it does not close that interval or add a cross-object reservation. Receipt-aware admission/atomicity hardening remains a follow-up.

States are `writing`, `questions`, `storing`, `failed`, `completed`, `superseded` and
`discarded`. Answerable questions pause the writing deadline until accepted answers renew
the same attempt, preserving Started. Only a successful Guild lookup can spend
the writing deadline. A ready receipt equal to the prior attempt's revision is
not fresh completion evidence: it follows the pending path and can exhaust the
writing deadline. Ready without a recorded revision enters storing first,
with its own three-retry persistence budget, never the writing deadline. A
matching late receipt can finish a failed attempt on a creator poll or explicit
detail refresh. Effective start/run-id order retires older same-document runs.
Retirement is best-effort, off the durable ACK path; LIST failures cannot force a new Generate.
Reconciliation keeps the visiting writer's authorization but uses immutable per-generation
creator attribution (legacy unknown), never the visitor. It also uses the shared Guild outcome
resolver with an internal catalog-resolved result endpoint; the visiting Documents Request is
not mutated. A settled runtime failure becomes failed before the writing deadline, projecting
only the classifier's fixed safe reason as failureText, never provider payloads. Controller calls
without that optional endpoint keep their existing registered-route behaviour. Retry checks the exact stored session;
it creates no generation and does not change the document's current pointer.

The prefix LIST still enumerates keys. Run-discovery HEAD/GET/Guild work uses
the newest-mtime **128-record discovery window**, with concurrency four per operation for both
navigation reconciliation and Generate's supersede scan. Both paths HEAD first
and skip completed/superseded/discarded bodies; Generate GETs unfinished/failed candidates
only. A per-process **256-entry LRU terminal key/mtime cache** skips repeated terminal reads;
it is disposable, invalidated on writes/mtime changes and never an authority.
Fresh write timestamps are not memoized within S3's current write second. Failed,
completed, superseded and discarded runs are not automatically queried against Guild.
Failures keep a UTF-8/base64 snapshot capped at 768 source bytes, within object
metadata's size budget; one scoped detail-navigation refresh can return the full
reply. Errors are isolated per record. Terminal-record pruning/TTL is a follow-up;
there is no second active-run index or bucketed listing in this item.

Coverage is a private BFF count plus retained unfinished IDs, never a full list of
outside-window keys. The count includes unchecked history whose state is unknown
(and may already be closed); retained IDs require HEAD evidence or a matching
terminal cache and are capped at discovery + cache limits (384). Matching closed
cache entries contribute neither IDs nor count. Timer skips within the discovery
window HEAD first to exclude closed records, without GET/Guild work. The Documents transport treats
this as opaque partial coverage: retain known rows, never echo coverage IDs to
the client or interpret an unchecked count as active work or a current revision.

`readProgress` consumes this private coverage before HTTP serialization. It reuses
known cached public rows or materializes at most 384 retained IDs through bounded
tracking-store reads (concurrency 4), without Guild calls. Only validated public
rows leave the BFF, never coverage IDs/counts or private sessions. A real lookup
failure adds `progressUnavailable` so clients can warn/retry even with no row;
intentional window coverage alone never manufactures active work or endless retries.
Window-skipped unfinished writing/storing snapshots are last-known, not fresh
liveness: poll reads mark them unavailable, so the client keeps checking on its
capped jittered backoff (floored at its base interval) behind one connection-state line. Closed-history coverage is not flagged.
Explicit detail navigation may pass `refreshRun` to refresh ONE scoped failed run;
timer reads reject that selector. A stale/foreign selector or transient tracking
error retains the stored document/known rows with an availability warning, never
a run-id-based document 404. Detail is loaded after refresh so late persistence
is visible. Retry POSTs recheck the stored session, never submit Generate or move
the approved-current pointer. Overview polls cancel on project/effective-subject
changes and destruction. Same-scope reloads and polls retain last loaded documents
on transient errors; 401/403 clears inaccessible data. Consecutive unavailable
reads never stop: they retry on the capped jittered backoff (cap
`MKTG_POLL_MAX_BACKOFF_MS`, floored at the base interval) behind the one
connection-state line, with no manual refresh; a healthy read resets the backoff
and clears the line. The overview polls whatever its rows' states, questions-only
rows included. Unavailable tracking retains missing same-scope
run rows and suppresses absence claims, without hiding a known stored-current badge.

Document navigation keeps `?generation=` (single-use in-memory prepared intake)
separate from `?run=` (durable selected run). Only a fresh prepared proof can
submit Generate; restored intake needs explicit action. Metadata/body failures
share that one capped backoff and connection-state line and are retried
automatically, without hiding an acknowledged current-pointer write. Structured views come from the document/intake registry;
malformed structured assets are unsupported, never Markdown fallback. ICP is unchanged.

Persistence receipts carry the exact `document_location` with `agent_key`,
`document_id`, `revision_id`; it is not a lookup of whichever revision is current.
UI models normalize this to their camel-case location. JSON content, sidecars,
CAS publication, current selection and attribution stay on the shared writer.
`getRawEventPayloads` reads offset pages of 500 raw events, sized from the API's `pagination.total_count` under the absolute cap `MKTG_RAW_EVENTS_MAX_PAGES` (20 pages, 10,000 events); when the total is absent it stops on a short page or `has_more=false`. It de-duplicates event IDs and sorts chronologically, then replaces user/trigger content with `mktg_session_turn_started`. Only a read that reaches the cap with more events left appends `mktg_session_events_truncated`. Concurrent polls of one session share one in-flight read (single-flight, per process). These content-free markers prevent an old
completion or finalize replay from ending a queued/truncated turn. Reasoning
MIME is filtered before any text, questions, envelope or reply extraction.

Retained opaque attempt ids reject sequential ACK replay but do not order distinct concurrent same-session
ACKs. Shipping intake submissions use fresh sessions and serialize their UI
handoff; arbitrary concurrent chat callers can still reorder start ACKs. A
monotonic admission token for that uncommon API path is a follow-up, not an
ordering guarantee supplied by this metadata refresh predicate.

## Field comments

Field comments use the existing private `marketing-os-artifacts` purpose at
`document-comments/{project}/{agentKey}/{documentId}.json`. Including the agent
prevents the living-document ID from colliding across asset types. Both reads
and writes use the existing Documents project's writer authorization and
server-resolved partition; this is not a broader reader entitlement.

`GET …/documents/:agentKey/:documentId/comments?project=<uid>&revision=<id>`
lists one revision's comments, including comments whose redraft result names
that revision. `POST` to the same path takes `project`, `revisionId`,
`anchor: { kind, key }`, `text` and an opaque `clientRequestId`. It verifies
revision membership and the source JSON's own field paths. The Brand Kit uses
a stable JSON field key internally and captures its verbatim stored string as
the agent's passage; caller-supplied passages, authors and timestamps are
rejected. Framework and Boilerplates use their contract's field paths. FAQ uses
only answer paths `faq[g][1][q][1]`, resolved against the stored grouped tuples;
a null answer is a valid target, but missing indexes, group names, questions and
source labels are not. FAQ allows at most 30 comments per send, matching its agent
form. The server renders them as `revision: { mode: 'redraft', prior_version,
previous, comments: [{ field, comment }] }` in `faq_intake_form`, alongside the
stored approved framework. The agent publishes a supplied answer with source
label Notes; the host never edits the answer or its source itself.

A redraft's intake ends with the stored version's own run, for the Framework,
the FAQ, the Boilerplates and the Brand Kit alike. `MktgDocumentRedraftInputService`
hands each renderer `previous_run: { report, quality }` from the stored sidecar,
and the renderer writes it as the `PREVIOUS RUN` block (`renderMktgPreviousRun` in
`mktg-previous-run.utils.ts`), the last block of the intake: the agent refuses a
revision intake with any text after its last block. The block holds only what the
agent's carry reads (`mktgCarriedKeysOf`, a mirror of `carriedKeysOf` in
marketing-os-agents `agents/<agent>/src/inherited.ts`): the report's sources read
and failed, its findings, the rows it had itself inherited and, of the read
ledger, the LFX standard metrics row. Every text is cut to one line and the
block's body stays within 60,000 characters, the agent's limit. The agent copies
those rows into the new envelope as `report.inherited`, each marked with the
version whose run produced it, apart from the report's own lists, which stay what
the redraft read itself. The four envelope validators check that key when it is
present (`mktgReportInheritedErrors`, the agents' `inheritedSchema`), and it is
stored with the rest of the report in the sidecar. The Sources and gaps tab lists
those rows after the run's own, each with the version that produced it (see
[Marketing kit](../frontend/marketing-kit.md#inherited-rows-on-the-sources-and-gaps-tab)).

Adds retry bounded ETag comparisons with `putConditionalObject`. Retrying the
same request preserves the original comment ID/time; reusing it for different
content or an effective author conflicts. Concurrent adds preserve both entries.
Missing objects mean known-empty; unreadable, wrong-scope, oversized, missing-ETag
or malformed records fail closed and are never overwritten. The whole-object
store is bounded to 500 comments and 2 MB without deleting history; exceeding
a write bound requires operator follow-up rather than silently losing comments.

Only the effective opaque subject is stored for authorship; an impersonated
target without a subject remains unattributed. Display names are resolved on
reads through `MktgDocumentAuthorService`, which also owns revision attribution.
The comments service shares that helper instance with its revision reader, so
both use one per-request name memo and the process-wide last-known-name map
described under revision attribution (500 subjects, one hour since the last
success, success-only writes), with bounded fan-out. A failed lookup — thrown, or
answered `success: false` — serves the author's last known name within that
window, logging `served_stale: true`, and otherwise resolves to `{ name: null }`
without failing the comments read; thrown errors retain structured `err`
metadata, and an unsuccessful directory response warns without inventing an
error. Explicit public projection excludes subjects, request IDs
and the private send ledger. Bodies
and attribution are not logged. Direct asset editing and revision overwrite are
never allowed; redrafts append ordinary Drafts through the existing writer.

## Reserved comment sends and release

The lifecycle support alone registers no route; its additive producer exposes
writer-gated `POST /documents/:agentKey/:documentId/revise` with ID-only
`project`, `revisionId`, ordered `commentIds`, and `clientRequestId`.
`POST /documents/:agentKey/:documentId/revise/:requestId/release` is gated on
both the writer grant and the original send creator; its body carries only project. No caller previous JSON or routing is
accepted. The existing private comment ledger holds opaque `requestedBy`,
creation time, base/selected IDs, state, and an optional run hash; never a raw
session ID or owner token. Only a fresh committed reservation can call Guild.
The start ACK includes `priorVersion` from the immutable sidecar/context used to
start the Run, including on same-request replay; display revision metadata is
not its version authority. Unknown requests and existing requests owned by someone
else both release as `{ state: 'unknown' }` without creating or rewriting a ledger;
the distinction is logged only at DEBUG. Writer and effective-subject checks still
run, and only the creator may change an existing reservation.

First answer wins, and the server decides it before any reservation is written. A
new send is admitted in this order, each a read-only check:

1. A request ID already in the ledger is a replay: it skips the two checks below
   and re-observes its own run (its own active run would otherwise refuse its ACK).
   A replay never creates a session.
2. Another live send (`reserved` within the Run timeout, bound, or `started`) that
   holds any of the same comments returns 409 `MKTG_REDRAFT_COMMENTS_BUSY` with
   response-only `sentBy` (the sender's directory display name, or null when there
   is none or the sender is the caller), `sentByViewer`, `sentAt` (that send's
   reservation time) and `runId` (its opaque run hash, null until that send is
   `started`: a bound hash has no run record to open yet). The name
   is resolved only on this conflict and is never stored or logged; an email or the
   subject itself is never returned as a name. The reservation repeats this check
   inside its conditional write, so a send that loses the race there gets the same
   answer. The creator-only release keeps its unnamed `MKTG_REDRAFT_COMMENTS_BUSY`.
3. `withActiveSlot` for the document's living slot, without `discard`: the slot is
   reserved, and any other active run on the document (a Generate, or a redraft of
   other comments) returns the shared 409 `MKTG_RUN_ACTIVE` with `startedBy`,
   `startedAt` and `activeRunId`. A send has no discard choice. The reservation is
   held through the ledger reservation, the Guild session and the run record, and
   is released as for Generate (see "Durable started runs"), so a send whose comments differ
   from a send still starting (reserved, no run record yet) is refused too: with the
   reservation's 409, which names who and when and no run.

All three precede the ledger reservation, so either 409 proves nothing was sent: no
ledger row, no session. One answer is not a 409: when the slot is reserved by a start
with no run published yet, and that start is not known to be another writer's (the
caller's own, or a holder that could not be read), it may be this same request sent
twice (a reload while the first POST is still in flight), so the send answers
503 `MKTG_REDRAFT_START_UNCERTAIN` and the browser keeps its recovery ID. The retry
then replays its own run, or gets the named 409 of the other send.

Known window (a tracked follow-up): unknown releases write no tombstone. After a transport
failure, an original revise request still in flight can reserve after its unknown
release returns and the browser clears recovery intent. A creator-owned failed
tombstone would close that window; this round does not add one or auto-resubmit.

States are `reserved`, `started`, `uncertain`, `failed`, and `completed`.
Conclusive non-acceptance before a session exists marks the reservation failed
and reopens its threads in one CAS. Same-ID replay reports that recorded failure;
only an explicit new send uses a new ID. Unknown transport or a partial start
records uncertain and leaves threads sent. A successful but unusable Guild ACK,
HTTP 408, and HTTP 429 are also unknown acceptance, never proof of rejection.
An already-confirmed `started` row remains started on replay failure (including
concurrent confirmation); a 503 does not make that live run releasable.
Once a session may exist, fresh and replayed starts convert context/tracking/bind validation, conflict and authorization
failures to `503 MKTG_REDRAFT_START_UNCERTAIN`, never a definitive primary 4xx.
A failed uncertainty write is logged and still returns 503 to preserve recovery.
The creator can explicitly release
uncertainty to failed/open, retaining the old hash without rebinding it. Any expired
reserved send can also be released by its creator.
Uncertain/failed and unbound reserved sends older than the existing Run timeout
are not busy. Late bind/release/result work cannot touch a newer reservation.
No recovery path automatically resubmits to Guild.

The bounded immutable per-send descriptor is
`document-redrafts/{sha256(sessionId)}.json` in the same private artifact purpose.
It contains scope, base/version and frozen ID/anchor/text/time snapshots only;
no identity, capability, lifecycle index, LIST or worker. The descriptor precedes
public run tracking; raw session recovery comes only from the existing private
`document-runs` record after creator/scope/nonce checks.

Existing Run deadlines/retries remain authoritative. Conclusive refusal/failure,
invalid redraft echo, supersession, and an expired recorded run settle their own
send to failed/open. Bound questions (including an existing pause) and exhausted
persistence budgets also fail/reopen; a failed send stays failed on a late ready.
Ready settlement requires a scoped new revision receipt and
the exact guarded, ordered prior-version/comment echoes with resolutions.
History reads join each result's immutable descriptor and sidecar, so later sends
never overwrite an earlier result's resolutions. Names still resolve at read time.

Producer refusal guards keep redraft-bound sessions out of ICP result persistence,
generic chat and typed free-text answer turns. Ordinary sessions are unchanged.
Descriptor reads fail closed. One ready domain result pass performs up to three
private descriptor GETs for Markdown or two for JSON. Documents reconciliation
adds one settlement lookup (four/three total). A public result endpoint also
rechecks through the trusted Run reader, so it can perform seven/five respectively.
This bounded read cost is explicit; no second cache or lifecycle authority is added.
