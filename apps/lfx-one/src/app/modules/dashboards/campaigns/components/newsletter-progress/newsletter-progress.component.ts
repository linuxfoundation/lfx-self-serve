// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { Component, computed, DestroyRef, inject, input, PLATFORM_ID, Signal, signal } from '@angular/core';
import { CAMPAIGN_NEWSLETTER_PROGRESS_SLOW_AFTER_MS } from '@lfx-one/shared/constants';
import type { NewsletterProgressStep } from '@lfx-one/shared/interfaces';
import { UiLoadingDotsComponent } from '@shared/uikit/loading-dots/loading-dots.component';
import { UiProgressComponent } from '@shared/uikit/progress/progress.component';

/**
 * What a newsletter's portal reads are doing while the operator waits: the steps in order, which
 * one is running, and for how long (product feedback, 2026-12-03: a brand's issues took 30 to 40
 * seconds behind a single line of text).
 *
 * The steps are optimistic, not a job's progress channel: campaign-service reports nothing while
 * it walks the portal, so the page names the read it is waiting on and counts the seconds. The
 * bar fills by steps done, and after `CAMPAIGN_NEWSLETTER_PROGRESS_SLOW_AFTER_MS` on one step
 * the panel says that large portals take up to a minute, so a long wait reads as expected
 * rather than stuck.
 *
 * One live region for the whole panel: the dots beside the active step carry no label of their
 * own, so a screen reader hears the step list once, not an animation and a sentence.
 */
@Component({
  selector: 'lfx-newsletter-progress',
  imports: [UiLoadingDotsComponent, UiProgressComponent],
  templateUrl: './newsletter-progress.component.html',
})
export class NewsletterProgressComponent {
  // === Injections ===
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);

  // === Inputs ===
  /** The steps, in the order they run. */
  public readonly steps = input.required<NewsletterProgressStep[]>();
  /** When the active step began (epoch milliseconds); null shows no elapsed time. */
  public readonly startedAt = input<number | null>(null);
  /** The panel's heading. */
  public readonly heading = input('Preparing');

  // === Simple state ===
  /** Ticks once a second in the browser; the elapsed time is derived from it. Never ticks on the server. */
  private readonly now = signal(Date.now());

  // === Derived state ===
  protected readonly doneCount: Signal<number> = this.initDoneCount();
  protected readonly activeStep: Signal<NewsletterProgressStep | null> = this.initActiveStep();
  protected readonly barLabel: Signal<string> = this.initBarLabel();
  protected readonly elapsedSeconds: Signal<number | null> = this.initElapsedSeconds();
  protected readonly slow: Signal<boolean> = this.initSlow();

  public constructor() {
    if (isPlatformBrowser(this.platformId)) {
      const timer = setInterval(() => this.now.set(Date.now()), 1000);
      this.destroyRef.onDestroy(() => clearInterval(timer));
    }
  }

  /** Done and skipped both count as past: the bar is how far along the run is, not how well it went. */
  private initDoneCount(): Signal<number> {
    return computed(() => this.steps().filter((step) => step.state === 'done' || step.state === 'skipped').length);
  }

  private initActiveStep(): Signal<NewsletterProgressStep | null> {
    return computed(() => this.steps().find((step) => step.state === 'active') ?? null);
  }

  /** The bar's accessible name: the running step, else how the run ended. */
  private initBarLabel(): Signal<string> {
    return computed(() => {
      const active = this.activeStep();
      if (active) return active.label;
      return this.steps().some((step) => step.state === 'failed') ? 'Stopped' : 'Done';
    });
  }

  private initElapsedSeconds(): Signal<number | null> {
    return computed(() => {
      const startedAt = this.startedAt();
      if (startedAt === null || this.activeStep() === null) return null;
      return Math.max(0, Math.floor((this.now() - startedAt) / 1000));
    });
  }

  private initSlow(): Signal<boolean> {
    return computed(() => {
      const elapsed = this.elapsedSeconds();
      return elapsed !== null && elapsed * 1000 >= CAMPAIGN_NEWSLETTER_PROGRESS_SLOW_AFTER_MS;
    });
  }
}
