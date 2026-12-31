// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  MARKETING_OS_BOT_CHARACTERS,
  MARKETING_OS_CMO_BOT_ID,
  MARKETING_OS_CMO_BOT_NAME,
  MARKETING_OS_CMO_BOT_PITCH,
  MARKETING_OS_CMO_BOT_ROLE,
} from '../constants/marketing-os.constants';
import type {
  MarketingOsBot,
  MarketingOsBotCharacter,
  MarketingOsBotIdentity,
  MarketingOsConversation,
  MarketingOsConversationGroup,
  MarketingOsReplyItem,
  MarketingOsReplyRecord,
  MarketingOsToolCall,
  MarketingOsTranscriptEntry,
  MarketingOsTurn,
} from '../interfaces/marketing-os.interface';
import { marketingOsToolLabel } from './marketing-os-chat.utils';

/** Told by its stable ID only, so a Bot that merely has the same name never gets another Bot's face. */
export function marketingOsBotCharacter(id: string | null | undefined): MarketingOsBotCharacter {
  return (id && Object.hasOwn(MARKETING_OS_BOT_CHARACTERS, id) && MARKETING_OS_BOT_CHARACTERS[id]) || 'other';
}

/** What the page calls a Bot. The CMO Agent has one name and role everywhere, whatever an older service sends. */
export function marketingOsBotIdentity(bot: MarketingOsBot): MarketingOsBotIdentity {
  const character = marketingOsBotCharacter(bot.id);
  if (bot.id === MARKETING_OS_CMO_BOT_ID) {
    return { id: bot.id, character, name: MARKETING_OS_CMO_BOT_NAME, role: MARKETING_OS_CMO_BOT_ROLE, pitch: MARKETING_OS_CMO_BOT_PITCH };
  }
  return { id: bot.id, character, name: bot.name, role: '', pitch: bot.description };
}

/** The transcript as turns: what the person asked, and everything the Bot did and said until they asked again. */
export function marketingOsTurns(entries: readonly MarketingOsTranscriptEntry[]): MarketingOsTurn[] {
  const turns: MarketingOsTurn[] = [];
  for (const entry of entries) {
    if (entry.kind === 'message' && entry.role === 'user') {
      turns.push({ id: entry.id, question: entry.text, items: [], steps: [] });
      continue;
    }
    let turn = turns.at(-1);
    if (!turn) {
      turn = { id: entry.id, question: null, items: [], steps: [] };
      turns.push(turn);
    }
    if (entry.kind === 'tool') turn.steps.push(entry.call);
    else turn.items.push(entry);
  }
  return turns;
}

/** Only a step whose result says it worked. One that failed, was refused or never answered is not counted as done. */
export function isMarketingOsStepDone(call: MarketingOsToolCall): boolean {
  if (call.status !== 'done') return false;
  const answer = plainResult(call.result);
  return !['Refused.', 'The vendor reported an error:', 'That tool could not be called'].some((start) => answer.startsWith(start));
}

/** What the reply says, for the clipboard. */
export function marketingOsReplyText(items: readonly MarketingOsReplyItem[]): string {
  return items
    .map((item) => (item.kind === 'message' ? item.text : `${item.card.title}\n\n${item.card.body}`))
    .join('\n\n')
    .trim();
}

/**
 * What a reply did, made and read, taken from its recorded steps and cards and never from its wording. Each thing is
 * listed once, however often the Bot went back to it.
 */
export function marketingOsReplyRecord(turn: MarketingOsTurn): MarketingOsReplyRecord {
  const done = turn.steps.filter(isMarketingOsStepDone);
  const outputs = new Map<string, { title: string; kind: string }>();
  const sources = new Map<string, { title: string; kind: string; href: string | null }>();

  for (const call of done) {
    if (/(^|__)(create|update)_document$/.test(call.name)) {
      const path = /^openbot-document:(\S+)\s*$/m.exec(plainResult(call.result))?.[1];
      if (path) outputs.set(path, { title: fileName(path), kind: 'Document' });
    }
    const args = argsOf(call);
    if (/fetch|browser_navigate|read_page|read_url/i.test(call.name)) {
      for (const value of [args['url'], ...(Array.isArray(args['urls']) ? args['urls'] : [])]) {
        const page = webPage(value);
        if (page) sources.set(page.href, page);
      }
    }
    const path = args['path'];
    if (typeof path === 'string' && path && /(^|__)(drive_read|computer_read_file)$/.test(call.name)) {
      sources.set(path, { title: fileName(path), kind: 'File', href: null });
    }
  }
  for (const item of turn.items) if (item.kind === 'card') outputs.set(item.id, { title: item.card.title, kind: 'Card in this chat' });

  return {
    steps: done.map((call) => ({ id: call.id, label: marketingOsToolLabel(call.name), detail: stepDetail(call) })),
    outputs: [...outputs.values()],
    sources: [...sources.values()],
  };
}

