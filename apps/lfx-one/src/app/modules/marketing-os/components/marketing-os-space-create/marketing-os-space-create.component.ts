// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { MarketingOsCreateSpaceRequest, MarketingOsPlaybook, MarketingOsPlaybookSource } from '@lfx-one/shared/interfaces';
import { MarketingOsSpacesService } from '@services/marketing-os-spaces.service';

import { UiBadgeComponent } from '../../../../shared/uikit/badge/badge.component';
import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';
import { UiSpinnerComponent } from '../../../../shared/uikit/spinner/spinner.component';
import { MarketingOsSpacesHeaderComponent } from '../marketing-os-spaces/marketing-os-spaces-header.component';

@Component({
  selector: 'lfx-marketing-os-space-create',
  imports: [FormsModule, MarketingOsSpacesHeaderComponent, UiBadgeComponent, UiButtonComponent, UiSpinnerComponent],
  templateUrl: './marketing-os-space-create.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketingOsSpaceCreateComponent {
  private readonly service = inject(MarketingOsSpacesService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly playbooks = signal<readonly MarketingOsPlaybook[]>([]);
  protected readonly loading = signal(true);
  protected readonly submitting = signal(false);
  protected readonly ingesting = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly mode = signal<'blank' | 'playbook'>('blank');
  protected readonly blankName = signal('');
  protected readonly blankPurpose = signal('');
  protected readonly selectedSlug = signal('event-launch-campaign');
  protected readonly fieldValues = signal<Record<string, string>>({});
  protected readonly sourceExtract = signal<MarketingOsPlaybookSource | null>(null);
  protected readonly teammateInput = signal('');
  protected readonly slackChannel = signal('');

  protected readonly selectedPlaybook = computed(() => this.playbooks().find((p) => p.slug === this.selectedSlug()) ?? this.playbooks()[0] ?? null);

  protected readonly milestonePreview = computed(() => {
    const pb = this.selectedPlaybook();
    if (!pb?.milestones?.length) return [];
    const anchor = this.fieldValues()[pb.anchorDateField];
    return pb.milestones.map((m) => ({
      ...m,
      resolvedDate: anchor ? this.shiftDate(anchor, m.offsetDays) : `T${m.offsetDays >= 0 ? '+' : ''}${m.offsetDays}d`,
    }));
  });

  public constructor() {
    const routeSlug = this.route.snapshot.paramMap.get('slug') ?? this.route.snapshot.queryParamMap.get('playbook');
    if (routeSlug) {
      this.mode.set('playbook');
      this.selectedSlug.set(routeSlug);
    }

    this.service
      .playbooks()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ playbooks }) => {
          this.playbooks.set(playbooks);
          const match = playbooks.find((p) => p.slug === this.selectedSlug()) ?? playbooks[0];
          if (match) this.applyPlaybookDefaults(match);
          this.loading.set(false);
        },
        error: () => {
          this.error.set('Could not load Playbook templates. You can still start a blank Space.');
          this.loading.set(false);
        },
      });
  }

  public canLeave(): boolean {
    return !this.submitting();
  }

  protected chooseMode(next: 'blank' | 'playbook'): void {
    this.mode.set(next);
    this.error.set(null);
    if (next === 'playbook' && this.selectedPlaybook()) {
      this.applyPlaybookDefaults(this.selectedPlaybook()!);
    }
  }

  protected choosePlaybook(slug: string): void {
    this.selectedSlug.set(slug);
    this.sourceExtract.set(null);
    this.error.set(null);
    const pb = this.playbooks().find((p) => p.slug === slug);
    if (pb) this.applyPlaybookDefaults(pb);
  }

  protected setFieldValue(id: string, value: string): void {
    this.fieldValues.update((current) => ({ ...current, [id]: value }));
  }

  protected fieldValue(id: string, fallback = ''): string {
    return this.fieldValues()[id] ?? fallback;
  }

  protected prefillEventExample(): void {
    this.mode.set('playbook');
    this.choosePlaybook('event-launch-campaign');
    this.fieldValues.set({
      event_name: 'Open Source Developer Summit 2027',
      event_date: '2027-06-15',
      early_bird_cutoff: '2027-05-01',
      description: 'Flagship developer summit uniting maintainers, platform engineers, and company leaders. Target 2,000 registrations.',
      source_url_mode: 'none',
      registration_goal: '2000',
      budget_usd: '15000',
    });
    this.slackChannel.set('dev-summit');
  }

  protected fetchSourceUrl(): void {
    const url = (this.fieldValues()['source_url'] ?? '').trim();
    if (!url) {
      this.error.set('Enter a landing page URL first.');
      return;
    }
    this.ingesting.set(true);
    this.error.set(null);
    this.service
      .ingestUrl(url)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (extract) => {
          this.sourceExtract.set(extract);
          this.fieldValues.update((curr) => ({
            ...curr,
            ...(extract.title && !curr['event_name'] && !curr['campaign_name'] && !curr['offer_title']
              ? { event_name: extract.title, campaign_name: extract.title, offer_title: extract.title }
              : {}),
            ...(extract.description && !curr['description'] ? { description: extract.description } : {}),
          }));
          this.ingesting.set(false);
        },
        error: () => {
          this.error.set('Could not fetch that URL. You can fill in the brief fields manually.');
          this.ingesting.set(false);
        },
      });
  }

  protected submit(): void {
    this.error.set(null);
    const channel = this.slackChannel().trim().replace(/^#/, '');
    const members = this.teammateInput()
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((personId) => ({ personId, displayName: personId, role: 'editor' as const }));

    let request: MarketingOsCreateSpaceRequest;
    if (this.mode() === 'blank') {
      const name = this.blankName().trim();
      if (!name) {
        this.error.set('Enter a Space name to continue.');
        return;
      }
      request = {
        mode: 'blank',
        name,
        purpose: this.blankPurpose().trim(),
        ...(members.length ? { members } : {}),
        ...(channel ? { slack: { channelId: `C_${channel.toUpperCase()}`, channelName: channel } } : {}),
      };
    } else {
      const pb = this.selectedPlaybook();
      if (!pb) {
        this.error.set('Select a Playbook template first.');
        return;
      }
      const values = this.fieldValues();
      for (const field of pb.inputs) {
        if (field.required && !(values[field.id] ?? '').trim()) {
          this.error.set(`"${field.label}" is required.`);
          return;
        }
      }
      request = {
        mode: 'playbook',
        playbookSlug: pb.slug,
        inputs: values,
        sourceExtract: this.sourceExtract(),
        ...(members.length ? { members } : {}),
        ...(channel ? { slack: { channelId: `C_${channel.toUpperCase()}`, channelName: channel } } : {}),
      };
    }

    this.submitting.set(true);
    this.service
      .create(request)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (space) => {
          this.submitting.set(false);
          const up = '../'.repeat(this.route.snapshot.url.length);
          void this.router.navigate([`${up}spaces/${space.id}`], {
            relativeTo: this.route,
            queryParamsHandling: 'merge',
            queryParams: { playbook: null },
          });
        },
        error: () => {
          this.submitting.set(false);
          this.error.set('Could not create the Space. Check the required fields and try again.');
        },
      });
  }

  private applyPlaybookDefaults(playbook: MarketingOsPlaybook): void {
    const defaults: Record<string, string> = {};
    const defaultAnchor = new Date(Date.now() + 45 * 86400_000).toISOString().slice(0, 10);
    for (const field of playbook.inputs) {
      if (field.defaultValue) defaults[field.id] = field.defaultValue;
      else if (field.id === playbook.anchorDateField) defaults[field.id] = defaultAnchor;
    }
    this.fieldValues.set(defaults);
  }

  private shiftDate(anchor: string, offsetDays: number): string {
    const date = new Date(`${anchor}T00:00:00Z`);
    if (Number.isNaN(date.getTime())) return anchor;
    date.setUTCDate(date.getUTCDate() + offsetDays);
    return date.toISOString().slice(0, 10);
  }
}
