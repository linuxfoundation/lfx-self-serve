// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import {
  afterNextRender,
  Component,
  computed,
  inject,
  makeStateKey,
  PLATFORM_ID,
  REQUEST,
  REQUEST_CONTEXT,
  signal,
  Signal,
  TransferState,
  untracked,
  WritableSignal,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { VOTE_LABEL, VOTES_REDESIGN_FLAG } from '@lfx-one/shared/constants';
import { MeetingPageRedesignDecision, ServerRequestContext } from '@lfx-one/shared/interfaces';
import { FeatureFlagService } from '@services/feature-flag.service';
import { LensService } from '@services/lens.service';
import { mirrorOverridesToCookie, readCookieOverride } from '@shared/guards/meeting-page-redesign.guard';

import { VotesDashboardComponent } from '../votes-dashboard/votes-dashboard.component';

/** The shell the server chose for a `/project/votes` or `/foundation/votes` render; read once by the browser. */
export const VOTES_LIST_REDESIGN_KEY = makeStateKey<MeetingPageRedesignDecision>('votesListRedesign');

/**
 * Route entry for the votes lists: the votes dashboard with its existing chrome, or with the redesigned shell behind
 * `VOTES_REDESIGN_FLAG` (#6219). Both render the same dashboard, so the list, counts and cast drawer are shared.
 * @description Mirrors `GroupsEntryComponent`. The flat `/votes` shows the redesign in the Me lens only and decides in the browser.
 * `/project/votes` and `/foundation/votes` decide on the server from `ServerRequestContext.flags` and hand that over in
 * TransferState, so the server renders the chosen shell and hydration keeps it.
 */
@Component({
  selector: 'lfx-votes-entry',
  templateUrl: './votes-entry.component.html',
  imports: [VotesDashboardComponent],
  host: { class: 'block' },
})
export class VotesEntryComponent {
  private readonly featureFlagService = inject(FeatureFlagService);
  private readonly lensService = inject(LensService);
  private readonly route = inject(ActivatedRoute);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly transferState = inject(TransferState);
  private readonly request = inject(REQUEST, { optional: true });
  private readonly requestContext = inject(REQUEST_CONTEXT, { optional: true }) as ServerRequestContext | null;

  protected readonly loadingLabel = `Loading ${VOTE_LABEL.plural.toLowerCase()}`;

  private readonly path: string = this.route.snapshot.pathFromRoot.flatMap((s) => s.url.map((u) => u.path)).join('/');
  private readonly isFlatVotesUrl: boolean = this.path === 'votes';
  /** The list pages the redesign covers: the Me lens list and the project and foundation lists. */
  private readonly isListUrl: boolean = this.isFlatVotesUrl || this.path === 'project/votes' || this.path === 'foundation/votes';
  /** `null` until resolved (always on the server for the flat URL). Other URLs start at `false`. Fixed once resolved. */
  private readonly showRedesign: WritableSignal<boolean | null> = signal(this.isListUrl ? null : false);

  protected readonly view: Signal<'loading' | 'v1' | 'redesign'> = this.initView();

  public constructor() {
    if (!this.isListUrl) return;
    const browser = isPlatformBrowser(this.platformId);
    if (!this.isFlatVotesUrl) {
      if (!browser) {
        this.resolve(readCookieOverride(this.request, VOTES_REDESIGN_FLAG) ?? this.requestContext?.flags?.votesRedesign ?? false);
        this.transferState.set(VOTES_LIST_REDESIGN_KEY, { id: this.path, enabled: this.showRedesign() === true });
        return;
      }
      mirrorOverridesToCookie();
      const decided = this.transferState.get(VOTES_LIST_REDESIGN_KEY, null);
      this.transferState.remove(VOTES_LIST_REDESIGN_KEY);
      if (decided?.id === this.path) {
        this.showRedesign.set(decided.enabled);
        return;
      }
    }
    // LaunchDarkly is browser-only: on the server the flat URL stays on the loading state.
    if (browser) afterNextRender(() => void this.resolveFlag());
  }

  private initView(): Signal<'loading' | 'v1' | 'redesign'> {
    return computed(() => {
      const showRedesign = this.showRedesign();
      if (showRedesign === null) return 'loading';
      return showRedesign ? 'redesign' : 'v1';
    });
  }

  private async resolveFlag(): Promise<void> {
    // The flat URL keeps the existing page outside Me; no flag decision is needed after hydration.
    if (this.isFlatVotesUrl && untracked(() => this.lensService.activeLens()) !== 'me') {
      this.resolve(false);
      return;
    }

    const override = this.featureFlagService.getFlagOverride(VOTES_REDESIGN_FLAG);
    if (override !== undefined) {
      this.resolve(override);
      return;
    }

    if (!this.featureFlagService.providerReady()) {
      const ready = await this.featureFlagService.waitForReady({ guard: 'VotesEntryComponent', flag: VOTES_REDESIGN_FLAG });
      if (!ready) {
        this.resolve(false);
        return;
      }
    }

    this.resolve(this.featureFlagService.getBooleanFlag(VOTES_REDESIGN_FLAG, false)());
  }

  private resolve(flagOn: boolean): void {
    // Read the lens once, untracked: a later lens change must not swap the shell. The flat URL also serves the org lens,
    // which keeps the existing page.
    this.showRedesign.set(flagOn && (!this.isFlatVotesUrl || untracked(() => this.lensService.activeLens()) === 'me'));
  }
}
