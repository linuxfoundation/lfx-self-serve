// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, DestroyRef, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import {
  DEFAULT_REDDIT_RETARGETING_AUDIENCE_DRAFT,
  MAX_REDDIT_RETARGETING_LOOKBACK_DAYS,
  REDDIT_RETARGETING_AUDIENCE_CREATE_PENDING,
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
import {
  redditRetargetingAudienceCreatedNote,
  redditRetargetingAudienceDraftCheck,
  redditRetargetingAudienceListIncompleteMessage,
} from '@lfx-one/shared/utils';
import { RedditRetargetingAudienceCreateGuardService } from '@services/reddit-retargeting-audience-create-guard.service';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiCheckboxComponent } from '@shared/uikit/checkbox/checkbox.component';
import { UiInputComponent } from '@shared/uikit/input/input.component';
import { UiOptionComponent } from '@shared/uikit/select/option.component';
import { UiSelectComponent } from '@shared/uikit/select/select.component';
import { UiTextareaComponent } from '@shared/uikit/textarea/textarea.component';

/**
 * "Create audience" beside the Reddit custom-audience picker (#7567): makes a website-visitor (PIXEL_RETARGETING) or
 * engagement (ENGAGEMENT_RETARGETING) audience on the shared Reddit ad account through
 * `POST /api/campaigns/reddit/retargeting-audiences`, then, if this form is still mounted, emits it so the picker selects it. The parent shows this only
 * where the picker shows and the create is served. The rules live in `campaign-reddit-retargeting-audience.utils.ts`.
 * The create is sent once: a definite refusal (a 4xx in the BFF's envelope, other than a 408 or 429) can be fixed and
 * sent again, but any other failure offers only Reload audiences, since sending again could make a second audience, and
 * keeps offering only that until a reload requested after the create settled reads the list (completely, or listing the
 * audience). After an incomplete list the operator can confirm on Reddit Ads and allow creating again.
 * `RedditRetargetingAudienceCreateGuardService` sends the create and holds the lock, keyed by project, so a tab switch or
 * a remount neither cancels the create nor drops the lock. Nothing is sent while the targeted list is full
 * (`capacityRefusal`), because the new audience could not be added to it.
 */
@Component({
  selector: 'lfx-reddit-retargeting-audience-create',
  imports: [UiButtonComponent, UiCheckboxComponent, UiInputComponent, UiOptionComponent, UiSelectComponent, UiTextareaComponent],
  templateUrl: './reddit-retargeting-audience-create.component.html',
})
export class RedditRetargetingAudienceCreateComponent {
  private readonly destroyRef = inject(DestroyRef);
  private readonly createGuard = inject(RedditRetargetingAudienceCreateGuardService);

  public readonly projectSlug = input.required<string>();
  /** Why the create is held (the targeted list is full), or `null`; from `redditRetargetingAudienceCreateCapacityRefusal`. */
  public readonly capacityRefusal = input<string | null>(null);

  /** The audience Reddit created. */
  public readonly created = output<RedditRetargetingAudienceResult>();
  /** The operator asked to read the audience list again (after an unconfirmed create, or to list an audience another form created): the reload id the read must serve. */
  public readonly reloadRequested = output<number>();

  protected readonly types = REDDIT_RETARGETING_AUDIENCE_TYPES;
  protected readonly typeLabels = REDDIT_RETARGETING_AUDIENCE_TYPE_LABELS;
  protected readonly conversionEvents = REDDIT_RETARGETING_CONVERSION_EVENTS;
  protected readonly conversionEventLabels = REDDIT_RETARGETING_CONVERSION_EVENT_LABELS;
  protected readonly trackingTypes = REDDIT_RETARGETING_TRACKING_TYPES;
  protected readonly trackingTypeLabels = REDDIT_RETARGETING_TRACKING_TYPE_LABELS;