/** A conversation's line: its title or first words. */
export function marketingOsConversationTitle(item: MarketingOsConversation): string {
  return item.summary?.trim() || 'New chat';
}

/** Conversations whose line holds the typed words, under the days they were last used by the person's own clock. */
export function marketingOsConversationGroups(
  conversations: readonly MarketingOsConversation[],
  query: string,
  now: Date = new Date()
): MarketingOsConversationGroup[] {
  const needle = query.trim().toLowerCase();
  const startOf = (back: number): number => new Date(now.getFullYear(), now.getMonth(), now.getDate() - back).getTime();
  const groups: MarketingOsConversationGroup[] = [
    { key: 'today', label: 'Today', items: [] },
    { key: 'yesterday', label: 'Yesterday', items: [] },
    { key: 'earlier', label: 'Earlier', items: [] },
  ];
  const time = (item: MarketingOsConversation): number => Date.parse(item.lastMessageAt ?? '') || 0;
  const found = conversations.filter((item) => marketingOsConversationTitle(item).toLowerCase().includes(needle)).sort((a, b) => time(b) - time(a));
  for (const item of found) {
    const at = time(item);
    let index = 2;
    if (at >= startOf(0)) index = 0;
    else if (at >= startOf(1)) index = 1;
    groups[index].items.push(item);
  }
  return groups.filter((group) => group.items.length > 0);
}

/** "Good Morning, Sam". Without a known hour, "Good day". */
export function marketingOsGreeting(hour: number | null, name: string): string {
  const first = name.trim().split(/\s+/)[0];
  return `${partOfDay(hour)}${first ? `, ${first}` : ''}`;
}

/**
 * The prompt to suggest next, always one of a few fixed ones. It is chosen by words in the last turn and never quotes
 * them, so nothing a page or a tool said can end up in the person's message box.
 */
export function marketingOsNextPrompt(turns: readonly MarketingOsTurn[]): string {
  const turn = turns.at(-1);
  if (!turn?.question) return 'Help me plan a campaign to attract new members.';
  const request = turn.question.slice(-1500);
  const topic = `${request} ${marketingOsReplyText(turn.items).slice(-1500)}`;
  const audience = /\b(prospects?|members?|membership|prospective)\b/i;
  if (/\b(deck|slides?|presentation|powerpoint|pptx?)\b/i.test(topic)) {
    if (/speaker notes/i.test(request)) return 'Draft a follow-up email for this audience.';
    if (/\b(outline|slides?)\b/i.test(request)) return 'Write speaker notes for each slide.';
    if (audience.test(topic)) return 'Outline a five-slide introduction for prospective members.';
    return 'Outline the slides and the main point of each one.';
  }
  if (audience.test(topic)) {
    if (/\b(email|introduction|intro)\b/i.test(request)) return 'Turn this into a short deck for prospective members.';
    return 'Draft an introductory email for prospective members.';
  }
  if (/\b(events?|registrations?|webinars?|conference)\b/i.test(topic)) return 'Draft an invitation that explains why people should attend.';
  if (/\b(campaign|plan|launch)\b/i.test(topic)) return 'Suggest three ways to measure success.';
  return request.trim() === 'What should I do next?' ? 'Turn this into a short checklist.' : 'What should I do next?';
}

function partOfDay(hour: number | null): string {
  if (hour === null) return 'Good day';
  if (hour < 12) return 'Good Morning';
  return hour < 18 ? 'Good Afternoon' : 'Good Evening';
}

/** A tool returns a string, which the transcript may carry encoded as JSON. */
function plainResult(result: string | null): string {
  const text = (result ?? '').trim();
  if (!text.startsWith('"')) return text;
  try {
    const parsed: unknown = JSON.parse(text);
    return typeof parsed === 'string' ? parsed : text;
  } catch {
    return text;
  }
}

function argsOf(call: MarketingOsToolCall): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(call.args);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** What the step was about, in the words it was called with. */
function stepDetail(call: MarketingOsToolCall): string {
  const args = argsOf(call);
  const value = ['query', 'q', 'title', 'url', 'path', 'name', 'topic'].map((key) => args[key]).find((item) => typeof item === 'string' && item.trim());
  if (typeof value !== 'string') return '';
  return webPage(value)?.title ?? value.trim();
}

function webPage(value: unknown): { title: string; kind: string; href: string } | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return null;
    return { title: `${url.hostname.replace(/^www\./, '')}${url.pathname === '/' ? '' : url.pathname}`, kind: 'Web page', href: url.href };
  } catch {
    return null;
  }
}

function fileName(path: string): string {
  return path.split('/').pop() || path;
}
