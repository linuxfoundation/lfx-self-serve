// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { Component, input, output, signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type { FormationLeadSaved, FormationPipelineSummary } from '@lfx-one/shared/interfaces';
import { FormationService } from '@services/formation.service';
import { ProjectContextService } from '@services/project-context.service';
import { defer, NEVER, Observable, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FormationBriefCardComponent } from '../formation-brief-card/formation-brief-card.component';
import { FormationCardComponent } from '../formation-card/formation-card.component';
import { FormationCompaniesSectionComponent } from '../../../formations/components/formation-companies-section/formation-companies-section.component';
import { FormationStatusBlockComponent } from './formation-status-block.component';

@Component({ selector: 'lfx-formation-companies-section', standalone: true, template: '' })
class StubCompaniesComponent {
  public readonly projectUid = input<string>('');
}

@Component({ selector: 'lfx-formation-brief-card', standalone: true, template: '' })
class StubBriefCardComponent {
  public readonly projectUid = input<string>('');
  public readonly projectSlug = input<string>('');
  public readonly canEditRecord = input<boolean>(false);
  public readonly reloadKey = input<number>(0);
  public readonly editDetailsRequested = output<void>();
}

@Component({ selector: 'lfx-formation-card', standalone: true, template: '' })
class StubFormationCardComponent {
  public readonly actionsOnly = input<boolean>(false);
  public readonly canEditRecord = input<boolean>(false);
  public readonly formationLeadSaved = output<FormationLeadSaved>();
  public readonly sourcesSaved = output<void>();
  public readonly onEdit = vi.fn();
}

