// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { afterNextRender, Component, DestroyRef, ElementRef, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { MARKETING_OS_UUID_PATTERN } from '@lfx-one/shared/constants';
import { MarketingOsCampaignSetup, MarketingOsPlaybook } from '@lfx-one/shared/interfaces';
import { marketingOsCampaignIntake, marketingOsCampaignSetup, marketingOsPrefillCampaign } from '@lfx-one/shared/utils';
import { MarketingOsPlaybooksService } from '@services/marketing-os-playbooks.service';
import { Subject, takeUntil } from 'rxjs';

import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';
import { UiInputComponent } from '../../../../shared/uikit/input/input.component';
import { UiOptionComponent } from '../../../../shared/uikit/select/option.component';
import { UiSelectComponent } from '../../../../shared/uikit/select/select.component';
import { UiTextareaComponent } from '../../../../shared/uikit/textarea/textarea.component';
import { MarketingOsSpacesHeaderComponent } from '../marketing-os-spaces/marketing-os-spaces-header.component';

@Component({
  selector: 'lfx-marketing-os-campaign-setup',
  imports: [MarketingOsSpacesHeaderComponent, UiButtonComponent, UiInputComponent, UiOptionComponent, UiSelectComponent, UiTextareaComponent],
  host: { '(window:beforeunload)': 'beforeUnload($event)' },
  templateUrl: './marketing-os-campaign-setup.component.html',
  styleUrl: './marketing-os-campaign-setup.component.scss',
})
export class MarketingOsCampaignSetupComponent {
  private readonly playbooks = inject(MarketingOsPlaybooksService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  private readonly reset = new Subject<void>();
  private readonly cancelFetch = new Subject<void>();

  protected readonly templates = signal<readonly MarketingOsPlaybook[]>([]);
  protected readonly setup = signal<MarketingOsCampaignSetup | null>(null);
  protected readonly loading = signal(true);
  protected readonly unavailable = signal(false);
  protected readonly fetching = signal(false);
  protected readonly fetchError = signal('');
  protected readonly showPaste = signal(false);
  protected readonly submitting = signal(false);
  protected readonly invalidField = signal('');
  protected readonly error = signal('');
  protected readonly checkRuns = signal(false);
  protected readonly createdId = signal('');

  public constructor() {
    afterNextRender(() => this.heading().nativeElement.focus());
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe(() => this.load());
  }

  public canLeave(): boolean {
    return !this.submitting() || !!this.createdId();
  }

  protected beforeUnload(event: Event): void {
    if (!this.canLeave()) event.preventDefault();
  }

  protected load(): void {
    this.reset.next();
    this.loading.set(true);
    this.unavailable.set(false);
    this.submitting.set(false);
    this.createdId.set('');
    this.checkRuns.set(false);
    this.templates.set([]);
    this.selectTemplate('');
    this.playbooks
      .overview()
      .pipe(takeUntil(this.reset), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ templates }) => {
          this.templates.set(templates);
          this.selectTemplate(this.route.snapshot.paramMap.get('slug') ?? '');
          this.loading.set(false);
        },
        error: () => {
          this.unavailable.set(true);
          this.loading.set(false);
        },
      });
  }

  protected changeTemplate(slug: string | null): void {
    if (!slug || !this.canLeave()) return;
    void this.router.navigate(['..', slug], { relativeTo: this.route, queryParamsHandling: 'preserve', replaceUrl: true });
  }

  protected edit(id: string, value: string): void {
    const current = this.setup();
    if (!current) return;
    if (id === 'source_url') this.resetSource();
    if (this.invalidField() === id) {
      this.invalidField.set('');
      this.error.set('');
    }
    this.setup.set({
      ...current,
      values: { ...current.values, [id]: value },
      sourceExtract: id === 'source_url' ? null : current.sourceExtract,
    });
  }

  protected editExtract(key: 'title' | 'excerpt', value: string): void {
    const current = this.setup();
    if (current?.sourceExtract) this.setup.set({ ...current, sourceExtract: { ...current.sourceExtract, [key]: value } });
  }

  protected clearExtract(): void {
    this.resetSource();
    this.setup.update((current) => current && { ...current, sourceExtract: null });
  }

  protected fetchPage(): void {
    const url = this.setup()?.values['source_url']?.trim();
    if (!url || this.fetching() || this.submitting()) return;
    this.fetchError.set('');
    if (!URL.canParse(url) || !['http:', 'https:'].includes(new URL(url).protocol)) {
      this.fetchError.set('Enter a valid http:// or https:// URL, or clear the URL and paste the page text.');
      this.showPaste.set(true);
      return;
    }
    this.fetching.set(true);
    this.playbooks
      .ingest(url)
      .pipe(takeUntil(this.cancelFetch), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (source) => {
          // Use the current answers, including edits made while the fetch was in flight.
          this.setup.update((current) => current && marketingOsPrefillCampaign(current, source));
          this.fetching.set(false);
        },
        error: () => {
          this.fetching.set(false);
          this.fetchError.set('Couldn’t extract this page. Check the URL or paste the page text below.');
          this.showPaste.set(true);
        },
      });
  }

  protected submit(form: HTMLFormElement): void {
    const current = this.setup();
    if (!current || this.submitting() || this.fetching() || this.checkRuns() || this.createdId()) return;
    const intake = marketingOsCampaignIntake(current);
    if (!intake.valid) {
      this.invalidField.set(intake.field);
      this.error.set(intake.message);
      const field = Array.from(form.querySelectorAll<HTMLElement>('[data-field]')).find((row) => row.dataset['field'] === intake.field);
      field?.querySelector<HTMLElement>('input, textarea, [role="combobox"]')?.focus();
      return;
    }
    // A partially typed optional date or number may be exposed as an empty string.
    if (!form.reportValidity()) return;
    this.invalidField.set('');
    this.error.set('');
    this.submitting.set(true);
    this.playbooks
      .create(intake.request)
      .pipe(takeUntil(this.reset), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          if (typeof result?.id !== 'string' || !MARKETING_OS_UUID_PATTERN.test(result.id.toLowerCase())) {
            this.unconfirmed();
            return;
          }
          this.createdId.set(result.id);
          void this.router
            .navigate(['../../../campaigns', result.id], { relativeTo: this.route, queryParamsHandling: 'merge', replaceUrl: true })
            .catch(() => false)
            .then((opened) => {
              if (!opened && !this.destroyRef.destroyed && this.createdId() === result.id) {
                this.submitting.set(false);
                this.error.set('Campaign saved. Open the workspace to continue.');
              }
            });
        },
        error: (reason: unknown) => {
          if (!(reason instanceof HttpErrorResponse) || reason.status < 400 || reason.status >= 500 || reason.status === 408) {
            this.unconfirmed();
            return;
          }
          this.submitting.set(false);
          this.error.set('Couldn’t start this campaign. Check your entries and project access, then try again.');
        },
      });
  }

  private selectTemplate(slug: string): void {
    this.resetSource();
    this.setup.set(marketingOsCampaignSetup(this.templates(), slug));
    this.showPaste.set(false);
    this.invalidField.set('');
    this.error.set('');
  }

  private resetSource(): void {
    this.cancelFetch.next();
    this.fetching.set(false);
    this.fetchError.set('');
  }

  private unconfirmed(): void {
    this.submitting.set(false);
    this.checkRuns.set(true);
    this.error.set('We couldn’t confirm whether the campaign was saved. Check Active Playbook Runs before starting another campaign.');
  }
}
