// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  DEFAULT_REDDIT_RETARGETING_AUDIENCE_DRAFT,
  MAX_REDDIT_RETARGETING_LOOKBACK_DAYS,
  REDDIT_RETARGETING_AUDIENCE_CREATE_UNCONFIRMED,
  REDDIT_RETARGETING_AUDIENCE_TYPE_LABELS,
  REDDIT_RETARGETING_AUDIENCE_TYPES,
  REDDIT_RETARGETING_CONVERSION_EVENT_LABELS,
  REDDIT_RETARGETING_CONVERSION_EVENTS,
  REDDIT_RETARGETING_TRACKING_TYPE_LABELS,
  REDDIT_RETARGETING_TRACKING_TYPES,
} from '@lfx-one/shared/constants';
import type {
  RedditRetargetingAudienceCheck,
  RedditRetargetingAudienceCreateFailure,
  RedditRetargetingAudienceDraft,
  RedditRetargetingAudienceResult,
  RedditRetargetingAudienceType,
  RedditRetargetingConversionEvent,
  RedditRetargetingTrackingType,
} from '@lfx-one/shared/interfaces';
import { redditRetargetingAudienceCreateFailure, redditRetargetingAudienceDraftCheck } from '@lfx-one/shared/utils';
import { CampaignService } from '@services/campaign.service';
import { RedditRetargetingAudienceCreateGuardService } from '@services/reddit-retargeting-audience-create-guard.service';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiCheckboxComponent } from '@shared/uikit/checkbox/checkbox.component';
import { UiInputComponent } from '@shared/uikit/input/input.component';
import { UiOptionComponent } from '@shared/uikit/select/option.component';
import { UiSelectComponent } from '@shared/uikit/select/select.component';
import { UiTextareaComponent } from '@shared/uikit/textarea/textarea.component';
import { isBffErrorEnvelope } from '@shared/utils/campaign-write-error.utils';
import { extractFieldOrEnvelopeMessage } from '@shared/utils/http-error.utils';

/**
 * "Create audience" beside the Reddit custom-audience picker (#7567): makes a website-visitor (PIXEL_RETARGETING) or
 * engagement (ENGAGEMENT_RETARGETING) audience on the shared Reddit ad account through
 * `POST /api/campaigns/reddit/retargeting-audiences`, then emits it so the picker selects it. The parent shows this only
 * where the picker shows and the create is served. The rules live in `campaign-reddit-retargeting-audience.utils.ts`.
 * The create is sent once: a definite refusal (a 4xx in the BFF's envelope, other than a 408 or 429) can be fixed and
 * sent again, but any other failure offers only Reload audiences, since sending again could make a second audience, and
 * keeps offering only that until the read serving that reload succeeds. The lock lives in
 * `RedditRetargetingAudienceCreateGuardService`, keyed by project, so a tab switch or a remount keeps it. Nothing is
 * sent while the targeted list is full (`capacityRefusal`), because the new audience could not be added to it.
 */
