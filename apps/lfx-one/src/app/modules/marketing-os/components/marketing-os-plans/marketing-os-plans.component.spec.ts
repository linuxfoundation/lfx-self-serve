// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { MarketingOsPlanDocument } from '@lfx-one/shared/interfaces';
import { MarketingOsService } from '@services/marketing-os.service';
import { of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { UiModalService } from '../../../../shared/uikit/modal/modal.service';
import { MarketingOsPlansComponent } from './marketing-os-plans.component';

describe('MarketingOsPlansComponent', () => {
  const id = 'f593d89c-3757-45b7-992a-df482eb20a12';
  const turn = 'c701aa6e-db14-45fd-b34d-959299960ea9';
  const blank = { state: 'unanswered', text: '' } as const;
  const doc: MarketingOsPlanDocument = {
    owner: true,
    canEdit: true,
    sharedRevision: 2,
    plan: {
      id,
      name: 'Community launch',
      period: { kind: 'Open-ended', start: null, end: null },
      status: 'Draft',
      revision: 3,
      summary: 'A new release',
      costs: [{ name: 'Printing', amount: 0, basis: 'Donated' }],
      decisions: [],
      milestones: [],
      answers: {
        objective: { state: 'source', text: 'Reach contributors', citation: 'Private file' },
        audience: blank,
        measures: blank,
        campaigns: blank,
        channels: blank,
        budget: blank,
        team: blank,
        calendar: blank,
      },
    },
    sources: { brief: 'Private notes', materials: [{ id: turn, name: 'Sources', characters: 50 }], references: [] },
  };
  let fixture: ComponentFixture<MarketingOsPlansComponent>;
  const host = {
    session: signal({ features: { plans: true }, role: 'admin', foundation: { name: 'Example' } }),
    generation: signal(1),
    status: signal('ready'),
    ended$: new Subject<void>(),
    get: vi.fn(),
    post: vi.fn(),
    failure: (error: unknown) => error,
  };
  const modal = { open: vi.fn() };
  const find = (id: string) => fixture.nativeElement.querySelector('[data-testid="plans-' + id + '"]') as HTMLElement | null;
  const press = async (id: string) => {
    const node = find(id)!;
    (node.querySelector('button') ?? node).click();
    await fixture.whenStable();
  };
  const type = async (id: string, value: string) => {
    const node = find(id)!.querySelector('textarea,input') as HTMLInputElement;
    node.value = value;
    node.dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();
  };

  beforeEach(async () => {
    vi.resetAllMocks();
    host.generation.set(1);
    host.session.set({ features: { plans: true }, role: 'admin', foundation: { name: 'Example' } });
    host.get.mockReturnValueOnce(of({ canCreate: true, plans: [{ ...doc.plan, reviewed: 1, owner: true, sharedRevision: 2 }] }));
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: MarketingOsService, useValue: host }, { provide: UiModalService, useValue: modal }],
    });
    fixture = TestBed.createComponent(MarketingOsPlansComponent);
    await fixture.whenStable();
  });

  it('keeps private sources, citations and actions out of a shared read', async () => {
    host.get.mockReturnValueOnce(of({ ...doc, owner: false, canEdit: false }));
    await press('open');
    expect(fixture.nativeElement.textContent).toContain('Reach contributors');
    expect(fixture.nativeElement.textContent).not.toContain('Private file');
    for (const action of ['edit-objective', 'sources', 'share', 'review']) expect(find(action)).toBeNull();
  });

  it('confirms the exact revision and previous audience before sharing', async () => {
    host.get.mockReturnValueOnce(of(doc));
    await press('open');
    modal.open.mockReturnValueOnce({ closed: of(false) });
    await press('share');
    expect(host.post).not.toHaveBeenCalled();
    modal.open.mockReturnValueOnce({ closed: of(true) });
    host.post.mockReturnValueOnce(of({ ...doc, sharedRevision: 3 }));
    await press('share');
    expect(host.post).toHaveBeenCalledWith('/plans/' + id + '/share', { expectedRevision: 3, previous: 2, audience: 'foundation', confirm: true });
    expect(find('share')).toBeNull();
  });

  it('preserves unsaved wording and blocks re-submission on stale writes', async () => {
    host.get.mockReturnValueOnce(of(doc));
    await press('open');
    await press('edit-objective');
    await type('draft', 'Updated objective');
    host.post.mockReturnValueOnce(throwError(() => ({ status: 409 })));
    await press('save');
    expect(host.post).toHaveBeenCalledWith(
      '/plans/' + id + '/save',
      expect.objectContaining({ expectedRevision: 3, command: { type: 'answer', topic: 'objective', answer: { state: 'written', text: 'Updated objective' } } })
    );
    expect(find('draft')?.querySelector('textarea')?.value).toBe('Updated objective');
    expect(find('latest')).toBeTruthy();
    await press('save');
    expect(host.post).toHaveBeenCalledTimes(1);
    modal.open.mockReturnValueOnce({ closed: of(false) });
    expect(await fixture.componentInstance.canLeave()).toBe(false);
  });

  it('preserves structured details and the idempotency key when retrying a summary save', async () => {
    host.get.mockReturnValueOnce(of(doc));
    await press('open');
    await press('edit-summary');
    await type('draft', 'Updated summary');
    host.post.mockReturnValueOnce(throwError(() => ({ status: 503, message: 'Try again' }))).mockReturnValueOnce(of(doc));
    await press('save');
    await press('save');
    const first = host.post.mock.calls[0]![1];
    expect(first.command.details).toEqual({ summary: 'Updated summary', costs: doc.plan.costs, decisions: [], milestones: [] });
    expect(host.post.mock.calls[1]![1]).toEqual(first);
  });

  it('declines only the current group and leaves the next group unselected', async () => {
    const first = { id: turn, revision: 3, state: 'done', disposition: null, proposals: [{ topic: 'objective', text: 'First suggestion' }] };
    const next = { ...first, id: '69fa69e4-c44a-4b8a-a577-94fa43b91169', proposals: [{ topic: 'objective', text: 'Next suggestion' }] };
    host.get.mockReturnValueOnce(of(doc)).mockReturnValueOnce(of({ turns: [first, next] }));
    host.post.mockReturnValueOnce(of({ ...first, disposition: 'declined' }));
    await press('open');
    await press('review');
    const toggle = find('include')!.querySelector<HTMLElement>('input,button,[role=checkbox]')!;
    toggle.click();
    await fixture.whenStable();
    expect(find('decline')?.querySelector('button')?.disabled).toBe(true);
    toggle.click();
    await fixture.whenStable();
    await press('decline');
    expect(host.post).toHaveBeenCalledExactlyOnceWith('/plans/' + id + '/conversation/' + turn + '/decline', {});
    expect(find('suggestions')?.textContent).not.toContain('First suggestion');
    expect(find('suggestions')?.textContent).toContain('Next suggestion');
    expect(find('suggestions')?.textContent).toContain('Reach contributors');
    expect(find('apply')?.querySelector('button')?.disabled).toBe(true);
    expect(find('status')?.textContent).toContain('Suggestions declined. The plan is unchanged.');
    expect(fixture.componentInstance.canLeave()).toBe(true);
  });

  it('saves only explicitly selected suggestion text and no private provenance', async () => {
    host.get.mockReturnValueOnce(of(doc)).mockReturnValueOnce(
      of({
        turns: [
          {
            id: turn,
            revision: 3,
            state: 'done',
            disposition: null,
            proposals: [
              { topic: 'objective', text: 'Welcome newcomers', citation: 'Private file' },
              { topic: 'team', text: 'Team' },
            ],
          },
        ],
      })
    );
    await press('open');
    await press('review');
    expect(host.get).toHaveBeenLastCalledWith('/plans/' + id + '/conversation');
    expect(find('apply')?.querySelector('button')?.disabled).toBe(true);
    find('include')!.querySelector<HTMLElement>('input,button,[role=checkbox]')!.click();
    await fixture.whenStable();
    host.post.mockReturnValueOnce(of(doc));
    await press('apply');
    expect(host.post).toHaveBeenCalledWith(
      '/plans/' + id + '/save',
      expect.objectContaining({ expectedRevision: 3, command: { type: 'apply', turn, sections: [{ topic: 'objective', text: 'Welcome newcomers' }] } })
    );
  });

  it('keeps the plan editable and removes the prior preview if the next source is missing', async () => {
    host.get
      .mockReturnValueOnce(of(doc))
      .mockReturnValueOnce(of({ name: 'Sources', passages: [{ number: 1, label: 'Page 1', text: 'Earlier preview' }] }))
      .mockReturnValueOnce(throwError(() => ({ status: 404, code: 'PLAN_SLIDES_NOT_FOUND' })));
    await press('open');
    await press('source-read');
    expect(find('sources')?.textContent).toContain('Earlier preview');
    await press('source-read');
    expect(find('error')?.textContent).toContain('This source is no longer available');
    expect(find('sources')?.textContent).not.toContain('Earlier preview');
    expect(find('sources')?.textContent).toContain('Private notes');
    await press('edit-objective');
    expect(find('error')).toBeNull();
    expect(fixture.nativeElement.querySelector('textarea').value).toBe('Reach contributors');
  });

  it.each([
    { action: 'review', status: 403, code: 'FORBIDDEN' },
    { action: 'review', status: 404, code: 'PLAN_NOT_FOUND' },
    { action: 'review', status: 404, code: 'PLAN_SLIDES_NOT_FOUND' },
    { action: 'source-read', status: 404, code: 'NOT_FOUND' },
    { action: 'source-read', status: 401, code: 'SIGN_IN_REQUIRED' },
    { action: 'source-read', status: 403, code: 'PLAN_SLIDES_NOT_FOUND' },
  ])('clears private content for $action on $status $code', async ({ action, status, code }) => {
    host.get.mockReturnValueOnce(of(doc)).mockReturnValueOnce(throwError(() => ({ status, code })));
    await press('open');
    await press(action);
    expect(find('sources')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('Reach contributors');
    expect(find('retry')).toBeTruthy();
  });

  it('allows the owner to withdraw an archived revision without reopening edits', async () => {
    host.get.mockReturnValueOnce(of({ ...doc, plan: { ...doc.plan, status: 'Archived' } }));
    await press('open');
    expect(find('edit-objective')).toBeNull();
    expect(find('share')).toBeNull();
    modal.open.mockReturnValueOnce({ closed: of(true) });
    host.post.mockReturnValueOnce(of({ ...doc, sharedRevision: null }));
    await press('withdraw');
    expect(host.post).toHaveBeenCalledWith('/plans/' + id + '/share', { expectedRevision: 3, previous: 2, audience: 'private', confirm: true });
  });

  it('shows the private source as inert text only when requested', async () => {
    host.get
      .mockReturnValueOnce(of(doc))
      .mockReturnValueOnce(of({ name: 'Test', passages: [{ number: 1, label: 'Page 1', text: '<a href="https://example.org/">Visit site</a>' }] }));
    await press('open');
    await press('source-read');
    expect(host.get).toHaveBeenLastCalledWith('/plans/' + id + '/materials/' + turn + '/slides');
    expect(find('sources')?.textContent).toContain('Visit site');
    expect(find('sources')?.querySelector('a')).toBeNull();
  });

  it('keeps a draft on a cancelled switch and allows an explicit discard', async () => {
    await press('new');
    await type('name', 'Private launch');
    modal.open.mockReturnValueOnce({ closed: of(false) }).mockReturnValueOnce({ closed: of(true) });

    expect(await fixture.componentInstance.canLeave()).toBe(false);
    expect(find('name')?.querySelector('input')?.value).toBe('Private launch');
    expect(await fixture.componentInstance.canLeave()).toBe(true);
  });

  it('blocks a switch while writing but clears immediately if access ends', async () => {
    const write = new Subject<MarketingOsPlanDocument>();
    host.post.mockReturnValueOnce(write);
    await press('new');
    await type('name', 'Private launch');
    await press('create');
    expect(fixture.componentInstance.canLeave()).toBe(false);
    expect(modal.open).not.toHaveBeenCalled();

    host.generation.set(2);
    host.ended$.next();
    expect(fixture.componentInstance.canLeave()).toBe(true);
    await fixture.whenStable();
    expect(find('name')).toBeNull();
    write.next(doc);
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).not.toContain('Reach contributors');
  });

  it('ignores an old response after switching projects', async () => {
    const read = new Subject<MarketingOsPlanDocument>();
    host.get.mockReturnValueOnce(read);
    await press('open');
    expect(fixture.componentInstance.canLeave()).toBe(true);
    host.generation.set(2);
    host.ended$.next();
    read.next(doc);
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).not.toContain('Reach contributors');
    expect(find('sources')).toBeNull();
  });

  it('reuses the create request ID after an uncertain response', async () => {
    await press('new');
    await type('name', 'Launch');
    host.post.mockReturnValueOnce(throwError(() => ({ status: 503, message: 'Try again' }))).mockReturnValueOnce(of(doc));
    await press('create');
    await press('create');
    expect(host.post.mock.calls[0]![1]).toEqual(host.post.mock.calls[1]![1]);
    expect(host.post.mock.calls[0]![1].setup).toEqual({ name: 'Launch', brief: '', references: [], period: { kind: 'Open-ended', start: null, end: null } });
  });
});
