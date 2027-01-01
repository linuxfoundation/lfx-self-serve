// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MARKETING_OS_AG_UI_EVENTS } from '../constants/marketing-os.constants';
import type {
  MarketingOsAgUiEvent,
  MarketingOsChatMessage,
  MarketingOsCustomCard,
  MarketingOsToolCall,
  MarketingOsTranscriptEntry,
  MarketingOsTranscriptState,
} from '../interfaces/marketing-os.interface';

import { readSnapshot } from './marketing-os-figure.utils';

/** A figure owns its sentence. A replacement, including a refusal, clears both atomically. */
function figureEntry(id: string, value: unknown): MarketingOsTranscriptEntry {
  const figure = readSnapshot(value);
  return { kind: 'message', id, role: 'assistant', text: figure.status === 'ready' ? (figure.answer ?? '') : '', streaming: false, figure };
}

/** The text of a message, whether its content is a string or a list of parts. */
export function marketingOsMessageText(content: MarketingOsChatMessage['content']): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .filter((part) => part?.type === 'text' && typeof part.text === 'string')
    .map((part) => part.text)
    .join('\n');
}

/** Rebuild the saved conversation in snapshot order, using only the current thread's prior figures. */
export function marketingOsTranscript(messages: MarketingOsChatMessage[], previous: readonly MarketingOsTranscriptEntry[] = []): MarketingOsTranscriptEntry[] {
  const figures = new Map<string, MarketingOsTranscriptEntry>();
  for (const entry of previous) {
    if (entry.kind === 'message' && entry.role === 'assistant' && entry.figure) figures.set(entry.id, entry);
  }
  const results = new Map<string, string>();
  for (const message of messages) {
    if (message.role === 'tool' && message.toolCallId) results.set(message.toolCallId, marketingOsMessageText(message.content));
  }

  const entries: MarketingOsTranscriptEntry[] = [];
  for (const message of messages) {
    if (message.role !== 'user' && message.role !== 'assistant') continue;
    // History can repeat stale text without the figure. Only an explicit figure can supersede a revocation.
    const known = message.role === 'assistant' ? figures.get(message.id) : undefined;
    if (message.role === 'assistant' && Object.hasOwn(message, 'figure')) {
      entries.push(figureEntry(message.id, message.figure));
    } else if (known) {
      entries.push(known);
    } else {
      const text = marketingOsMessageText(message.content);
      if (text) entries.push({ kind: 'message', id: message.id, role: message.role, text, streaming: false });
    }
    for (const call of message.toolCalls ?? []) {
      const result = results.get(call.id);
      entries.push({
        kind: 'tool',
        id: call.id,
        call: {
          id: call.id,
          name: call.function.name,
          args: call.function.arguments,
          result: result ?? null,
          status: result === undefined ? 'stopped' : 'done',
        },
      });
    }
  }
  return entries;
}

/** `search_the_web` and `searchTheWeb` as "Search the web". */
export function marketingOsToolLabel(name: string): string {
  const words = name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_.-]+/g, ' ')
    .trim()
    .toLowerCase();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : 'Step';
}

/** A card for a `CUSTOM` event that carries a title and text. Other custom events are progress notes and draw nothing. */
export function marketingOsCustomCard(event: MarketingOsAgUiEvent): MarketingOsCustomCard | null {
  if (!event.value || typeof event.value !== 'object') return null;
  const { title, body, text } = event.value as Record<string, unknown>;
  const words = typeof body === 'string' ? body : text;
  if (typeof title !== 'string' || !title.trim() || typeof words !== 'string') return null;
  return { title: title.trim(), body: words };
}

/** The transcript after one event. Returns the same object when the event changes nothing. */
export function reduceMarketingOsEvent(state: MarketingOsTranscriptState, event: MarketingOsAgUiEvent): MarketingOsTranscriptState {
  const events = MARKETING_OS_AG_UI_EVENTS;
  switch (event.type) {
    case events.messagesSnapshot:
      return { ...state, entries: marketingOsTranscript(event.messages ?? [], state.entries), settled: !state.running };
    case events.runStarted:
      return { ...state, runId: event.runId ?? null, running: true, settled: false, cancelled: false, notice: null, error: null };
    case events.textStart:
      return event.messageId ? startMessage(state, event.messageId, event.role === 'user' ? 'user' : 'assistant') : state;
    case events.textContent:
      return event.messageId ? appendText(state, event.messageId, event.delta ?? '') : state;
    case events.textEnd:
      return updateEntry(state, 'message', event.messageId, (entry) => (entry.kind === 'message' ? { ...entry, streaming: false } : entry));
    case events.toolStart:
      return event.toolCallId ? startTool(state, event.toolCallId, event.toolCallName ?? '') : state;
    case events.toolArgs:
      return updateCall(state, event.toolCallId, (call) => ({ ...call, args: call.args + (event.delta ?? '') }));
    case events.toolResult:
      return updateCall(state, event.toolCallId, (call) => ({ ...call, result: event.content ?? '', status: 'done' }));
    case events.custom: {
      if (event.name === 'lfx.chat-data') {
        const id = event.messageId;
        if (typeof id !== 'string' || !id.trim() || state.entries.some((entry) => entry.kind === 'message' && entry.id === id && entry.role === 'user'))
          return state;
        return replaceOrAdd(state, figureEntry(id, event.value));
      }
      const card = marketingOsCustomCard(event);
      if (!card) return state;
      return { ...state, entries: [...state.entries, { kind: 'card', id: `card-${state.entries.length}`, card }] };
    }
    case events.runFinished: {
      const cancelled = event.outcome?.type === 'cancelled';
      return {
        ...(cancelled ? settleIncomplete(state) : settle(state)),
        cancelled,
        notice: cancelled ? 'Reply stopped.' : (event.result?.notice?.message ?? null),
      };
    }
    case events.runError:
      return { ...settleIncomplete(state), error: { code: event.code ?? 'RUN_ERROR', message: event.message || 'The reply couldn’t be finished.' } };
    default:
      return state;
  }
}

