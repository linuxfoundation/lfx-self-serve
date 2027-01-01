// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { afterNextRender, Component, computed, ElementRef, inject, signal, Signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { MarkdownRendererComponent } from '@components/markdown-renderer/markdown-renderer.component';
import { MarketingOsCampaignRun, UiTabItem } from '@lfx-one/shared/interfaces';
import { MarketingOsPlaybooksService } from '@services/marketing-os-playbooks.service';
import { catchError, EMPTY, of, switchMap } from 'rxjs';

import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';
import { UiTabsComponent } from '../../../../shared/uikit/tabs/tabs.component';
import { MarketingOsSpacesHeaderComponent } from '../marketing-os-spaces/marketing-os-spaces-header.component';

@Component({
  selector: 'lfx-marketing-os-campaign-workspace',
  imports: [MarkdownRendererComponent, MarketingOsSpacesHeaderComponent, UiButtonComponent, UiTabsComponent],
  templateUrl: './marketing-os-campaign-workspace.component.html',
  host: { class: 'block min-w-0' },
})
export class MarketingOsCampaignWorkspaceComponent {
  private readonly playbooks = inject(MarketingOsPlaybooksService);
  private readonly route = inject(ActivatedRoute);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');

  protected readonly run = signal<MarketingOsCampaignRun | null>(null);
  protected readonly loading = signal(true);
  protected readonly selected = signal('');
  protected readonly tabs = this.initTabs();
  protected readonly deliverable = computed(() => this.run()?.deliverables.find((item) => item.id === this.selected()));

  public constructor() {
    afterNextRender(() => this.heading().nativeElement.focus());
    // Refresh sidebar names after creation. The run can still open if the list is unavailable.
    this.playbooks
      .overview()
      .pipe(
        catchError(() => EMPTY),
        takeUntilDestroyed()
      )
      .subscribe();
    this.route.paramMap
      .pipe(
        switchMap((params) => {
          this.run.set(null);
          this.loading.set(true);
          return this.playbooks.run(params.get('runId') ?? '').pipe(catchError(() => of(null)));
        }),
        takeUntilDestroyed()
      )
      .subscribe((run) => {
        this.run.set(run);
        this.selected.set(run?.deliverables[0]?.id ?? 'routines');
        this.loading.set(false);
      });
  }

  private initTabs(): Signal<UiTabItem[]> {
    return computed(() => {
      const run = this.run();
      if (!run) return [];
      return [
        ...run.deliverables.map((item) => ({ value: item.id, label: item.title, icon: item.status === 'empty' ? '' : 'fa-light fa-check' })),
        { value: 'routines', label: `Routines (0/${run.template.routines.length})` },
        { value: 'actions', label: `Connectors & Actions (${run.template.actions.length})` },
      ];
    });
  }
}
