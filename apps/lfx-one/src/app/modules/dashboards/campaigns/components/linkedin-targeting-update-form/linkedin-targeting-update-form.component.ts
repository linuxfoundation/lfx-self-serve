// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, DestroyRef, inject, input, OnInit, output, Signal, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { FormBuilder } from '@angular/forms';
import { AutocompleteComponent } from '@components/autocomplete/autocomplete.component';
import { ButtonComponent } from '@components/button/button.component';
import {
  LINKEDIN_GEO_SEARCH_BOUNDS,
  LINKEDIN_GEO_SEARCH_DEBOUNCE_MS,
  LINKEDIN_LOCATION_FACET_LABELS,
  LINKEDIN_TARGETING_READ_FAILURE_FALLBACK,
  LINKEDIN_TARGETING_UPDATE_BLOCKED_PREFILL_STALE_REASON,
  LINKEDIN_TARGETING_UPDATE_NOTE,
  LINKEDIN_TARGETING_UPDATE_OUTCOME_UNCONFIRMED,
  LINKEDIN_TARGETING_UPDATE_SEGMENTS_WITHHELD,
} from '@lfx-one/shared/constants';
import type {
  LinkedInGeoSearchOption,
  LinkedInGeoSearchState,
  LinkedInGeoTarget,
  LinkedInTargetingDraft,
  LinkedInTargetingReadState,
  LinkedInTargetingUpdateOutcome,
  LinkedInTargetingUpdateSubmission,
} from '@lfx-one/shared/interfaces';
import {
  emptyLinkedInTargetingUpdateChange,
  linkedInGeoSearchOptions,
  linkedInGeoSearchQueryRefusal,
  linkedInGeoSearchQueryText,
  linkedInSegmentsOwnerKey,
  linkedInTargetingDraftSummary,
  linkedInTargetingUpdateChangeRefusal,
  linkedInTargetingUpdateReadStale,
  linkedInTargetingUpdateStartFromRead,
} from '@lfx-one/shared/utils';
import { CampaignService } from '@services/campaign.service';
import { linkedInTargetingReadFailureMessage } from '@shared/utils/campaign-linkedin-targeting-update-error.utils';
import { AutoCompleteCompleteEvent, AutoCompleteSelectEvent } from 'primeng/autocomplete';
import { catchError, map, of, startWith, Subscription, switchMap, timer } from 'rxjs';

import { LinkedInTargetingEditorComponent } from '../linkedin-targeting-editor/linkedin-targeting-editor.component';

/**
 * The Optimize tab's LinkedIn targeting change for one campaign row (#7404). The create-time editor
 * (`lfx-linkedin-targeting-editor`, its facets, search, segments and rules) edits the clauses and exclusions, and a
 * location picker the locations; together they are the campaign's WHOLE audience, which campaign-service's
 * `update-campaign-targeting` replaces on LinkedIn.
 *
 * It opens on the campaign's LIVE targeting, read from campaign-service on each opening (#7505), and offers Save only
 * once that read has loaded and says it can be sent back: a failed read shows why with a retry, never an empty editor
 * that would save over the live audience. Save hands the parent the change with the read's ETag; the parent owns the
 * request and every outcome. The rules live in `campaign-linkedin-targeting-update.utils.ts`.
 */