describe('FormationStatusBlockComponent (#7083)', () => {
  let fixture: ComponentFixture<FormationStatusBlockComponent>;
  const getSummary = vi.fn<(uid: string) => Observable<FormationPipelineSummary>>();
  const summary: FormationPipelineSummary = {
    uid: 'p1',
    slug: 'p',
    stage: 'engaged',
    announcement_date: '2099-01-15T00:00:00Z',
    formation_lead_name: 'Sam Lead',
  };

  const render = async (opts: {
    team?: boolean;
    canEdit?: boolean;
    summaryReadable?: boolean;
    date?: string | null;
    dateReadable?: boolean;
    dateError?: boolean;
    stage?: string;
    contextUid?: WritableSignal<string>;
    project?: WritableSignal<{ uid: string; slug: string; name: string; stage: string }>;
  }): Promise<void> => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [FormationStatusBlockComponent],
      providers: [
        { provide: FormationService, useValue: { getFormationPipelineSummary: getSummary } },
        {
          provide: ProjectContextService,
          useValue: {
            activeContextUid: opts.contextUid ?? signal('p1'),
            activeProject: opts.project ?? signal({ uid: 'p1', slug: 'p', name: 'Project', stage: opts.stage ?? 'Formation - Engaged' }),
            activeProjectAnnouncementDate: signal(opts.date ?? null),
            activeProjectAnnouncementDateLoading: signal(false),
            activeProjectAnnouncementDateReadable: signal(opts.dateReadable ?? false),
            activeProjectAnnouncementDateHasError: signal(opts.dateError ?? false),
          },
        },
      ],
    })
      .overrideComponent(FormationStatusBlockComponent, {
        remove: { imports: [FormationCompaniesSectionComponent, FormationCardComponent, FormationBriefCardComponent] },
        add: { imports: [StubCompaniesComponent, StubFormationCardComponent, StubBriefCardComponent] },
      })
      .compileComponents();
    fixture = TestBed.createComponent(FormationStatusBlockComponent);
    fixture.componentRef.setInput('isFormationTeam', opts.team ?? false);
    fixture.componentRef.setInput('canReadSummary', opts.summaryReadable ?? false);
    fixture.componentRef.setInput('canEdit', opts.canEdit ?? false);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  const q = (id: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${id}"]`);

  beforeEach(() => getSummary.mockReset());

  it('shows the stage, the strip, and the launch from the context for someone who cannot read the summary, without a lead or a request', async () => {
    await render({ date: '2099-01-15T00:00:00Z', dateReadable: true });

    expect(q('formation-status-block-stage')?.textContent).toContain('Engaged');
    expect(q('formation-stage-strip')).not.toBeNull();
    expect(q('formation-status-block-launch')?.textContent).toContain('Expected launch');
    expect(q('formation-status-block-lead')).toBeNull();
    expect(getSummary).not.toHaveBeenCalled();
  });

  it('shows the Formation Lead and the launch from the summary for the formation team or LF staff', async () => {
    getSummary.mockReturnValue(of(summary));
    await render({ summaryReadable: true });

    expect(getSummary).toHaveBeenCalledWith('p1');
    expect(q('formation-status-block-lead')?.textContent).toContain('Sam Lead');
    expect(q('formation-status-block-launch')).not.toBeNull();
  });

  it('leaves the lead and the launch out, never "Not set", when the summary read fails and the context has no date', async () => {
    getSummary.mockReturnValue(throwError(() => new Error('refused')));
    await render({ summaryReadable: true });

    expect(q('formation-status-block-lead')).toBeNull();
    expect(q('formation-status-block-launch')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('Not set');
  });

  it('shows no launch, never "Not set", when the settings read failed', async () => {
    await render({ dateReadable: true, dateError: true });

    expect(q('formation-status-block-launch')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('Not set');
  });

  it('retries a transient summary failure once, then offers Retry that re-reads it', async () => {
    let subscriptions = 0;
    getSummary.mockReturnValue(
      defer(() => {
        subscriptions += 1;
        return throwError(() => new HttpErrorResponse({ status: 503 }));
      })
    );
    await render({ summaryReadable: true });

    expect(subscriptions).toBe(2);
    expect(q('formation-status-block-summary-error')).not.toBeNull();

    getSummary.mockReturnValue(of(summary));
    q('formation-status-block-summary-retry')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(q('formation-status-block-summary-error')).toBeNull();
    expect(q('formation-status-block-lead')?.textContent).toContain('Sam Lead');
  });

  it('shows no error for a refused summary read (4xx)', async () => {
    getSummary.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 403 })));
    await render({ summaryReadable: true });

    expect(getSummary).toHaveBeenCalledTimes(1);
    expect(q('formation-status-block-summary-error')).toBeNull();
  });

  it('mounts the companies section for the formation team only', async () => {
    getSummary.mockReturnValue(of(summary));
    await render({ team: true, summaryReadable: true });
    expect(fixture.nativeElement.querySelector('lfx-formation-companies-section')).not.toBeNull();

    await render({ team: false, summaryReadable: true });
    expect(fixture.nativeElement.querySelector('lfx-formation-companies-section')).toBeNull();
  });

  it('mounts the status brief card for the formation team only, and reloads it after the settings are saved (#7896)', async () => {
    const brief = (): StubBriefCardComponent => fixture.debugElement.query(By.directive(StubBriefCardComponent)).componentInstance;

    await render({ team: false });
    expect(fixture.nativeElement.querySelector('lfx-formation-brief-card')).toBeNull();

    await render({ team: true, canEdit: true });
    expect(brief().projectUid()).toBe('p1');
    expect(brief().projectSlug()).toBe('p');
    expect(brief().canEditRecord()).toBe(true);
    const card: StubFormationCardComponent = fixture.debugElement.query(By.directive(StubFormationCardComponent)).componentInstance;
    brief().editDetailsRequested.emit();
    expect(card.onEdit).toHaveBeenCalledTimes(1);
    card.sourcesSaved.emit();
    fixture.detectChanges();
    expect(brief().reloadKey()).toBe(1);
  });

  it('embeds the card as actions only for everyone, and offers the heading edit button to the formation team alone', async () => {
    const card = (): StubFormationCardComponent => fixture.debugElement.query(By.directive(StubFormationCardComponent)).componentInstance;
    const edit = (): HTMLElement | null => q('formation-card-edit-button');

    await render({ team: true, canEdit: true });
    expect(card().actionsOnly()).toBe(true);
    // A native button, so it is in the tab order and answers Enter and Space.
    expect(edit()?.tagName).toBe('BUTTON');
    expect(edit()?.getAttribute('aria-label')).toBe('Edit formation details');
    expect(edit()?.querySelector('i')?.classList).toContain('fa-pencil');
    edit()!.click();
    expect(card().onEdit).toHaveBeenCalledTimes(1);

    // An auditor or writer outside the team keeps the card (its admin-tool link) but never the edit.
    await render({ team: false, canEdit: true });
    expect(card().actionsOnly()).toBe(true);
    expect(edit()).toBeNull();

    await render({ team: true, canEdit: false });
    expect(edit()).toBeNull();
  });

  it('reserves the Formation Lead slot with a skeleton while the summary loads, for viewers who can read it', async () => {
    getSummary.mockReturnValue(NEVER);
    await render({ summaryReadable: true });
    expect(q('formation-status-block-lead-loading')).not.toBeNull();

    getSummary.mockReturnValue(of(summary));
    await render({ summaryReadable: true });
    expect(q('formation-status-block-lead-loading')).toBeNull();
    expect(q('formation-status-block-lead')?.textContent).toContain('Sam Lead');
  });

  it('marks a passed launch Overdue for an Engaged project only (#7739)', async () => {
    const launchText = (): string => q('formation-status-block-launch')?.textContent ?? '';

    await render({ date: '2020-01-15T00:00:00Z', dateReadable: true });
    expect(launchText()).toContain('Overdue');

    await render({ date: '2020-01-15T00:00:00Z', dateReadable: true, stage: 'Formation - Exploratory' });
    expect(launchText()).toContain('Jan 15, 2020');
    expect(launchText()).not.toContain('Overdue');
  });

  it('shows the saved Formation Lead, or "Not set" after a clear, over the lagging summary and only for that project (#7827)', async () => {
    getSummary.mockReturnValue(of(summary));
    const contextUid = signal('p1');
    const project = signal({ uid: 'p1', slug: 'p', name: 'Project', stage: 'Formation - Engaged' });
    await render({ team: true, canEdit: true, summaryReadable: true, contextUid, project });
    const card = (): StubFormationCardComponent => fixture.debugElement.query(By.directive(StubFormationCardComponent)).componentInstance;

    card().formationLeadSaved.emit({ projectUid: 'p1', lead: { name: 'Pat Lead', email: 'pat.lead@example.test' } });
    fixture.detectChanges();
    expect(q('formation-status-block-lead')?.textContent).toContain('Pat Lead');

    card().formationLeadSaved.emit({ projectUid: 'p1', lead: null });
    fixture.detectChanges();
    expect(q('formation-status-block-lead')?.textContent).toContain('Not set');

    getSummary.mockReturnValue(of({ ...summary, uid: 'p2' }));
    contextUid.set('p2');
    project.set({ uid: 'p2', slug: 'q', name: 'Other', stage: 'Formation - Engaged' });
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(q('formation-status-block-lead')?.textContent).toContain('Sam Lead');

    // Back to the first project: the newer summary wins, so the value saved before the switch is gone.
    getSummary.mockReturnValue(of({ ...summary, formation_lead_name: 'Newer Lead' }));
    contextUid.set('p1');
    project.set({ uid: 'p1', slug: 'p', name: 'Project', stage: 'Formation - Engaged' });
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(q('formation-status-block-lead')?.textContent).toContain('Newer Lead');
  });

  it('puts the relative launch time under the date, amber within 30 days or when Overdue (#7827)', async () => {
    const inDays = (days: number): string => new Date(Date.now() + days * 86_400_000).toISOString();
    const relative = (): HTMLElement | null => q('formation-status-block-launch-relative');

    await render({ date: inDays(10), dateReadable: true });
    expect(relative()?.textContent).toContain('In 10 days');
    expect(relative()?.classList).toContain('text-amber-700');

    await render({ date: inDays(100), dateReadable: true });
    expect(relative()?.textContent).toContain('In 14 weeks');
    expect(relative()?.classList).not.toContain('text-amber-700');

    await render({ date: '2020-01-15T00:00:00Z', dateReadable: true });
    expect(relative()?.textContent).toContain('Overdue');
    expect(relative()?.classList).toContain('text-amber-700');
  });

  it('never shows the slot or a skeleton to a viewer who cannot read the summary', async () => {
    await render({ summaryReadable: false });

    expect(q('formation-status-block-lead-loading')).toBeNull();
    expect(q('formation-status-block-lead')).toBeNull();
  });

  it('mounts no edit actions or companies while the project on screen is not the selected one (#7120)', async () => {
    // Delayed response: the selection has moved to the second project, its read has not landed yet.
    const contextUid = signal('uid-first');
    const project = signal({ uid: 'uid-first', slug: 'first', name: 'First', stage: 'Formation - Engaged' });
    await render({ team: true, canEdit: true, contextUid, project });
    expect(q('formation-status-block-actions')).not.toBeNull();
    expect(q('formation-card-edit-button')).not.toBeNull();

    contextUid.set('uid-second');
    fixture.detectChanges();
    expect(q('formation-status-block-actions')).toBeNull();
    expect(q('formation-card-edit-button')).toBeNull();
    expect(fixture.nativeElement.querySelector('lfx-formation-companies-section')).toBeNull();

    project.set({ uid: 'uid-second', slug: 'second', name: 'Second', stage: 'Formation - Engaged' });
    fixture.detectChanges();
    expect(q('formation-status-block-actions')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('lfx-formation-companies-section')).not.toBeNull();
  });
});
