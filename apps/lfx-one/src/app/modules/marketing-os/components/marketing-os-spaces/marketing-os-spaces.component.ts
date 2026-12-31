// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DatePipe, NgTemplateOutlet, SlicePipe } from '@angular/common';
import { afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, ElementRef, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { MarketingOsDayEvent, MarketingOsPlaybookOverview } from '@lfx-one/shared/interfaces';
import { marketingOsMyDay } from '@lfx-one/shared/utils';
import { MarketingOsPlaybooksService } from '@services/marketing-os-playbooks.service';

import { UiBadgeComponent } from '../../../../shared/uikit/badge/badge.component';
import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';
import { UiSpinnerComponent } from '../../../../shared/uikit/spinner/spinner.component';
import { MarketingOsSpacesHeaderComponent } from './marketing-os-spaces-header.component';

@Component({
  selector: 'lfx-marketing-os-spaces',
  imports: [DatePipe, NgTemplateOutlet, SlicePipe, MarketingOsSpacesHeaderComponent, UiBadgeComponent, UiButtonComponent, UiSpinnerComponent],
  templateUrl: './marketing-os-spaces.component.html',
  styleUrl: './marketing-os-spaces.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketingOsSpacesComponent {
  private readonly service = inject(MarketingOsPlaybooksService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');

  protected readonly catalog = inject(ActivatedRoute).snapshot.data['playbooks'] === true;
  protected readonly overview = signal<MarketingOsPlaybookOverview | null>(null);
  protected readonly failed = signal(false);
  protected readonly events = this.initEvents();
  protected readonly invitations = computed(() => [...(this.overview()?.events ?? [])].sort((a, b) => a.send.localeCompare(b.send)));
  protected readonly runs = this.initRuns();
  protected readonly milestones = this.initMilestones();

  public constructor() {
    this.load();
    afterNextRender(() => this.heading().nativeElement.focus());
  }

  protected load(): void {
    if (this.failed()) this.heading().nativeElement.focus();
    this.failed.set(false);
    this.service
      .overview()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (overview) => this.overview.set(overview),
        error: () => this.failed.set(true),
      });
  }

  private initEvents() {
    return computed(() =>
      marketingOsMyDay(this.overview()?.events ?? []).map((event) => ({
        ...event,
        watching: event.readings.length > 0 && event.threshold !== null && event.pace.alert,
        paceLabel: this.paceLabel(event),
        nextTask: this.nextTask(event),
      }))
    );
  }

  private initRuns() {
    return computed(() => {
      const overview = this.overview();
      if (!overview) return [];
      const titles = new Map(overview.templates.map(({ slug, title }) => [slug, title]));
      const recent = this.catalog ? overview.runs : overview.runs.slice(0, 6);
      return recent.map((run) => ({ ...run, templateTitle: run.templateTitle || titles.get(run.templateSlug) }));
    });
  }

  private initMilestones() {
    // The overview supplies outstanding dates. Include milestones from campaigns beyond the six recent runs.
    return computed(() =>
      (this.overview()?.runs ?? [])
        .flatMap((run) => (run.milestones ?? []).map((item) => ({ ...item, key: `${run.id}:${item.date}:${item.title}`, runId: run.id, campaign: run.title })))
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(0, 5)
    );
  }

  private paceLabel(event: MarketingOsDayEvent): string {
    if (!event.readings.length) return 'No registration count yet';
    const gap = event.pace.gap;
    if (!gap) return 'Registrations on pace';
    return `${gap.toLocaleString('en-US')} ${gap === 1 ? 'registration' : 'registrations'} behind pace`;
  }

  private nextTask(event: MarketingOsDayEvent): string {
    if (event.conflicts.length) return 'Check the proposed invitation date for overlap.';
    const first = event.readings[0];
    if (first && first.actual < first.target) {
      if (event.method.tagLink && !event.done.includes('tag')) return 'Check the tracking link.';
      if (event.method.checkAudience && !event.done.includes('audience')) return 'Check the audience for overlap.';
      if (!event.done.includes('review')) return 'Review the invitation wording.';
    }
    return event.done.includes('compare') ? 'All checklist tasks are complete.' : 'Compare registration counts.';
  }
}
