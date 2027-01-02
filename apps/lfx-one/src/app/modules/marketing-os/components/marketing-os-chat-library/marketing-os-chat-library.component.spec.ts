// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Clipboard } from '@angular/cdk/clipboard';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MARKETING_OS_EMPTY_TRANSCRIPT, MARKETING_OS_MAX_MESSAGE_LENGTH } from '@lfx-one/shared/constants';
import { MarketingOsToolCall, MarketingOsTurn } from '@lfx-one/shared/interfaces';
import { marketingOsTurns, reduceMarketingOsEvent } from '@lfx-one/shared/utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MarketingOsChatLibraryComponent } from './marketing-os-chat-library.component';

describe('MarketingOsChatLibraryComponent', () => {
  let fixture: ComponentFixture<MarketingOsChatLibraryComponent>;
  const copy = vi.fn();
  const reuse = vi.fn();
  const card: MarketingOsTurn = {
    id: 'turn',
    question: null,
    items: [{ kind: 'card', id: 'brief', card: { title: 'Brief', body: '**Welcome**' } }],
    steps: [],
  };
  const find = (key: string) => (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(`[data-testid="marketing-os-library-${key}"]`);
  const click = async (key: string) => {
    const el = find(key)!;
    (el.querySelector('button') ?? el).click();
    await fixture.whenStable();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [MarketingOsChatLibraryComponent], providers: [{ provide: Clipboard, useValue: { copy } }] });
    fixture = TestBed.createComponent(MarketingOsChatLibraryComponent);
    fixture.componentRef.setInput('turns', [card]);
    fixture.componentRef.setInput('canReuse', true);
    fixture.componentRef.setInput('busy', false);
    fixture.componentInstance.reuse.subscribe(reuse);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it('keeps the figure excerpt and expanded answer out of replay and interaction names', async () => {
    const answer = 'Summit has 42 registrations';
    const data = {
      kind: 'headline',
      title: 'Summit',
      source: 'Sample registrations',
      asOf: '2026-11-15',
      period: { start: '2026-11-15', end: '2026-11-15' },
      coverage: 'complete',
      unit: { one: 'registration', many: 'registrations' },
      value: 42,
      goal: 100,
      previous: null,
    };
    const event = { type: 'CUSTOM', name: 'lfx.chat-data', messageId: 'summit' } as const;
    const state = reduceMarketingOsEvent(MARKETING_OS_EMPTY_TRANSCRIPT, { ...event, value: { status: 'ready', answer, data } });
    fixture.componentRef.setInput('turns', marketingOsTurns(state.entries));
    await fixture.whenStable();
    const item = find('item')!;
    expect(item.textContent).toContain(answer);
    const row = item.closest('[data-dd-privacy="hidden"]');
    expect(row?.getAttribute('data-dd-action-name')).toBe('Marketing OS Library figure');
    await click('item');
    const preview = find('preview')!;
    expect(preview.textContent).toContain(answer);
    expect(preview.closest('[data-dd-privacy="hidden"]')).toBe(row);
    expect(find('copy')?.closest('[data-dd-action-name]')).toBe(row);

    const revoked = reduceMarketingOsEvent(state, { ...event, value: { status: 'revoked' } });
    fixture.componentRef.setInput('turns', marketingOsTurns(revoked.entries));
    await fixture.whenStable();
    expect(find('item')).toBeNull();
    expect(find('preview')).toBeNull();

    const reconnected = reduceMarketingOsEvent(revoked, {
      type: 'MESSAGES_SNAPSHOT',
      messages: [{ id: event.messageId, role: 'assistant', content: answer }],
    });
    fixture.componentRef.setInput('turns', marketingOsTurns(reconnected.entries));
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).not.toContain(answer);
    expect(find('item')).toBeNull();
    expect(find('copy')).toBeNull();
  });

  it('previews a card without any steps, copies its content and inserts only when the composer is ready', async () => {
    fixture.componentRef.setInput('canReuse', false);
    await fixture.whenStable();
    expect(find('item')?.textContent).toContain('Welcome');
    expect(find('item')?.textContent).not.toContain('**');
    await click('item');
    expect(find('preview')?.querySelector('strong')?.textContent).toEqual('Welcome');
    expect(find('documents')).toBeNull();
    await click('reuse');
    expect(reuse).not.toHaveBeenCalled();
    copy.mockReturnValueOnce(false);
    await click('copy');
    expect(copy).toHaveBeenCalledWith('Brief\n\n**Welcome**');
    expect(find('preview')?.textContent).toContain('Could not copy');
    fixture.componentRef.setInput('canReuse', true);
    await fixture.whenStable();
    await click('reuse');
    expect(reuse).toHaveBeenCalledExactlyOnceWith('Brief\n\n**Welcome**');
  });

  it('excludes the active turn, streaming text and user messages, then clears the old conversation', async () => {
    fixture.componentRef.setInput('busy', true);
    fixture.componentRef.setInput('turns', [
      card,
      {
        id: 'next',
        items: [
          { kind: 'message', id: 'a', role: 'assistant', streaming: true, text: 'unfinished' },
          { kind: 'message', id: 'u', role: 'user', streaming: false, text: 'request' },
        ],
        steps: [],
      },
      { id: 'last', items: [{ kind: 'message', id: 'b', role: 'assistant', streaming: false, text: 'pending' }], steps: [] },
    ]);
    await fixture.whenStable();
    expect(find('replies')?.textContent).not.toMatch(/unfinished|request|pending/);
    expect(find('item')?.textContent).toContain('Brief');
    fixture.componentRef.setInput('busy', false);
    await fixture.whenStable();
    expect(find('item')?.textContent).toContain('pending');
    fixture.componentRef.setInput('turns', []);
    await fixture.whenStable();
    expect(find('replies')).toBeNull();
  });

  it('deduplicates document updates across turns and never offers to download a receipt', async () => {
    const created: MarketingOsToolCall = { id: '1', name: 'create_document', status: 'done', args: '{}', result: 'openbot-document:reports/summary.txt' };
    fixture.componentRef.setInput('turns', [
      { id: 'a', items: [], steps: [created] },
      {
        id: 'b',
        items: [],
        steps: [
          { ...created, id: '2', name: 'update_document' },
          { ...created, id: '3', status: 'stopped', result: 'openbot-document:ignore' },
          { ...created, id: '4', result: 'Refused.\nopenbot-document:ignore' },
        ],
      },
    ]);
    await fixture.whenStable();
    expect(find('documents')?.querySelectorAll('li')).toHaveLength(1);
    expect(find('documents')?.textContent).toContain('summary.txt');
    expect(find('download')).toBeNull();
  });

  it('offers long replies as plain text without inserting an oversized draft or loading inline images', async () => {
    const text = '![external](https://example.org/image) ' + 'x'.repeat(MARKETING_OS_MAX_MESSAGE_LENGTH);
    fixture.componentRef.setInput('turns', [
      { id: 'a', question: 'Make a plan', items: [{ kind: 'message', id: 'a', role: 'assistant', text, streaming: false }], steps: [] },
    ]);
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:reply');
    const download = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    await fixture.whenStable();
    await click('item');
    expect(find('preview')?.querySelector('img')).toBeNull();
    await click('reuse');
    expect(reuse).not.toHaveBeenCalled();
    await click('download');
    expect((download.mock.instances[0] as HTMLAnchorElement).download).toBe('agent-reply-1.txt');
    expect(create.mock.calls[0][0]).toMatchObject({ type: 'text/plain;charset=utf-8', size: text.length });
    expect(revoke).not.toHaveBeenCalled();
    fixture.destroy();
    expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:reply');
  });
});
