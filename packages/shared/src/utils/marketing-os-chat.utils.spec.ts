// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { MARKETING_OS_EMPTY_TRANSCRIPT } from '../constants/marketing-os.constants';
import type { MarketingOsAgUiEvent, MarketingOsTranscriptState } from '../interfaces/marketing-os.interface';
import { marketingOsToolLabel, parseMarketingOsStream, reduceMarketingOsEvent } from './marketing-os-chat.utils';

const play = (events: MarketingOsAgUiEvent[], from: MarketingOsTranscriptState = MARKETING_OS_EMPTY_TRANSCRIPT) => events.reduce(reduceMarketingOsEvent, from);

describe('reduceMarketingOsEvent', () => {
  it('builds a streamed reply and settles it', () => {
    const during = play([
      { type: 'RUN_STARTED', threadId: 't', runId: 'r' },
      { type: 'TEXT_MESSAGE_START', messageId: 'a', role: 'assistant' },
      { type: 'TEXT_MESSAGE_CONTENT', messageId: 'a', delta: 'Hel' },
      { type: 'TEXT_MESSAGE_CONTENT', messageId: 'a', delta: 'lo' },
    ]);
    expect(during).toMatchObject({ running: true, settled: false, runId: 'r' });
    expect(during.entries).toEqual([{ kind: 'message', id: 'a', role: 'assistant', text: 'Hello', streaming: true }]);

    const after = play(
      [
        { type: 'TEXT_MESSAGE_END', messageId: 'a' },
        { type: 'RUN_FINISHED', outcome: { type: 'success' } },
      ],
      during
    );
    expect(after).toMatchObject({ running: false, settled: true, notice: null, error: null });
    expect(after.entries[0]).toMatchObject({ streaming: false });
  });

  it('starts a rejoined reply again instead of doubling its text', () => {
    const replayed = play([
      { type: 'TEXT_MESSAGE_START', messageId: 'a' },
      { type: 'TEXT_MESSAGE_CONTENT', messageId: 'a', delta: 'Half' },
      { type: 'TEXT_MESSAGE_START', messageId: 'a' },
      { type: 'TEXT_MESSAGE_CONTENT', messageId: 'a', delta: 'Half and the rest' },
    ]);
    expect(replayed.entries).toHaveLength(1);
    expect(replayed.entries[0]).toMatchObject({ text: 'Half and the rest' });
  });

  it('treats a snapshot with no reply in progress as settled, and one inside a run as not', () => {
    expect(play([{ type: 'MESSAGES_SNAPSHOT', messages: [] }]).settled).toBe(true);
    expect(play([{ type: 'RUN_STARTED' }, { type: 'MESSAGES_SNAPSHOT', messages: [] }]).settled).toBe(false);
    expect(play([{ type: 'MESSAGES_SNAPSHOT', messages: [] }, { type: 'RUN_STARTED' }]).settled).toBe(false);
  });

  it('pairs tool calls in a snapshot with their results', () => {
    const state = play([
      {
        type: 'MESSAGES_SNAPSHOT',
        messages: [
          { id: 'u', role: 'user', content: [{ type: 'text', text: 'Hi' }, { type: 'file' }] },
          { id: 'c', role: 'assistant', content: '', toolCalls: [{ id: 'k', function: { name: 'read_page', arguments: '{}' } }] },
          { id: 'k-result', role: 'tool', toolCallId: 'k', content: 'Read' },
        ],
      },
    ]);
    expect(state.entries).toEqual([
      { kind: 'message', id: 'u', role: 'user', text: 'Hi', streaming: false },
      { kind: 'tool', id: 'k', call: { id: 'k', name: 'read_page', args: '{}', result: 'Read', status: 'done' } },
    ]);
  });

  it('tracks a tool call and marks one that never answered as stopped', () => {
    const running = play([
      { type: 'TOOL_CALL_START', toolCallId: 'k', toolCallName: 'search' },
      { type: 'TOOL_CALL_ARGS', toolCallId: 'k', delta: '{"q":' },
      { type: 'TOOL_CALL_ARGS', toolCallId: 'k', delta: '1}' },
      { type: 'TOOL_CALL_END', toolCallId: 'k' },
    ]);
    expect(running.entries[0]).toMatchObject({ call: { args: '{"q":1}', status: 'running' } });
    expect(play([{ type: 'TOOL_CALL_RESULT', toolCallId: 'k', content: 'ok' }], running).entries[0]).toMatchObject({ call: { status: 'done', result: 'ok' } });
    const cancelled = play([{ type: 'RUN_FINISHED', outcome: { type: 'cancelled' } }], running);
    expect(cancelled.entries[0]).toMatchObject({ call: { status: 'stopped' } });
    expect(cancelled.notice).toBe('Reply stopped.');
    expect(cancelled.cancelled).toBe(true);
    const next = play([{ type: 'RUN_STARTED' }, { type: 'RUN_FINISHED', result: { notice: { message: 'Source unavailable.' } } }], cancelled);
    expect(next).toMatchObject({ cancelled: false, settled: true, notice: 'Source unavailable.' });
  });

  it('draws a card only for a custom event that carries one', () => {
    expect(play([{ type: 'CUSTOM', name: 'openbot.working', value: {} }])).toBe(MARKETING_OS_EMPTY_TRANSCRIPT);
    expect(play([{ type: 'CUSTOM', name: 'card', value: { title: 'Plan', body: 'Three steps' } }]).entries).toEqual([
      { kind: 'card', id: 'card-0', card: { title: 'Plan', body: 'Three steps' } },
    ]);
  });

  it('keeps the partial text when the reply fails', () => {
    const state = play([
      { type: 'TEXT_MESSAGE_CONTENT', messageId: 'a', delta: 'Partial' },
      { type: 'RUN_ERROR', code: 'ACCESS_ENDED', message: 'Your access ended.' },
    ]);
    expect(state.entries[0]).toMatchObject({ text: 'Partial', streaming: false });
    expect(state.incompleteTurnIds).toEqual(['a']);
    expect(state.error).toEqual({ code: 'ACCESS_ENDED', message: 'Your access ended.' });
  });

  it('ignores events it does not know', () => {
    expect(play([{ type: 'STATE_DELTA' }])).toBe(MARKETING_OS_EMPTY_TRANSCRIPT);
  });
});

