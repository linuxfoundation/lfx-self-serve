// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MKTG_DOCUMENT_TYPES, MKTG_FAMILY_EXPORT_API_PATH, MKTG_SLIDES_EXPORT_POLL } from '@lfx-one/shared/constants';
import { MktgFamilyExportResultResponse, MktgFamilyPrintView, MktgRevisionResponse } from '@lfx-one/shared/interfaces';
import { brandKitTestRevision } from '@lfx-one/shared/utils/__fixtures__/brand-kit-revision.fixture';
import { returningRunFixture } from '@lfx-one/shared/utils/__fixtures__/mktg-returning-run.fixture';
import { familyExportMember, familyExportRecord, familyExportStarted } from '@shared/testing/mktg-family-export-test-data';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MktgFamilyExportService } from './mktg-family-export.service';
import boilerplatesEnvelope from '@lfx-one/shared/utils/__fixtures__/boilerplates.envelope.json';
import faqEnvelope from '@lfx-one/shared/utils/__fixtures__/faq-envelope.json';

describe('Family export client', () => {
  const target = { project: 'synthetic-project', familyId: 'positioning-brand' };
  let service: MktgFamilyExportService;
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(MktgFamilyExportService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    http.verify({ ignoreCancelled: true });
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('deduplicates eager lookup but refreshes on request, never turning failed reads into no export', () => {
    service.last(target).subscribe();
    service.last(target).subscribe();
    const request = http.expectOne((request) => request.url === `${MKTG_FAMILY_EXPORT_API_PATH}/last`);
    expect(request.request.params.get('project')).toBe(target.project);
    expect(request.request.params.get('familyId')).toBe(target.familyId);
    request.flush({ last: null, currentMembers: [], skippedMembers: [], stale: false });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const error = vi.fn();
    service.last(target, true).subscribe({ error });
    http.expectOne((request) => request.url.endsWith('/family/last')).flush({}, { status: 500, statusText: 'Synthetic failure' });
    expect(error).toHaveBeenCalled();
  });

  it('passes on who is exporting only as validated display facts, and reads an answer without them as nothing running', () => {
    const read = (body: Record<string, unknown>) => {
      let running: unknown = 'unread';
      service.last(target, true).subscribe((value) => (running = value.running));
      http.expectOne((request) => request.url.endsWith('/family/last')).flush({ last: null, currentMembers: [], skippedMembers: [], stale: false, ...body });
      return running;
    };
    const startedAt = '2026-11-27T10:00:00.000Z';
    expect(read({})).toBeNull();
    expect(read({ running: null })).toBeNull();
    expect(read({ running: { startedBy: 'Dana Example', startedByViewer: false, startedAt } })).toEqual({
      startedBy: 'Dana Example',
      startedByViewer: false,
      startedAt,
    });
    // A name that is an email is dropped, the export is still reported; facts that are not facts report nothing.
    expect(read({ running: { startedBy: 'dana@example.com', startedByViewer: false, startedAt, sessionId: 'never-shown' } })).toEqual({
      startedBy: null,
      startedByViewer: false,
      startedAt,
    });
    expect(read({ running: { startedBy: 'Dana Example', startedByViewer: 'no', startedAt } })).toBeNull();
    expect(read({ running: { startedBy: 'Dana Example', startedByViewer: false, startedAt: 'yesterday' } })).toBeNull();
  });

  it('keeps one run per family after the page leaves and polls the exact signed snapshot to ready', async () => {
    vi.useFakeTimers();
    const run = service.run(target, 'create');
    const subscription = run.subscribe();
    expect(service.run(target, 'update')).toBe(run);
    const start = http.expectOne(`${MKTG_FAMILY_EXPORT_API_PATH}/start`);
    expect(start.request.body).toEqual({ ...target, mode: 'create' });
    start.flush(familyExportStarted());
    subscription.unsubscribe();
    await vi.advanceTimersByTimeAsync(MKTG_SLIDES_EXPORT_POLL.intervalMs);
    const pending = http.expectOne(`${MKTG_FAMILY_EXPORT_API_PATH}/result`);
    expect(pending.request.body.snapshot).toEqual(familyExportStarted().snapshot);
    expect(pending.request.body.ownerToken).toBe('synthetic-token');
    pending.flush({ status: 'pending' });
    const result = vi.fn();
    service.running(target)?.subscribe(result);
    await vi.advanceTimersByTimeAsync(MKTG_SLIDES_EXPORT_POLL.intervalMs);
    http.expectOne(`${MKTG_FAMILY_EXPORT_API_PATH}/result`).flush({ status: 'ready', record: familyExportRecord() });
    expect(result).toHaveBeenLastCalledWith(expect.objectContaining({ result: { status: 'ready', record: familyExportRecord() } }));
    expect(service.running(target)).toBeNull();
  });

  it('bounds a hung poll and returns a timeout instead of an endless spinner', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let result: MktgFamilyExportResultResponse | undefined;
    service.poll(familyExportStarted()).subscribe((value) => (result = value));
    await vi.advanceTimersByTimeAsync(MKTG_SLIDES_EXPORT_POLL.intervalMs);
    http.expectOne(`${MKTG_FAMILY_EXPORT_API_PATH}/result`);
    await vi.advanceTimersByTimeAsync(MKTG_SLIDES_EXPORT_POLL.timeoutMs);
    expect(result).toMatchObject({ status: 'failed', failure: 'timeout' });
  });

  it('uses the shared transient retry and logged permanent-error policy', async () => {
    vi.useFakeTimers();
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const error = vi.fn();
    service.poll(familyExportStarted()).subscribe({ error });
    http.expectNone(`${MKTG_FAMILY_EXPORT_API_PATH}/result`);
    await vi.advanceTimersByTimeAsync(MKTG_SLIDES_EXPORT_POLL.intervalMs);
    http.expectOne(`${MKTG_FAMILY_EXPORT_API_PATH}/result`).flush({}, { status: 503, statusText: 'Synthetic transient failure' });
    expect(warning).toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(MKTG_SLIDES_EXPORT_POLL.intervalMs);
    http.expectOne(`${MKTG_FAMILY_EXPORT_API_PATH}/result`).flush({}, { status: 403, statusText: 'Synthetic refusal' });
    expect(errorLog).toHaveBeenCalledWith('[mktg-slides-export] poll refused', expect.objectContaining({ sessionId: 'synthetic-session' }));
    expect(error).toHaveBeenCalled();
  });

  function approvedKit(): MktgRevisionResponse {
    const type = MKTG_DOCUMENT_TYPES.find((type) => type.agentKey === 'brand-kit');
    if (!type) throw new Error('Missing synthetic type');
    const kit = brandKitTestRevision();
    const member = familyExportMember({ agentKey: 'brand-kit' });
    const approval = { approvedAt: '2026-10-20T00:00:00Z', approvedBy: null };
    const revision = {
      id: member.revisionId,
      number: 1,
      createdAt: null,
      origin: 'generated' as const,
      restoredFromNumber: null,
      intakeMode: 'form' as const,
      status: '',
      contentSha256: member.contentSha256,
      format: 'markdown' as const,
      commentCount: 0,
      latest: true,
      approval,
    };
    return {
      project: target.project,
      type,
      documentId: 'living',
      revisions: [revision],
      current: null,
      approvedCurrent: { revisionId: member.revisionId, number: 1 },
      revision,
      approval,
      markdown: '# Synthetic kit',
      sidecar: {
        contract: 'brand-kit-output/v2',
        project_name: kit.projectName,
        version: 1,
        kit: kit.kit,
        chapters: kit.chapters,
        report: kit.report,
        generated_at: kit.generatedAt,
        inputs: { website_url: kit.websiteUrl },
      },
    };
  }

  it('composes the approved kit book with branded boilerplates and FAQ from the same approved snapshots', () => {
    let view: MktgFamilyPrintView | undefined;
    service
      .printView(
        target,
        (['brand-kit', 'boilerplates', 'faq'] as const).map((agentKey) => familyExportMember({ agentKey })),
        'Synthetic project'
      )
      .subscribe((value) => (view = value));
    const revision = http.expectOne((request) => request.url.includes('/documents/brand-kit/living/revisions/'));
    const kitResponse = approvedKit();
    revision.flush({ ...kitResponse, revision: { ...kitResponse.revision, createdAt: '2026-10-21T10:00:00Z' } });
    for (const [agentKey, envelope, createdAt] of [
      ['boilerplates', boilerplatesEnvelope, '2026-10-28T09:00:00Z'],
      ['faq', faqEnvelope, null],
    ] as const) {
      const type = MKTG_DOCUMENT_TYPES.find((type) => type.agentKey === agentKey);
      const response = approvedKit();
      http
        .expectOne((request) => request.url.includes(`/documents/${agentKey}/living/revisions/`))
        .flush({
          ...response,
          type,
          revision: { ...response.revision, createdAt },
          markdown: JSON.stringify(envelope.content),
          sidecar: envelope,
        });
    }
    expect(view?.boilerplates?.lengths).toHaveLength(4);
    expect(view?.faq?.groups).toHaveLength(2);
    expect(view?.faq?.groups[0].questions[2]).toMatchObject({ answered: false, source: '' });
    expect(view?.boilerplates?.brand.fontStack).toBe(view?.brand.fontStack);
    expect(view?.faq?.brand.source).toBe('kit');
    expect(view?.kit?.projectName).toBe('Project One');
    // The kit's recorded approval reaches the kit renderer as the standalone print's does (its acceptance card, the usage page's report year).
    expect(view?.kitApproval).toEqual({ approvedAt: '2026-10-20T00:00:00Z', approvedBy: null });
    expect(view?.framework).toBeNull();
    expect(view?.fontFamily).toBe('Montserrat');
    // The newest dated member revision names the family PDF; a member without a date is passed over.
    expect(view?.newestRevisionAt).toBe('2026-10-28T09:00:00Z');
    // The book's chapters, in the family's asset order, named from the kit catalogue with the approval as printed and
    // the data date from the run's record (the kit's record has none: its generation date stands in).
    expect(
      view?.documents.map((document) => [document.number, document.agentKey, document.title, document.versionLabel, document.approvedLabel, document.dataLabel])
    ).toEqual([
      ['01', 'brand-kit', 'Brand kit', 'V1.0', '20 Oct 2026', 'figures as of 17 Oct 2026'],
      ['02', 'boilerplates', 'Boilerplates', 'V1.0', '20 Oct 2026', 'figures as of 19 Oct 2026'],
      ['03', 'faq', 'FAQ', 'V1.0', '20 Oct 2026', 'figures as of 19 Oct 2026'],
    ]);
    expect(view?.tagline).toBe('');
    expect(view?.websiteLabel).toBe('one.example.org');
    expect(view?.boilerplatesSources).toEqual(boilerplatesEnvelope.report.sources_read);
    // No framework, no kit line, no colour conflict: nothing for the Sources page to call a disagreement.
    expect(view?.conflicts).toEqual([]);
    // The FAQ's unanswered question is an open item once, although the report's gaps name it too.
    expect(view?.documents[2].openItems).toEqual(['How much does membership cost?']);
  });

  it('reads the kit’s open items as its missing-asset reasons and the gaps no missing asset already states', () => {
    // A kit with a gap but no missing asset is not "nothing left open"; a gap that restates a missing asset prints once (#5344 :179).
    let view: MktgFamilyPrintView | undefined;
    service.printView(target, [familyExportMember({ agentKey: 'brand-kit' })], 'Synthetic project').subscribe((value) => (view = value));
    const response = approvedKit();
    // The report approvedKit() stores, read from its typed source: the response's sidecar is an untyped record.
    const report = brandKitTestRevision().report;
    http
      .expectOne((request) => request.url.includes('/documents/brand-kit/living/revisions/'))
      .flush({
        ...response,
        sidecar: {
          ...response.sidecar,
          report: {
            ...report,
            gaps: ['No stacked logo was provided.', 'No font weights were found.'],
            findings: { sources_failed: [], missing_assets: [{ asset: 'logo_stacked', reason: 'Not in the record' }], warnings: [] },
          },
        },
      });
    expect(view?.documents[0].openItems).toEqual(['Not in the record', 'No font weights were found.']);
  });

  it('keeps an unanswered FAQ question in Still open when the run’s report lists no gap for it', () => {
    let view: MktgFamilyPrintView | undefined;
    service.printView(target, [familyExportMember({ agentKey: 'faq' })], 'Synthetic project').subscribe((value) => (view = value));
    const response = approvedKit();
    http
      .expectOne((request) => request.url.includes('/documents/faq/living/revisions/'))
      .flush({
        ...response,
        type: MKTG_DOCUMENT_TYPES.find((type) => type.agentKey === 'faq'),
        markdown: JSON.stringify(faqEnvelope.content),
        sidecar: { ...faqEnvelope, report: { ...faqEnvelope.report, gaps: [] } },
      });
    expect(view?.faq?.groups[0].questions[2].answered).toBe(false);
    expect(view?.documents[0].openItems).toEqual(['How much does membership cost?']);
  });

  it('hands the framework print its run record, so its Sources & gaps page prints inside the family as it does alone', () => {
    const type = MKTG_DOCUMENT_TYPES.find((type) => type.agentKey === 'foundation-message');
    if (!type) throw new Error('Missing synthetic type');
    const member = familyExportMember({ agentKey: 'foundation-message' });
    const stored = returningRunFixture(type, target.project).revision;
    const approval = { approvedAt: '2026-11-06T09:00:00Z', approvedBy: null };
    const revision = { ...approvedKit().revision, id: member.revisionId, contentSha256: member.contentSha256, approval };
    const report = {
      sources_read: ['Project site'],
      sources_failed: [{ name: 'Annual report', reason: 'timed out' }],
      gaps: ['No published mission statement'],
      notes: '',
    };
    const respond = (sidecar: Record<string, unknown> | null): void => {
      http
        .expectOne((request) => request.url.includes('/documents/foundation-message/living/revisions/'))
        .flush({
          ...stored,
          type,
          revisions: [revision],
          approvedCurrent: { revisionId: member.revisionId, number: 1 },
          revision,
          approval,
          markdown: stored.markdown,
          sidecar,
        });
    };
    let view: MktgFamilyPrintView | undefined;
    service.printView(target, [member], 'Synthetic project').subscribe((value) => (view = value));
    respond({ mode: 'draft', report, checks: { findings: [] }, inputs_record: { date_read: '2026-10-27' } });
    // The same blocks as the standalone print: what was read, what could not be, the gaps; the approval's date; the day the run read.
    expect(view?.framework?.report).toEqual(report);
    expect(view?.framework?.dateReadLabel).toBe('27 Oct 2026');
    expect(view?.framework?.dateLabel).toBe('6 Nov 2026');
    expect(view?.documents.map((document) => [document.agentKey, document.dataLabel, document.openItems])).toEqual([
      ['foundation-message', 'figures as of 27 Oct 2026', ['No published mission statement']],
    ]);
    // A record without a report or a date read: the approval card alone, an empty Data cell, nothing made up.
    let bare: MktgFamilyPrintView | undefined;
    service.printView(target, [member], 'Synthetic project').subscribe((value) => (bare = value));
    respond({ mode: 'draft' });
    expect(bare?.framework?.report).toBeNull();
    expect(bare?.framework?.dateReadLabel).toBe('');
    expect(bare?.documents[0].openItems).toEqual([]);
    expect(bare?.documents[0].dataLabel).toBe('');
  });

  it.each(['boilerplates', 'faq'] as const)('rejects unreadable approved %s instead of silently omitting it', (agentKey) => {
    const error = vi.fn();
    service.printView(target, [familyExportMember({ agentKey })], 'Synthetic project').subscribe({ error });
    http
      .expectOne((request) => request.url.includes(`/documents/${agentKey}/living/revisions/`))
      .flush({
        ...approvedKit(),
        type: MKTG_DOCUMENT_TYPES.find((type) => type.agentKey === agentKey),
        markdown: '{}',
        sidecar: null,
      });
    expect(error).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining('could not be read') }));
  });

  it('rejects a changed approval before PDF composition rather than falling back to draft bytes', () => {
    const error = vi.fn();
    service.printView(target, [familyExportMember({ agentKey: 'brand-kit' })], 'Synthetic project').subscribe({ error });
    http.expectOne((request) => request.url.includes('/documents/brand-kit/living/revisions/')).flush({ ...approvedKit(), approvedCurrent: null });
    expect(error).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining('approved current changed') }));
  });
});