  protected readonly open = signal(false);
  protected readonly draft = signal<RedditRetargetingAudienceDraft>({ ...DEFAULT_REDDIT_RETARGETING_AUDIENCE_DRAFT });
  /** Whether Create was selected once, which starts showing the form's refusal. */
  protected readonly attempted = signal(false);
  /** The project this form last showed, so a switch resets it. */
  private shownProject: string | null = null;
  /** Says that a create another form sent made its audience, which this form did not select, or `null`. */
  protected readonly createdNote = signal<string | null>(null);
  /** A definite refusal of this form's create, which can be fixed and sent again. */
  protected readonly refused = signal<RedditRetargetingAudienceCreateFailure | null>(null);
  /** The project's held create, from the guard, so a remount keeps it. */
  private readonly lock = computed(() => this.createGuard.lockFor(this.projectSlug()));
  /** A create in flight: the open form shows Create as loading. */
  protected readonly submitting = computed<boolean>(() => this.lock()?.state === 'pending');
  /** Whether only Reload audiences is offered: an unconfirmed create, or a pending one whose form is not open (a remount). */
  protected readonly held = computed<boolean>(() => this.lock()?.state === 'unconfirmed' || (this.submitting() && !this.open()));
  /** What the held form says: the unconfirmed message, the pending one, or that the reloaded list was incomplete. */
  protected readonly heldMessage = computed<string | null>(() => {
    const lock = this.lock();
    if (lock === null) return null;
    if (lock.incompleteRead) return redditRetargetingAudienceListIncompleteMessage(lock.name);
    return lock.failure?.message ?? REDDIT_RETARGETING_AUDIENCE_CREATE_PENDING;
  });
  /** Which held message shows, for its test id: `pending`, `unconfirmed`, or `incomplete` after a truncated reload. */
  protected readonly heldState = computed<string>(() => (this.lock()?.incompleteRead ? 'incomplete' : (this.lock()?.state ?? '')));
  /** Whether the operator may confirm, after an incomplete list, that the audience is not on Reddit Ads. */
  protected readonly canAcknowledge = computed<boolean>(() => this.lock()?.state === 'unconfirmed' && this.lock()?.incompleteRead === true);

  protected readonly check = computed<RedditRetargetingAudienceCheck>(() => redditRetargetingAudienceDraftCheck(this.draft()));
  protected readonly refusal = computed<string | null>(() => (this.attempted() ? this.check().error : null));
  protected readonly lookbackHint = computed<string>(() => `1 to ${MAX_REDDIT_RETARGETING_LOOKBACK_DAYS[this.draft().type]} days.`);

  public constructor() {
    // One observer, so a project switch resets the form before a result kept for the new project is shown: nothing this
    // form showed carries to another project, and a result waiting for the project returned to is not wiped. Observed
    // through `toObservable` rather than an `effect()`, which this repo reserves for logging.
    toObservable(computed(() => ({ projectSlug: this.projectSlug(), ready: this.createGuard.hasOutcomeFor(this.projectSlug(), this) })))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ projectSlug, ready }) => {
        if (this.shownProject !== null && this.shownProject !== projectSlug) this.resetForm();
        this.shownProject = projectSlug;
        if (ready) this.showOutcome(projectSlug);
      });
    // Once this form is gone, a create it sent is shown by the next form without being selected there.
    this.destroyRef.onDestroy(() => this.createGuard.releaseOwner(this));
  }

  protected onOpen(): void {
    this.draft.set({ ...DEFAULT_REDDIT_RETARGETING_AUDIENCE_DRAFT });
    this.attempted.set(false);
    this.refused.set(null);
    this.createdNote.set(null);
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

  /**
   * Sends the create once, through the guard, which holds the project while it is in flight. Nothing is sent while the
   * form fails a rule, while the project is held (pending or unconfirmed), or while the targeted list is full.
   */
  protected onCreate(): void {
    this.attempted.set(true);
    const { request } = this.check();
    if (request === null || this.lock() !== null || this.createGuard.hasOutcome(this.projectSlug()) || this.capacityRefusal() !== null) return;
    this.refused.set(null);
    this.createGuard.create(this.projectSlug(), request, this);
  }

  /**
   * Asks the picker to read the list again under a fresh reload id. The held create stays until the guard lets it go: a
   * successful read serving that id, requested after the create settled, that is complete or lists the audience.
   */
  protected onReload(): void {
    this.open.set(false);
    this.reloadRequested.emit(this.createGuard.requestReload(this.projectSlug()));
  }

  /** After an incomplete list, the operator checked Reddit Ads and allows creating again. */
  protected onAcknowledge(): void {
    this.createGuard.acknowledge(this.projectSlug());
  }

  /** Closes the form and clears what it showed, on a project switch; the lock and kept results stay keyed by project. */
  private resetForm(): void {
    this.open.set(false);
    this.attempted.set(false);
    this.refused.set(null);
    this.createdNote.set(null);
  }

  /**
   * Shows the project's settled create once. Only the form that sent it, still mounted, selects a created audience (the
   * picker then says if it cannot be added). Any other form says it exists without selecting it, since this form may be
   * for another brief, and reads the list again so it can be picked. A refusal reopens the form with its message.
   */
  private showOutcome(projectSlug: string): void {
    const shown = this.createGuard.consumeOutcome(projectSlug, this);
    if (shown === null) return;
    const { outcome, own } = shown;
    if (outcome.created === null) {
      this.refused.set(outcome.refused);
      this.open.set(true);
      return;
    }
    this.open.set(false);
    if (own) {
      this.created.emit(outcome.created);
    } else {
      this.createdNote.set(redditRetargetingAudienceCreatedNote(outcome.created));
      this.reloadRequested.emit(this.createGuard.nextReloadId());
    }
  }
}

function toggled<T>(held: T[], value: T, checked: boolean): T[] {
  if (checked) return held.includes(value) ? held : [...held, value];
  return held.filter((entry) => entry !== value);
}