@Component({
  selector: 'lfx-linkedin-targeting-update-form',
  imports: [AutocompleteComponent, ButtonComponent, LinkedInTargetingEditorComponent],
  templateUrl: './linkedin-targeting-update-form.component.html',
})
export class LinkedInTargetingUpdateFormComponent implements OnInit {
  private readonly campaignService = inject(CampaignService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(FormBuilder);

  public readonly projectSlug = input.required<string>();
  public readonly briefId = input.required<string>();
  public readonly campaignId = input.required<string>();
  public readonly campaignName = input.required<string>();
  /** The row's newest known ETag. Past the read's version, a write came after the read and Save is held. */
  public readonly rowEtag = input<string | null | undefined>(null);
  /** A targeting change for this row is in flight. */
  public readonly pending = input(false);
  /** Why submitting is not possible right now, or `''` — see `CampaignRow.linkedInTargetingBlockedReason`. */
  public readonly blockedReason = input('');
  /** The last failed outcome for this row, as the parent classified it. */
  public readonly outcome = input<LinkedInTargetingUpdateOutcome | null>(null);

  public readonly submitTargeting = output<LinkedInTargetingUpdateSubmission>();
  public readonly cancelEdit = output<void>();

  protected readonly geoSearchForm = this.fb.group({ location: this.fb.control<LinkedInGeoSearchOption | string | null>(null) });

  protected readonly note = LINKEDIN_TARGETING_UPDATE_NOTE;
  protected readonly unconfirmedFallback = LINKEDIN_TARGETING_UPDATE_OUTCOME_UNCONFIRMED;
  protected readonly segmentsWithheld = LINKEDIN_TARGETING_UPDATE_SEGMENTS_WITHHELD;
  protected readonly geoSearchMinLength = LINKEDIN_GEO_SEARCH_BOUNDS.minQueryLength;
  protected readonly locationFacetLabels = LINKEDIN_LOCATION_FACET_LABELS;

  /** The live targeting read this panel opens on. Nothing can be saved until it has loaded. */
  protected readonly read = signal<LinkedInTargetingReadState>({ status: 'loading', start: null, failure: null });

  protected readonly draft = signal<LinkedInTargetingDraft>(emptyLinkedInTargetingUpdateChange().draft);
  protected readonly geoTargets = signal<LinkedInGeoTarget[]>([]);
  protected readonly geoSearchQuery = signal('', { equal: () => false });
  /** Whether Save was pressed, so the refusal is shown only once the operator tried. */
  protected readonly attempted = signal(false);
  /** The ad account is the one the project's connection resolves to, which campaign-service requires the campaign to be on. */
  protected readonly segmentsOwner = computed(() => linkedInSegmentsOwnerKey(this.projectSlug(), null));
  protected readonly refusal = computed(() => linkedInTargetingUpdateChangeRefusal({ draft: this.draft(), geoTargets: this.geoTargets() }));
  /** Why the read cannot be sent back (campaign-service's reason, or a facet this editor cannot show), or `''`. */
  protected readonly notEditableReason = computed(() => this.read().start?.notEditableReason ?? '');
  /** The live targeting as text, shown instead of the editor when it cannot be changed: an inert editor is hidden from screen readers. */
  protected readonly readOnlySummary = computed(() => linkedInTargetingDraftSummary(this.draft()));
  protected readonly locationLabels = computed(
    () =>
      this.geoTargets()
        .map((geo) => geo.label)
        .join(', ') || 'None'
  );
  /**
   * Why Save is held, or `''`: the read has not loaded, it cannot be sent back, the parent's reason (a conflict, another
   * write in flight), or a write on the row since the read, so Save would send an old audience.
   */
  protected readonly effectiveBlockedReason = computed(() => {
    const start = this.read().start;
    if (start === null) return LINKEDIN_TARGETING_READ_FAILURE_FALLBACK;
    if (start.notEditableReason !== '') return start.notEditableReason;
    if (this.blockedReason() !== '') return this.blockedReason();
    return linkedInTargetingUpdateReadStale(start.version, this.rowEtag()) ? LINKEDIN_TARGETING_UPDATE_BLOCKED_PREFILL_STALE_REASON : '';
  });
  /** The blocked reason shown under the fields: not the not-editable one, shown above them, nor one a `conflict` outcome already says. */
  protected readonly visibleBlockedReason = computed(() => {
    if (this.outcome()?.state === 'conflict' || this.notEditableReason() !== '') return '';
    return this.effectiveBlockedReason();
  });
  protected readonly ids = computed(() => {
    const id = this.campaignId();
    return {
      geo: `linkedin-targeting-update-geo-${id}`,
      editor: `linkedin-targeting-update-${id}`,
      refusal: `linkedin-targeting-update-refusal-${id}`,
      outcome: `linkedin-targeting-update-outcome-${id}`,
    };
  });

  private readonly geoSearchState: Signal<LinkedInGeoSearchState> = this.initGeoSearchState();
  /** The read in flight, cancelled by a newer one so an older answer can never replace it. */
  private readSubscription: Subscription | null = null;
  protected readonly geoSearchOptions = computed(() => linkedInGeoSearchOptions(this.geoSearchState().locations, this.geoTargets()));
  protected readonly geoSearchFailed = computed(() => this.geoSearchState().failed);
  protected readonly geoSearchEmptyMessage = computed(() => {
    if (this.geoSearchState().pending) return 'Searching…';
    if (this.geoSearchFailed()) return 'The location search did not come back. Try again in a moment.';
    return 'Nothing matches. Try another word.';
  });

  public ngOnInit(): void {
    // Inputs are not readable in a field initializer; the panel is created fresh on each opening, so each opening reads.
    this.loadLiveTargeting();
  }

  /** Reads the campaign's live targeting and opens the editor on it; a failure leaves no editor, only the reason and a retry. */
  protected loadLiveTargeting(): void {
    this.readSubscription?.unsubscribe();
    this.read.set({ status: 'loading', start: null, failure: null });
    this.readSubscription = this.campaignService
      .getCampaignTargeting(this.projectSlug(), this.briefId(), this.campaignId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (raw) => {
          const start = linkedInTargetingUpdateStartFromRead(raw, this.segmentsOwner());
          if (start === null) {
            this.read.set({ status: 'failed', start: null, failure: LINKEDIN_TARGETING_READ_FAILURE_FALLBACK });
            return;
          }
          this.draft.set(start.change.draft);
          this.geoTargets.set(start.change.geoTargets);
          this.read.set({ status: 'loaded', start, failure: null });
        },
        error: (err: unknown) => {
          console.error('LinkedIn targeting read failed:', err instanceof HttpErrorResponse ? err.status : err);
          this.read.set({ status: 'failed', start: null, failure: linkedInTargetingReadFailureMessage(err) });
        },
      });
  }

