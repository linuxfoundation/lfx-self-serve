# Questions for Lewis (event service), PR #6565

Phase 0 read the service README and OpenAPI on `main` (Frontend integration guide, API reference). Not verifiable without a signed-in dev token, so asking:

1. **Dev deployment version.** Are #85 (`/settings`), #88 and #89 (paid tickets with `registration: "cvent"` and per-ticket `registration_url`) running on `lfx-api.dev.v2.cluster.linuxfound.info`? An unauthenticated `GET /events/lfmZSsBde09Nb7LMue/settings` answers 401 (route exists), nothing more is visible without a token.
2. **Test event config.** Is `lfmZSsBde09Nb7LMue` in `EVENT_REGISTRATION_CONFIG` with `enabled: true` and a `cvent_event_id`, so `native_registration` and `registration_lookup` are both true on dev?
3. **Paid ticket on the test event.** Does the test event have a paid ticket whose Cvent page `registration_url` (or the event `fallback_url`) is set, so the hand-off can be clicked through?
4. **`next_action` on `422 registration_rejected`.** Which values can it carry besides `submit_again` and `use_fallback`? The page treats `retry_later` and `submit_again` as "back to the form" and everything else as terminal.
