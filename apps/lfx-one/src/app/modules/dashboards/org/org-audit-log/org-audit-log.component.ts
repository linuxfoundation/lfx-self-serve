// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, inject, signal, Signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { EmptyStateComponent } from '@components/empty-state/empty-state.component';
import { PageHeaderComponent } from '@components/page-header/page-header.component';
import type { OrgAuditLogViewState } from '@lfx-one/shared/interfaces';
import { AccountContextService } from '@services/account-context.service';
import { OrgAuditLogService } from '@services/org-audit-log.service';
import { SkeletonModule } from 'primeng/skeleton';
import { catchError, combineLatest, distinctUntilChanged, map, Observable, of, startWith, switchMap } from 'rxjs';

/**
 * Company Lens Audit Log (epic #6960): the page frame. The summary cards, the toolbar and the table fill the slots this
 * template leaves for them. View only, so the header carries no actions.
 */
@Component({
  selector: 'lfx-org-audit-log',
  imports: [PageHeaderComponent, EmptyStateComponent, SkeletonModule],
  templateUrl: './org-audit-log.component.html',
})
export class OrgAuditLogComponent {
  private readonly accountContext = inject(AccountContextService);
  private readonly auditLogService = inject(OrgAuditLogService);

  protected readonly reloads = signal(0);

  protected readonly title: Signal<string> = this.initTitle();
  protected readonly viewState: Signal<OrgAuditLogViewState> = this.initViewState();

  protected retry(): void {
    this.reloads.update((count) => count + 1);
  }

  private initTitle(): Signal<string> {
    return computed(() => {
      const name = this.accountContext.selectedAccount().accountName?.trim();
      return name ? `Audit Log — ${name}` : 'Audit Log';
    });
  }

  /** Reloads on a company switch and on retry; stays loading while no company is selected. */
  private initViewState(): Signal<OrgAuditLogViewState> {
    const orgUid$ = toObservable(this.accountContext.selectedAccount).pipe(
      map((account) => account.uid),
      distinctUntilChanged()
    );
    return toSignal(
      combineLatest([orgUid$, toObservable(this.reloads)]).pipe(switchMap(([orgUid]) => (orgUid ? this.load() : of<OrgAuditLogViewState>('loading')))),
      { initialValue: 'loading' }
    );
  }

  private load(): Observable<OrgAuditLogViewState> {
    return this.auditLogService.getAuditLog().pipe(
      map((page): OrgAuditLogViewState => (page.total > 0 ? 'ready' : 'empty')),
      catchError(() => of<OrgAuditLogViewState>('error')),
      startWith<OrgAuditLogViewState>('loading')
    );
  }
}
