// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT
// The whole payload. Build it on the server from results the person may see. Every value is a snapshot.

/** A calendar date, YYYY-MM-DD. */
export type Day = string;
/** The first and last day, both included. */
export type Period = { start: Day; end: Day };
/** `null` means nobody reported the figure. Zero is a real measurement. */
export type Figure = number | null;

type Shared = {
  title: string;
  /** Where the figures come from, in words a person knows. */
  source: string;
  /** The day the source was read. */
  asOf: Day;
  /** What one and several are called, such as “registration” and “registrations”. */
  unit: { one: string; many: string };
  period: Period;
  /** `partial` while some of the period is still to be counted. */
  coverage: 'complete' | 'partial';
};
/** MOS-107. `goal` is null unless someone set one. */
export type HeadlineData = Shared & { kind: 'headline'; value: Figure; goal: number | null; previous: (Period & { value: Figure }) | null };
/** One figure per seven days from `start`. The period must cover exactly those weeks. */
type Weekly = Period & { values: Figure[] };
/** MOS-108. */
export type TrendData = Shared & { kind: 'trend'; values: Figure[]; previous: Weekly | null };
/** MOS-108. Point-in-time counts seven days apart. The last date is the last observation. */
export type CheckpointData = Shared & { kind: 'checkpoints'; values: Figure[]; previous: null; goal: number };
/** MOS-109. */
export type BarsData = Shared & { kind: 'bars'; values: Figure[]; previous: Weekly };
export type TableRowData = { id: string; name: string; current: Figure; previous: Figure };
/** MOS-110. */
export type TableData = Shared & { kind: 'table'; rowLabel: string; rows: TableRowData[]; previous: Period | null };
export type ChatDataPayload = HeadlineData | TrendData | CheckpointData | BarsData | TableData;

export type ChatDataSnapshot =
  | { status: 'loading' }
  | { status: 'failed' }
  | { status: 'revoked' }
  /** `answer` is a short sentence the host already approved for this person, never tool output. */
  | { status: 'ready'; answer: string | null; data: ChatDataPayload };
/** What the view may draw. Anything that fails a check becomes `invalid` and carries nothing. */
export type ReadSnapshot = ChatDataSnapshot | { status: 'invalid' };

export type SortBy = 'name' | 'current' | 'previous';
export type Sort = { by: SortBy; order: 'ascending' | 'descending' };
