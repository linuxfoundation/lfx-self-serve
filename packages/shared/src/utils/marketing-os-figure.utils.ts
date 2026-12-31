// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT
import type { ChatDataPayload, Day, Figure, Period, ReadSnapshot, TableRowData, Sort, SortBy } from '../interfaces/marketing-os-figure.interface';
import type { MarketingOsToolCall } from '../interfaces/marketing-os.interface';

const limits = { weeks: 12, rows: 20, title: 120, answer: 280, name: 80, unit: 40, decimals: 6 };

const DAY = 86_400_000;
const refuse = (): never => {
  throw Error('Invalid snapshot');
};
/** Takes exactly these keys, so an unexpected field refuses the whole snapshot. */
function fields(input: unknown, keys: string): Record<string, unknown> {
  if (typeof input !== 'object' || !input || Array.isArray(input)) return refuse();
  const expected = keys.split(' ');
  if (Object.keys(input).length !== expected.length || !expected.every((key) => Object.hasOwn(input, key))) refuse();
  return { ...input };
}
function words(input: unknown, most: number): string {
  if (typeof input !== 'string' || !input.trim() || input.length > most) return refuse();
  // Control characters, and marks that reorder the text around them.
  return /[\p{Cc}\p{Cs}\u200e\u200f\u202a-\u202e\u2066-\u2069]/u.test(input) ? refuse() : input.trim();
}
const time = (day: Day) => Date.parse(day + 'T00:00:00Z');
function day(input: unknown): Day {
  if (typeof input !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(input)) return refuse();
  const at = time(input);
  return !Number.isNaN(at) && new Date(at).toISOString().startsWith(input) ? input : refuse();
}
function span(start: unknown, end: unknown): Period {
  const period = { start: day(start), end: day(end) };
  return period.start <= period.end ? period : refuse();
}
/** Finite, not negative and exact as written. Larger or finer numbers would already have lost digits. */
function amount(input: unknown): number {
  if (typeof input !== 'number' || !(input >= 0 && input <= Number.MAX_SAFE_INTEGER)) return refuse();
  return new RegExp(`^\\d+(\\.\\d{1,${limits.decimals}})?$`).test(String(input)) ? input + 0 : refuse();
}
const figure = (input: unknown): Figure => (input === null ? null : amount(input));
function list(input: unknown, most: number): unknown[] {
  return Array.isArray(input) && input.length <= most ? Array.from(input) : refuse();
}
/** No figures at all is an empty result. Otherwise there is one for each whole week. */
function weeks(input: unknown, period: Period): Figure[] {
  const values = list(input, limits.weeks).map(figure);
  return !values.length || time(period.end) - time(period.start) === (values.length * 7 - 1) * DAY ? values : refuse();
}

function payload(input: unknown): ChatDataPayload {
  const kind = (input as { kind?: unknown } | null)?.kind;
  const own = { headline: 'value goal', trend: 'values', bars: 'values', table: 'rowLabel rows' };
  if (typeof kind !== 'string' || !Object.hasOwn(own, kind)) return refuse();
  const raw = fields(input, 'kind title source asOf unit period coverage previous ' + own[kind as keyof typeof own]);
  const unit = fields(raw['unit'], 'one many'),
    range = fields(raw['period'], 'start end');
  const period = span(range['start'], range['end']);
  const shared = {
    title: words(raw['title'], limits.title),
    source: words(raw['source'], limits.title),
    asOf: day(raw['asOf']),
    period,
    unit: { one: words(unit['one'], limits.unit), many: words(unit['many'], limits.unit) },
    coverage: raw['coverage'] === 'complete' || raw['coverage'] === 'partial' ? raw['coverage'] : refuse(),
  } as const;
  const before = <T extends Period>(earlier: T) => (earlier.end < period.start ? earlier : refuse());
  if (kind === 'headline') {
    const goal = figure(raw['goal']),
      last = raw['previous'] === null ? null : fields(raw['previous'], 'start end value');
    if (goal === 0) refuse();
    return {
      ...shared,
      kind,
      value: figure(raw['value']),
      goal,
      previous: last && before({ ...span(last['start'], last['end']), value: figure(last['value']) }),
    };
  }
  if (kind === 'table') {
    const last = fields(raw['previous'], 'start end'),
      ids = new Set<string>();
    const rows = list(raw['rows'], limits.rows).map((item): TableRowData => {
      const row = fields(item, 'id name current previous'),
        id = words(row['id'], limits.name);
      if (ids.has(id)) refuse();
      ids.add(id);
      return { id, name: words(row['name'], limits.name), current: figure(row['current']), previous: figure(row['previous']) };
    });
    return { ...shared, kind, rowLabel: words(raw['rowLabel'], limits.unit), rows, previous: before(span(last['start'], last['end'])) };
  }
  const values = weeks(raw['values'], period);
  const last = kind === 'trend' && raw['previous'] === null ? null : fields(raw['previous'], 'start end values');
  const earlier = last && span(last['start'], last['end']);
  const previous = earlier && last && before({ ...earlier, values: weeks(last['values'], earlier) });
  if (previous && previous.values.length !== values.length) refuse();
  return kind === 'trend' ? { ...shared, kind, values, previous } : { ...shared, kind: 'bars', values, previous: previous ?? refuse() };
}