  protected removeGeoTarget(urn: string): void {
    this.geoTargets.update((geos) => geos.filter((geo) => geo.urn !== urn));
  }

  protected onGeoSearch(event: AutoCompleteCompleteEvent): void {
    this.geoSearchQuery.set(linkedInGeoSearchQueryText(event.query));
  }

  protected onGeoSearchSelect(event: AutoCompleteSelectEvent): void {
    const option = event.value as LinkedInGeoSearchOption;
    if (option && !option.disabled && !this.geoTargets().some((geo) => geo.urn === option.urn)) {
      this.geoTargets.update((geos) => [...geos, { urn: option.urn, label: option.label }]);
    }
    this.geoSearchForm.controls.location.setValue(null);
    this.geoSearchQuery.set('');
  }

  protected onGeoSearchClear(): void {
    this.geoSearchQuery.set('');
  }

  /** Below the two-character minimum PrimeNG emits neither event, so the last query is cleared here. */
  protected onGeoSearchInput(event: Event): void {
    const typed = (event.target as HTMLInputElement | null)?.value ?? '';
    if (Array.from(linkedInGeoSearchQueryText(typed)).length < this.geoSearchMinLength) this.geoSearchQuery.set('');
  }

  protected submit(): void {
    const start = this.read().start;
    if (this.pending() || start === null || this.effectiveBlockedReason() !== '') return;
    this.attempted.set(true);
    if (this.refusal() !== null) return;
    this.submitTargeting.emit({ change: { draft: this.draft(), geoTargets: this.geoTargets() }, etag: start.etag });
  }

  /** The location search, debounced as the Implement tab's: a new query cancels the one in flight. */
  private initGeoSearchState(): Signal<LinkedInGeoSearchState> {
    const idle: LinkedInGeoSearchState = { locations: [], failed: false, pending: false };
    const trigger = computed(() => ({ query: this.geoSearchQuery(), projectSlug: this.projectSlug() }));
    return toSignal(
      toObservable(trigger).pipe(
        switchMap(({ query, projectSlug }) => {
          if (linkedInGeoSearchQueryRefusal(query) !== null || projectSlug === '') return of(idle);
          return timer(LINKEDIN_GEO_SEARCH_DEBOUNCE_MS).pipe(
            switchMap(() =>
              this.campaignService.searchLinkedInGeoTargets(projectSlug, query).pipe(
                map((result): LinkedInGeoSearchState => ({ locations: result.locations, failed: false, pending: false })),
                catchError((err: unknown) => {
                  console.error('LinkedIn location search failed:', err instanceof HttpErrorResponse ? err.status : err);
                  return of<LinkedInGeoSearchState>({ locations: [], failed: true, pending: false });
                })
              )
            ),
            startWith<LinkedInGeoSearchState>({ locations: [], failed: false, pending: true })
          );
        })
      ),
      { initialValue: idle }
    );
  }
}
