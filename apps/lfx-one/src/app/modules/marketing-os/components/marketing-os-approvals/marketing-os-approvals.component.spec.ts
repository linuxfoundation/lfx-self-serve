// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MarketingOsApproval, MarketingOsApprovalLive, MarketingOsBot, MarketingOsConversation } from '@lfx-one/shared/interfaces';
import { MarketingOsChatService } from '@services/marketing-os-chat.service';
import { MarketingOsService } from '@services/marketing-os.service';
import { of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MarketingOsApprovalsComponent } from './marketing-os-approvals.component';

describe('MarketingOsApprovalsComponent', () => {
  const item = (more: Partial<MarketingOsApproval> = {}) =>
    ({
      id: 'a1',
      title: 'Publish the page',
      status: 'pending',
      digest: 'digest-1',
      details: [{ label: 'Page', value: 'About us' }],
      createdAt: '2026-03-01T10:00:00Z',
      expiresAt: '2026-03-02T10:00:00Z',
      live: false,
      ...more,
    }) as MarketingOsApproval;

  const approvals = signal<MarketingOsApproval[] | null>(null);
  const receipts = signal<MarketingOsApproval[]>([]);
  const marketingOs = {
    session: signal({ features: { approvals: true, brand: false } }),
    getBrandBook: vi.fn(),
    approvals,
    approvalsFailure: signal(null),
    receipts,
    loadApprovals: vi.fn(),
    getApproval: vi.fn(),
    getApprovalLive: vi.fn(),
    decide: vi.fn(),
    failure: (_error: unknown, message: string) => ({ code: 'UNKNOWN', message, status: 0 }),
  };
  const chat = { bots: signal<MarketingOsBot[] | null>(null), conversations: signal<MarketingOsConversation[]>([]), selectBot: vi.fn(), openThread: vi.fn() };
  let fixture: ComponentFixture<MarketingOsApprovalsComponent>;

  // The drawer is attached to the CDK overlay, outside the fixture.
  const find = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const open = async (id = 'a1') => {
    const row = find(`marketing-os-approval-${id}`)!;
    row.focus();
    row.click();
    await fixture.whenStable();
  };
  const button = (id: string) => find(id)?.querySelector('button') as HTMLButtonElement;
  const press = async (id: string) => {
    button(id).click();
    await fixture.whenStable();
  };

  beforeEach(async () => {
    vi.resetAllMocks();
    marketingOs.session.set({ features: { approvals: true, brand: false } });
    approvals.set([item(), item({ id: 'a2', title: 'Another request' })]);
    receipts.set([]);
    chat.bots.set(null);
    chat.conversations.set([]);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        { provide: MarketingOsService, useValue: marketingOs },
        { provide: MarketingOsChatService, useValue: chat },
      ],
    });
    fixture = TestBed.createComponent(MarketingOsApprovalsComponent);
    await fixture.whenStable();
  });

  /** What the service does with an answered request: it is listed no more, and kept as a receipt. */
  const answered = (more: Partial<MarketingOsApproval>) => {
    const saved = item(more);
    approvals.set((approvals() ?? []).filter(({ id }) => id !== saved.id));
    receipts.set([saved]);
    return of(saved);
  };

  const reviewed = async () => {
    find('ui-tab-reviewed')?.click();
    await fixture.whenStable();
  };

  it('refreshes Brand Book reviews with the shell approvals and cancels superseded reads', async () => {
    const first = new Subject<unknown>();
    const second = new Subject<unknown>();
    const third = new Subject<unknown>();
    marketingOs.getBrandBook.mockReturnValueOnce(first).mockReturnValueOnce(second).mockReturnValueOnce(third);
    marketingOs.session.set({ features: { approvals: true, brand: true } });
    await fixture.whenStable();
    expect(first.observed).toBe(true);
    approvals.set([]);
    await fixture.whenStable();
    expect(first.observed).toBe(false);
    second.next({ canManage: true, current: { id: 'live' }, revisions: [{ id: 'new', baseId: 'live', source: { title: 'New book' } }] });
    await fixture.whenStable();
    expect(find('marketing-os-inbox-brand')).toBeTruthy();
    approvals.set([]);
    await fixture.whenStable();
    expect(second.observed).toBe(false);
    third.next({ canManage: true, current: { id: 'new' }, revisions: [] });
    await fixture.whenStable();
    expect(find('marketing-os-inbox-brand')).toBeNull();
    fixture.destroy();
    expect(third.observed).toBe(false);
  });

  it('links editors directly to a pending Brand Book revision and keeps decisions under Reviewed', async () => {
    expect(marketingOs.getBrandBook).not.toHaveBeenCalled();
    fixture.destroy();
    marketingOs.session.set({ features: { approvals: true, brand: true } });
    marketingOs.getBrandBook.mockReturnValue(
      of({
        canManage: true,
        current: { id: 'live' },
        revisions: [
          { id: 'new', baseId: 'live', source: { title: 'New book' } },
          { id: 'old', baseId: 'other', source: { title: 'Stale book' } },
          { id: 'live', approvedAt: '2026-01-01', source: { title: 'Active book' } },
        ],
      })
    );
    fixture = TestBed.createComponent(MarketingOsApprovalsComponent);
    await fixture.whenStable();
    expect(find('marketing-os-inbox-brand')?.querySelector('a')?.getAttribute('href')).toContain('spaces/brand-manager?review=new');
    expect(find('marketing-os-inbox-brand')?.querySelector('a')?.getAttribute('data-dd-action-name')).toBe('Marketing OS review Brand Book draft');
    expect(fixture.nativeElement.textContent).not.toContain('Stale book');
    await reviewed();
    expect(find('marketing-os-inbox-brand-reviewed')?.textContent).toContain('Approved');
    expect(find('marketing-os-inbox-brand-reviewed')?.querySelector('a')?.getAttribute('data-dd-action-name')).toBe('Marketing OS view Brand Book decision');
  });

  it('lists what waits for an answer with its count, and everything each request holds', async () => {
    const long = `${'Long text. '.repeat(30)}\n  Indented`;
    approvals.set([
      item({
        details: [
          { label: 'Page', value: 'About us' },
          { label: 'Text', value: long },
        ],
      }),
      item({ id: 'a2', title: 'Another request' }),
    ]);
    await fixture.whenStable();
    const heading = fixture.nativeElement.querySelector('h1') as HTMLElement;
    expect(heading.textContent).toBe('Inbox');
    expect(find('ui-tab-count-open')?.textContent?.trim()).toContain('2');
    expect(find('marketing-os-approvals-list')?.textContent).toContain('Another request');
    expect(find('marketing-os-approval-a1')?.getAttribute('data-dd-action-name')).toBe('Marketing OS open approval');
    expect(find('marketing-os-approval-a1')?.getAttribute('data-dd-privacy')).toBe('mask');
    expect(find('marketing-os-approval-details')).toBeNull();
    await open();
    expect(find('marketing-os-approval-drawer')?.getAttribute('data-dd-privacy')).toBe('mask');
    expect(find('marketing-os-approval-drawer')?.getAttribute('data-dd-action-name')).toBe('Marketing OS approval details');
    expect(find('marketing-os-approval-status')?.textContent).toContain('Open');
    expect(find('marketing-os-approval-meta')?.textContent).toContain('Your agent');
    expect(find('marketing-os-approval-details')?.textContent).toContain('About us');
    expect(find('marketing-os-approval-details')?.querySelector('[role="region"]')?.textContent).toBe(long);
    expect(find('marketing-os-approval-exact')?.textContent).toContain('view the exact request');
  });

  it('names the agent that asked when its conversation is known, and opens it', async () => {
    chat.bots.set([{ id: 'general-assistant', name: 'Assistant', description: '' }]);
    chat.conversations.set([{ threadId: 't1', summary: 'Plan', lastMessageAt: null, botIds: ['general-assistant'] } as MarketingOsConversation]);
    approvals.set([item({ threadId: 't1' })]);
    await fixture.whenStable();
    await open();
    expect(find('marketing-os-approval-meta')?.textContent).toContain('CMO');
    find('marketing-os-approval-conversation')?.click();
    expect(chat.selectBot).toHaveBeenCalledExactlyOnceWith('general-assistant');
    expect(chat.selectBot).toHaveBeenCalledBefore(chat.openThread);
    expect(chat.openThread).toHaveBeenCalledExactlyOnceWith('t1');
  });

  it('warns when a value is hidden', async () => {
    expect(find('marketing-os-approval-hidden')).toBeNull();
    approvals.set([item({ details: [{ label: 'Key', value: 'token [private value]' }] })]);
    await fixture.whenStable();
    await open();
    expect(find('marketing-os-approval-hidden')?.textContent).toContain('still be used as written');
  });

  it('says when nothing waits, and when nothing was reviewed', async () => {
    approvals.set([]);
    await fixture.whenStable();
    expect(find('marketing-os-approvals-empty')).not.toBeNull();
    await reviewed();
    expect(find('marketing-os-receipts-empty')).not.toBeNull();
  });

  it('says how an answered request ended, and keeps it under Reviewed', async () => {
    marketingOs.decide.mockImplementation(() => answered({ status: 'done', result: 'Published' }));
    await open();
    await press('marketing-os-approve');
    expect(find('marketing-os-approval-drawer')).toBeNull();
    expect(find('marketing-os-approval-a1')).toBeNull();
    expect(find('marketing-os-approval-outcome')?.textContent).toContain('Publish the page');
    expect(find('marketing-os-approval-outcome')?.textContent).toContain('Done');

    await reviewed();
    expect(find('marketing-os-approvals-receipts')?.textContent).toContain('Publish the page');
    await open();
    expect(find('marketing-os-approval-result')?.textContent).toContain('Published');
    expect(find('marketing-os-approval-answer')).toBeNull();
  });

  it('takes one answer only, also when the person looks at Reviewed while it is on its way', async () => {
    marketingOs.decide.mockReturnValue(new Subject());
    await open();
    await press('marketing-os-approve');
    await press('ui-drawer-close');
    await fixture.whenStable();
    await reviewed();
    find('ui-tab-open')?.click();
    await fixture.whenStable();
    await open();
    expect(button('marketing-os-approve').disabled).toBe(true);
    button('marketing-os-approve').click();
    expect(marketingOs.decide).toHaveBeenCalledTimes(1);
  });

  it('approves the exact content on screen by its digest', async () => {
    marketingOs.decide.mockReturnValue(of(item({ status: 'done' })));
    await open();
    expect(find('marketing-os-approval-details')?.textContent).toContain('About us');
    expect(find('marketing-os-approval-digest')?.textContent).toContain('digest-1');
    await press('marketing-os-approve');
    expect(marketingOs.decide).toHaveBeenCalledExactlyOnceWith('a1', { decision: 'approve', digest: 'digest-1' });
  });

  it('declines only after a second step, with the reason, and Back takes nothing with it', async () => {
    marketingOs.decide.mockReturnValue(of(item({ status: 'declined' })));
    approvals.set([item()]);
    await fixture.whenStable();
    await open();
    const width = (id: string) => /w-\[\d+px\]/.exec(find(id)?.className ?? '')?.[0];
    const widths = [width('marketing-os-approve'), width('marketing-os-decline')];
    await press('marketing-os-decline');
    expect(find('marketing-os-approve')).toBeNull();
    expect([width('marketing-os-confirm-decline'), width('marketing-os-decline-back')]).toEqual(widths);
    expect(widths[0]).toBeDefined();
    await press('marketing-os-decline-back');
    expect(find('marketing-os-approval-note')).toBeNull();
    expect(marketingOs.decide).not.toHaveBeenCalled();

    await press('marketing-os-decline');
    const note = find('marketing-os-approval-note')?.querySelector('textarea') as HTMLTextAreaElement;
    note.value = ' Not yet ';
    note.dispatchEvent(new Event('input'));
    await press('marketing-os-confirm-decline');
    expect(marketingOs.decide).toHaveBeenCalledExactlyOnceWith('a1', { decision: 'decline', digest: 'digest-1', note: 'Not yet' });
  });

  it('allows approval of a live value only once it was read, and sends what was shown', async () => {
    const live = new Subject<MarketingOsApprovalLive>();
    marketingOs.getApprovalLive.mockReturnValue(live);
    marketingOs.decide.mockReturnValue(of(item()));
    approvals.set([item({ live: true })]);
    await fixture.whenStable();
    expect(marketingOs.getApprovalLive).not.toHaveBeenCalled();
    await open();
    expect(button('marketing-os-approve').disabled).toBe(true);

    live.next({ label: 'Page', value: 'Current text' });
    await fixture.whenStable();
    expect(find('marketing-os-approval-live')?.textContent).toContain('Current text');
    await press('marketing-os-approve');
    expect(marketingOs.decide).toHaveBeenCalledWith('a1', { decision: 'approve', digest: 'digest-1', seen: 'Current text' });
  });

  it('does not read the live value again when the list refreshes', async () => {
    marketingOs.getApprovalLive.mockReturnValue(of({ label: 'Page', value: 'Current text' }));
    approvals.set([item({ live: true })]);
    await fixture.whenStable();
    await open();
    approvals.set([item({ live: true })]);
    await fixture.whenStable();
    expect(marketingOs.getApprovalLive).toHaveBeenCalledTimes(1);
  });

  it('withdraws both actions when the request changes during review', async () => {
    await open();
    await press('marketing-os-decline');
    approvals.set([item({ digest: 'digest-2' })]);
    await fixture.whenStable();
    expect(find('marketing-os-approval-changed')).not.toBeNull();
    expect(find('marketing-os-approval-answer')).toBeNull();
    expect(marketingOs.decide).not.toHaveBeenCalled();
  });

  it('keeps Approve off when the live value cannot be read, but still allows Decline', async () => {
    marketingOs.getApprovalLive.mockReturnValue(throwError(() => new Error('down')));
    approvals.set([item({ live: true })]);
    await fixture.whenStable();
    await open();
    expect(find('marketing-os-approval-live-error')).not.toBeNull();
    expect(button('marketing-os-approve').disabled).toBe(true);
    expect(button('marketing-os-decline').disabled).toBe(false);
  });

  it('reads the request again after a lost answer instead of sending it twice', async () => {
    marketingOs.decide.mockReturnValue(throwError(() => new Error('lost')));
    marketingOs.getApproval.mockImplementation(() => answered({ status: 'done', result: 'Published' }));
    await open();
    await press('marketing-os-approve');
    expect(marketingOs.decide).toHaveBeenCalledTimes(1);
    expect(marketingOs.getApproval).toHaveBeenCalledExactlyOnceWith('a1');
    expect(find('marketing-os-approval-outcome')?.textContent).toContain('Done');
  });

  it('says so when the answer was lost and the request still waits', async () => {
    marketingOs.decide.mockReturnValue(throwError(() => new Error('lost')));
    marketingOs.getApproval.mockReturnValue(of(item()));
    await open();
    await press('marketing-os-approve');
    expect(find('marketing-os-approval-problem')?.textContent).toContain('latest status');
    expect(button('marketing-os-approve').disabled).toBe(false);
  });

  it('hides the conversation action until the current bot owns the thread', async () => {
    approvals.set([item({ threadId: 't1' })]);
    await fixture.whenStable();
    await open();
    expect(find('marketing-os-approval-conversation')).toBeNull();
    chat.bots.set([{ id: 'general-assistant', name: 'Assistant', description: '' }]);
    chat.conversations.set([{ threadId: 't2', botIds: ['general-assistant'] } as MarketingOsConversation]);
    await fixture.whenStable();
    expect(find('marketing-os-approval-conversation')).toBeNull();
  });
});
