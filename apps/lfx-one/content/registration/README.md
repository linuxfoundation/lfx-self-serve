# Event registration template

`registration-template.json` is the one LF-wide file behind native event registration (epic #6524). It is not per event and not share-kit content.

It maps an LFX question key (`dietary`, `coc`, ...) to how a Cvent question is handled: the LFX profile field that pre-fills it, whether it is required, how an answer is reused (`profile`, `event-only` or `never`), and whether it is `sensitive`. `unmapped` is the rule for any Cvent question an event does not map. The schema is `registrationTemplateSchema` in `packages/shared/src/server/registration-template-schema.utils.ts`; unknown keys and keys that differ only by case are rejected, and `registration-setup.service.spec.ts` fails the PR if this file is invalid.

Which events are native, and how their Cvent questions map to these keys, is not in this repo. It lives in two LaunchDarkly flags: `event-registration` (Boolean, on/off) and `event-registration-config` (JSON, server-side SDKs only), keyed by event slug: `enabled`, `testersOnly`, `cventEventId`, `registrationTypes` and a `questions` map from Cvent question id to a template key. `RegistrationSetupService.getSetup` merges the flags, Cvent reads and this template.

`testersOnly` is informational: the gate is LaunchDarkly targeting, which serves everyone else the flag's default (an empty object), so keep that default empty. No secrets belong in the template or the flags.
