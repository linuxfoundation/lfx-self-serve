// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, inject, input, linkedSignal, Signal, signal, untracked, WritableSignal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ButtonComponent } from '@components/button/button.component';
import {
  CAMPAIGN_GOOGLE_SEARCH_TERM_NEGATIVE_NOT_SENT_MESSAGE,
  CAMPAIGN_GOOGLE_SEARCH_TERMS_PANEL_IDLE,
  CAMPAIGN_NEGATIVE_KEYWORD_PLATFORM_RULES,
} from '@lfx-one/shared/constants';
import type { CampaignGoogleSearchTermsPanelState, GoogleSearchTermsDisplayRow } from '@lfx-one/shared/interfaces';
import { buildGoogleSearchTermsTable, googleSearchTermLastOutcome, googleSearchTermNegativeAction, negativeKeywordOutcomesSeq } from '@lfx-one/shared/utils';
import { CampaignNegativeKeywordsService } from '@services/campaign-negative-keywords.service';
import { CampaignService } from '@services/campaign.service';
import { campaignGoogleSearchTermsFailureState } from '@shared/utils/campaign-google-search-terms-error.utils';
import { campaignNegativeKeywordsKey, negativeKeywordUnconfirmedAdvice } from '@shared/utils/campaign-negative-keywords.utils';
import { ConfirmationService } from 'primeng/api';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { catchError, defer, map, of, startWith, switchMap } from 'rxjs';

/**
 * One Google Ads campaign's search terms (#7555, lfx-v2-campaign-service#935), under the Optimize tab row:
 * the queries that triggered its ads over the trailing 30 days, with Google's status, impressions, clicks,
 * cost and conversions, and "Add as negative" on a term the campaign does not exclude yet.
 *
 * Read only when the operator asks (Show / Refresh): every read reaches Google. A deployment whose
 * campaign-service does not serve the read yet answers `unavailable`: the panel says so in grey and offers
 * no button. "Add as negative" asks first, then sends the term as an Exact negative through the root
 * `CampaignNegativeKeywordsService`, the same request the row's negative-keyword editor sends, so the two
 * share one in-flight guard and the outcome outlives this panel.
 */
@Component({
  selector: 'lfx-campaign-google-search-terms-panel',
  imports: [ButtonComponent, ConfirmDialogModule],
  providers: [ConfirmationService],
  templateUrl: './campaign-google-search-terms-panel.component.html',
})
export class CampaignGoogleSearchTermsPanelComponent {
  private readonly campaignService = inject(CampaignService);
  private readonly negativeKeywordsService = inject(CampaignNegativeKeywordsService);
  private readonly confirmationService = inject(ConfirmationService);

  public readonly projectSlug = input.required<string>();
  public readonly briefId = input.required<string>();
  public readonly campaignId = input.required<string>();
  public readonly campaignName = input('');
  /** The row's negative-keyword lever is available (live, provisioned, not adopted…). Without it no term offers the action. */
  public readonly negativesAvailable = input(false);

  protected readonly confirmKey = computed(() => `google-search-terms-add-negative-${this.campaignId()}`);

  /** The route refuses an empty project or brief, so the button is withheld until both are known. */
  protected readonly canRead: Signal<boolean> = computed(() => this.projectSlug() !== '' && this.briefId() !== '');

  /** How many times the operator asked THIS campaign; reset when the row's campaign changes. */
  private readonly attempts = linkedSignal<string, number>({
    source: () => JSON.stringify([this.projectSlug(), this.briefId(), this.campaignId()]),
    computation: () => 0,
  });

  /**
   * Terms whose confirmed add went nowhere because another keyword write of the campaign had started, keyed
   * by campaign and term so a note never shows on another row's campaign, with the term's newest outcome
   * sequence number then: a later outcome for the term (the editor added it, say) supersedes the note.
   * Cleared on the next try.
   */
  private readonly notSent: WritableSignal<Record<string, { message: string; seq: number }>> = signal({});

  protected readonly state: Signal<CampaignGoogleSearchTermsPanelState> = this.initState();
  protected readonly buttonLabel: Signal<string> = computed(() => (this.state().status === 'idle' ? 'Show search terms' : 'Refresh search terms'));
  protected readonly rows: Signal<GoogleSearchTermsDisplayRow[]> = this.initRows();

  /** Reads (or re-reads) the table. Ignored while a read is in flight, once unavailable, or when the row is not addressable. */
  public load(): void {
    const status = this.state().status;
    if (!this.canRead() || status === 'loading' || status === 'unavailable') {
      return;
    }
    this.attempts.update((n) => n + 1);
  }

