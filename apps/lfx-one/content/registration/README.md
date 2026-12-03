# Event registration template

`registration-template.json` is the one LF-wide file behind native event registration (epic #6524, #6532). It is data: no UI, no Cvent writes. It is not per event and not share-kit content.

Cvent exposes no required flag, order or show-if for a question, and no link between a question and a registration type, so this file decides all of that, keyed by LFX question key (`dietary`, `refund-policy`, ...). Each key sets:

- `visibility` (`show` or `hide`): a hidden question is never returned by registration setup (cancellation reason and VAT, the leftover "test" question, speaker phone).
- `source`: `profile` (LFX profile), `remembered` (saved from the last LF registration, profile Events section #6592), `derived` (worked out by LFX: attendance, interests, LF-wide email preferences) or `ask` (event specific).
- `required` (default false; the refund-policy and terms/code-of-conduct acknowledgements are required), `order`, `group` (`about-you`, `private`, `event`, `agreements`) and the LFX `label`.
- `sensitive`: dietary, accessibility and emergency contact are shared with an event only when ticked for that event.
- `match`: how the key finds its Cvent question: `codes` first (exact, case-insensitive), then `textExact`, then `textContains`, compared on normalized text (lower case, punctuation and merge tags reduced to single spaces). Text is the fallback until the events team adds codes to emergency contact, LF training consent and the academic upload.
- `legalTextRef` (agreements only): a placeholder for the text LF legal supplies. Cvent returns merge tags such as `{[E-CUSTOM TAG:4.3 BASIC REFUND POLICY]}` and never the legal text; do not write legal text here.
- `showForTypes` (optional, non-empty): registration type names or codes the question applies to, matched like public types. Setup returns it on the question and does not filter; the UI must hide the question for other types (the Individual attestation is shown only for Individual).
- `handoff`: the question cannot be completed natively (the Academic ID upload). A Cvent `FileUpload` question is always a handoff question.

`unmapped` is the default for a Cvent question no key matches. `registrationTypes` lists public type names or codes (offered as tickets), internal ones (never offered), and the public types that hand off to Cvent when the event asks a handoff question. A public entry matches a type's name or code, ignoring case and any parenthetical, when it equals the entry or starts with the entry and a space ("Day Pass Thursday" matches "Day Pass"). An internal entry matches as whole words anywhere in the full name or code, parentheticals included ("Attendee (Speaker)" and "Corporate (LF Staff)" are internal). A type in neither list is not offered. `internal` wins over `public`.

Validation is strict (`registrationTemplateSchema` in `packages/shared/src/server/registration-template-schema.utils.ts`): unknown keys, unknown enum values, keys that differ only by case or by whitespace, a code or exact text claimed by two keys, and duplicate orders all fail, and `registration-template-schema.utils.spec.ts` fails the PR if this file is invalid.

Which events are native, and per-event exceptions, are not in this repo. They live in two LaunchDarkly flags: `event-registration` (Boolean, on/off) and `event-registration-config` (JSON, server-side SDKs only), keyed by event slug: `enabled`, `testersOnly`, `cventEventId`, `registrationTypes` (types offered even though the template does not list them as public) and a `questions` map from Cvent question id to a template key (tried before template matching). `RegistrationSetupService.getSetup` merges the flags, Cvent reads and this template. `testersOnly` is informational: the gate is LaunchDarkly targeting, which serves everyone else the flag's default (an empty object), so keep that default empty. No secrets belong in the template or the flags.

To see what the template does to real forms, run `node apps/lfx-one/scripts/dev-template-coverage.mjs <cvent-question-matrix.csv> [cvent-regtypes-fees.csv]`: per event it counts questions shown, hidden and unmatched by source, lists every unmatched question and unlisted registration type. The CSVs are never committed.
