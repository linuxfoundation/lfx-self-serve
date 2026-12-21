// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DIALOG_DATA } from '@angular/cdk/dialog';
import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal, type Signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { BoardMembersService } from '@modules/dashboards/org/org-people/services/board-members.service';
import { CommitteeMembersService } from '@modules/dashboards/org/org-people/services/committee-members.service';
import type {
  OrgLensGovernancePanelRow,
  OrgLensGovernancePanelSort,
  OrgLensGovernancePanelState,
  OrgLensGovernancePersonGroup,
  OrgLensTilePanelChip,
  OrgLensTilePanelData,
} from '@lfx-one/shared/interfaces';
import { UiEmptyStateComponent } from '@shared/uikit/empty-state/empty-state.component';
import { UiSearchInputComponent } from '@shared/uikit/search-input/search-input.component';
import { UiCheckboxComponent } from '@shared/uikit/checkbox/checkbox.component';
import { UiSkeletonComponent } from '@shared/uikit/skeleton/skeleton.component';
import { catchError, forkJoin, map, of, startWith, switchMap } from 'rxjs';

import { countPeople, countSeatKind, matchesSearch, toGovernancePanelRows } from '../../helpers/tile-panels.helper';
import { TilePanelShellComponent } from './tile-panel-shell.component';

/** Reads named seats from People only when the drawer opens. Its totals describe this list, not the tile's distinct people. */
@Component({
  selector: 'lfx-governance-panel',
  imports: [DecimalPipe, TilePanelShellComponent, UiCheckboxComponent, UiEmptyStateComponent, UiSearchInputComponent, UiSkeletonComponent],
  templateUrl: './governance-panel.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GovernancePanelComponent {
  private readonly boardService = inject(BoardMembersService);
  private readonly committeeService = inject(CommitteeMembersService);
  protected readonly data = inject<OrgLensTilePanelData>(DIALOG_DATA);

  protected readonly search = signal('');
  protected readonly sort = signal<OrgLensGovernancePanelSort>('person');
  protected readonly groupByPerson = signal(false);
  private readonly retryTick = signal(0);

  protected readonly definition =
    'Committee and Board seats the company holds in LF foundations, for seat holders with a name. A person with two seats counts twice.';

  protected readonly state: Signal<OrgLensGovernancePanelState> = this.initState();
  protected readonly seats: Signal<OrgLensGovernancePanelRow[]> = computed(() => {
    const s = this.state();
    return s.status === 'ready' ? s.seats : [];
  });
  /** The header number: the named seats, or `null` until they are loaded. */
  protected readonly total: Signal<number | null> = computed(() => (this.state().status === 'ready' ? this.seats().length : null));
  protected readonly people: Signal<number> = computed(() => countPeople(this.seats()));
  protected readonly chips: Signal<OrgLensTilePanelChip[]> = computed(() =>
    [
      { label: 'Board', count: countSeatKind(this.seats(), 'Board') },
      { label: 'Committee', count: countSeatKind(this.seats(), 'Committee') },
    ].filter((c) => c.count > 0)
  );
  protected readonly filtered: Signal<OrgLensGovernancePanelRow[]> = computed(() => this.initFiltered());
  protected readonly groups: Signal<OrgLensGovernancePersonGroup[]> = computed(() => this.initGroups());

  protected retry(): void {
    this.retryTick.update((n) => n + 1);
  }

  private initFiltered(): OrgLensGovernancePanelRow[] {
    const term = this.search();
    const rows = this.seats().filter((r) => matchesSearch(term, r.personName, r.foundationName, r.committeeName, r.role, r.votingStatus));
    const by = this.sort() === 'foundation' ? (r: OrgLensGovernancePanelRow) => r.foundationName : (r: OrgLensGovernancePanelRow) => r.personName;
    return [...rows].sort((a, b) => by(a).localeCompare(by(b), 'en-US') || a.personName.localeCompare(b.personName, 'en-US'));
  }

  private initGroups(): OrgLensGovernancePersonGroup[] {
    const byPerson = new Map<string, OrgLensGovernancePersonGroup>();
    for (const seat of this.filtered()) {
      const group = byPerson.get(seat.personKey) ?? { personKey: seat.personKey, personName: seat.personName, seats: [] };
      group.seats.push(seat);
      byPerson.set(seat.personKey, group);
    }
    return [...byPerson.values()];
  }

  private initState(): Signal<OrgLensGovernancePanelState> {
    return toSignal(
      toObservable(this.retryTick).pipe(
        switchMap(() =>
          forkJoin([this.boardService.getBoardMembers(this.data.lensKey), this.committeeService.getCommitteeMembers(this.data.lensKey)]).pipe(
            map(
              ([board, committee]): OrgLensGovernancePanelState => ({
                status: 'ready',
                seats: [...toGovernancePanelRows(board.assignments, 'Board'), ...toGovernancePanelRows(committee.assignments, 'Committee')],
              })
            ),
            startWith<OrgLensGovernancePanelState>({ status: 'loading' }),
            catchError(() => {
              console.error('Failed to read the governance seats for the panel');
              return of<OrgLensGovernancePanelState>({ status: 'error' });
            })
          )
        )
      ),
      { initialValue: { status: 'loading' } }
    );
  }
}
