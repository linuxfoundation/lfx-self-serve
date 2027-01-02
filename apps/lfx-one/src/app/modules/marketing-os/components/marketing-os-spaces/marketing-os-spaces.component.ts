// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DatePipe } from '@angular/common';
import { afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, ElementRef, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MarketingOsSpaceMyDayResponse } from '@lfx-one/shared/interfaces';
import { MarketingOsSpacesService } from '@services/marketing-os-spaces.service';

import { UiBadgeComponent } from '../../../../shared/uikit/badge/badge.component';
import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';
import { UiSpinnerComponent } from '../../../../shared/uikit/spinner/spinner.component';
import { MarketingOsSpacesHeaderComponent } from './marketing-os-spaces-header.component';

@Component({
  selector: 'lfx-marketing-os-spaces',
  imports: [DatePipe, RouterLink, MarketingOsSpacesHeaderComponent, UiBadgeComponent, UiButtonComponent, UiSpinnerComponent],
  templateUrl: './marketing-os-spaces.component.html',
  styleUrl: './marketing-os-spaces.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketingOsSpacesComponent {
  private readonly service = inject(MarketingOsSpacesService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');

  protected readonly catalog = this.route.snapshot.data['playbooks'] === true;
  protected readonly newSpaceLink = this.catalog ? '../new' : 'new';
  protected readonly day = signal<MarketingOsSpaceMyDayResponse | null>(null);
  protected readonly failed = signal(false);
  protected readonly expandedPlaybook = signal<string | null>(null);

  protected readonly spaces = computed(() =>
    (this.day()?.spaces ?? []).map((space) => ({
      ...space,
      link: this.catalog ? `../${space.id}` : space.id,
    }))
  );
  protected readonly playbooks = computed(() => this.day()?.playbooks ?? []);
  protected readonly tasks = computed(() =>
    (this.day()?.tasks ?? []).map((task) => ({
      ...task,
      link: this.catalog ? `../${task.spaceId}` : task.spaceId,
    }))
  );
  protected readonly milestones = computed(() =>
    (this.day()?.milestones ?? []).map((milestone) => ({
      ...milestone,
      link: this.catalog ? `../${milestone.spaceId}` : milestone.spaceId,
    }))
  );
  protected readonly alerts = computed(() =>
    (this.day()?.alerts ?? []).map((alert) => ({
      ...alert,
      link: this.catalog ? `../${alert.spaceId}` : alert.spaceId,
    }))
  );

  public constructor() {
    this.load();
    afterNextRender(() => this.heading().nativeElement.focus());
  }

  protected load(): void {
    if (this.failed()) this.heading().nativeElement.focus();
    this.failed.set(false);
    this.service
      .myDay()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => this.day.set(data),
        error: () => this.failed.set(true),
      });
  }

  protected togglePreview(slug: string): void {
    this.expandedPlaybook.update((current) => (current === slug ? null : slug));
  }
}
