// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DIALOG_DATA } from '@angular/cdk/dialog';
import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal, type Signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { BoardMembersService } from '@modules/dashboards/org/org-people/services/board-members.service';
import { CommitteeMembersService } from '@modules/dashboards/org/org-people/services/committee-members.service';
import type { OrgLensGovernancePanelRow, OrgLensTilePanelData } from '@lfx-one/shared/interfaces';
import { UiEmptyStateComponent } from '@shared/uikit/empty-state/empty-state.component';
import { UiSearchInputComponent } from '@shared/uikit/search-input/search-input.component';
import { UiCheckboxComponent } from '@shared/uikit/checkbox/checkbox.component';
import { UiSkeletonComponent } from '@shared/uikit/skeleton/skeleton.component';
import { catchError, forkJoin, map, of, startWith, switchMap } from 'rxjs';

import { countPeople, countSeatKind, matchesSearch, toGovernancePanelRows } from '../../helpers/tile-panels.helper';
import { TilePanelChip, TilePanelShellComponent } from './tile-panel-shell.component';

type GovernanceState = { status: 'loading' } | { status: 'error' } | { status: 'ready'; seats: OrgLensGovernancePanelRow[] };
type GovernanceSort = 'person' | 'foundation';

interface PersonGroup {
  personKey: string;
  personName: string;
  seats: OrgLensGovernancePanelRow[];
}

/**
 * The Governance Roles tile's panel. The warehouse figure behind the tile holds counts only, no names, so the panel reads the live
 * seat records the People › Board and Committee tabs read, and lists only the seats whose holder has a real name. The header, the
 * Board and Committee chips and the people count all come from that named list, so the panel agrees with itself. Its number can
 * differ from the tile's (see the pull request); the panel does not say so.
 */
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
  protected readonly sort = signal<GovernanceSort>('person');
  protected readonly groupByPerson = signal(false);
  private readonly retryTick = signal(0);

  protected readonly definition =
    'Committee and Board seats the company holds in LF foundations, for seat holders with a name. A person with two seats counts twice.';

  protected readonly state: Signal<GovernanceState> = this.initState();
  protected readonly seats: Signal<OrgLensGovernancePanelRow[]> = computed(() => {
    const s = this.state();
    return s.status === 'ready' ? s.seats : [];
  });
  /** The header number: the named seats, or `null` until they are loaded. */
  protected readonly total: Signal<number | null> = computed(() => (this.state().status === 'ready' ? this.seats().length : null));
  protected readonly people: Signal<number> = computed(() => countPeople(this.seats()));
  protected readonly chips: Signal<TilePanelChip[]> = computed(() =>
    [
      { label: 'Board', count: countSeatKind(this.seats(), 'Board') },
      { label: 'Committee', count: countSeatKind(this.seats(), 'Committee') },
    ].filter((c) => c.count > 0)
  );
  protected readonly filtered: Signal<OrgLensGovernancePanelRow[]> = computed(() => this.initFiltered());
  protected readonly groups: Signal<PersonGroup[]> = computed(() => this.initGroups());

  protected retry(): void {
    if (this.data.governance) {
      this.data.governance.retry();
      return;
    }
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
    const shared = this.data.governance;
    // The section already read the seats for its tile; the panel shows that read and retries it, so opening it does not read again.
    if (shared) {
      return computed((): GovernanceState => {
        const s = shared.state();
        if (s.status === 'ready') return { status: 'ready', seats: s.seats };
        return { status: s.status === 'error' ? 'error' : 'loading' };
      });
    }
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
            catchError((error: unknown) => {
              console.error('Failed to read the governance seats for the panel', error);
              return of<GovernanceState>({ status: 'error' });
            })
          )
        )
      ),
      { initialValue: { status: 'loading' } }
    );
  }
}
