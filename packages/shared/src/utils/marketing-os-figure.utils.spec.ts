// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { MARKETING_OS_EMPTY_TRANSCRIPT } from '../constants/marketing-os.constants';
import type { MarketingOsAgUiEvent, MarketingOsToolCall } from '../interfaces/marketing-os.interface';
import { parseMarketingOsStream, reduceMarketingOsEvent } from './marketing-os-chat.utils';
import { difference, marketingOsEventFigure, readSnapshot, sortRows } from './marketing-os-figure.utils';
import { marketingOsTurns, marketingOsReplyText } from './marketing-os-reply.utils';

const period = { start: '2026-11-02', end: '2026-11-15' };
const previous = { start: '2026-10-19', end: '2026-11-01', values: [1, 2] };
const data = {
  kind: 'trend',
  title: 'Summit',
  period,
  previous,
  values: [0, null],
  source: 'Sample records',
  asOf: '2026-11-16',
  coverage: 'partial',
  unit: { one: 'ticket', many: 'tickets' },
};
const value = { status: 'ready', answer: 'Private figure', data };
const custom = { type: 'CUSTOM', name: 'lfx.chat-data', messageId: 'a', value };
const read = (...events: MarketingOsAgUiEvent[]) =>
  parseMarketingOsStream(events.map((event) => 'data: ' + JSON.stringify(event) + '\n\n').join('')).events.reduce(
    reduceMarketingOsEvent,
    MARKETING_OS_EMPTY_TRANSCRIPT
  );

