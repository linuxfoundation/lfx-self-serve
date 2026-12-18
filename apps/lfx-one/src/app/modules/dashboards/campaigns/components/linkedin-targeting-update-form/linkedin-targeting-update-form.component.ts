// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, inject, input, OnInit, output, Signal, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { FormBuilder } from '@angular/forms';
import { AutocompleteComponent } from '@components/autocomplete/autocomplete.component';
import { ButtonComponent } from '@components/button/button.component';
import {
  LINKEDIN_GEO_SEARCH_BOUNDS,
  LINKEDIN_GEO_SEARCH_DEBOUNCE_MS,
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
  LinkedInTargetingUpdateChange,
  LinkedInTargetingUpdateOutcome,
} from '@lfx-one/shared/interfaces';
import {
  emptyLinkedInTargetingUpdateChange,
  linkedInGeoSearchOptions,
  linkedInGeoSearchQueryRefusal,
  linkedInGeoSearchQueryText,
  linkedInSegmentsOwnerKey,
  linkedInTargetingUpdateChangeRefusal,
} from '@lfx-one/shared/utils';
import { CampaignService } from '@services/campaign.service';
import { AutoCompleteCompleteEvent, AutoCompleteSelectEvent } from 'primeng/autocomplete';
import { catchError, map, of, startWith, switchMap, timer } from 'rxjs';

import { LinkedInTargetingEditorComponent } from '../linkedin-targeting-editor/linkedin-targeting-editor.component';

/**
 * The Optimize tab's LinkedIn targeting change for one campaign row (#7404). The create-time editor
 * (`lfx-linkedin-targeting-editor`, its facets, search, segments and rules) edits the clauses and exclusions, and a
 * location picker the locations; together they are the campaign's WHOLE audience, which campaign-service's
 * `update-campaign-targeting` replaces on LinkedIn. Like the bid form, this owns the form only: the parent owns the
 * request, the row's ETag and every outcome. The rules live in `campaign-linkedin-targeting-update.utils.ts`.
 */
@Component({
  selector: 'lfx-linkedin-targeting-update-form',
  imports: [AutocompleteComponent, ButtonComponent, LinkedInTargetingEditorComponent],
  templateUrl: './linkedin-targeting-update-form.component.html',
})
export class LinkedInTargetingUpdateFormComponent implements OnInit {
  private readonly campaignService = inject(CampaignService);
  private readonly fb = inject(FormBuilder);

  public readonly projectSlug = input.required<string>();
  public readonly campaignId = input.required<string>();
  public readonly campaignName = input.required<string>();
  /** The targeting this session CONFIRMED for the row, to start from; `null` starts empty (the index carries no targeting). */
  public readonly initial = input<LinkedInTargetingUpdateChange | null>(null);
  /** A targeting change for this row is in flight. */
  public readonly pending = input(false);
  /** Why submitting is not possible right now, or `''` — see `CampaignRow.linkedInTargetingBlockedReason`. */
  public readonly blockedReason = input('');
  /** The last failed outcome for this row, as the parent classified it. */
  public readonly outcome = input<LinkedInTargetingUpdateOutcome | null>(null);

  public readonly submitTargeting = output<LinkedInTargetingUpdateChange>();
  public readonly cancelEdit = output<void>();

  protected readonly geoSearchForm = this.fb.group({ location: this.fb.control<LinkedInGeoSearchOption | string | null>(null) });

  protected readonly note = LINKEDIN_TARGETING_UPDATE_NOTE;
  protected readonly unconfirmedFallback = LINKEDIN_TARGETING_UPDATE_OUTCOME_UNCONFIRMED;
  protected readonly segmentsWithheld = LINKEDIN_TARGETING_UPDATE_SEGMENTS_WITHHELD;
  protected readonly geoSearchMinLength = LINKEDIN_GEO_SEARCH_BOUNDS.minQueryLength;

  protected readonly draft = signal<LinkedInTargetingDraft>(emptyLinkedInTargetingUpdateChange().draft);
  protected readonly geoTargets = signal<LinkedInGeoTarget[]>([]);
  protected readonly geoSearchQuery = signal('', { equal: () => false });
  /** Whether Save was pressed, so the refusal is shown only once the operator tried. */
  protected readonly attempted = signal(false);
  /** Whether THIS mount started from `initial` (set once in `ngOnInit`); a remount after a refresh decides afresh. */
  private readonly startedFromInitial = signal(false);
  /** The ad account is the one the project's connection resolves to, which campaign-service requires the campaign to be on. */
  protected readonly segmentsOwner = computed(() => linkedInSegmentsOwnerKey(this.projectSlug(), null));
  protected readonly refusal = computed(() => linkedInTargetingUpdateChangeRefusal({ draft: this.draft(), geoTargets: this.geoTargets() }));
  /**
   * The parent's blocked reason, else a stale start: this panel opened on the session's saved targeting and the parent has
   * since withdrawn it (a newer write on the row was seen), so Save would send the old audience under the fresh ETag.
   */
  protected readonly effectiveBlockedReason = computed(() => {
    if (this.blockedReason() !== '') return this.blockedReason();
    return this.startedFromInitial() && this.initial() === null ? LINKEDIN_TARGETING_UPDATE_BLOCKED_PREFILL_STALE_REASON : '';
  });
  /** The blocked reason, unless a `conflict` outcome already says the same thing. */
  protected readonly visibleBlockedReason = computed(() => (this.outcome()?.state === 'conflict' ? '' : this.effectiveBlockedReason()));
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
  protected readonly geoSearchOptions = computed(() => linkedInGeoSearchOptions(this.geoSearchState().locations, this.geoTargets()));
  protected readonly geoSearchFailed = computed(() => this.geoSearchState().failed);
  protected readonly geoSearchEmptyMessage = computed(() => {
    if (this.geoSearchState().pending) return 'Searching…';
    if (this.geoSearchFailed()) return 'The location search did not come back. Try again in a moment.';
    return 'Nothing matches. Try another word.';
  });

  public ngOnInit(): void {
    // Inputs are not readable in a field initializer; the panel is created fresh on each opening.
    const initial = this.initial();
    if (initial !== null) {
      this.startedFromInitial.set(true);
      this.draft.set(initial.draft);
      this.geoTargets.set(initial.geoTargets);
    }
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
    if (this.pending() || this.effectiveBlockedReason() !== '') return;
    this.attempted.set(true);
    if (this.refusal() !== null) return;
    this.submitTargeting.emit({ draft: this.draft(), geoTargets: this.geoTargets() });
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