/** Splits received text into whole events. Heartbeats and lines that are not JSON are skipped. */
export function parseMarketingOsStream(buffer: string): { events: MarketingOsAgUiEvent[]; remaining: string } {
  // A CR at the very end may be half of a CRLF, so it waits for the next piece.
  const held = buffer.endsWith('\r') ? '\r' : '';
  const blocks = buffer
    .slice(0, buffer.length - held.length)
    .replace(/\r\n?/g, '\n')
    .split('\n\n');
  const remaining = (blocks.pop() ?? '') + held;
  const events: MarketingOsAgUiEvent[] = [];
  for (const block of blocks) {
    const data = block
      .split('\n')
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).replace(/^ /, ''))
      .join('\n');
    if (!data) continue;
    try {
      const event: unknown = JSON.parse(data);
      if (event && typeof event === 'object' && typeof (event as MarketingOsAgUiEvent).type === 'string') events.push(event as MarketingOsAgUiEvent);
    } catch {
      // A line this page cannot read must not end the reply.
    }
  }
  return { events, remaining };
}

function settleIncomplete(state: MarketingOsTranscriptState): MarketingOsTranscriptState {
  const finished = settle(state);
  // Match marketingOsTurns, including conversations started by the bot.
  let id = state.entries[0]?.id;
  for (const entry of state.entries) {
    if (entry.kind === 'message' && entry.role === 'user') id = entry.id;
  }
  if (id && !state.incompleteTurnIds?.includes(id)) finished.incompleteTurnIds = [...(state.incompleteTurnIds ?? []), id];
  return finished;
}

function settle(state: MarketingOsTranscriptState): MarketingOsTranscriptState {
  return {
    ...state,
    running: false,
    settled: true,
    runId: null,
    entries: state.entries.map((entry) => {
      if (entry.kind === 'message' && entry.streaming) return { ...entry, streaming: false };
      if (entry.kind === 'tool' && entry.call.status === 'running') return { ...entry, call: { ...entry.call, status: 'stopped' } };
      return entry;
    }),
  };
}

/** A rejoined reply starts again from its first word, so an entry with this ID is emptied rather than added twice. */
function startMessage(state: MarketingOsTranscriptState, id: string, role: 'user' | 'assistant'): MarketingOsTranscriptState {
  // A text restart may race a snapshot. Only a replacement snapshot may change a figure.
  if (state.entries.some((entry) => entry.kind === 'message' && entry.id === id && entry.figure)) return state;
  const fresh: MarketingOsTranscriptEntry = { kind: 'message', id, role, text: '', streaming: true };
  return replaceOrAdd(state, fresh);
}

function appendText(state: MarketingOsTranscriptState, id: string, delta: string): MarketingOsTranscriptState {
  const known = state.entries.some((entry) => entry.kind === 'message' && entry.id === id);
  return updateEntry(known ? state : startMessage(state, id, 'assistant'), 'message', id, (entry) =>
    entry.kind === 'message' && !entry.figure ? { ...entry, text: entry.text + delta } : entry
  );
}

function startTool(state: MarketingOsTranscriptState, id: string, name: string): MarketingOsTranscriptState {
  return replaceOrAdd(state, { kind: 'tool', id, call: { id, name, args: '', result: null, status: 'running' } });
}

function replaceOrAdd(state: MarketingOsTranscriptState, fresh: MarketingOsTranscriptEntry): MarketingOsTranscriptState {
  const index = state.entries.findIndex((entry) => entry.kind === fresh.kind && entry.id === fresh.id);
  if (index === -1) return { ...state, entries: [...state.entries, fresh] };
  return { ...state, entries: state.entries.map((entry, at) => (at === index ? fresh : entry)) };
}

function updateCall(
  state: MarketingOsTranscriptState,
  id: string | undefined,
  change: (call: MarketingOsToolCall) => MarketingOsToolCall
): MarketingOsTranscriptState {
  return updateEntry(state, 'tool', id, (entry) => (entry.kind === 'tool' ? { ...entry, call: change(entry.call) } : entry));
}

function updateEntry(
  state: MarketingOsTranscriptState,
  kind: MarketingOsTranscriptEntry['kind'],
  id: string | undefined,
  change: (entry: MarketingOsTranscriptEntry) => MarketingOsTranscriptEntry
): MarketingOsTranscriptState {
  if (!id || !state.entries.some((entry) => entry.kind === kind && entry.id === id)) return state;
  return { ...state, entries: state.entries.map((entry) => (entry.kind === kind && entry.id === id ? change(entry) : entry)) };
}
