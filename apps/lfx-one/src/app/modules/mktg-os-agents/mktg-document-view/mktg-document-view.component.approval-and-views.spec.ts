// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Location } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { MktgCommentsPanelComponent } from '../components/mktg-comments-panel/mktg-comments-panel.component';
import { NavigationEnd, Router } from '@angular/router';
import {
  MKTG_DOCUMENT_TYPES,
  MKTG_DOCUMENT_EXPORT_HISTORY_WAIT_MS,
  MKTG_POLL_RETRYING_TEXT,
  MKTG_RUN_POLL,
  VISIBILITY_POLL_WAKE_DEBOUNCE_MS,
} from '@lfx-one/shared/constants';
import {
  MktgDocumentDetailResponse,
  MktgDocumentsResponse,
  MktgDocumentType,
  MktgRevisionResponse,
  MktgSlidesExportLastResponse,
} from '@lfx-one/shared/interfaces';
import { MktgDocumentCommentsService } from '@services/mktg-document-comments.service';
import { MktgAgentRunService } from '@services/mktg-agent-run.service';
import { MktgRunAttemptService } from '@services/mktg-run-attempt.service';
import { MktgDependencyService } from '@services/mktg-dependency.service';
import { brandKitTestRevision } from '@lfx-one/shared/utils/__fixtures__/brand-kit-revision.fixture';
import { filter, firstValueFrom, NEVER, of, Subject, take, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { MktgDocumentViewComponent } from './mktg-document-view.component';
import { MktgSlidesExportComponent } from '../mktg-slides-export/mktg-slides-export.component';
import {
  activeContext,
  BRAND_KIT,
  detail,
  dialog,
  expectContentColumn,
  expectTitleCardRunAgain,
  faqResponse,
  harness,
  impersonating,
  kitSidecar,
  LATEST,
  mockNineRevisionHistory,
  OLDER,
  print,
  progressReader,
  PROJECT,
  projectLookup,
  query,
  render,
  resolveBrandKit,
  RESTORED,
  revision,
  revisionResponse,
  settle,
  setUpDocumentView,
  slidesExport,
  started,
  store,
  useFrameworkRevision,
  viewer,
} from './mktg-document-view.spec-helper';

describe('MktgDocumentViewComponent', () => {
  setUpDocumentView();

  it.each([
    {
      action: 'approve',
      name: 'Synthetic reviewer',
      expected: 'Synthetic reviewer approved v3 a moment ago. Check v3 before you approve a different version.',
    },
    { action: 'restore', name: 'Synthetic reviewer', expected: 'Synthetic reviewer made v3 the current version a moment ago. Check it before you switch.' },
    { action: 'approve', name: null, expected: 'Someone just approved a newer version. Check it before you approve this one.' },
    { action: 'restore', name: null, expected: 'Someone just changed the current version. Check it before you switch.' },
  ] as const)(
    're-reads after stale $action (name=$name) with approved copy and an exact revision link, without replacing the view',
    async ({ action, name, expected }) => {
      useFrameworkRevision(true);
      const comments = TestBed.inject(MktgDocumentCommentsService);
      vi.spyOn(comments, 'loaded').mockReturnValue(true);
      vi.spyOn(comments, 'selectedScope').mockReturnValue({
        projectUid: PROJECT.uid,
        agentKey: 'foundation-message',
        documentId: 'living',
        revisionId: LATEST.id,
      });
      await render('/documents/foundation-message/living?tab=numbers');
      const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
      const loaded = component['view']();
      if (!loaded) throw new Error('Missing synthetic framework draft');
      expect(component['railReady']()).toBe(true);
      const ids = ['mktg-document-view-title', 'mktg-document-view-content', 'mktg-framework-view-tab-numbers', 'mktg-document-view-revisions'];
      const nodes = ids.map(query);
      const approval = { approvedAt: '2026-10-29T12:50:00Z', approvedBy: { name } };
      const winner = revision(3, { latest: true, approval });
      const refreshed = {
        ...loaded,
        revisions: [winner, { ...loaded.revision, latest: false }, OLDER],
        current: { revisionId: winner.id, changedAt: approval.approvedAt, changedBy: approval.approvedBy },
        approvedCurrent: { revisionId: winner.id, number: 3 },
      };
      const pending = new Subject<MktgDocumentDetailResponse>();
      store.getDocument.mockReturnValue(pending);
      const failure = new HttpErrorResponse({
        status: 409,
        error: {
          code: 'MKTG_APPROVED_CURRENT_CHANGED',
          current: {
            revisionId: winner.id,
            number: 3,
            approvedBy: name,
            approvedAt: approval.approvedAt,
            selectedBy: name,
            selectedAt: approval.approvedAt,
          },
        },
      });
      const write = action === 'approve' ? store.approveRevision : store.restoreRevision;
      write.mockReturnValue(throwError(() => failure));
      const reads = store.getDocument.mock.calls.length;
      if (action === 'approve') component['onApprove']();
      else component['onRestore'](OLDER);
      await settle();
      expect(write).toHaveBeenCalledExactlyOnceWith(PROJECT.uid, 'foundation-message', 'living', action === 'approve' ? loaded.revision.id : OLDER.id, {
        expectedCurrentId: loaded.revision.id,
      });
      expect(store.getDocument).toHaveBeenCalledTimes(reads + 1);
      expect(query('mktg-document-view-current-conflict-message')?.textContent?.trim()).toBe(expected);
      expect(query('mktg-document-view-current-conflict-open')?.textContent?.trim()).toBe(name ? 'Open v3' : 'Open the latest version');
      const href = query('mktg-document-view-current-conflict-open')?.getAttribute('href');
      expect(href).toContain(`revision=${winner.id}`);
      expect(href).toContain('tab=numbers');
      expect(query('mktg-document-view-current-conflict')?.textContent).not.toContain('12:50');
      // A poll that started before the conflict answers after it, with the selection from before: it neither retires
      // the notice nor outdates the re-read still in flight.
      const earlier = { ...loaded, current: { revisionId: loaded.revision.id, changedAt: '2026-10-29T12:00:00Z', changedBy: null } };
      progressReader().observed.emit({ detail: earlier, view: earlier });
      await settle();
      expect(query('mktg-document-view-current-conflict-message')?.textContent?.trim()).toBe(expected);
      pending.next(refreshed);
      pending.complete();
      await settle();
      expect(write).toHaveBeenCalledTimes(1);
      expect(component['view']()?.revision.id).toBe(loaded.revision.id);
      expect(component['view']()?.markdown).toBe(loaded.markdown);
      expect(query('mktg-document-view-current-3')).not.toBeNull();
      expect(query('mktg-document-view-current-conflict-message')?.textContent?.trim()).toBe(expected);
      ids.forEach((id, index) => expect(query(id)).toBe(nodes[index]));
      expect(component['railReady']()).toBe(true);
      expect(query('mktg-document-view-error')).toBeNull();
      expect(query('mktg-document-view-approval-error')).toBeNull();
      // The same earlier read answering after the re-read was applied does not put the superseded current back.
      progressReader().observed.emit({ detail: earlier, view: earlier });
      await settle();
      expect(query('mktg-document-view-current-3')).not.toBeNull();
      expect(component['view']()?.current?.revisionId).toBe(winner.id);
      expect(query('mktg-document-view-current-conflict-message')?.textContent?.trim()).toBe(expected);
      // The page polls continuously: a read that still shows the named current keeps the notice on screen.
      progressReader().observed.emit({ detail: refreshed, view: { ...loaded, revisions: refreshed.revisions } });
      await settle();
      expect(query('mktg-document-view-current-conflict-message')?.textContent?.trim()).toBe(expected);
      // A failed poll replays what the reader last knew, here the current from before the conflict: that is not a
      // read of the server, so it neither retires the notice nor counts as one.
      const replayed = { ...loaded, progressUnavailable: true };
      progressReader().observed.emit({ detail: replayed, view: replayed });
      await settle();
      expect(query('mktg-document-view-current-conflict-message')?.textContent?.trim()).toBe(expected);
      // A read where the current moved again retires it: the notice would name the wrong revision.
      const moved = { ...refreshed, current: { revisionId: OLDER.id, changedAt: '2026-10-29T12:55:00Z', changedBy: null } };
      // The body on screen may carry an earlier partial read's flag, which a metadata-only cycle keeps; the fresh
      // metadata decides.
      const onScreen = component['view']();
      if (!onScreen) throw new Error('Missing synthetic framework view');
      component['view'].set({ ...onScreen, progressUnavailable: true });
      progressReader().observed.emit({ detail: moved, view: { ...loaded, revisions: moved.revisions, current: moved.current } });
      await settle();
      expect(query('mktg-document-view-current-conflict')).toBeNull();
    }
  );

  it('clears the conflict on revision navigation and ignores a late conflict detail response', async () => {
    const response = faqResponse();
    store.getDocument.mockReturnValue(of(response));
    store.getRevision.mockReturnValue(of(response));
    await render('/documents/faq/living');
    const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
    expect(component['view']()?.type.agentKey).toBe('faq');
    const pending = new Subject<MktgDocumentDetailResponse>();
    store.getDocument.mockReturnValue(pending);
    store.approveRevision.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            error: {
              code: 'MKTG_APPROVED_CURRENT_CHANGED',
              current: { revisionId: OLDER.id, number: 1, approvedBy: null, approvedAt: null, selectedBy: null, selectedAt: null },
            },
          })
      )
    );
    component['onApprove']();
    await settle();
    // No approval is reported for the current, so the notice claims none.
    expect(query('mktg-document-view-current-conflict-message')?.textContent?.trim()).toBe(
      'Someone just changed the current version. Check it before you switch.'
    );
    expect(query('mktg-document-view-current-conflict-open')?.textContent?.trim()).toBe('Open the latest version');
    expect(query('mktg-document-view-current-conflict-open')?.getAttribute('href')).toContain(`revision=${OLDER.id}`);
    store.getRevision.mockReturnValue(of({ ...response, revision: OLDER }));
    query('mktg-document-view-current-conflict-open')?.click();
    await settle();
    expect(TestBed.inject(Router).url).toContain(`revision=${OLDER.id}`);
    pending.next(response);
    pending.complete();
    await settle();
    expect(query('mktg-document-view-current-conflict')).toBeNull();
    expect(component['view']()?.revision.id).toBe(OLDER.id);
  });

  it('ignores a late conflict re-read once a landed write or a newer read has replaced what it describes', async () => {
    const response = faqResponse();
    store.getDocument.mockReturnValue(of(response));
    store.getRevision.mockReturnValue(of(response));
    await render('/documents/faq/living');
    const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
    const selectedAt = '2026-10-29T12:50:00Z';
    const conflict = new HttpErrorResponse({
      status: 409,
      error: {
        code: 'MKTG_APPROVED_CURRENT_CHANGED',
        current: { revisionId: OLDER.id, number: 1, approvedBy: null, approvedAt: null, selectedBy: 'Synthetic selector', selectedAt },
      },
    });
    const notice = 'Synthetic selector made v1 the current version a moment ago. Check it before you switch.';
    // What the conflict re-read answers: v1 is current.
    const older: MktgDocumentDetailResponse = {
      ...response,
      revisions: response.revisions.map((entry) => ({ ...entry, latest: entry.id === OLDER.id })),
      current: { revisionId: OLDER.id, changedAt: selectedAt, changedBy: { name: 'Synthetic selector' } },
    };

    // 1. The reader's next approval lands before the re-read answers.
    const first = new Subject<MktgDocumentDetailResponse>();
    store.getDocument.mockReturnValue(first);
    store.approveRevision.mockReturnValue(throwError(() => conflict));
    component['onApprove']();
    await settle();
    // An approve attempt against a current nobody approved: the notice claims a selection, not an approval.
    expect(query('mktg-document-view-current-conflict-message')?.textContent?.trim()).toBe(notice);
    const approval = { approvedAt: '2026-10-29T12:55:00Z', approvedBy: { name: 'Project writer' } };
    const approved: MktgRevisionResponse = {
      ...response,
      approval,
      revision: { ...response.revision, approval },
      revisions: response.revisions.map((entry) => ({ ...entry, approval: entry.id === LATEST.id ? approval : null })),
      current: { revisionId: LATEST.id, changedAt: approval.approvedAt, changedBy: approval.approvedBy },
      approvedCurrent: { revisionId: LATEST.id, number: 2 },
    };
    store.approveRevision.mockReturnValue(of(approved));
    component['onApprove']();
    await settle();
    expect(query('mktg-document-view-current-conflict')).toBeNull();
    first.next(older);
    first.complete();
    await settle();
    expect(query('mktg-document-view-current-conflict')).toBeNull();
    expect(component['view']()?.current?.revisionId).toBe(LATEST.id);
    expect(query('mktg-document-view-approval-state')?.textContent?.trim()).toBe('Approved');

    // 2. The poller reads newer metadata (same current, one more revision) before the re-read answers.
    const second = new Subject<MktgDocumentDetailResponse>();
    store.getDocument.mockReturnValue(second);
    store.restoreRevision.mockReturnValue(throwError(() => conflict));
    component['onRestore'](OLDER);
    await settle();
    expect(query('mktg-document-view-current-conflict-message')?.textContent?.trim()).toBe(notice);
    const newer = { ...older, revisions: [revision(3, { latest: false }), ...older.revisions] };
    progressReader().observed.emit({ detail: newer, view: { ...approved, revisions: newer.revisions, current: newer.current, approvedCurrent: null } });
    await settle();
    expect(query('mktg-document-view-current-conflict-message')?.textContent?.trim()).toBe(notice);
    expect(component['view']()?.revisions).toHaveLength(newer.revisions.length);
    second.next(older);
    second.complete();
    await settle();
    expect(component['view']()?.revisions).toHaveLength(newer.revisions.length);
    expect(query('mktg-document-view-current-conflict-message')?.textContent?.trim()).toBe(notice);

    // 3. The re-read itself already shows a selection after the one the 409 named: no notice pointing at a superseded one.
    const third = new Subject<MktgDocumentDetailResponse>();
    store.getDocument.mockReturnValue(third);
    component['onRestore'](OLDER);
    await settle();
    expect(query('mktg-document-view-current-conflict-message')?.textContent?.trim()).toBe(notice);
    third.next({ ...approved, revisions: newer.revisions.map((entry) => ({ ...entry, latest: entry.id === LATEST.id })) });
    third.complete();
    await settle();
    expect(component['view']()?.current?.revisionId).toBe(LATEST.id);
    expect(query('mktg-document-view-current-conflict')).toBeNull();
  });

  it('approves directly without confirmation and updates saving/state metadata', async () => {
    const response = faqResponse();
    const pending = new Subject<MktgRevisionResponse>();
    store.getRevision.mockReturnValue(of(response));
    store.approveRevision.mockReturnValue(pending);
    await render(`/documents/faq/living?revision=${LATEST.id}`);
    const status = query('mktg-document-view-saving-status');
    expect(status?.getAttribute('role')).toBe('status');
    expect(status?.getAttribute('aria-live')).toBe('polite');
    expect(status?.textContent).toBe('');
    query('mktg-document-view-approve')?.querySelector('button')?.click();
    await settle();
    expect(query('mktg-document-view-saving-status')).toBe(status);
    expect(dialog.open).not.toHaveBeenCalled();
    expect(status?.textContent).toBe('Approving revision 2…');
    expect(store.approveRevision).toHaveBeenCalledWith(PROJECT.uid, 'faq', 'living', LATEST.id, { expectedCurrentId: LATEST.id });
    expect(query('mktg-document-view-approve')?.querySelector('button')?.disabled).toBe(true);
    const approval = { approvedAt: '2026-10-19T10:00:00Z', approvedBy: { name: 'Project writer' } };
    pending.next({
      ...response,
      approval,
      revision: { ...response.revision, approval },
      revisions: response.revisions.map((entry) => ({ ...entry, approval: entry.id === LATEST.id ? approval : null })),
      approvedCurrent: { revisionId: LATEST.id, number: 2 },
    });
    pending.complete();
    await settle();
    expect(query('mktg-document-view-approval-state')?.textContent?.trim()).toBe('Approved');
    expect(query('mktg-document-view-approve')).toBeNull();
    expect(query('mktg-document-view-saving-status')).toBe(status);
    expect(status?.textContent).toBe('Revision 2 is approved and current.');
  });

  it.each([
    ['approve', 'complete'],
    ['approve', 'error'],
    ['restore', 'complete'],
    ['restore', 'error'],
  ] as const)('blocks both writes while %s is pending and enables them after %s finalizes', async (first, ending) => {
    const draft = revision(3, { format: 'json' });
    const response = { ...faqResponse(), revision: draft, revisions: [draft, LATEST, OLDER] };
    const pending = new Subject<MktgRevisionResponse>();
    store.getRevision.mockReturnValue(of(response));
    store[first === 'approve' ? 'approveRevision' : 'restoreRevision'].mockReturnValue(pending);
    await render(`/documents/faq/living?revision=${draft.id}`);
    const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
    const approve = query('mktg-document-view-approve')?.querySelector('button');
    const viewedMakeCurrent = query('mktg-document-view-viewed-make-current') as HTMLButtonElement | null;
    const row = query('mktg-document-view-restore-1') as HTMLButtonElement | null;
    for (const button of [approve, viewedMakeCurrent, row]) expect(button?.disabled).toBe(false);
    (first === 'approve' ? approve : viewedMakeCurrent)?.click();
    await settle();
    for (const button of [approve, viewedMakeCurrent, row]) expect(button?.disabled).toBe(true);
    component['onApprove']();
    component['onRestore'](OLDER);
    expect(store.approveRevision).toHaveBeenCalledTimes(first === 'approve' ? 1 : 0);
    expect(store.restoreRevision).toHaveBeenCalledTimes(first === 'restore' ? 1 : 0);
    if (ending === 'error') {
      pending.error(new HttpErrorResponse({ status: 500 }));
    } else {
      pending.complete();
    }
    await settle();
    for (const button of [approve, viewedMakeCurrent, row]) expect(button?.disabled).toBe(false);
  });

  it.each(['brand-kit', 'foundation-message'] as const)(
    'keeps %s selected tab, expanded history, composer text and focus through two progress polls',
    async (agentKey) => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
      if (agentKey === 'foundation-message') useFrameworkRevision();
      else store.getRevision.mockReturnValue(of({ ...revisionResponse(LATEST), revision: { ...LATEST, format: 'json' }, sidecar: kitSidecar() }));
      const comments = TestBed.inject(MktgDocumentCommentsService);
      vi.spyOn(comments, 'loaded').mockReturnValue(true);
      vi.spyOn(comments, 'selectedScope').mockReturnValue({ projectUid: PROJECT.uid, agentKey, documentId: 'living', revisionId: LATEST.id });
      await render(`/documents/${agentKey}/living`);
      const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
      const loaded = component['view']();
      if (!loaded) throw new Error('Missing synthetic loaded asset');
      const revisions = Array.from({ length: 9 }, (_, index) => revision(9 - index, { latest: 9 - index === 2 }));
      const response = { ...loaded, revisions, runs: [{ ...started('writing'), agentKey }] };
      store.getDocument.mockImplementation(() => of(structuredClone(response)));
      store.getRevision.mockImplementation(() => of(structuredClone(response)));
      component['onRefreshProgress']();
      await settle();
      const tabId = agentKey === 'brand-kit' ? 'brand-kit-web-view-tab-voice' : 'mktg-framework-view-tab-numbers';
      query(tabId)?.click();
      await settle();
      query('mktg-document-view-show-all-revisions')?.click();
      await settle();
      const field = query(`mktg-field-comments-${agentKey === 'brand-kit' ? 'chapters.voice.line' : 'nums[0]'}`);
      field?.querySelector<HTMLButtonElement>('[data-testid="mktg-field-comment-open"] button')?.click();
      await settle();
      const textarea = field?.querySelector('textarea');
      if (!textarea) throw new Error('Missing selected-tab composer');
      textarea.value = 'Synthetic text being typed while progress refreshes.';
      textarea.dispatchEvent(new Event('input'));
      textarea.focus();
      await settle();
      const selectedTab = query(tabId);
      const card = query('mktg-document-view-revisions');
      const reads = store.getDocument.mock.calls.length;
      for (let cycle = 0; cycle < 2; cycle++) {
        await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
        await settle();
        expect(store.getDocument.mock.calls.length).toBeGreaterThan(reads + cycle);
        expect(query(tabId)).toBe(selectedTab);
        expect(selectedTab?.getAttribute('aria-selected')).toBe('true');
        expect(TestBed.inject(Router).url).toContain(agentKey === 'brand-kit' ? 'tab=voice' : 'tab=numbers');
        expect(query('mktg-document-view-revisions')).toBe(card);
        expect(card?.querySelectorAll('ol > li')).toHaveLength(9);
        expect(query('mktg-document-view-show-all-revisions')?.getAttribute('aria-expanded')).toBe('true');
        expect(field?.querySelector('textarea')).toBe(textarea);
        expect(textarea.value).toBe('Synthetic text being typed while progress refreshes.');
        expect(document.activeElement).toBe(textarea);
        expect(query('mktg-document-view-content')?.classList.contains('hidden')).toBe(false);
      }
    }
  );

  it('keeps the settled rail cards without parent skeletons when a revision is approved during polling, and resets on scope navigation', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    useFrameworkRevision(true);
    const comments = TestBed.inject(MktgDocumentCommentsService);
    vi.spyOn(comments, 'loaded').mockReturnValue(true);
    vi.spyOn(comments, 'selectedScope').mockReturnValue({
      projectUid: PROJECT.uid,
      agentKey: 'foundation-message',
      documentId: 'living',
      revisionId: LATEST.id,
    });
    await render('/documents/foundation-message/living');
    const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
    const loaded = component['view']();
    if (!loaded) throw new Error('Missing synthetic framework draft');
    const cards = ['mktg-comments-panel', 'mktg-document-view-revisions', 'mktg-document-view-about'];
    const original = cards.map(query);
    const downstream = harness.routeNativeElement?.querySelector('lfx-mktg-downstream');
    expect(original.every(Boolean)).toBe(true);
    expect(component['railReady']()).toBe(true);
    const response = { ...loaded, runs: [{ ...started('writing'), agentKey: 'foundation-message' }] };
    store.getDocument.mockReturnValue(of(response));
    store.getRevision.mockReturnValue(of(response));
    component['onRefreshProgress']();
    await settle();
    const listing = new Subject<MktgDocumentsResponse>();
    store.listDocuments.mockReturnValue(listing);
    const approval = { approvedAt: '2026-10-29T10:00:00Z', approvedBy: null };
    const approved = {
      ...response,
      approval,
      revision: { ...response.revision, approval },
      revisions: response.revisions.map((entry) => ({ ...entry, approval })),
      approvedCurrent: { revisionId: response.revision.id, number: response.revision.number },
    };
    store.approveRevision.mockReturnValue(of(approved));
    component['onApprove']();
    await settle();
    expect(store.approveRevision).toHaveBeenCalledWith(PROJECT.uid, 'foundation-message', 'living', loaded.revision.id, {
      expectedCurrentId: loaded.revision.id,
    });
    expect(listing.observed).toBe(true);
    store.getDocument.mockReturnValue(of(approved));
    store.getRevision.mockReturnValue(of(approved));
    const reads = store.getDocument.mock.calls.length;
    for (let cycle = 0; cycle < 2; cycle++) {
      await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
      await settle();
      expect(store.getDocument.mock.calls.length).toBeGreaterThan(reads + cycle);
      expect(component['railReady']()).toBe(true);
      cards.forEach((id, index) => {
        expect(query(id)).toBe(original[index]);
        expect(query(id)?.closest('.hidden')).toBeNull();
      });
      expect(harness.routeNativeElement?.querySelector('lfx-mktg-downstream')).toBe(downstream);
      for (const card of ['comments', 'downstream', 'about']) expect(query(`mktg-document-view-${card}-skeleton`)).toBeNull();
    }
    listing.next({ project: PROJECT.uid, groups: [] });
    await settle();
    expect(component['railReady']()).toBe(true);
    store.getDocument.mockReturnValue(NEVER);
    activeContext.set({ ...PROJECT, uid: 'synthetic-other-project' });
    await settle();
    expect(component['railReady']()).toBe(false);
    expect(query('mktg-document-view-loading')).not.toBeNull();
  });

  it('picks up an idle approval and new revision without replacing the open content, tab or rail', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    useFrameworkRevision(true);
    const comments = TestBed.inject(MktgDocumentCommentsService);
    vi.spyOn(comments, 'loaded').mockReturnValue(true);
    vi.spyOn(comments, 'selectedScope').mockReturnValue({
      projectUid: PROJECT.uid,
      agentKey: 'foundation-message',
      documentId: 'living',
      revisionId: LATEST.id,
    });
    await render('/documents/foundation-message/living?tab=numbers');
    const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
    const loaded = component['view']();
    if (!loaded) throw new Error('Missing synthetic framework');
    expect(component['railReady']()).toBe(true);
    const ids = ['mktg-document-view-title', 'mktg-framework-view-tab-numbers', 'mktg-document-view-content', 'mktg-document-view-revisions'];
    const nodes = ids.map(query);
    expect(nodes.every(Boolean)).toBe(true);
    const approval = { approvedAt: '2026-10-29T12:00:00Z', approvedBy: { name: 'Synthetic reviewer' } };
    const approved = revision(3, { latest: true, approval });
    const next = {
      ...loaded,
      revisions: [approved, { ...loaded.revision, latest: false }],
      current: { revisionId: approved.id, changedAt: approval.approvedAt, changedBy: approval.approvedBy },
      approvedCurrent: { revisionId: approved.id, number: approved.number },
      runs: [],
    };
    store.getDocument.mockReturnValue(of(next));
    const bodyReads = store.getRevision.mock.calls.length;
    const reads = store.getDocument.mock.calls.length;
    await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
    await settle();
    expect(store.getDocument).toHaveBeenCalledTimes(reads + 1);
    expect(store.getRevision).toHaveBeenCalledTimes(bodyReads);
    expect(component['view']()?.revision.id).toBe(loaded.revision.id);
    expect(component['view']()?.markdown).toBe(loaded.markdown);
    ids.forEach((id, index) => expect(query(id)).toBe(nodes[index]));
    expect(query('mktg-framework-view-tab-numbers')?.getAttribute('aria-selected')).toBe('true');
    expect(query('mktg-document-view-revision-label-3')?.textContent).toContain('Approved');
    expect(query('mktg-document-view-current-3')).not.toBeNull();
    expect(query('mktg-document-view-current-2')).toBeNull();
    expect(query('mktg-document-view-approval-state')?.textContent?.trim()).toBe('Draft');
    expect(component['railReady']()).toBe(true);
    const open = query('mktg-document-view-open-3');
    expect(open?.getAttribute('href')).toContain(`revision=${approved.id}`);
    expect(open?.getAttribute('href')).toContain('tab=numbers');
    open?.click();
    await settle();
    expect(TestBed.inject(Router).url).toContain(`revision=${approved.id}`);
  });

  it.each([false, true])('pins the reader through an idle-discovered remote run and stored revision (approved=%s)', async (approved) => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    useFrameworkRevision(true);
    const comments = TestBed.inject(MktgDocumentCommentsService);
    vi.spyOn(comments, 'loaded').mockReturnValue(true);
    vi.spyOn(comments, 'selectedScope').mockReturnValue({
      projectUid: PROJECT.uid,
      agentKey: 'foundation-message',
      documentId: 'living',
      revisionId: LATEST.id,
    });
    await render('/documents/foundation-message/living');
    const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
    const loaded = component['view']();
    if (!loaded) throw new Error('Missing open synthetic framework');
    expect(component['railReady']()).toBe(true);
    const ids = ['mktg-document-view-title', 'mktg-document-view-content', 'mktg-document-view-revisions'];
    const nodes = ids.map(query);
    const tabs = query('mktg-framework-view-tabs');
    const tabsTop = tabs?.getBoundingClientRect().top;
    const readiness = query('mktg-document-view-readiness');
    const readyText = readiness?.textContent;
    expect(tabs && readiness).toBeTruthy();
    let response: MktgDocumentDetailResponse = { ...loaded, runs: [{ ...started('writing'), agentKey: 'foundation-message' }] };
    const remoteMarkdown = loaded.markdown.replace('A vision.', 'A remote vision.');
    store.getDocument.mockImplementation(() => of(response));
    store.getRevision.mockImplementation((_project: string, _agent: string, _document: string, id: string) => {
      const row = response.revisions.find((entry) => entry.id === id);
      if (!row) throw new Error('Missing requested synthetic revision');
      return of({ ...loaded, ...response, revision: row, approval: row.approval, markdown: id === loaded.revision.id ? loaded.markdown : remoteMarkdown });
    });
    const reads = store.getRevision.mock.calls.length;
    await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
    await settle();
    expect(component['remoteRevisionId']()).toBe(loaded.revision.id);
    expect(progressReader().loadRevision()).toBe(false);
    expect(query('mktg-document-view-readiness')).toBe(readiness);
    expect(readiness?.textContent).toBe(readyText);
    expect(query('mktg-framework-view-tabs')).toBe(tabs);
    expect(tabs?.getBoundingClientRect().top).toBe(tabsTop);
    expect(component['view']()?.markdown).toBe(loaded.markdown);
    const approval = approved ? { approvedAt: '2026-10-29T12:00:00Z', approvedBy: { name: 'Synthetic reviewer' } } : null;
    const newer = revision(3, { latest: true, approval, author: { name: 'Synthetic writer' } });
    response = {
      ...response,
      runs: [],
      revisions: [newer, { ...loaded.revision, latest: false }],
      current: { revisionId: newer.id, changedAt: '2026-10-29T12:00:00Z', changedBy: { name: 'Synthetic writer' } },
      approvedCurrent: approved ? { revisionId: newer.id, number: 3 } : null,
    };
    await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
    await settle();
    expect(component['view']()?.revision.id).toBe(loaded.revision.id);
    expect(component['view']()?.markdown).toBe(loaded.markdown);
    expect(component['railReady']()).toBe(true);
    ids.forEach((id, index) => expect(query(id)).toBe(nodes[index]));
    expect(query('mktg-document-view-current-3')).not.toBeNull();
    expect(query('mktg-document-view-readiness')).toBe(readiness);
    expect(readiness?.textContent).toBe(readyText);
    expect(query('mktg-framework-view-tabs')).toBe(tabs);
    expect(tabs?.getBoundingClientRect().top).toBe(tabsTop);
    const currentPill = query('mktg-document-view-current-3');
    expect(currentPill).not.toBeNull();
    expect(query('mktg-document-view-open-3')?.getAttribute('href')).toContain(`revision=${newer.id}`);
    for (let count = 0; count < 2; count++) {
      const before = component['progressRefreshKey']();
      component['onRefreshProgress']();
      await settle();
      expect(component['progressRefreshKey']()).not.toBe(before);
      expect(Number.isFinite(Number(component['progressRefreshKey']()))).toBe(true);
      expect(component['view']()?.revision.id).toBe(loaded.revision.id);
      expect(component['view']()?.markdown).toBe(loaded.markdown);
    }
    expect(store.getRevision.mock.calls.slice(reads)).toHaveLength(0);
    // Choosing Open is the explicit permission to change the viewed body.
    await harness.navigateByUrl(`/documents/foundation-message/living?revision=${newer.id}`, MktgDocumentViewComponent);
    await settle();
    expect(component['remoteRevisionId']()).toBe('');
    expect(component['view']()?.revision.id).toBe(newer.id);
    expect(component['view']()?.markdown).toBe(remoteMarkdown);
  });

  it('loads current once when browser Back removes the historical revision selector, then resumes metadata-only polling', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const history = mockNineRevisionHistory(2);
    const current = history.revisions.find((row) => row.latest);
    const older = history.revisions.find((row) => row.number === 1);
    if (!current || !older) throw new Error('Missing synthetic Back revisions');
    await render('/documents/brand-kit/living?tab=sources');
    const router = TestBed.inject(Router);
    // The harness navigates imperatively instead of bootstrapping the app's browser listener.
    router.initialNavigation();
    const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
    await harness.navigateByUrl(`/documents/brand-kit/living?tab=sources&revision=${older.id}`, MktgDocumentViewComponent);
    await settle();
    expect(component['view']()?.revision.id).toBe(older.id);
    const reads = store.getRevision.mock.calls.length;
    const backNavigation = firstValueFrom(
      router.events.pipe(
        filter((event) => event instanceof NavigationEnd),
        take(1)
      )
    );
    TestBed.inject(Location).back();
    await backNavigation;
    await settle();
    expect(TestBed.inject(Router).url).toBe('/documents/brand-kit/living?tab=sources');
    expect(component['view']()?.revision.id).toBe(current.id);
    expect(store.getRevision).toHaveBeenCalledTimes(reads + 1);
    expect(component['readStoredBody']()).toBe(false);
    const metadataReads = store.getDocument.mock.calls.length;
    await vi.advanceTimersByTimeAsync(2 * MKTG_RUN_POLL.intervalMs);
    await settle();
    expect(store.getDocument.mock.calls.length).toBeGreaterThanOrEqual(metadataReads + 2);
    expect(store.getRevision).toHaveBeenCalledTimes(reads + 1);
    expect(component['view']()?.revision.id).toBe(current.id);
  });

  it.each(['produced', 'approved'])('picks up v4 %s while preserving the approved v3 body', async (event) => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const approval = { approvedAt: '2026-11-02T13:00:00Z', approvedBy: { name: 'Synthetic reviewer' } };
    const viewed = revision(3, { latest: true, approval, format: 'json' });
    let metadata: MktgDocumentDetailResponse = {
      ...detail,
      revisions: [viewed],
      current: { revisionId: viewed.id, changedAt: approval.approvedAt, changedBy: approval.approvedBy },
      approvedCurrent: { revisionId: viewed.id, number: viewed.number },
    };
    store.getDocument.mockImplementation(() => of(metadata));
    store.getRevision.mockReturnValue(of({ ...metadata, revision: viewed, approval, markdown: '# Approved v3', sidecar: null }));
    await render('/documents/brand-kit/living');
    const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
    const reads = store.getRevision.mock.calls.length;
    const next = revision(4, { latest: true, author: { name: 'Synthetic writer' }, approval: event === 'approved' ? approval : null });
    metadata = {
      ...metadata,
      revisions: [next, { ...viewed, latest: false }],
      current: { revisionId: next.id, changedAt: approval.approvedAt, changedBy: approval.approvedBy },
      approvedCurrent: event === 'approved' ? { revisionId: next.id, number: next.number } : null,
    };
    await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
    await settle();
    expect(query('mktg-document-view-revision-4')).not.toBeNull();
    expect(query('mktg-document-view-current-4')).not.toBeNull();
    if (event === 'approved') expect(query('mktg-document-view-meta')?.textContent).toContain('the kit still shows v4, approved by Synthetic reviewer');
    else expect(query('mktg-document-view-meta')?.textContent).not.toContain('the kit still shows');
    expect(query('mktg-document-view-open-4')?.getAttribute('href')).toContain(`revision=${next.id}`);
    expect(component['view']()?.revision.id).toBe(viewed.id);
    expect(component['view']()?.markdown).toBe('# Approved v3');
    await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
    await settle();
    expect(store.getRevision).toHaveBeenCalledTimes(reads);
  });

  it('moves the Current pill through returning approvals and deliberate selection without replacing the viewed body', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const approval = { approvedAt: '2026-11-02T13:00:00Z', approvedBy: { name: 'Synthetic reviewer' } };
    const first = revision(3, { latest: true, approval, format: 'json' });
    let metadata: MktgDocumentDetailResponse = {
      ...detail,
      revisions: [first, revision(2, { format: 'json' }), revision(1, { format: 'json' })],
      current: { revisionId: first.id, changedAt: approval.approvedAt, changedBy: approval.approvedBy },
      approvedCurrent: { revisionId: first.id, number: first.number },
    };
    store.getDocument.mockImplementation(() => of(metadata));
    store.getRevision.mockImplementation((_project: string, _agent: string, _document: string, id: string) => {
      const selected = metadata.revisions.find((row) => row.id === id);
      if (!selected) throw new Error('Missing synthetic pointer-return revision');
      return of({ ...metadata, revision: selected, approval: selected.approval, markdown: `# Revision ${selected.number}`, sidecar: null });
    });
    const move = (number: number) => {
      const selected = metadata.revisions.find((row) => row.number === number);
      if (!selected) throw new Error('Missing synthetic approval destination');
      metadata = {
        ...metadata,
        revisions: metadata.revisions.map((row) => ({ ...row, latest: row.id === selected.id, approval: row.id === selected.id ? approval : row.approval })),
        current: { revisionId: selected.id, changedAt: approval.approvedAt, changedBy: approval.approvedBy },
        approvedCurrent: { revisionId: selected.id, number },
      };
    };
    await render(`/documents/brand-kit/living?revision=${revision(1).id}`);
    const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
    const reads = store.getRevision.mock.calls.length;
    expect(query('mktg-document-view-current-3')).not.toBeNull();
    expect(query('mktg-document-view-meta')?.textContent).toContain('the kit still shows v3, approved by Synthetic reviewer');
    move(2);
    await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
    await settle();
    expect(query('mktg-document-view-current-2')).not.toBeNull();
    expect(query('mktg-document-view-current-3')).toBeNull();
    expect(query('mktg-document-view-meta')?.textContent).toContain('the kit still shows v2, approved by Synthetic reviewer');
    move(3);
    await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
    await settle();
    expect(query('mktg-document-view-current-3')).not.toBeNull();
    expect(query('mktg-document-view-current-2')).toBeNull();
    expect(component['view']()?.revision.id).toBe(revision(1).id);
    expect(store.getRevision).toHaveBeenCalledTimes(reads);
    move(1);
    await harness.navigateByUrl(`/documents/brand-kit/living?revision=${first.id}`, MktgDocumentViewComponent);
    await settle();
    expect(query('mktg-document-view-current-1')).not.toBeNull();
    expect(query('mktg-document-view-meta')?.textContent).toContain('the kit still shows v1, approved by Synthetic reviewer');
    move(3);
    await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
    await settle();
    expect(query('mktg-document-view-current-3')).not.toBeNull();
    expect(query('mktg-document-view-meta')?.textContent).not.toContain('the kit still shows');
    move(1);
    await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
    await settle();
    expect(query('mktg-document-view-current-1')).not.toBeNull();
    expect(query('mktg-document-view-meta')?.textContent).toContain('the kit still shows v1, approved by Synthetic reviewer');
    expect(component['view']()?.revision.id).toBe(first.id);
  });

  it('adds a produced row after the viewed revision becomes approved current', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const approval = { approvedAt: '2026-11-02T13:00:00Z', approvedBy: { name: 'Synthetic reviewer' } };
    const viewed = revision(1, { format: 'json' });
    const current = revision(3, { latest: true, approval, format: 'json' });
    let metadata: MktgDocumentDetailResponse = {
      ...detail,
      revisions: [current, viewed],
      current: { revisionId: current.id, changedAt: approval.approvedAt, changedBy: approval.approvedBy },
      approvedCurrent: { revisionId: current.id, number: current.number },
    };
    store.getDocument.mockImplementation(() => of(metadata));
    store.getRevision.mockReturnValue(of({ ...metadata, revision: viewed, approval: null, markdown: '# Viewed v1', sidecar: null }));
    await render(`/documents/brand-kit/living?revision=${viewed.id}`);
    const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
    expect(query('mktg-document-view-current-3')).not.toBeNull();
    const reads = store.getRevision.mock.calls.length;
    metadata = {
      ...metadata,
      revisions: [
        { ...current, latest: false },
        { ...viewed, latest: true, approval },
      ],
      current: { revisionId: viewed.id, changedAt: approval.approvedAt, changedBy: approval.approvedBy },
      approvedCurrent: { revisionId: viewed.id, number: viewed.number },
    };
    await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
    await settle();
    expect(query('mktg-document-view-current-1')).not.toBeNull();
    expect(component['view']()?.revision.id).toBe(viewed.id);
    const produced = revision(4, { latest: true, author: { name: 'Synthetic writer' } });
    metadata = {
      ...metadata,
      revisions: [produced, ...metadata.revisions.map((row) => ({ ...row, latest: false }))],
      current: { revisionId: produced.id, changedAt: approval.approvedAt, changedBy: { name: 'Synthetic writer' } },
    };
    await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
    await settle();
    expect(query('mktg-document-view-revision-4')).not.toBeNull();
    expect(query('mktg-document-view-open-4')?.getAttribute('href')).toContain(`revision=${produced.id}`);
    expect(component['view']()?.markdown).toBe('# Viewed v1');
    await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
    await settle();
    expect(store.getRevision).toHaveBeenCalledTimes(reads);
  });

  it('keeps the viewed body through pointer moves and lets the Current pill and header name the approved current', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const approval = { approvedAt: '2026-11-02T16:00:00Z', approvedBy: { name: 'Synthetic reviewer' } };
    const revisions = [
      revision(3, { latest: true, approval, format: 'json' }),
      revision(2, { approval, format: 'json' }),
      revision(1, { approval, format: 'json' }),
    ];
    let metadata: MktgDocumentDetailResponse = {
      ...detail,
      revisions,
      approvedCurrent: { revisionId: revisions[0].id, number: 3 },
      current: { revisionId: revisions[0].id, changedAt: approval.approvedAt, changedBy: approval.approvedBy },
    };
    store.getDocument.mockImplementation(() => of(metadata));
    store.getRevision.mockImplementation((_project: string, _agent: string, _document: string, id: string) => {
      const selected = metadata.revisions.find((row) => row.id === id);
      if (!selected) throw new Error('Missing synthetic pointer revision');
      return of({ ...metadata, revision: selected, approval: selected.approval, markdown: '{}', sidecar: kitSidecar() });
    });
    const move = (number: number) => {
      const selected = revisions.find((row) => row.number === number);
      if (!selected) throw new Error('Missing synthetic pointer destination');
      metadata = {
        ...metadata,
        revisions: revisions.map((row) => ({ ...row, latest: row.id === selected.id })),
        approvedCurrent: { revisionId: selected.id, number },
        current: { revisionId: selected.id, changedAt: approval.approvedAt, changedBy: approval.approvedBy },
      };
    };
    await render(`/documents/brand-kit/living?revision=${revisions[2].id}`);
    const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
    expect(query('mktg-document-view-current-3')).not.toBeNull();
    expect(query('mktg-document-view-revision-1')?.textContent).toContain('here');
    expect(query('mktg-document-view-viewed-make-current')?.getAttribute('aria-describedby')).toBe('mktg-document-view-make-current-help');
    const reads = store.getRevision.mock.calls.length;
    const detailReads = store.getDocument.mock.calls.length;
    move(2);
    await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
    await settle();
    expect(store.getDocument).toHaveBeenCalledTimes(detailReads + 1);
    expect(query('mktg-document-view-current-2')).not.toBeNull();
    expect(query('mktg-document-view-current-3')).toBeNull();
    expect(query('mktg-document-view-meta')?.textContent).toContain('the kit still shows v2, approved by Synthetic reviewer');
    await vi.advanceTimersByTimeAsync(2 * MKTG_RUN_POLL.intervalMs);
    await settle();
    expect(store.getRevision).toHaveBeenCalledTimes(reads);
    expect(component['view']()?.revision.id).toBe(revisions[2].id);
    await harness.navigateByUrl(`/documents/brand-kit/living?revision=${revisions[1].id}`, MktgDocumentViewComponent);
    await settle();
    expect(component['view']()?.revision.id).toBe(revisions[1].id);
    expect(query('mktg-document-view-viewed-make-current')).toBeNull();
    expect(query('mktg-document-view-meta')?.textContent).not.toContain('the kit still shows');
  });

  it('names an unknown approver as a project writer in the header', async () => {
    const viewed = revision(1, { format: 'json' });
    const approved = revision(2, { latest: true, format: 'json', approval: { approvedAt: '2026-11-02T17:00:00Z', approvedBy: { name: null } } });
    const metadata = { ...detail, revisions: [approved, viewed], approvedCurrent: { revisionId: approved.id, number: 2 } };
    store.getDocument.mockReturnValue(of(metadata));
    store.getRevision.mockReturnValue(of({ ...metadata, revision: viewed, approval: null, markdown: '{}', sidecar: kitSidecar() }));
    await render(`/documents/brand-kit/living?revision=${viewed.id}`);
    expect(query('mktg-document-view-meta')?.textContent).toContain('approved by a project writer');
  });

  it('picks up an older approval without replacing the viewed body', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const history = mockNineRevisionHistory(3);
    history.revisions.forEach((row) => (row.format = 'json'));
    const older = history.revisions.find((row) => row.number === 1);
    if (!older) throw new Error('Missing synthetic older revision');
    await render('/documents/brand-kit/living');
    const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
    const viewed = component['view']();
    if (!viewed) throw new Error('Missing synthetic viewed revision');
    const reads = store.getRevision.mock.calls.length;
    const content = query('mktg-document-view-content');
    expect(query('mktg-document-view-viewed-make-current')).toBeNull();
    const approval = { approvedAt: '2026-11-02T12:00:00Z', approvedBy: { name: 'Synthetic reviewer' } };
    store.getDocument.mockReturnValue(
      of({
        ...history,
        revisions: history.revisions.map((row) => ({ ...row, latest: row.id === older.id, approval: row.id === older.id ? approval : row.approval })),
        current: { revisionId: older.id, changedAt: approval.approvedAt, changedBy: approval.approvedBy },
        approvedCurrent: { revisionId: older.id, number: older.number },
      })
    );
    await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
    await settle();
    expect(query('mktg-document-view-meta')?.textContent).toContain('the kit still shows v1, approved by Synthetic reviewer');
    expect(query('mktg-document-view-open-1')?.getAttribute('href')).toContain(`revision=${older.id}`);
    expect(component['view']()?.revision.id).toBe(viewed.revision.id);
    expect(component['view']()?.markdown).toBe(viewed.markdown);
    expect(query('mktg-document-view-content')).toBe(content);
    const restoreCurrent = query('mktg-document-view-viewed-make-current');
    expect(restoreCurrent).not.toBeNull();
    expect(query('mktg-document-view-current-1')).not.toBeNull();
    await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
    await settle();
    expect(query('mktg-document-view-viewed-make-current')).toBe(restoreCurrent);
    expect(store.getRevision).toHaveBeenCalledTimes(reads);
  });

  it('shows only the produced row on initial read and leaves the DOM untouched on no-change polls', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    useFrameworkRevision(true, revision(3, { author: { name: 'Synthetic writer' } }));
    await render('/documents/foundation-message/living');
    const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
    const snapshot = component['runDetail']();
    store.getDocument.mockImplementation(() => of(structuredClone(snapshot)));
    const records: MutationRecord[] = [];
    const observer = new MutationObserver((batch) => records.push(...batch));
    const root = harness.routeNativeElement;
    if (!root) throw new Error('Missing document root');
    observer.observe(root, { subtree: true, childList: true, characterData: true, attributes: true });
    try {
      const reads = store.getDocument.mock.calls.length;
      await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs * 2);
      await settle();
      records.push(...observer.takeRecords());
      expect(store.getDocument).toHaveBeenCalledTimes(reads + 2);
      expect(records).toEqual([]);
    } finally {
      observer.disconnect();
    }
  });

  it('coalesces visible plus focus into one return read, with no reads while hidden', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    useFrameworkRevision(true);
    await render('/documents/foundation-message/living');
    const visibility = vi.spyOn(document, 'visibilityState', 'get');
    try {
      const reads = store.getDocument.mock.calls.length;
      window.dispatchEvent(new Event('focus'));
      await vi.advanceTimersByTimeAsync(VISIBILITY_POLL_WAKE_DEBOUNCE_MS);
      await settle();
      expect(store.getDocument).toHaveBeenCalledTimes(reads + 1);
      visibility.mockReturnValue('hidden');
      document.dispatchEvent(new Event('visibilitychange'));
      await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs * 2);
      await settle();
      expect(store.getDocument).toHaveBeenCalledTimes(reads + 1);
      visibility.mockReturnValue('visible');
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('focus'));
      await vi.advanceTimersByTimeAsync(VISIBILITY_POLL_WAKE_DEBOUNCE_MS);
      await settle();
      expect(store.getDocument).toHaveBeenCalledTimes(reads + 2);
    } finally {
      visibility.mockRestore();
    }
  });

  it('refreshes the viewed revision approval state in place when that revision becomes current', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    useFrameworkRevision(true);
    await render('/documents/foundation-message/living');
    const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
    const loaded = component['view']();
    if (!loaded) throw new Error('Missing synthetic draft');
    const approval = { approvedAt: '2026-10-29T12:00:00Z', approvedBy: { name: 'Synthetic reviewer' } };
    store.getDocument.mockReturnValue(
      of({ ...loaded, revisions: [{ ...loaded.revision, approval }], approvedCurrent: { revisionId: loaded.revision.id, number: loaded.revision.number } })
    );
    const content = query('mktg-document-view-content');
    await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
    await settle();
    expect(query('mktg-document-view-content')).toBe(content);
    expect(query('mktg-document-view-approval-state')?.textContent?.trim()).toBe('Approved');
    expect(query('mktg-document-view-approve')).toBeNull();
  });

  it('keeps content and an accepted approval alive through progressive refresh', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const response = faqResponse();
    const pending = new Subject<MktgRevisionResponse>();
    store.getDocument.mockReturnValue(of({ ...response, runs: [{ ...started('writing'), agentKey: 'faq' }] }));
    store.getRevision.mockImplementation(() => of({ ...response }));
    store.approveRevision.mockReturnValue(pending);
    await render('/documents/faq/living');
    const content = query('mktg-document-view-faq');
    expect(content).not.toBeNull();
    query('mktg-document-view-approve')?.querySelector('button')?.click();
    await settle();
    await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
    await settle();
    expect(store.getDocument.mock.calls.length).toBeGreaterThan(1);
    expect(query('mktg-document-view-faq')).toBe(content);
    expect(pending.observed).toBe(true);
    expect(query('mktg-document-view-approve')?.querySelector('button')?.disabled).toBe(true);
    const approval = { approvedAt: '2026-10-19T10:00:00Z', approvedBy: null };
    pending.next({ ...response, approval, revision: { ...response.revision, approval }, approvedCurrent: { revisionId: LATEST.id, number: 2 } });
    pending.complete();
    await settle();
    expect(query('mktg-document-view-approval-state')?.textContent?.trim()).toBe('Approved');
    expect(query('mktg-document-view-approve')).toBeNull();
  });

  it('does not consume or resume a creator hand-off before initial identity resolution', async () => {
    viewer.set(undefined);
    await render('/documents/brand-kit/living?generation=synthetic-handoff');
    expect(store.getDocument).toHaveBeenCalled();
    expect(TestBed.inject(MktgRunAttemptService).consume).not.toHaveBeenCalled();
    expect(TestBed.inject(MktgAgentRunService).resume).not.toHaveBeenCalled();
    viewer.set({ sub: 'synthetic-resolved-subject' });
    await settle();
    expect(TestBed.inject(MktgRunAttemptService).consume).toHaveBeenCalledExactlyOnceWith('synthetic-handoff', PROJECT.uid, BRAND_KIT.catalogAgentId);
  });

  it('keeps approval subscribed across an unrelated request recomputation', async () => {
    const response = faqResponse();
    const pending = new Subject<MktgRevisionResponse>();
    store.getRevision.mockReturnValue(of(response));
    store.approveRevision.mockReturnValue(pending);
    await render(`/documents/faq/living?revision=${LATEST.id}`);
    query('mktg-document-view-approve')?.querySelector('button')?.click();
    await settle();
    activeContext.set({ ...PROJECT });
    await settle();
    expect(pending.observed).toBe(true);
    const approval = { approvedAt: '2026-10-19T10:00:00Z', approvedBy: null };
    pending.next({ ...response, approval, revision: { ...response.revision, approval }, approvedCurrent: { revisionId: LATEST.id, number: 2 } });
    pending.complete();
    await settle();
    expect(query('mktg-document-view-approval-state')?.textContent?.trim()).toBe('Approved');
    expect(query('mktg-document-view-approve')).toBeNull();
  });

  it('lets approval finish after navigation without replacing the newly opened revision', async () => {
    const response = faqResponse();
    const pending = new Subject<MktgRevisionResponse>();
    store.getRevision.mockReturnValueOnce(of(response));
    store.approveRevision.mockReturnValue(pending);
    await render(`/documents/faq/living?revision=${LATEST.id}`);
    query('mktg-document-view-approve')?.querySelector('button')?.click();
    await settle();
    await harness.navigateByUrl(`/documents/brand-kit/living?revision=${OLDER.id}`);
    await settle();
    expect(pending.observed).toBe(true);
    pending.next(response);
    pending.complete();
    await settle();
    expect(query('mktg-document-view-title')?.textContent).toContain('Brand kit');
    expect(query('mktg-document-view-revision-chip')?.textContent).toContain('Revision 1');
    expect(TestBed.inject(MktgDependencyService).notifyDocumentsChanged).toHaveBeenCalledWith(PROJECT.uid);
  });

  it('renders the catalog Run again href for both the framework and native FAQ', async () => {
    useFrameworkRevision();
    await render('/project/mktg-os-agents/documents/foundation-message/living?project=testorbit');
    expect(query('mktg-document-view-live-state')?.textContent).toBe('Ready — 1 gap.');
    expect(query('mktg-document-view-run-again')?.getAttribute('href')).toBe('/project/mktg-os-agents/foundation-setup?project=testorbit&mode=new');
    store.getRevision.mockReturnValue(of(faqResponse()));
    await harness.navigateByUrl(`/project/mktg-os-agents/documents/faq/living?project=testorbit&revision=${LATEST.id}`);
    await settle();
    expect(query('mktg-document-view-live-state')?.textContent).toBe('Ready.');
    expect(query('mktg-document-view-run-again')?.getAttribute('href')).toBe('/project/mktg-os-agents/faq?project=testorbit&mode=new');
  });

  it('blocks a second approval after navigation until the first write finalizes', async () => {
    const first = faqResponse();
    const second = { ...first, revision: revision(3, { format: 'json' }) };
    const older = new Subject<MktgRevisionResponse>();
    const newer = new Subject<MktgRevisionResponse>();
    store.getRevision.mockImplementation((_project: string, _agent: string, _document: string, id: string) => of(id === first.revision.id ? first : second));
    store.approveRevision.mockReturnValueOnce(older).mockReturnValueOnce(newer);
    await render(`/documents/faq/living?revision=${first.revision.id}`);
    query('mktg-document-view-approve')?.querySelector('button')?.click();
    await settle();
    await harness.navigateByUrl(`/documents/faq/living?revision=${second.revision.id}`);
    await settle();
    query('mktg-document-view-approve')?.querySelector('button')?.click();
    await settle();
    const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
    component['onApprove']();
    expect(newer.observed).toBe(false);
    expect(query('mktg-document-view-approve')?.querySelector('button')?.disabled).toBe(true);
    expect(store.approveRevision).toHaveBeenCalledTimes(1);
    older.complete();
    await settle();
    expect(query('mktg-document-view-approve')?.querySelector('button')?.disabled).toBe(false);
    query('mktg-document-view-approve')?.querySelector('button')?.click();
    await settle();
    expect(newer.observed).toBe(true);
    expect(store.approveRevision).toHaveBeenCalledTimes(2);
    newer.error(new HttpErrorResponse({ status: 500 }));
    await settle();
    expect(query('mktg-document-view-approve')?.querySelector('button')?.disabled).toBe(false);
  });

  it.each([0, 500])('announces an unconfirmed outcome and keeps the Draft on approval error %s', async (statusCode) => {
    store.getRevision.mockReturnValue(of(faqResponse()));
    store.approveRevision.mockReturnValue(throwError(() => new HttpErrorResponse({ status: statusCode })));
    await render(`/documents/faq/living?revision=${LATEST.id}`);
    const status = query('mktg-document-view-saving-status');
    query('mktg-document-view-approve')?.querySelector('button')?.click();
    await settle();
    const message = 'The approval could not be confirmed. Reload to see the current state before trying again.';
    expect(query('mktg-document-view-approval-error')?.textContent).toContain(message);
    expect(query('mktg-document-view-saving-status')).toBe(status);
    expect(status?.textContent).toBe(message);
    expect(query('mktg-document-view-approval-state')?.textContent?.trim()).toBe('Draft');
    expect(query('mktg-document-view-approve')?.querySelector('button')?.disabled).toBe(false);
  });

  it.each(['reader', 'impersonation'])('omits the approval action for %s', async (mode) => {
    projectLookup.mockReturnValue(of({ writer: mode !== 'reader' }));
    impersonating.set(mode === 'impersonation');
    store.getRevision.mockReturnValue(of(faqResponse()));
    await render(`/documents/faq/living?revision=${LATEST.id}`);
    expect(query('mktg-document-view-approve')).toBeNull();
    expect(query('mktg-document-view-saving-status')?.getAttribute('aria-live')).toBe('polite');
  });

  it('omits Approve for a legacy-only pre-revision Markdown document', async () => {
    const type = MKTG_DOCUMENT_TYPES.find((entry) => entry.agentKey === 'icp');
    if (!type) throw new Error('Missing synthetic Markdown type');
    const legacy = revision(1, { id: `legacy-${'a'.repeat(64)}`, origin: 'legacy', latest: true });
    store.getRevision.mockReturnValue(of({ ...revisionResponse(legacy), type, revisions: [legacy] }));
    await render(`/documents/icp/living?revision=${legacy.id}`);
    expect(harness.routeNativeElement?.querySelector('lfx-markdown-renderer')).not.toBeNull();
    expect(query('mktg-document-view-approve')).toBeNull();
    expect(store.approveRevision).not.toHaveBeenCalled();
  });

  it('keeps a legacy Brand Kit unsupported without Markdown fallback or approval', async () => {
    const legacy = revision(1, { id: `legacy-${'a'.repeat(64)}`, origin: 'legacy', latest: true });
    store.getRevision.mockReturnValue(of({ ...revisionResponse(legacy), revisions: [legacy] }));
    await render(`/documents/brand-kit/living?revision=${legacy.id}`);
    expect(query('mktg-document-view-unsupported-asset')).not.toBeNull();
    expect(harness.routeNativeElement?.querySelector('lfx-markdown-renderer')).toBeNull();
    expect(query('mktg-document-view-approve')).toBeNull();
    expect(store.approveRevision).not.toHaveBeenCalled();
  });

  it('preserves the exact pointer-contention message for inline approval retry', async () => {
    const message = 'The document changed while making a revision current. Reload and try again.';
    store.getRevision.mockReturnValue(of(faqResponse()));
    store.approveRevision.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 412, error: { error: message, code: 'PRECONDITION_FAILED' } })));
    await render(`/documents/faq/living?revision=${LATEST.id}`);
    query('mktg-document-view-approve')?.querySelector('button')?.click();
    await settle();
    expect(query('mktg-document-view-approval-error')?.textContent?.trim()).toBe(message);
    expect(query('mktg-document-view-approval-state')?.textContent?.trim()).toBe('Draft');
    expect(query('mktg-document-view-approve')?.querySelector('button')?.disabled).toBe(false);
  });

  it('says the document has no such revision on a 404', async () => {
    store.getRevision.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 404 })));
    await render('/documents/brand-kit/living?revision=legacy-' + 'f'.repeat(64));

    expect(query('mktg-document-view-title-loading')).toBeNull();
    expect(query('mktg-document-view-title')?.tagName).toBe('H1');
    expect(query('mktg-document-view-title')?.textContent?.trim()).toBe('Document');
    expect(query('mktg-document-view-error')?.textContent).toContain('This document has no such revision.');
    expect(query('mktg-document-view-document')).toBeNull();
  });

  it.each([401, 403])('asks for write access on a %s', async (status) => {
    store.getDocument.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status })));
    await render('/documents/icp/living');

    expect(query('mktg-document-view-error')?.textContent).toContain('You need write access to this project');
    expect(store.getRevision).not.toHaveBeenCalled();
  });

  it('preserves the opened body-derived status when Make current refreshes bounded summaries', async () => {
    const status = `Draft — ${'x'.repeat(300)}`;
    const opened = { ...LATEST, status };
    store.getRevision.mockReturnValue(of(revisionResponse(opened)));
    store.restoreRevision.mockReturnValue(
      of({
        ...detail,
        revisions: [{ ...LATEST, latest: false, status: status.slice(0, 199) + '…' }, RESTORED],
        revision: RESTORED,
      })
    );
    await render(`/documents/brand-kit/living?revision=${LATEST.id}`);
    query('mktg-document-view-restore-1')?.click();
    await settle();
    expect(store.restoreRevision).toHaveBeenCalledWith('proj-1', 'brand-kit', 'living', OLDER.id, { expectedCurrentId: LATEST.id });
    expect(query('mktg-document-view-revision-chip')?.textContent).toContain(status);
    expect(query('mktg-document-view-revision-chip')?.textContent).not.toContain('Current');
  });

  it('shows approved/current, approved/noncurrent and Draft states independently in the revision rows', async () => {
    const approval = { approvedAt: '2026-10-19T10:00:00Z', approvedBy: { name: 'Project writer' } };
    const draft = revision(3);
    const current = revision(2, { latest: true, approval });
    const historical = revision(1, { approval: { ...approval, approvedBy: null } });
    store.getRevision.mockReturnValue(
      of({ ...revisionResponse(draft), revisions: [draft, current, historical], approvedCurrent: { revisionId: current.id, number: 2 } })
    );
    await render(`/documents/brand-kit/living?revision=${draft.id}`);
    expect(query('mktg-document-view-revision-label-2')?.textContent).toContain('Approved');
    expect(query('mktg-document-view-current-2')).not.toBeNull();
    expect(query('mktg-document-view-revision-label-2')?.textContent).toBe('v2 · Approved · 13 Oct · Current');
    expect(query('mktg-document-view-revision-label-1')?.textContent).toContain('Approved');
    expect(query('mktg-document-view-current-1')).toBeNull();
    expect(query('mktg-document-view-revision-label-1')?.textContent).toBe('v1 · Approved · 13 Oct');
    expect(query('mktg-document-view-revision-label-3')?.textContent).toContain('Draft');
    expect(query('mktg-document-view-revision-label-3')?.textContent).not.toContain('approved by');
  });

  it('omits a missing date and its separator from the revision label', async () => {
    const opened = { ...LATEST, createdAt: null };
    store.getRevision.mockReturnValue(of({ ...revisionResponse(opened), revisions: [opened, OLDER] }));
    await render(`/documents/brand-kit/living?revision=${LATEST.id}`);
    expect(query('mktg-document-view-revision-label-2')?.textContent).toBe('v2 · Draft · Current');
  });

  it('makes the open revision current without adding one', async () => {
    await render(`/documents/brand-kit/living?revision=${OLDER.id}`);

    query('mktg-document-view-viewed-make-current')?.click();
    await settle();

    expect(store.restoreRevision).toHaveBeenCalledWith('proj-1', 'brand-kit', 'living', OLDER.id, { expectedCurrentId: LATEST.id });
    expect(TestBed.inject(MktgDependencyService).notifyDocumentsChanged).toHaveBeenCalledWith(PROJECT.uid);
    expect(TestBed.inject(Router).url).toContain(`revision=${OLDER.id}`);
    expect(query('mktg-document-view-revision-chip')?.textContent).toContain('Revision 1 of 2');
    expect(query('mktg-document-view-notice')?.textContent).toContain('Revision 1 is now current. No revision was added.');
    expect(query('mktg-document-view-saving-status')?.textContent).toBe('');
    expect(query('mktg-document-view-viewed-make-current')).toBeNull();
    expect(query('mktg-document-view-current-since-1')).toBeNull();
    expect(query('mktg-document-view-current-1')?.textContent).toBe('Current');
    expect(query('mktg-document-view-current-since-2')).toBeNull();
    await harness.navigateByUrl(`/documents/brand-kit/living?revision=${LATEST.id}`);
    await settle();
    expect(query('mktg-document-view-notice')).toBeNull();
  });

  it('keeps an in-flight write subscribed when the page is destroyed', async () => {
    const pending = new Subject<unknown>();
    store.restoreRevision.mockReturnValue(pending);
    await render(`/documents/brand-kit/living?revision=${OLDER.id}`);
    const status = query('mktg-document-view-saving-status');
    expect(status?.getAttribute('role')).toBe('status');
    expect(status?.textContent).toBe('');
    query('mktg-document-view-viewed-make-current')?.click();
    await settle();
    expect(status?.textContent).toBe('Saving revision 1…');
    expect(status?.closest('[aria-busy]')).toBeNull();
    expect(query('mktg-document-view-viewed-make-current')?.textContent?.trim()).toBe('Saving…');
    expect((query('mktg-document-view-viewed-make-current') as HTMLButtonElement | null)?.disabled).toBe(true);
    expect(pending.observed).toBe(true);
    harness.fixture.destroy();
    expect(pending.observed).toBe(true);
    pending.next({ ...detail, revision: RESTORED });
    pending.complete();
  });

  it('distinguishes a missing document from a missing revision', async () => {
    store.getDocument.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404, error: { code: 'MKTG_DOCUMENT_NOT_FOUND' } })));
    await render('/documents/brand-kit/living');
    expect(query('mktg-document-view-error')?.textContent).toContain('This document could not be found.');
  });

  it('keeps the revision and lets the user retry when a restore fails', async () => {
    store.restoreRevision.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500 })));
    await render(`/documents/brand-kit/living?revision=${OLDER.id}`);

    query('mktg-document-view-viewed-make-current')?.click();
    await settle();

    expect(query('mktg-document-view-error')?.textContent).toContain('The revision could not be made current. Reload to check its state, then try again.');
    expect(TestBed.inject(Router).url).toContain(`revision=${OLDER.id}`);
    expect((query('mktg-document-view-viewed-make-current') as HTMLButtonElement | null)?.disabled).toBe(false);
    expect(query('mktg-document-view-saving-status')?.textContent).toBe('');
  });
  it('renders a Brand Kit revision on the kit’s web view, in the content column, from its sidecar — the book for print only, not the Markdown, not the framework view', async () => {
    const approval = { approvedAt: '2026-10-19T10:00:00Z', approvedBy: null };
    const approved = { ...LATEST, approval };
    store.getRevision.mockReturnValue(
      of({ ...revisionResponse(approved), approval, approvedCurrent: { revisionId: approved.id, number: approved.number }, sidecar: kitSidecar() })
    );

    await render('/documents/brand-kit/living');

    expect(query('mktg-document-view-live-state')?.textContent).toBe('Ready.');
    expect(query('mktg-document-view-brand-kit')).not.toBeNull();
    const panel = harness.routeDebugElement?.query(By.directive(MktgCommentsPanelComponent)).componentInstance as MktgCommentsPanelComponent | undefined;
    expect(panel?.scope()).toEqual({ projectUid: PROJECT.uid, agentKey: 'brand-kit', documentId: 'living', revisionId: LATEST.id });
    expect(panel?.content()).toMatchObject({ chapters: kitSidecar()['chapters'], kit: kitSidecar()['kit'] });
    expect(harness.routeDebugElement?.query(By.directive(MktgSlidesExportComponent)).componentInstance.viewingDraft()).toBe(false);
    expect(query('mktg-comments-panel')?.closest('[aria-label="Revision details"]')).not.toBeNull();
    expect(query('mktg-document-view-framework')).toBeNull();
    expect(query('mktg-document-view-document')).toBeNull();
    expectContentColumn('brand-kit-web-view');
    expect(query('brand-kit-web-view-title')).toBeNull();
    expect(query('mktg-document-view-version')?.textContent?.trim()).toBe(`v${LATEST.number}`);
    expect(query('mktg-document-view-brand-kit')?.parentElement?.parentElement?.className).toContain('@[800px]:grid-cols');
    expect(query('brand-kit-web-view-print')?.className).toContain('lfx-brand-kit-print-only');
    // Only a framework's print reads the project's kit: the kit is its own brand.
    expect(resolveBrandKit).not.toHaveBeenCalled();
    // Export to Google Slides reads this revision of the document, and its last export is looked up.
    expect(query('brand-kit-web-view-export-slides')?.querySelector('button')?.disabled).toBe(false);
    expect(slidesExport.last).toHaveBeenCalledWith({ project: 'proj-1', agentKey: 'brand-kit', documentId: 'living' });
  });

  it('a newer Draft shows the export explanation instead of exporting the approved current', async () => {
    const approval = { approvedAt: '2026-10-19T10:00:00Z', approvedBy: { name: 'Project writer' } };
    const approved = revision(1, { latest: true, approval });
    const draft = revision(3, { latest: false });
    const approvedCurrent = { revisionId: approved.id, number: 1 };
    const revisions = [draft, approved];
    const selected = {
      ...revisionResponse(draft),
      revisions,
      approvedCurrent,
      sidecar: kitSidecar({ ...brandKitTestRevision(), projectName: 'Synthetic draft only' }),
    };
    store.getRevision.mockReturnValue(of(selected));
    store.getApprovedRevision.mockReturnValue(of({ ...revisionResponse(approved), approval, revisions, approvedCurrent, sidecar: kitSidecar() }));
    await render(`/documents/brand-kit/living?revision=${draft.id}`);
    expect(query('mktg-document-view-version')?.textContent).toContain('v3');
    expect(query('mktg-document-view-approval-state')?.textContent?.trim()).toBe('Draft');
    expect(harness.routeDebugElement?.query(By.directive(MktgSlidesExportComponent)).componentInstance.viewingDraft()).toBe(true);
    expect(query('mktg-document-view-meta')?.textContent).toContain('the kit still shows v1, approved by Project writer');
    expect(query('mktg-brand-kit-print')?.getAttribute('data-revision')).toBe('V1.0');
    expect(query('brand-kit-web-view-print')?.textContent).not.toContain('Synthetic draft only');
    expect(query('brand-kit-web-view-export-slides')).toBeNull();
    expect(query('brand-kit-web-view-download-pdf')).toBeNull();
    expect(query('brand-kit-web-view-approval-required')?.textContent).toContain('Export is available once this version is approved');
    expect(slidesExport.last).toHaveBeenCalledExactlyOnceWith({ project: 'proj-1', agentKey: 'brand-kit', documentId: 'living' });
    expect(slidesExport.start).not.toHaveBeenCalled();
  });

  it.each([true, false])('passes the viewed framework Draft state (%s) through to its export panel', async (viewingDraft) => {
    useFrameworkRevision(viewingDraft);
    await render('/documents/foundation-message/living');
    expect(harness.routeDebugElement?.query(By.directive(MktgSlidesExportComponent)).componentInstance.viewingDraft()).toBe(viewingDraft);
    const actions = query('mktg-document-view-title-actions');
    expect(actions?.querySelector('[data-testid="mktg-document-view-run-again"]')?.textContent?.trim()).toBe('Create a new version');
    expect(query('mktg-framework-view-actions')).toBeNull();
    if (viewingDraft) {
      expect(actions?.querySelector('[data-testid="mktg-framework-view-approval-required"]')?.textContent?.trim()).toBe(
        'Export is available once this version is approved'
      );
      expect(query('mktg-framework-view-download-pdf')).toBeNull();
      const approve = actions?.querySelector<HTMLButtonElement>('[data-testid="mktg-document-view-approve"] button');
      expect(approve?.textContent?.trim()).toBe('Approve');
      expect(approve?.classList.contains('p-button-success')).toBe(false);
      expect(approve?.classList.contains('p-button-sm')).toBe(false);
    } else {
      expect(Array.from(actions?.querySelectorAll('lfx-button') ?? [], (button) => button.textContent?.trim())).toEqual([
        'Export to Google Slides',
        'Download PDF',
      ]);
      expect(query('mktg-framework-view-download-pdf')?.querySelector('button')?.classList.contains('p-button-outlined')).toBe(false);
      expect(query('mktg-framework-view-export-slides')?.querySelector('button')?.classList.contains('p-button-outlined')).toBe(true);
    }
  });

  it.each(['foundation-message', 'brand-kit'] as const)(
    'does not insert approved-current loading above %s tabs during a metadata-only re-read',
    async (agentKey) => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
      const approval = { approvedAt: '2026-10-29T12:00:00Z', approvedBy: { name: 'Synthetic reviewer' } };
      if (agentKey === 'foundation-message') useFrameworkRevision();
      else {
        const selected = { ...LATEST, format: 'json' as const, approval };
        const response = { ...revisionResponse(selected), approval, sidecar: kitSidecar(), approvedCurrent: { revisionId: selected.id, number: 2 } };
        store.getDocument.mockReturnValue(of(response));
        store.getRevision.mockReturnValue(of(response));
      }
      const comments = TestBed.inject(MktgDocumentCommentsService);
      vi.spyOn(comments, 'loaded').mockReturnValue(true);
      vi.spyOn(comments, 'selectedScope').mockReturnValue({ projectUid: PROJECT.uid, agentKey, documentId: 'living', revisionId: LATEST.id });
      await render(`/documents/${agentKey}/living`);
      const component = harness.routeDebugElement?.componentInstance as MktgDocumentViewComponent;
      const loaded = component['view']();
      if (!loaded) throw new Error('Missing synthetic approved view');
      const tabsId = agentKey === 'foundation-message' ? 'mktg-framework-view-tabs' : 'brand-kit-web-view-tabs';
      const tabs = query(tabsId);
      expect(tabs).not.toBeNull();
      const top = tabs?.getBoundingClientRect().top;
      const pending = new Subject<MktgRevisionResponse>();
      store.getApprovedRevision.mockReturnValue(pending);
      const newer = { ...loaded.revision, id: revision(3).id, number: 3, approval };
      const next = { ...loaded, revisions: [newer, { ...loaded.revision, latest: false }], approvedCurrent: { revisionId: newer.id, number: 3 } };
      store.getDocument.mockReturnValue(of(next));
      await vi.advanceTimersByTimeAsync(MKTG_RUN_POLL.intervalMs);
      await settle();
      expect(pending.observed).toBe(true);
      expect(component['approvedView']().loading).toBe(true);
      expect(component['approvedReadIsExplicit']()).toBe(false);
      expect(query('mktg-document-view-content')?.textContent).not.toContain('Loading the approved current');
      expect(query(tabsId)).toBe(tabs);
      expect(tabs?.getBoundingClientRect().top).toBe(top);
      pending.next({ ...next, revision: newer, approval });
      pending.complete();
      await settle();
      expect(component['approvedView']().loading).toBe(false);
      expect(query(tabsId)).toBe(tabs);
      expect(tabs?.getBoundingClientRect().top).toBe(top);
    }
  );

  it.each(['loading', 'error'] as const)('keeps approved PDF/Slides disabled while the approved payload is %s', async (state) => {
    useFrameworkRevision();
    store.getApprovedRevision.mockReturnValue(state === 'loading' ? NEVER : throwError(() => new HttpErrorResponse({ status: 500 })));
    await render('/documents/foundation-message/living');
    const text = query('mktg-document-view-framework')?.textContent;
    expect(text).toContain(state === 'loading' ? 'Loading the approved current' : 'The approved current could not be loaded');
    expect(query('mktg-framework-view-download-pdf')?.querySelector('button')?.disabled).toBe(true);
    expect(query('mktg-framework-view-export-slides')?.querySelector('button')?.disabled).toBe(true);
    expect(query('mktg-framework-view-print')).toBeNull();
    expect(slidesExport.last).toHaveBeenCalledExactlyOnceWith({ project: 'proj-1', agentKey: 'foundation-message', documentId: 'living' });
  });

  it('keeps the approved PDF printable while secondary reads hide the screen content', async () => {
    useFrameworkRevision();
    const comments = TestBed.inject(MktgDocumentCommentsService);
    vi.spyOn(comments, 'loaded').mockReturnValue(false);
    slidesExport.last.mockReturnValue(NEVER);
    store.listDocuments.mockReturnValue(NEVER);
    await render('/documents/foundation-message/living');
    const content = query('mktg-document-view-content');
    expect(content?.classList.contains('hidden')).toBe(true);
    expect(content?.classList.contains('print:block')).toBe(true);
    expect(query('mktg-framework-view-print')?.closest('[data-testid="mktg-document-view-content"]')).toBe(content);
    expect(query('mktg-framework-print')?.textContent).toContain('V2.0');
    const download = query('mktg-framework-view-download-pdf')?.querySelector('button');
    expect(download?.disabled).toBe(false);
    download?.click();
    await settle();
    expect(print.printNow).toHaveBeenCalled();
    expect(content?.classList.contains('hidden')).toBe(true);
  });

  it.each([
    ['history', false],
    ['empty', false],
    ['error', false],
    ['history', true],
    ['empty', true],
    ['error', true],
  ] as const)('settles a first %s export-history answer (after the paint cap: %s)', async (answer, afterCap) => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    useFrameworkRevision();
    const comments = TestBed.inject(MktgDocumentCommentsService);
    vi.spyOn(comments, 'loaded').mockReturnValue(true);
    vi.spyOn(comments, 'selectedScope').mockReturnValue({
      projectUid: PROJECT.uid,
      agentKey: 'foundation-message',
      documentId: 'living',
      revisionId: LATEST.id,
    });
    const pendingLast = new Subject<MktgSlidesExportLastResponse>();
    const pendingDownstream = new Subject<MktgDocumentsResponse>();
    slidesExport.last.mockReturnValue(pendingLast);
    store.listDocuments.mockReturnValue(pendingDownstream);
    await render('/documents/foundation-message/living');
    const tabs = query('mktg-framework-view-tabs');
    const panel = query('mktg-slides-export-panel');
    const exporter = query('mktg-framework-view-slides-export');
    const placeholder = query('mktg-slides-export-lookup-loading');
    const content = query('mktg-document-view-content');
    expect(content?.classList.contains('hidden')).toBe(true);
    expect(query('mktg-document-view-content-skeleton')).not.toBeNull();
    expect(placeholder?.closest('[data-testid="mktg-document-view-content"]')).toBe(content);
    expect(tabs).not.toBeNull();
    expect(panel).not.toBeNull();
    expect(exporter?.classList.contains('hidden')).toBe(false);
    expect(placeholder?.classList.contains('h-[1lh]')).toBe(true);
    expect(placeholder?.querySelector('[data-variant="rows"]')).not.toBeNull();
    expect(query('mktg-slides-export-last-link')).toBeNull();
    expect(panel && tabs && panel.compareDocumentPosition(tabs) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    pendingDownstream.next({ project: PROJECT.uid, groups: [] });
    await settle();
    expect(query('mktg-document-view-about')?.classList.contains('hidden')).toBe(true);
    expect(content?.classList.contains('hidden')).toBe(true);
    expect(query('mktg-slides-export-panel')).toBe(panel);
    expect(query('mktg-slides-export-lookup-loading')).toBe(placeholder);
    expect(query('mktg-framework-view-tabs')).toBe(tabs);
    await vi.advanceTimersByTimeAsync(MKTG_DOCUMENT_EXPORT_HISTORY_WAIT_MS - 1);
    await settle();
    expect(content?.classList.contains('hidden')).toBe(true);
    if (afterCap) {
      await vi.advanceTimersByTimeAsync(1);
      await settle();
      expect(content?.classList.contains('hidden')).toBe(false);
      expect(query('mktg-document-view-content-skeleton')).toBeNull();
      expect(query('mktg-document-view-about')?.classList.contains('hidden')).toBe(false);
      expect(exporter?.classList.contains('hidden')).toBe(true);
      expect(query('mktg-slides-export-panel')).toBeNull();
      expect(query('mktg-slides-export-lookup-loading')).toBeNull();
      expect(query('mktg-framework-view-tabs')).toBe(tabs);
    }
    if (answer === 'error') {
      pendingLast.error(new HttpErrorResponse({ status: 503 }));
    } else {
      pendingLast.next({
        last:
          answer === 'empty'
            ? null
            : {
                schema: 'mktg-slides-export/v1',
                project: PROJECT.uid,
                agentKey: 'foundation-message',
                documentId: 'living',
                revisionId: LATEST.id,
                revisionNumber: LATEST.number,
                contentSha256: LATEST.contentSha256,
                mode: 'create',
                deckId: 'SyntheticDeck',
                link: 'https://docs.google.com/presentation/d/SyntheticDeck/edit',
                title: 'Synthetic framework export',
                slideCount: 1,
                assets: ['framework'],
                branded: { kit: false, logo: false, backgrounds: 0, text_colors: 0, fonts: 0, bars: 0, logos: 0, logos_skipped: 0, tables_header: null },
                exportedAt: '2026-10-28T09:39:00Z',
                agentVersion: '1.0.0',
              },
        latestRevision: null,
      });
      pendingLast.complete();
    }
    await settle();
    expect(query('mktg-slides-export-lookup-loading')).toBeNull();
    expect(query('mktg-document-view-content-skeleton')).toBeNull();
    expect(content?.classList.contains('hidden')).toBe(false);
    expect(query('mktg-document-view-about')?.classList.contains('hidden')).toBe(false);
    expect(query('mktg-framework-view-tabs')).toBe(tabs);
    if (answer === 'history') {
      expect(query('mktg-slides-export-panel')).not.toBeNull();
      if (!afterCap) expect(query('mktg-slides-export-panel')).toBe(panel);
      expect(query('mktg-slides-export-last-link')?.textContent).toContain('Open the last export');
      expect(query('mktg-slides-export-last-link')?.getAttribute('href')).toBe('https://docs.google.com/presentation/d/SyntheticDeck/edit');
    } else if (answer === 'error' && afterCap) {
      expect(exporter?.classList.contains('hidden')).toBe(false);
      expect(query('mktg-slides-export-check-again')).toBeNull();
      expect(query('mktg-slides-export-lookup-failed')?.textContent).toContain(MKTG_POLL_RETRYING_TEXT);
    } else {
      expect(exporter?.classList.contains('hidden')).toBe(true);
      expect(query('mktg-slides-export-panel')).toBeNull();
      expect(query('mktg-slides-export-lookup-failed')).toBeNull();
    }
    const settledPanel = query('mktg-slides-export-panel');
    await vi.advanceTimersByTimeAsync(MKTG_DOCUMENT_EXPORT_HISTORY_WAIT_MS);
    await settle();
    if (answer === 'error') {
      expect(exporter?.classList.contains('hidden')).toBe(false);
      expect(query('mktg-slides-export-check-again')).toBeNull();
      expect(query('mktg-slides-export-lookup-failed')?.textContent).toContain(MKTG_POLL_RETRYING_TEXT);
      expect(query('mktg-framework-view-export-slides')?.querySelector('button')?.disabled).toBe(true);
    } else {
      expect(query('mktg-slides-export-panel')).toBe(settledPanel);
    }
    expect(query('mktg-framework-view-tabs')).toBe(tabs);
    expect(content?.classList.contains('hidden')).toBe(false);
    expect(query('mktg-document-view-content-skeleton')).toBeNull();
    expect(slidesExport.start).not.toHaveBeenCalled();
    expect(slidesExport.last).toHaveBeenCalledTimes(1);
  });

  it.each(['destroy', 'scope'] as const)('clears the pending export-history paint timer on %s change', async (change) => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const schedule = vi.spyOn(globalThis, 'setTimeout');
    const cancel = vi.spyOn(globalThis, 'clearTimeout');
    useFrameworkRevision();
    slidesExport.last.mockReturnValue(NEVER);
    await render('/documents/foundation-message/living');
    const timerIndex = schedule.mock.calls.findIndex((call) => call[1] === MKTG_DOCUMENT_EXPORT_HISTORY_WAIT_MS);
    expect(timerIndex).toBeGreaterThanOrEqual(0);
    const timer = schedule.mock.results[timerIndex].value;
    if (change === 'destroy') {
      harness.fixture.destroy();
    } else {
      store.getDocument.mockReturnValue(of(detail));
      store.getRevision.mockReturnValue(of({ ...revisionResponse(LATEST), sidecar: kitSidecar() }));
      await harness.navigateByUrl('/documents/brand-kit/living', MktgDocumentViewComponent);
      await settle();
    }
    expect(cancel).toHaveBeenCalledWith(timer);
    schedule.mockRestore();
    cancel.mockRestore();
  });

  it('empty first lookup: no export line ever shown and tabs settle with the later rail answer', async () => {
    useFrameworkRevision();
    const comments = TestBed.inject(MktgDocumentCommentsService);
    const commentsLoaded = signal(true);
    vi.spyOn(comments, 'loaded').mockImplementation(commentsLoaded);
    vi.spyOn(comments, 'selectedScope').mockReturnValue({
      projectUid: PROJECT.uid,
      agentKey: 'foundation-message',
      documentId: 'living',
      revisionId: LATEST.id,
    });
    const pendingDownstream = new Subject<MktgDocumentsResponse>();
    store.listDocuments.mockReturnValue(pendingDownstream);
    await render('/documents/foundation-message/living');
    const content = query('mktg-document-view-content');
    const tabs = query('mktg-framework-view-tabs');
    expect(content?.classList.contains('hidden')).toBe(true);
    expect(query('mktg-document-view-content-skeleton')).not.toBeNull();
    expect(query('mktg-slides-export-lookup-loading')).toBeNull();
    expect(query('mktg-slides-export-panel')).toBeNull();
    pendingDownstream.next({ project: PROJECT.uid, groups: [] });
    await settle();
    expect(content?.classList.contains('hidden')).toBe(false);
    expect(query('mktg-document-view-content-skeleton')).toBeNull();
    expect(query('mktg-document-view-about')?.classList.contains('hidden')).toBe(false);
    expect(query('mktg-slides-export-panel')).toBeNull();
    expect(query('mktg-framework-view-tabs')).toBe(tabs);
    await settle();
    expect(query('mktg-framework-view-tabs')).toBe(tabs);
    expect(query('mktg-slides-export-panel')).toBeNull();
    commentsLoaded.set(false);
    await settle();
    expect(content?.classList.contains('hidden')).toBe(false);
    expect(query('mktg-document-view-content-skeleton')).toBeNull();
    expect(slidesExport.start).not.toHaveBeenCalled();
  });

  it('settles an empty Brand Kit export lookup before its content and comments first paint', async () => {
    store.getRevision.mockReturnValue(of({ ...revisionResponse(LATEST), sidecar: kitSidecar() }));
    const comments = TestBed.inject(MktgDocumentCommentsService);
    vi.spyOn(comments, 'loaded').mockReturnValue(true);
    vi.spyOn(comments, 'selectedScope').mockReturnValue({
      projectUid: PROJECT.uid,
      agentKey: 'brand-kit',
      documentId: 'living',
      revisionId: LATEST.id,
    });
    const pendingLast = new Subject<MktgSlidesExportLastResponse>();
    slidesExport.last.mockReturnValue(pendingLast);
    await render('/documents/brand-kit/living');
    const content = query('mktg-document-view-content');
    const tabs = query('brand-kit-web-view-tabs');
    expect(content?.classList.contains('hidden')).toBe(true);
    expect(tabs).not.toBeNull();
    expect(query('mktg-document-view-content-skeleton')).not.toBeNull();
    pendingLast.next({ last: null, latestRevision: null });
    pendingLast.complete();
    await settle();
    expect(content?.classList.contains('hidden')).toBe(false);
    expect(query('mktg-document-view-about')?.classList.contains('hidden')).toBe(false);
    expect(query('mktg-slides-export-panel')).toBeNull();
    expect(query('mktg-document-view-content-skeleton')).toBeNull();
    expect(query('brand-kit-web-view-tabs')).toBe(tabs);
    expect(slidesExport.last).toHaveBeenCalledTimes(1);
    expect(slidesExport.start).not.toHaveBeenCalled();
  });

  it('keeps document and last-export reads alive when user context resolves before approved bytes', async () => {
    const pendingApproved = new Subject<MktgRevisionResponse>();
    const pendingLast = new Subject<{ last: null; latestRevision: null }>();
    viewer.set(undefined);
    store.getRevision.mockReturnValue(of({ ...revisionResponse(LATEST), sidecar: kitSidecar(), approvedCurrent: { revisionId: OLDER.id, number: 1 } }));
    store.getApprovedRevision.mockReturnValue(pendingApproved);
    slidesExport.last.mockReturnValue(pendingLast);
    await render(`/documents/brand-kit/living?revision=${LATEST.id}`);
    expect(slidesExport.last).toHaveBeenCalledExactlyOnceWith({ project: PROJECT.uid, agentKey: 'brand-kit', documentId: 'living' });
    expect(pendingLast.observed).toBe(true);
    viewer.set({ sub: 'synthetic-resolved-subject' });
    impersonating.set(true);
    await settle();
    expect(store.getRevision).toHaveBeenCalledTimes(1);
    expect(slidesExport.last).toHaveBeenCalledTimes(1);
    expect(pendingApproved.observed).toBe(true);
    expect(pendingLast.observed).toBe(true);
    expect(query('brand-kit-web-view-export-slides')).toBeNull();
    expect(query('mktg-document-view-approve')).toBeNull();
    pendingLast.next({ last: null, latestRevision: null });
    pendingLast.complete();
  });

  it('shows a draft export explanation instead of disabled PDF and Slides actions', async () => {
    store.getRevision.mockReturnValue(of({ ...revisionResponse(LATEST), sidecar: kitSidecar() }));
    await render('/documents/brand-kit/living');
    expect(query('brand-kit-web-view-print')).toBeNull();
    expect(query('brand-kit-web-view-download-pdf')).toBeNull();
    expect(query('brand-kit-web-view-export-slides')).toBeNull();
    expect(query('brand-kit-web-view-approval-required')?.textContent).toContain('Export is available once this version is approved');
    expect(slidesExport.last).toHaveBeenCalledExactlyOnceWith({ project: 'proj-1', agentKey: 'brand-kit', documentId: 'living' });
  });

  it('renders a Boilerplates revision (JSON content) on the Boilerplates view, in the content column, with the sidecar’s report and word counts', async () => {
    const BOILERPLATES = MKTG_DOCUMENT_TYPES.find((type) => type.agentKey === 'boilerplates') as MktgDocumentType;
    const content = {
      bp: [
        { l: 'One-liner', max: 15, t: 'TestOrbit is the open release toolkit.' },
        { l: '25 words', max: 25, t: 'TestOrbit, a Linux Foundation project, is the open release toolkit.' },
        { l: '50 words', max: 50, t: 'TestOrbit, a Linux Foundation project, is the open release toolkit for platform teams.' },
        { l: '100 words', max: 100, t: 'TestOrbit, a Linux Foundation project. Learn more at testorbit.example.org.' },
      ],
    };
    const jsonRevision = revision(3, { latest: true, format: 'json', status: '' });
    store.getDocument.mockReturnValue(of({ ...detail, type: BOILERPLATES, revisions: [jsonRevision] }));
    store.getRevision.mockReturnValue(
      of({
        ...detail,
        type: BOILERPLATES,
        revisions: [jsonRevision],
        revision: jsonRevision,
        markdown: JSON.stringify(content),
        sidecar: {
          report: { sources_read: ['https://testorbit.example.org'], sources_failed: [], gaps: ['No launch year.'], notes: '' },
          checks: { word_counts: [6, 10, 13, 9], findings: [] },
          mode: 'draft',
        },
      })
    );

    await render('/documents/boilerplates/living');

    expect(query('mktg-document-view-live-state')?.textContent).toBe('Ready — 1 gap.');
    expect(query('mktg-document-view-title')?.textContent).toContain('TestOrbit Boilerplates');
    expect(query('mktg-document-view-document')).toBeNull();
    expect(query('mktg-framework-view')).toBeNull();
    expect(query('mktg-boilerplates-view-title')).toBeNull();
    expect(query('mktg-document-view-version')?.textContent).toContain('v3');
    const runAgain = expectTitleCardRunAgain();
    expect(runAgain.getAttribute('href')).toBe('/mktg-os-agents/boilerplates?project=testorbit&mode=new');
    expect(query('mktg-boilerplates-view-text-0')?.textContent).toContain('TestOrbit is the open release toolkit.');
    expect(query('mktg-boilerplates-view-count-1')?.textContent).toContain('10 / 25 words');
    const panel = harness.routeDebugElement?.query(By.directive(MktgCommentsPanelComponent)).componentInstance as MktgCommentsPanelComponent | undefined;
    expect(panel?.scope()).toEqual({ projectUid: PROJECT.uid, agentKey: 'boilerplates', documentId: 'living', revisionId: jsonRevision.id });
    expect(panel?.content()).toEqual(content);
    expectContentColumn('mktg-boilerplates-view');
    expect(query('mktg-comments-panel')?.closest('[aria-label="Revision details"]')).not.toBeNull();

    harness.routeNativeElement?.querySelector<HTMLButtonElement>('[data-testid="mktg-boilerplates-view-tab-sources"]')?.click();
    await settle();
    expect(query('mktg-boilerplates-view-gaps')?.textContent).toContain('No launch year.');
  });

  it('drops the previous project’s Brand Kit from the print the moment the project changes', async () => {
    useFrameworkRevision();
    // Project 1 has a kit; project 2's kit never resolves while the print is open.
    resolveBrandKit.mockImplementation((uid: string) => (uid === 'proj-1' ? of(brandKitTestRevision()) : NEVER));
    await render('/documents/foundation-message/living');
    await settle();
    const brand = (): string | null | undefined => query('mktg-framework-print')?.getAttribute('data-brand');
    expect(brand()).not.toBe('lf');

    activeContext.set({ uid: 'proj-2', name: 'Other', slug: 'other' });
    await settle();
    expect(resolveBrandKit).toHaveBeenCalledWith('proj-2');
    // Until project 2's kit arrives, the print is in the LF look — never project 1's brand.
    expect(brand() ?? 'lf').toBe('lf');
  });

  it('renders an FAQ revision (JSON content) on the FAQ view, in the content column, flagging what needs an answer', async () => {
    const FAQ = MKTG_DOCUMENT_TYPES.find((type) => type.agentKey === 'faq') as MktgDocumentType;
    const content = {
      faq: [
        [
          'About TestOrbit',
          [
            ['What is TestOrbit?', 'An open release toolkit.', 'Website'],
            ['How much does membership cost?', null, null],
          ],
        ],
      ],
    };
    const jsonRevision = revision(2, { latest: true, format: 'json', status: '' });
    store.getDocument.mockReturnValue(of({ ...detail, type: FAQ, revisions: [jsonRevision] }));
    store.getRevision.mockReturnValue(
      of({
        ...detail,
        type: FAQ,
        revisions: [jsonRevision],
        revision: jsonRevision,
        markdown: JSON.stringify(content),
        sidecar: {
          report: { sources_read: [], sources_failed: [], gaps: ['How much does membership cost?'], notes: '' },
          checks: { findings: [] },
          mode: 'draft',
        },
      })
    );

    await render('/documents/faq/living');

    expect(query('mktg-document-view-title')?.textContent).toContain('TestOrbit FAQ');
    expect(query('mktg-document-view-document')).toBeNull();
    expect(query('mktg-framework-view')).toBeNull();
    expect(query('mktg-document-view-version')?.textContent).toContain('v2');
    expect(query('mktg-faq-view-title')).toBeNull();
    expect(query('mktg-comments-panel')).not.toBeNull();
    expect(query('mktg-faq-view-question-0-0')?.querySelector('lfx-mktg-field-comments')).not.toBeNull();
    expect(query('mktg-faq-view-metadata')).toBeNull();
    expect(harness.routeNativeElement?.querySelector('lfx-mktg-slides-export')).toBeNull();
    expect(query('mktg-faq-view-question-0-0')?.textContent).toContain('An open release toolkit.');
    expect(query('mktg-faq-view-needs-answer-0-1')).not.toBeNull();
    expect(query('mktg-faq-view-unanswered-chip')).toBeNull();
    expect(query('mktg-faq-view-unanswered-open')).toBeNull();
    expect(query('mktg-faq-view-tab-unanswered')?.textContent).toContain('Needs an answer (1)');
    expect(query('mktg-faq-view-unanswered-callout')?.textContent).toContain('1 question needs an answer from your team.');
    expectContentColumn('mktg-faq-view');
  });
});
