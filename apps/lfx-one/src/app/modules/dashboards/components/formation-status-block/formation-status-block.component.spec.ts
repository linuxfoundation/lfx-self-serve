// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, input, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { FormationPipelineSummary } from '@lfx-one/shared/interfaces';
import { FormationService } from '@services/formation.service';
import { ProjectContextService } from '@services/project-context.service';
import { Observable, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FormationCompaniesSectionComponent } from '../../../formations/components/formation-companies-section/formation-companies-section.component';
import { FormationStatusBlockComponent } from './formation-status-block.component';

@Component({ selector: 'lfx-formation-companies-section', standalone: true, template: '' })
class StubCompaniesComponent {
  public readonly projectUid = input<string>('');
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

  const render = async (opts: { team?: boolean; summaryReadable?: boolean; date?: string | null; dateReadable?: boolean }): Promise<void> => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [FormationStatusBlockComponent],
      providers: [
        { provide: FormationService, useValue: { getFormationPipelineSummary: getSummary } },
        {
          provide: ProjectContextService,
          useValue: {
            activeProject: signal({ uid: 'p1', slug: 'p', name: 'Project', stage: 'Formation - Engaged' }),
            activeProjectAnnouncementDate: signal(opts.date ?? null),
            activeProjectAnnouncementDateLoading: signal(false),
            activeProjectAnnouncementDateReadable: signal(opts.dateReadable ?? false),
          },
        },
      ],
    })
      .overrideComponent(FormationStatusBlockComponent, {
        remove: { imports: [FormationCompaniesSectionComponent] },
        add: { imports: [StubCompaniesComponent] },
      })
      .compileComponents();
    fixture = TestBed.createComponent(FormationStatusBlockComponent);
    fixture.componentRef.setInput('isFormationTeam', opts.team ?? false);
    fixture.componentRef.setInput('canReadSummary', opts.summaryReadable ?? false);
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

  it('mounts the companies section for the formation team only', async () => {
    getSummary.mockReturnValue(of(summary));
    await render({ team: true, summaryReadable: true });
    expect(fixture.nativeElement.querySelector('lfx-formation-companies-section')).not.toBeNull();

    await render({ team: false, summaryReadable: true });
    expect(fixture.nativeElement.querySelector('lfx-formation-companies-section')).toBeNull();
  });
});
