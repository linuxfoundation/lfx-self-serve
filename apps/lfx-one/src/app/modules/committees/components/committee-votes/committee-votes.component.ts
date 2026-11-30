// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal, Signal } from '@angular/core';
import { Router } from '@angular/router';
import { ButtonComponent } from '@components/button/button.component';
import { CardComponent } from '@components/card/card.component';
import { PollType } from '@lfx-one/shared/enums';
import { Committee, Vote } from '@lfx-one/shared/interfaces';
import { buildCommitteeCreateQueryParams } from '@lfx-one/shared/utils';
import { VoteCreateMenuComponent } from '@app/modules/votes/components/vote-create-menu/vote-create-menu.component';
import { VotesTableComponent } from '@app/modules/votes/components/votes-table/votes-table.component';
import { CommitteeService } from '@services/committee.service';
import { LensService } from '@services/lens.service';
import { MessageService } from 'primeng/api';
import { finalize } from 'rxjs';

@Component({
  selector: 'lfx-committee-votes',
  imports: [ButtonComponent, CardComponent, VoteCreateMenuComponent, VotesTableComponent],
  templateUrl: './committee-votes.component.html',
  styleUrl: './committee-votes.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CommitteeVotesComponent {
  private readonly committeeService = inject(CommitteeService);
  private readonly lensService = inject(LensService);
  private readonly messageService = inject(MessageService);
  private readonly router = inject(Router);

  // Inputs — votes data is pre-fetched and passed from committee-view so the tab badge count is
  // available before the user first opens this tab.
  public committee = input.required<Committee>();
  public canEdit = input<boolean>(false);
  public votes = input<Vote[]>([]);
  public votesLoading = input<boolean>(true);

  // Outputs
  /** Emitted when a vote is deleted so the parent can re-fetch and update the tab badge count. */
  public readonly refresh = output<void>();
  /** Relays votes-table's voteExtended output to committee-view, which holds the override in
   *  parent-owned state — this component (and any local override it held) is destroyed/recreated on
   *  every tab switch, which previously dropped the confirmed deadline (per @audigregorie, GH-3823
   *  review). */
  public readonly voteExtended = output<Vote>();
  /** Relays votes-table's voteClosed output to committee-view for the same reason as voteExtended. */
  public readonly voteClosed = output<Vote>();

  // State
  public creating = signal(false);
  public currentFirst = signal(0);
  public rowsPerPage = signal(10);

  // Data
  public createVoteQueryParams: Signal<Record<string, string>> = this.initCreateVoteQueryParams();
  // Edit-link fallback: every row here belongs to this committee, so its committee_uid admits
  // committee writers through writerGuard even when the indexed row omits the field (GH-1568).
  public editVoteQueryParams: Signal<Record<string, string>> = this.createVoteQueryParams;

  /** Mirrors the votes dashboard: a vote opens on its page, whose breadcrumb leads back. */
  public viewVote(voteUid: string): void {
    void this.router.navigate(['/votes', voteUid]);
  }

  public viewVoteResults(voteUid: string): void {
    void this.router.navigate(['/votes', voteUid], { queryParams: { tab: 'results' } });
  }

  /** votes-table's refresh output, fired after a successful delete — propagates to parent. */
  public refreshVotes(): void {
    this.refresh.emit();
  }

  protected onPageChange(event: { first: number; rows: number }): void {
    this.rowsPerPage.set(event.rows);
    this.currentFirst.set(event.first);
  }

  protected onFiltersChange(): void {
    this.currentFirst.set(0);
  }

  /** votes-table's voteExtended output — carries the confirmed vote so the row's deadline updates immediately
   *  instead of waiting on refresh()'s eventually-consistent search-index refetch (per @greptile-apps).
   *  Relayed to committee-view rather than held locally so the override survives this component being
   *  destroyed/recreated on tab switches (per @audigregorie, GH-3823 review). */
  protected onVoteExtended(vote: Vote): void {
    this.voteExtended.emit(vote);
  }

  /** votes-table's voteClosed output, relayed so the ended status survives tab switches. */
  protected onVoteClosed(vote: Vote): void {
    this.voteClosed.emit(vote);
  }

  /** The Create Vote dropdown's chosen method — re-checks write access, then opens the create form for this group with that method preselected. */
  protected onCreateVote(pollType: PollType): void {
    const committee = this.committee();
    const overviewPath = this.lensService.activeLens() === 'foundation' ? '/foundation/overview' : '/project/overview';
    const denyParams: Record<string, string> = { _notice: 'votes' };
    if (committee.project_slug) denyParams['project'] = committee.project_slug;
    const deny = () => void this.router.navigate([overviewPath], { queryParams: denyParams });

    this.creating.set(true);
    this.committeeService
      .fetchCommittee(committee.uid)
      .pipe(finalize(() => this.creating.set(false)))
      .subscribe({
        next: (fresh) => {
          if (fresh?.writer !== true) {
            deny();
            return;
          }
          void this.router.navigate(['/votes', 'create'], { queryParams: { ...this.createVoteQueryParams(), poll_type: pollType } });
        },
        error: () => deny(),
      });
  }

  // Private initializer functions
  private initCreateVoteQueryParams(): Signal<Record<string, string>> {
    return computed(() => buildCommitteeCreateQueryParams(this.committee()));
  }
}