  /**
   * Asks before adding. The term, campaign and brief are fixed HERE, from the row the operator is looking
   * at, so a re-read landing while the dialog is open cannot change what is sent.
   */
  protected confirmAddNegative(row: GoogleSearchTermsDisplayRow): void {
    if (row.action.state !== 'available' || !this.negativesAvailable()) {
      return;
    }
    const submission = {
      projectSlug: this.projectSlug(),
      briefId: this.briefId(),
      campaignId: this.campaignId(),
      campaignName: this.campaignName(),
      platform: 'google-ads' as const,
      keywords: [row.negativeText],
      matchType: CAMPAIGN_NEGATIVE_KEYWORD_PLATFORM_RULES['google-ads'].defaultMatchType,
    };
    // The last request could not confirm this term: it may already be a negative, so say so first.
    const verifyFirst = row.action.outcomeTone === 'warning' ? ` ${negativeKeywordUnconfirmedAdvice('google-ads')}` : '';
    // Google lists the term as one of the campaign's keywords: the negative stops that keyword serving for this search.
    const keywordWarning = row.added ? ' It is also a keyword of this campaign, which then stops serving for this search.' : '';
    const noteKey = this.noteKey(submission.campaignId, row.negativeText);
    const outcomeSeqAtRefusal = (): number =>
      googleSearchTermLastOutcome(row.negativeText, this.negativeKeywordsService.requests()[this.requestKey()] ?? null, 0)?.seq ?? 0;
    this.confirmationService.confirm({
      key: this.confirmKey(),
      header: 'Add a negative keyword?',
      message: `Add "${row.negativeText}" as an Exact negative keyword to ${submission.campaignName}? ${CAMPAIGN_NEGATIVE_KEYWORD_PLATFORM_RULES['google-ads'].destination} The campaign then stops showing ads for that search.${keywordWarning} This changes a live campaign.${verifyFirst}`,
      acceptLabel: 'Add as negative',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'p-button-sm',
      rejectButtonStyleClass: 'p-button-outlined p-button-sm',
      // The service refuses (returns false) when another keyword write of the campaign started while the
      // dialog was open: say so on the row, or the operator would believe the term was added.
      accept: () => {
        const sent = this.negativeKeywordsService.submit(submission);
        this.notSent.update((all) => {
          const next = { ...all };
          delete next[noteKey];
          return sent ? next : { ...next, [noteKey]: { message: CAMPAIGN_GOOGLE_SEARCH_TERM_NEGATIVE_NOT_SENT_MESSAGE, seq: outcomeSeqAtRefusal() } };
        });
      },
    });
  }

  private requestKey(): string {
    return campaignNegativeKeywordsKey(this.projectSlug(), this.briefId(), this.campaignId());
  }

  private noteKey(campaignId: string, negativeText: string): string {
    return JSON.stringify([this.projectSlug(), this.briefId(), campaignId, negativeText]);
  }

  private initRows(): Signal<GoogleSearchTermsDisplayRow[]> {
    return computed(() => {
      const table = this.state().table;
      if (this.state().status !== 'ready' || table === null) {
        return [];
      }
      const projectSlug = this.projectSlug();
      const campaignId = this.campaignId();
      const request = this.negativeKeywordsService.requests()[this.requestKey()] ?? null;
      const readAfterSeq = this.state().readAfterSeq ?? 0;
      // Reads the holds' signals, so a hold taken or released elsewhere re-renders the rows.
      const held = this.negativeKeywordsService.isWriteHeld(projectSlug, campaignId);
      const offered = this.negativesAvailable();
      const notSent = this.notSent();
      return table.rows.map((row) => {
        const sendable = row.negative === 'available' && offered;
        const action = sendable
          ? googleSearchTermNegativeAction(row.negativeText, request, held, readAfterSeq)
          : googleSearchTermNegativeAction('', null, false);
        const note = sendable ? notSent[this.noteKey(campaignId, row.negativeText)] : undefined;
        const superseded = note === undefined || (googleSearchTermLastOutcome(row.negativeText, request, 0)?.seq ?? 0) > note.seq;
        return { ...row, action, notSentMessage: superseded ? '' : note.message };
      });
    });
  }

  private initState(): Signal<CampaignGoogleSearchTermsPanelState> {
    const request = computed(() => ({ projectSlug: this.projectSlug(), briefId: this.briefId(), campaignId: this.campaignId(), attempt: this.attempts() }));
    return toSignal(
      toObservable(request).pipe(
        // switchMap drops an answer the operator has moved past, so a slow read cannot paint over the current row.
        switchMap((target) => {
          if (target.attempt === 0) {
            return of(CAMPAIGN_GOOGLE_SEARCH_TERMS_PANEL_IDLE);
          }
          // Outcomes that settled before this read began are superseded by what Google reports in it.
          return defer(() => {
            const readAfterSeq = untracked(() => negativeKeywordOutcomesSeq(this.negativeKeywordsService.requests()[this.requestKey()] ?? null));
            return this.campaignService
              .getCampaignSearchTerms(target.projectSlug, target.briefId, target.campaignId)
              .pipe(
                map((read): CampaignGoogleSearchTermsPanelState => ({ status: 'ready', table: buildGoogleSearchTermsTable(read), message: '', readAfterSeq }))
              );
          }).pipe(
            catchError((error: unknown) => of(campaignGoogleSearchTermsFailureState(error))),
            startWith<CampaignGoogleSearchTermsPanelState>({ status: 'loading', table: null, message: '' })
          );
        })
      ),
      { initialValue: CAMPAIGN_GOOGLE_SEARCH_TERMS_PANEL_IDLE }
    );
  }
}