describe('Marketing OS figures in a reply', () => {
  it('uses the same saved answer as the stream and replaces a repeated id', () => {
    const streamed = read(custom, custom);
    const saved = read({ type: 'MESSAGES_SNAPSHOT', messages: [{ id: 'a', role: 'assistant', content: 'ignore', figure: value }] });
    expect(streamed.entries).toEqual(saved.entries);
    expect(saved.entries).toHaveLength(1);
    expect(saved.entries[0]).toMatchObject({ text: value.answer, figure: value });
  });
  it('keeps the approved snapshot across a text restart', () => {
    const result = read(
      custom,
      { type: 'TEXT_MESSAGE_START', messageId: 'a', role: 'assistant' },
      { type: 'TEXT_MESSAGE_CONTENT', messageId: 'a', delta: 'Extra text' }
    );
    expect(result.entries).toEqual(read(custom).entries);
  });
  it('removes the old sentence, identities, and data even if stray text follows revocation', () => {
    const after = read(
      custom,
      { ...custom, value: { ...value, status: 'revoked' } },
      { type: 'TEXT_MESSAGE_START', messageId: 'a', role: 'assistant' },
      { type: 'TEXT_MESSAGE_CONTENT', messageId: 'a', delta: 'Private figure' }
    );
    expect(after.entries).toEqual([{ kind: 'message', role: 'assistant', id: 'a', text: '', streaming: false, figure: { status: 'revoked' } }]);
    expect(marketingOsReplyText(marketingOsTurns(after.entries)[0].items)).toBe('');
  });
  it('keeps a revoked answer out of history and copy text when the same assistant message omits its figure', () => {
    const after = read(
      custom,
      { ...custom, value: { status: 'revoked' } },
      { type: 'MESSAGES_SNAPSHOT', messages: [{ id: 'a', role: 'assistant' }] },
      { type: 'MESSAGES_SNAPSHOT', messages: [{ id: 'a', role: 'assistant', content: value.answer }] }
    );
    expect(after.entries).toEqual([{ kind: 'message', role: 'assistant', id: 'a', text: '', streaming: false, figure: { status: 'revoked' } }]);
    expect(marketingOsReplyText(marketingOsTurns(after.entries)[0].items)).toBe('');
  });
  it('preserves a ready figure only for its own assistant message and allows explicit replacements', () => {
    const history: MarketingOsAgUiEvent = {
      type: 'MESSAGES_SNAPSHOT',
      messages: [
        { id: 'b', role: 'assistant', content: 'Ordinary reply' },
        { id: 'a', role: 'assistant', content: 'Stale text' },
      ],
    };
    expect(read(custom, history).entries).toEqual([
      { kind: 'message', role: 'assistant', id: 'b', text: 'Ordinary reply', streaming: false },
      ...read(custom).entries,
    ]);
    const replace = (figure: unknown): MarketingOsAgUiEvent => ({
      type: 'MESSAGES_SNAPSHOT',
      messages: [{ id: 'a', role: 'assistant', content: 'Stale text', figure }],
    });
    expect(read(custom, replace(null)).entries[0]).toMatchObject({ text: '', figure: { status: 'invalid' } });
    expect(read(custom, replace({ status: 'revoked' }), replace(value)).entries).toEqual(read(custom).entries);
    expect(read(custom, { type: 'MESSAGES_SNAPSHOT', messages: [] }).entries).toEqual([]);
  });
  it('does not chart user content, markdown, unrelated events, or events without an answer id', () => {
    const result = read(
      { type: 'MESSAGES_SNAPSHOT', messages: [{ id: 'a', role: 'user', content: 'Hello', figure: value }] },
      custom,
      { ...custom, name: 'other' },
      { ...custom, messageId: '' }
    );
    expect(result.entries).toEqual([{ kind: 'message', role: 'user', id: 'a', text: 'Hello', streaming: false }]);
  });
  it.each([
    { period: { ...period, end: '2026-11-14' } },
    { values: Array(13).fill(1) },
    { asOf: '2026-02-30' },
    { previous: { ...previous, values: [0] } },
    { previous: { ...period, values: [1, 2] } },
    { values: [-1, 2] },
    { source: ' ' },
    { title: 'Unsafe\u202e' },
    { html: '<b>42</b>' },
    { kind: 'bars', previous: null },
    { kind: 'headline', value: 1, previous: null, goal: 0 },
  ])('rejects invalid figures without retaining the answer %o', (bad) => {
    expect(readSnapshot({ ...value, data: { ...data, ...bad } })).toEqual({ status: 'invalid' });
  });
  it('requires partial coverage for gaps in either period but allows zero and an absent baseline', () => {
    const complete = { ...data, coverage: 'complete' };
    const snapshot = (payload: unknown) => readSnapshot({ ...value, data: payload }).status;
    expect(snapshot(complete)).toBe('invalid');
    expect(snapshot({ ...complete, kind: 'bars', values: [0, 1], previous: { ...previous, values: [null, 0] } })).toBe('invalid');
    const { values, ...base } = complete;
    const row = { id: 'a', name: 'Email', current: values[0], previous: null };
    const table = { ...base, kind: 'table', rowLabel: 'Channel', previous: null, rows: [row] };
    expect(snapshot(table)).toBe('ready');
    expect(snapshot({ ...table, previous: { start: previous.start, end: previous.end } })).toBe('invalid');
    expect(snapshot({ ...table, rows: [{ ...row, current: null }] })).toBe('invalid');
  });
  it('keeps measured zeroes, sorts ties stably and missing values last', () => {
    const rows = [null, 0, 1, 1].map((current, i) => ({ id: String(i), name: String(i), current, previous: null }));
    expect(sortRows(rows, { by: 'current', order: 'descending' }).map((r) => r.id)).toEqual(['2', '3', '1', '0']);
    expect(sortRows(rows, { by: 'current', order: 'ascending' }).map((r) => r.id)).toEqual(['1', '2', '3', '0']);
    expect(difference(0.3, 0.1)).toEqual({ by: '0.2', sign: 1 });
  });
  it('caps tables at twenty distinct rows and allows an empty period', () => {
    const { values, ...common } = data;
    const table = { ...common, kind: 'table', rowLabel: 'Channel', previous: { start: previous.start, end: previous.end }, rows: values.slice(0, 0) };
    const row = { name: 'Community', id: 'a', current: 1, previous: 0 };
    expect(readSnapshot({ ...value, data: table }).status).toBe('ready');
    for (const rows of [[row, row], Array.from({ length: 21 }, (_, id) => ({ ...row, id: String(id) }))]) {
      expect(readSnapshot({ ...value, data: { ...table, rows } })).toEqual({ status: 'invalid' });
    }
  });
  it('accepts a single measured period without fabricating a comparison or inferring categories from text', () => {
    const { values, ...shared } = data;
    const rows = values.map((current, i) => ({ id: String(i), name: ['Email', 'Search'][i], current, previous: null }));
    const table = { ...shared, kind: 'table', rowLabel: 'Channel', rows, previous: null };
    const snapshot = { ...value, data: table };
    const live = read({ ...custom, value: snapshot });
    const saved = read({ type: 'MESSAGES_SNAPSHOT', messages: [{ id: 'a', role: 'assistant', figure: snapshot }] });
    expect(live.entries).toEqual(saved.entries);
    expect(live.entries[0]).toMatchObject({ figure: snapshot });
    expect(readSnapshot({ ...snapshot, data: { ...table, rows: [{ ...rows[0], previous: 5 }] } })).toEqual({ status: 'invalid' });
    expect(read({ type: 'MESSAGES_SNAPSHOT', messages: [{ id: 'a', role: 'assistant', content: JSON.stringify(table) }] }).entries[0]).not.toHaveProperty(
      'figure'
    );
  });
  it('renders a confirmed event checkpoint from the gateway on initial receipt and after reopening', () => {
    const result = JSON.stringify({ event: 'Forum', lastCount: { on: period.end, confirmed: 0, target: 180 }, goal: 400 });
    const name = 'read_initiative_event';
    const live = read({ type: 'TOOL_CALL_START', toolCallId: 's', toolCallName: name }, { type: 'TOOL_CALL_RESULT', toolCallId: 's', content: result });
    const history = read({
      type: 'MESSAGES_SNAPSHOT',
      messages: [
        { id: 'a', role: 'assistant', toolCalls: [{ id: 's', function: { name, arguments: '{}' } }] },
        { id: 'b', role: 'tool', toolCallId: 's', content: result },
      ],
    });
    for (const transcript of [live, history]) {
      expect(marketingOsEventFigure(marketingOsTurns(transcript.entries)[0].steps)).toMatchObject({
        status: 'ready',
        data: { value: 0, goal: 400, asOf: period.end },
      });
    }
    const step: MarketingOsToolCall = { name, status: 'done', args: '{}', id: 's', result };
    for (const change of [{ result: 'Refused.' }, { result: JSON.stringify({ event: 'Forum', lastCount: null, goal: 400 }) }, { name: 'other' }]) {
      expect(marketingOsEventFigure([{ ...step, ...change }])).toBeNull();
    }
  });

  const first = { on: '2026-11-01', confirmed: 0 };
  const last = { on: '2026-11-15', confirmed: 90 };
  const name = 'read_initiative_event';
  const step = (registrationCheckpoints: unknown): MarketingOsToolCall => ({
    id: 's',
    name,
    args: '{}',
    status: 'done',
    result: JSON.stringify({ event: 'Forum', goal: 400, lastCount: { ...last, target: 110 }, registrationCheckpoints }),
  });
  it('accepts the latest 12 checkpoints from the gateway and rejects an oversized history', () => {
    const readings = Array.from({ length: 13 }, (_, i) => ({
      on: new Date(Date.UTC(2026, 10, 15 - 7 * (12 - i))).toISOString().slice(0, 10),
      confirmed: 78 + i,
    }));
    expect(marketingOsEventFigure([step(readings.slice(-12))])).toMatchObject({
      status: 'ready',
      data: { kind: 'checkpoints', values: readings.slice(-12).map((reading) => reading.confirmed) },
    });
    expect(marketingOsEventFigure([step(readings)])).toBeNull();
  });

  it('plots cumulative readings on their exact dates, with a gap and a real zero, through live and saved tool results', () => {
    const content = step([first, last]).result!;
    const live = read({ type: 'TOOL_CALL_START', toolCallId: 's', toolCallName: name }, { type: 'TOOL_CALL_RESULT', toolCallId: 's', content });
    const saved = read({
      type: 'MESSAGES_SNAPSHOT',
      messages: [
        { id: 'a', role: 'assistant', toolCalls: [{ id: 's', function: { name, arguments: '{}' } }] },
        { id: 'b', role: 'tool', toolCallId: 's', content },
      ],
    });
    for (const transcript of [live, saved]) {
      expect(marketingOsEventFigure(marketingOsTurns(transcript.entries)[0].steps)).toMatchObject({
        status: 'ready',
        answer: null,
        data: {
          kind: 'checkpoints',
          values: [0, null, 90],
          previous: null,
          goal: 400,
          coverage: 'partial',
          period: { start: first.on, end: last.on },
          asOf: last.on,
          unit: { many: 'cumulative registrations' },
        },
      });
    }
  });
  it('shows the first confirmed count without inventing a comparison', () => {
    expect(marketingOsEventFigure([step([last])])).toMatchObject({
      status: 'ready',
      data: { kind: 'headline', value: last.confirmed, goal: 400, previous: null, period: { start: last.on, end: last.on } },
    });
  });
  it('preserves decreases and compares irregular dates without inventing a weekly series', () => {
    expect(marketingOsEventFigure([step([{ ...first, confirmed: 102 }, { on: '2026-11-08', confirmed: 99 }, last])])).toMatchObject({
      data: { kind: 'checkpoints', values: [102, 99, 90], coverage: 'complete' },
    });
    const prior = { on: '2026-11-04', confirmed: 50 };
    expect(marketingOsEventFigure([step([first, prior, last])])).toMatchObject({
      data: { kind: 'headline', value: 90, previous: { start: prior.on, end: prior.on, value: 50 } },
    });
  });
  it('rejects a discrepant or invalid history and never falls back to an earlier authorized read', () => {
    const good = step([first, last]);
    for (const bad of [
      [],
      null,
      [{ ...last, confirmed: 89 }],
      [{ ...last, on: first.on }],
      [first, first, last],
      [last, first, last],
      [{ ...first, on: '2026-10-32' }, last],
      [{ ...first, confirmed: 1.5 }, last],
      [first, { ...last, confirmed: 89 }],
      [{ ...first, notes: 'private' }, last],
      Array(13).fill(first),
    ]) {
      expect(marketingOsEventFigure([good, step(bad)])).toBeNull();
    }
    for (const result of ['', 'Access denied', null, '{"status":"revoked"}']) {
      expect(marketingOsEventFigure([good, { ...good, result }])).toBeNull();
    }
    expect(marketingOsEventFigure([{ ...good, name: 'list_marketing_initiatives' }])).toBeNull();
  });
});
