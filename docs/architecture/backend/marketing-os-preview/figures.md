# Figures in CMO Agent replies

Use the [event walkthrough](event-questions.md) for a permitted event. Use the [Angular stories](../../../../apps/lfx-one/.storybook/marketing-os/chat.stories.ts) for examples with known answers. The samples test rendering and interaction. A production answer also needs a gateway that can return the exact measurements for this project, person and question.

## Choose a measurement

A dated confirmed count from `read_initiative_event` and a positive registration goal support a headline and meter. With one valid checkpoint, keep the headline. With multiple readings on the same weekday, show **cumulative registrations**, leaving a gap for each missed reading. When dates are irregular, compare the exact two latest observations. Preserve downward corrections. A reading of 97 against a goal of 100 means three to go even if the previous reading was 102.

Never report that change of −5 as weekly sign-ups. Cancellations and corrections can change a cumulative count. In [HealthMetricsEventsSnapshotWeek](../../../../packages/shared/src/interfaces/health-metrics-events.interface.ts), `registrations` is a level and `registrationsDelta` is its change. The latest level includes data through yesterday, potentially past the ISO Sunday. Exclude that reader from weekly sign-ups. Channel attribution also requires an explicit source. Never fill either series from model prose.

## Deliver and replay structured data

The [snapshot reader](../../../../packages/shared/src/utils/marketing-os-figure.utils.ts) and [transcript reducer](../../../../packages/shared/src/utils/marketing-os-chat.utils.ts) define the client contract. The weekly and channel examples below describe a producer requirement. The event tool currently supplies cumulative observations only.

1. Authorize the read against the current account and project. Send a `CUSTOM` event named `lfx.chat-data` with the assistant `messageId` and a `value` containing `status`, `answer` and `data` for a ready reply. Keep identifiers for access control out of the display payload.
2. Include a short title, source, ISO `asOf`, inclusive `period`, singular and plural unit labels, coverage and the fields for the chosen kind. Use finite, nonnegative values. Zero is measured. Use `null` for a missing observation and mark coverage `partial` if either period has gaps. A series with no comparison has `previous: null`.
3. Recheck access on reconnect and history reads. Save the same authorized value on the assistant message as `figure` in `MESSAGES_SNAPSHOT`. If access is lost, return `{"status":"revoked"}` on that ID, including for an earlier streamed answer. Omitting the property can retain a prior snapshot. Remove restricted text from the response too.
4. Check that an invalid or revoked snapshot clears the answer, plot and Library excerpt. Changing project must clear the transcript. [Service tests](../../../../apps/lfx-one/src/app/shared/services/marketing-os-chat.service.spec.ts) cover the stream, reopen and reset with synthetic transport. [Shared tests](../../../../packages/shared/src/utils/marketing-os-figure.utils.spec.ts) cover replacement, missing observations and validation.

| Shape              | Required source and behavior                                                                                                                                               |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MOS-107 · headline | One value with optional goal and prior observation. Always show its date.                                                                                                  |
| MOS-108 · trend    | Up to 12 complete seven-day intervals measured on a consistent basis. Use the selected week and exact values table to check gaps.                                          |
| MOS-109 · bars     | Same number of weeks in an earlier, non-overlapping period. Show change against the corresponding week only when both values exist.                                        |
| MOS-110 · table    | At most 20 distinct row IDs with names and current and previous values. Omit the comparison period only when all previous cells are null. Keep unknowns last when sorting. |

For example, this synthetic reply compares a measured zero with four. The second week is missing. It has no computable difference.

```json
{
  "type": "CUSTOM",
  "name": "lfx.chat-data",
  "messageId": "sample-answer",
  "value": {
    "status": "ready",
    "answer": "The first week had four fewer registrations.",
    "data": {
      "kind": "bars",
      "title": "Sample summit",
      "source": "Sample weekly sign-ups",
      "unit": { "one": "registration", "many": "registrations" },
      "coverage": "partial",
      "asOf": "2026-11-16",
      "period": { "start": "2026-11-02", "end": "2026-11-15" },
      "values": [0, null],
      "previous": { "start": "2026-10-19", "end": "2026-11-01", "values": [4, 5] }
    }
  }
}
```

## Priorities for the 17 BoardUI references

These IDs are studies. They grant no new release or data permissions.

| Priority                        | Studies                                                                                                                                                            | Decision and prerequisite                                                                                                                                                            |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1 · Reuse current views first   | 119 ranked channels, 124 growth over time, 127 campaign comparison, 132 channel performance, 133 event capacity                                                    | Start with the sortable table, trend or goal meter. Require attributed totals, comparable measures or a real capacity limit. A registration goal does not establish capacity.        |
| 2 · Add only with defined units | 120 stage completion, 121 conversion funnel, 123 sponsorship income, 125 channel mix over time, 126 volume and rate, 131 daily registrations, 135 event milestones | Define cohorts, conversion denominators, currency, timezone, cadence and milestone dates as applicable. Retain an accessible exact-values view. Keep daily values off a weekly axis. |
| 3 · Keep as references          | 122 registration paths, 128 engagement by time, 129 publishing activity, 130 daily publishing goals, 134 campaign quality score                                    | Require a distinct workflow, approved attribution and aggregation rules, a publishing source or a documented scoring method before adding a chart.                                   |