@Component({
  selector: 'lfx-reddit-retargeting-audience-create',
  imports: [UiButtonComponent, UiCheckboxComponent, UiInputComponent, UiOptionComponent, UiSelectComponent, UiTextareaComponent],
  templateUrl: './reddit-retargeting-audience-create.component.html',
})
export class RedditRetargetingAudienceCreateComponent {
  private readonly campaignService = inject(CampaignService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly createGuard = inject(RedditRetargetingAudienceCreateGuardService);

  public readonly projectSlug = input.required<string>();
  /** Why the create is held (the targeted list is full), or `null`; from `redditRetargetingAudienceCreateCapacityRefusal`. */
  public readonly capacityRefusal = input<string | null>(null);

  /** The audience Reddit created. */
  public readonly created = output<RedditRetargetingAudienceResult>();
  /** The operator asked to read the audience list again after an unconfirmed create: the reload id the read must serve. */
  public readonly reloadRequested = output<number>();

  protected readonly types = REDDIT_RETARGETING_AUDIENCE_TYPES;
  protected readonly typeLabels = REDDIT_RETARGETING_AUDIENCE_TYPE_LABELS;
  protected readonly conversionEvents = REDDIT_RETARGETING_CONVERSION_EVENTS;
  protected readonly conversionEventLabels = REDDIT_RETARGETING_CONVERSION_EVENT_LABELS;
  protected readonly trackingTypes = REDDIT_RETARGETING_TRACKING_TYPES;
  protected readonly trackingTypeLabels = REDDIT_RETARGETING_TRACKING_TYPE_LABELS;

  protected readonly open = signal(false);
  protected readonly draft = signal<RedditRetargetingAudienceDraft>({ ...DEFAULT_REDDIT_RETARGETING_AUDIENCE_DRAFT });
  protected readonly submitting = signal(false);
  /** Whether Create was selected once, which starts showing the form's refusal. */
  protected readonly attempted = signal(false);
  /** The project of the create in flight, or `null`. */
  private inFlightProject: string | null = null;
  /** A definite refusal, which the form can fix and send again; an unconfirmed outcome is the project's lock instead. */
  private readonly refused = signal<RedditRetargetingAudienceCreateFailure | null>(null);
  /** Whether this project's create is unconfirmed, which offers only Reload audiences, even after a remount. */
  protected readonly unconfirmed = computed<boolean>(() => this.createGuard.lockFor(this.projectSlug()) !== null);
  protected readonly failure = computed<RedditRetargetingAudienceCreateFailure | null>(
    () => this.createGuard.lockFor(this.projectSlug())?.failure ?? this.refused()
  );

  protected readonly check = computed<RedditRetargetingAudienceCheck>(() => redditRetargetingAudienceDraftCheck(this.draft()));
  protected readonly refusal = computed<string | null>(() => (this.attempted() ? this.check().error : null));
  protected readonly lookbackHint = computed<string>(() => `1 to ${MAX_REDDIT_RETARGETING_LOOKBACK_DAYS[this.draft().type]} days.`);

  public constructor() {
    // A create still in flight when the form goes (a tab switch, a capability flicker) has no answer to read: hold it.
    this.destroyRef.onDestroy(() => {
      if (this.inFlightProject !== null) {
        this.createGuard.hold(this.inFlightProject, { state: 'unconfirmed', message: REDDIT_RETARGETING_AUDIENCE_CREATE_UNCONFIRMED });
      }
    });
  }

  protected onOpen(): void {
    this.draft.set({ ...DEFAULT_REDDIT_RETARGETING_AUDIENCE_DRAFT });
    this.attempted.set(false);
    this.refused.set(null);
    this.open.set(true);
  }

  protected onCancel(): void {
    this.open.set(false);
  }

  protected onNameChange(name: string): void {
    this.draft.update((draft) => ({ ...draft, name }));
  }

  protected onTypeChange(type: string | null): void {
    if (type === null || !(REDDIT_RETARGETING_AUDIENCE_TYPES as readonly string[]).includes(type)) return;
    this.draft.update((draft) => ({ ...draft, type: type as RedditRetargetingAudienceType }));
  }

  protected onLookbackChange(lookbackWindowDays: string): void {
    this.draft.update((draft) => ({ ...draft, lookbackWindowDays }));
  }

  protected onConversionEventChange(event: RedditRetargetingConversionEvent, checked: boolean): void {
    this.draft.update((draft) => ({ ...draft, conversionEvents: toggled(draft.conversionEvents, event, checked) }));
  }

  protected onTrackingTypeChange(type: RedditRetargetingTrackingType, checked: boolean): void {
    this.draft.update((draft) => ({ ...draft, trackingTypes: toggled(draft.trackingTypes, type, checked) }));
  }

  protected onCampaignIdsChange(campaignIds: string): void {
    this.draft.update((draft) => ({ ...draft, campaignIds }));
  }

  /** Sends the create once. Nothing is sent while the form fails a rule, while one is in flight, or after an unconfirmed one. */
  protected onCreate(): void {
    this.attempted.set(true);
    const { request } = this.check();
    if (request === null || this.submitting() || this.unconfirmed() || this.capacityRefusal() !== null) return;
    const projectSlug = this.projectSlug();
    this.submitting.set(true);
    this.inFlightProject = projectSlug;
    this.refused.set(null);
    this.campaignService
      .createRedditRetargetingAudience(projectSlug, request)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (audience) => {
          this.submitting.set(false);
          this.inFlightProject = null;
          this.open.set(false);
          this.created.emit(audience);
        },
        error: (err: unknown) => {
          console.error('Failed to create the Reddit retargeting audience:', err);
          this.submitting.set(false);
          this.inFlightProject = null;
          const status = err instanceof HttpErrorResponse ? err.status : 0;
          const envelope = err instanceof HttpErrorResponse && isBffErrorEnvelope(err.error);
          const failure = redditRetargetingAudienceCreateFailure(status, envelope, extractFieldOrEnvelopeMessage(err, '') || null);
          if (failure.state === 'unconfirmed') this.createGuard.hold(projectSlug, failure);
          else this.refused.set(failure);
        },
      });
  }

  /**
   * Asks the picker to read the list again under a fresh reload id. The unconfirmed outcome stays until the read serving
   * that id succeeds; the form then closes, so the operator checks the list before opening it again.
   */
  protected onReload(): void {
    this.open.set(false);
    this.reloadRequested.emit(this.createGuard.requestReload(this.projectSlug()));
  }
}

function toggled<T>(held: T[], value: T, checked: boolean): T[] {
  if (checked) return held.includes(value) ? held : [...held, value];
  return held.filter((entry) => entry !== value);
}