describe('parseMarketingOsStream', () => {
  it.each([
    ['whole events', 'data: {"type":"A"}\n\ndata: {"type":"B"}\n\n', ['A', 'B'], ''],
    ['an unfinished event', 'data: {"type":"A"}\n\ndata: {"ty', ['A'], 'data: {"ty'],
    ['heartbeats', ': beat\n\ndata:{"type":"A"}\n\n', ['A'], ''],
    ['CRLF lines', 'data: {"type":"A"}\r\n\r\n', ['A'], ''],
    ['a CRLF cut in half', 'data: {"type":"A"}\r\n\r', [], 'data: {"type":"A"}\n\r'],
    ['a line that is not JSON', 'data: oops\n\ndata: {"type":"A"}\n\n', ['A'], ''],
  ])('reads %s', (_name, text, types, remaining) => {
    const result = parseMarketingOsStream(text);
    expect(result.events.map((event) => event.type)).toEqual(types);
    expect(result.remaining).toBe(remaining);
  });

  it('gives the same events however the bytes are cut', () => {
    const text = 'data: {"type":"A"}\r\n\r\n: beat\r\n\r\ndata: {"type":"B"}\r\n\r\n';
    let buffer = '';
    const types: string[] = [];
    for (const character of text) {
      const result = parseMarketingOsStream(buffer + character);
      types.push(...result.events.map((event) => event.type));
      buffer = result.remaining;
    }
    // The last CR LF pair completes when the next byte or the end of the stream arrives.
    types.push(...parseMarketingOsStream(`${buffer}\n\n`).events.map((event) => event.type));
    expect(types).toEqual(['A', 'B']);
  });
});

it.each([
  ['search_the_web', 'Search the web'],
  ['readBrandBook', 'Read brand book'],
  ['', 'Step'],
])('labels the tool %s', (name, label) => {
  expect(marketingOsToolLabel(name)).toBe(label);
});
