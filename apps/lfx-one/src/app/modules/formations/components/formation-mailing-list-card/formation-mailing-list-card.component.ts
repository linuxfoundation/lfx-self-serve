// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, inject, input, Signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { FORMATION_DETAIL_COPY } from '@lfx-one/shared/constants';
import type { FormationMailingListRow } from '@lfx-one/shared/interfaces';
import { buildFormationMailingLists } from '@lfx-one/shared/utils';
import { MailingListService } from '@services/mailing-list.service';
import { SkeletonModule } from 'primeng/skeleton';
import { BehaviorSubject, catchError, combineLatest, map, of, startWith, switchMap } from 'rxjs';

interface MailingListCardState {
  loading: boolean;
  failed: boolean;
  lists: FormationMailingListRow[];
}

/**
 * Mailing lists card on the formation page (#6999 A2): every list of the project with its address, subscriber count and a link
 * to it. No formation-list marker exists yet (#7044), so all of the project's lists are shown. "Messages this week" is left
 * out: no existing read provides it.
 */
@Component({
  selector: 'lfx-formation-mailing-list-card',
  imports: [RouterLink, SkeletonModule],
  templateUrl: './formation-mailing-list-card.component.html',
})
export class FormationMailingListCardComponent {
  private readonly mailingListService = inject(MailingListService);

  public readonly projectUid = input.required<string>();

  protected readonly copy = FORMATION_DETAIL_COPY.mailingLists;

  private readonly reload$ = new BehaviorSubject<void>(undefined);
  private readonly state: Signal<MailingListCardState> = this.initState();
  protected readonly loading = computed(() => this.state().loading);
  protected readonly failed = computed(() => this.state().failed);
  protected readonly lists = computed(() => this.state().lists);

  protected onRetry(): void {
    this.reload$.next(undefined);
  }

  private initState(): Signal<MailingListCardState> {
    return toSignal(
      combineLatest([toObservable(this.projectUid), this.reload$]).pipe(
        switchMap(([uid]) =>
          this.mailingListService.getMailingListsByProject(uid).pipe(
            map((lists): MailingListCardState => ({ loading: false, failed: false, lists: buildFormationMailingLists(lists) })),
            catchError(() => of<MailingListCardState>({ loading: false, failed: true, lists: [] })),
            startWith<MailingListCardState>({ loading: true, failed: false, lists: [] })
          )
        )
      ),
      { initialValue: { loading: true, failed: false, lists: [] } }
    );
  }
}
