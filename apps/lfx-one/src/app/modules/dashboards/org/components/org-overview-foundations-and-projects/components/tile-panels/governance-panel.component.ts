// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DIALOG_DATA } from '@angular/cdk/dialog';
import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal, type Signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { BoardMembersService } from '@modules/dashboards/org/org-people/services/board-members.service';
import { CommitteeMembersService } from '@modules/dashboards/org/org-people/services/committee-members.service';
import type { OrgLensGovernancePanelRow, OrgLensGovernanceReconciliation, OrgLensTilePanelData } from '@lfx-one/shared/interfaces';
import { UiEmptyStateComponent } from '@shared/uikit/empty-state/empty-state.component';
import { UiSearchInputComponent } from '@shared/uikit/search-input/search-input.component';
import { UiSkeletonComponent } from '@shared/uikit/skeleton/skeleton.component';
import { catchError, forkJoin, map, of, startWith, switchMap } from 'rxjs';

import { matchesSearch, reconcileGovernanceSeats, toGovernancePanelRows } from '../../helpers/tile-panels.helper';
import { TilePanelChip, TilePanelShellComponent } from './tile-panel-shell.component';

type GovernanceState = { status: 'loading' } | { status: 'error' } | { status: 'ready'; seats: OrgLensGovernancePanelRow[] };
type GovernanceSort = 'person' | 'foundation';

interface PersonGroup {
  personKey: string;
  personName: string;
  seats: OrgLensGovernancePanelRow[];
}

/**
 * The Governance Roles tile's panel. The header and chips are the tile's own figures (warehouse); the list is the live seat
 * records the People › Board and Committee tabs read. When the two disagree, the header stays the tile's number and the panel
 * says so (see `reconciliation`), instead of showing two unlabelled numbers.
 */
@Component({
  selector: 'lfx-governance-panel',
  imports: [DecimalPipe, TilePanelShellComponent, UiEmptyStateComponent, UiSearchInputComponent, UiSkeletonComponent],
  templateUrl: './governance-panel.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GovernancePanelComponent {
  private readonly boardService = inject(BoardMembersService);
  private readonly committeeService = inject(CommitteeMembersService);
  protected readonly data = inject<OrgLensTilePanelData>(DIALOG_DATA);

  protected readonly search = signal('');
  protected readonly sort = signal<GovernanceSort>('person');
  protected readonly groupByPerson = signal(false);
  private readonly retryTick = signal(0);

  protected readonly total: number = this.data.strip.governanceRoles.total;
  protected readonly chips: TilePanelChip[] = [
    { label: 'Board', count: this.data.strip.governanceRoles.boardMembers },
    { label: 'Committee', count: this.data.strip.governanceRoles.committeeMembers },
  ].filter((c) => c.count > 0);
  protected readonly definition =
    'Committee and Board seats the company holds in LF foundations. A seat is counted once, so a person with two seats counts twice.';

  protected readonly state: Signal<GovernanceState> = this.initState();
  protected readonly seats: Signal<OrgLensGovernancePanelRow[]> = computed(() => {
    const s = this.state();
    return s.status === 'ready' ? s.seats : [];
  });
  protected readonly reconciliation: Signal<OrgLensGovernanceReconciliation | null> = computed(() => {
    const s = this.state();
    return s.status === 'ready' ? reconcileGovernanceSeats(this.data.strip, s.seats) : null;
  });
  protected readonly filtered: Signal<OrgLensGovernancePanelRow[]> = computed(() => this.initFiltered());
  protected readonly groups: Signal<PersonGroup[]> = computed(() => this.initGroups());

  protected retry(): void {
    this.retryTick.update((n) => n + 1);
  }

  private initFiltered(): OrgLensGovernancePanelRow[] {
    const term = this.search();
    const rows = this.seats().filter((r) => matchesSearch(term, r.personName, r.foundationName, r.committeeName, r.role, r.votingStatus));
    const by = this.sort() === 'foundation' ? (r: OrgLensGovernancePanelRow) => r.foundationName : (r: OrgLensGovernancePanelRow) => r.personName;
    return [...rows].sort((a, b) => by(a).localeCompare(by(b), 'en-US') || a.personName.localeCompare(b.personName, 'en-US'));
  }

  private initGroups(): PersonGroup[] {
    const byPerson = new Map<string, PersonGroup>();
    for (const seat of this.filtered()) {
      const group = byPerson.get(seat.personKey) ?? { personKey: seat.personKey, personName: seat.personName, seats: [] };
      group.seats.push(seat);
      byPerson.set(seat.personKey, group);
    }
    return [...byPerson.values()];
  }

  private initState(): Signal<GovernanceState> {
    return toSignal(
      toObservable(this.retryTick).pipe(
        switchMap(() =>
          forkJoin([this.boardService.getBoardMembers(this.data.lensKey), this.committeeService.getCommitteeMembers(this.data.lensKey)]).pipe(
            map(
              ([board, committee]): GovernanceState => ({
                status: 'ready',
                seats: [...toGovernancePanelRows(board.assignments, 'Board'), ...toGovernancePanelRows(committee.assignments, 'Committee')],
              })
            ),
            startWith<GovernanceState>({ status: 'loading' }),
            catchError(() => of<GovernanceState>({ status: 'error' }))
          )
        )
      ),
      { initialValue: { status: 'loading' } }
    );
  }
}