/** Copies what the view needs into new objects. Every status but `ready` drops whatever came with it. */
export function readSnapshot(input: unknown): ReadSnapshot {
  try {
    const status = (input as { status?: unknown } | null)?.status;
    if (status === 'loading' || status === 'failed' || status === 'revoked') return { status };
    if (status !== 'ready') return { status: 'invalid' };
    const raw = fields(input, 'status answer data');
    return { status, answer: raw['answer'] === null ? null : words(raw['answer'], limits.answer), data: payload(raw['data']) };
  } catch {
    return { status: 'invalid' };
  }
}

/** Only the service's selected event briefing carries confirmed cumulative registrations.
 * The target at the checkpoint can differ from the event goal. Never infer a missing count. */
export function marketingOsEventFigure(steps: readonly MarketingOsToolCall[]): ReadSnapshot | null {
  const step = [...steps].reverse().find((call) => call.name === 'read_initiative_event');
  if (step?.status !== 'done' || !step.result) return null;
  try {
    const result = JSON.parse(step.result);
    const reading = result?.lastCount;
    if (!reading || !Number.isSafeInteger(reading.confirmed) || !Number.isSafeInteger(result.goal)) return null;
    const snapshot = readSnapshot({
      status: 'ready',
      answer: null,
      data: {
        kind: 'headline',
        title: result.event,
        source: 'Event registration checkpoint',
        asOf: reading.on,
        period: { start: reading.on, end: reading.on },
        coverage: 'complete',
        unit: { one: 'registration', many: 'registrations' },
        value: reading.confirmed,
        goal: result.goal,
        previous: null,
      },
    });
    return snapshot.status === 'ready' ? snapshot : null;
  } catch {
    return null;
  }
}

function exact(value: number): string {
  const [whole, part] = String(value).split('.');
  return whole!.replace(/\B(?=(\d{3})+$)/g, ',') + (part ? '.' + part : '');
}
export const orUnknown = (value: Figure) => (value === null ? 'Not reported' : exact(value));
/** Subtracts the written decimals, so 0.3 − 0.1 is 0.2. */
export function difference(a: number, b: number): { by: string; sign: -1 | 0 | 1 } {
  const scaled = (value: number) => {
    const [whole, part = ''] = String(value).split('.');
    return BigInt(whole + part.padEnd(limits.decimals, '0'));
  };
  const gap = scaled(a) - scaled(b),
    digits = String(gap < 0n ? -gap : gap).padStart(limits.decimals + 1, '0');
  const part = digits.slice(-limits.decimals).replace(/0+$/, '');
  const sign = gap < 0n ? -1 : 1;
  return { by: exact(Number(digits.slice(0, -limits.decimals))) + (part ? '.' + part : ''), sign: gap === 0n ? 0 : sign };
}
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const shortDay = (value: Day) => months[Number(value.slice(5, 7)) - 1] + ' ' + Number(value.slice(8));
export const longDay = (value: Day) => shortDay(value) + ', ' + value.slice(0, 4);
export function range({ start, end }: Period): string {
  if (start === end) return longDay(end);
  const first = start.slice(0, 4) === end.slice(0, 4) ? shortDay(start) : longDay(start);
  return first + ' to ' + longDay(end);
}
export const weekStart = (start: Day, index: number): Day => new Date(time(start) + index * 7 * DAY).toISOString().slice(0, 10);

/** Numbers start with the highest and names with A. Pressing again reverses. */
export function nextSort(now: Sort | null, by: SortBy): Sort {
  if (now?.by === by) return { by, order: now.order === 'ascending' ? 'descending' : 'ascending' };
  return { by, order: by === 'name' ? 'ascending' : 'descending' };
}
/** Ties keep the order they arrived in, both ways. Figures nobody reported stay last. */
export function sortRows(rows: readonly TableRowData[], sort: Sort | null): TableRowData[] {
  if (!sort) return [...rows];
  const way = sort.order === 'ascending' ? 1 : -1,
    { by } = sort;
  return [...rows].sort((a, b) => {
    if (by === 'name') return way * a.name.localeCompare(b.name, 'en', { sensitivity: 'base', numeric: true });
    const left = a[by],
      right = b[by];
    if (left === null || right === null) return Number(left === null) - Number(right === null);
    return way * (left - right);
  });
}
