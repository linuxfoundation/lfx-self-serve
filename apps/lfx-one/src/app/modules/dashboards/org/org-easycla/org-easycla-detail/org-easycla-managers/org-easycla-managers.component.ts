// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, OnInit, output, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import {
  ORG_CLA_MANAGER_GRANT_RECHECK_ATTEMPTS,
  ORG_CLA_MANAGER_GRANT_RECHECK_INTERVAL_MS,
  ORG_CLA_MANAGER_REFUSAL_COPY,
  ORG_CLA_MANAGER_REFUSALS,
  ORG_CLA_MANAGER_REMOVE_COPY,
  ORG_CLA_MANAGERS_COPY,
} from '@lfx-one/shared/constants';
import type { OrgClaGroup, OrgClaManager, OrgClaManagerAddRequest, OrgClaManagerRefusal, OrgClaManagerRow } from '@lfx-one/shared/interfaces';
import { buildMeetingOrganizerMailto, orgClaPairFoundationSfid, orgClaPairProjectSfid } from '@lfx-one/shared/utils';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DialogService, DynamicDialogRef } from 'primeng/dynamicdialog';
import { SkeletonModule } from 'primeng/skeleton';
import {
  combineLatest,
  concatMap,
  distinctUntilChanged,
  EMPTY,
  finalize,
  forkJoin,
  interval,
  map,
  Observable,
  of,
  skip,
  startWith,
  Subscription,
  switchMap,
  take,
  takeUntil,
  takeWhile,
  tap,
} from 'rxjs';

import { ButtonComponent } from '@components/button/button.component';
import { EmptyStateComponent } from '@components/empty-state/empty-state.component';
import { MessageComponent } from '@components/message/message.component';
import { OrgEditAccessService } from '@services/org-edit-access.service';
import { OrgLensClaService } from '@services/org-lens-cla.service';
import { OrgClaSelfClaimsService } from '@shared/services/org-cla-self-claims.service';
import { OrgClaSelfRemovalsService } from '@shared/services/org-cla-self-removals.service';

import {
  orgClaAddManagerDialogConfig,
  OrgEasyclaAddManagerDialogComponent,
} from '../../org-easycla-add-manager-dialog/org-easycla-add-manager-dialog.component';

@Component({
  selector: 'lfx-org-easycla-managers',
  imports: [ButtonComponent, ConfirmDialogModule, EmptyStateComponent, MessageComponent, SkeletonModule],
  providers: [DialogService, ConfirmationService],
  templateUrl: './org-easycla-managers.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrgEasyclaManagersComponent implements OnInit {
  private readonly claService = inject(OrgLensClaService);
  private readonly orgEditAccess = inject(OrgEditAccessService);
  private readonly dialogService = inject(DialogService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly messageService = inject(MessageService);
  private readonly selfRemovals = inject(OrgClaSelfRemovalsService);
  private readonly selfClaims = inject(OrgClaSelfClaimsService);
  private readonly destroyRef = inject(DestroyRef);

  public readonly orgUid = input.required<string>();
  public readonly signatureId = input.required<string>();
  public readonly signed = input.required<boolean>();
  public readonly claGroup = input.required<OrgClaGroup>();

  public readonly managerCountChanged = output<number>();
  public readonly rosterChanged = output<void>();

  protected readonly copy = ORG_CLA_MANAGERS_COPY;

  protected readonly managers = signal<OrgClaManager[] | null>(null);
  protected readonly loading = signal(false);
  protected readonly loadFailed = signal(false);
  protected readonly writing = signal(false);
  private destroyed = false;
  private addDialog: DynamicDialogRef | null = null;
  private grantRecheck: Subscription | null = null;
  // Each ACS grant request takes the next number, and only the latest may write the grants: the
  // load-time request can still be in flight when a post-claim recheck has already granted Add.
  private grantRequest = 0;

  private readonly contextChanged$ = combineLatest([toObservable(this.orgUid), toObservable(this.signatureId), toObservable(this.signed)]).pipe(skip(1));

  protected readonly empty = computed(() => this.managers()?.length === 0);

  protected readonly lastManager = computed(() => this.managers()?.length === 1);

  protected readonly rows = computed(() => this.initRows());

  /**
   * ACS grants for the two manager writes (#1984). Separate strings: Add is the same
   * `signature_approval_list:update` Corporate Console uses for that button; Remove is
   * `cla_manager_delete:remove`.
   */
  private readonly addGrant = signal<boolean | null>(null);
  private readonly removeGrant = signal<boolean | null>(null);

  private readonly onRoster = computed(() => this.claGroup().viewerIsClaManager === true);

  protected readonly canAdd = computed(() => this.onRoster() && this.addGrant() === true && !this.loadFailed());
  protected readonly canRemove = computed(() => this.onRoster() && this.removeGrant() === true);

  protected readonly canBecomeInitial = computed(() => this.signed() && this.empty() && !this.loadFailed() && this.orgEditAccess.canEditSelected());

  protected readonly addBlockedReason = computed(() => (this.onRoster() ? undefined : this.copy.offRosterReason));
  protected readonly addAriaLabel = computed(() => this.initAddAriaLabel());

  public constructor() {
    this.contextChanged$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.onContextChanged());

    toObservable(computed(() => this.initWriteGrantPair()))
      .pipe(
        distinctUntilChanged(),
        tap(() => {
          this.addGrant.set(null);
          this.removeGrant.set(null);
        }),
        switchMap((pair) => this.fetchLatestWriteGrants(pair)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((grants) => this.applyWriteGrants(grants));

    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.dismissPendingWrites();
    });
  }

  // The parent renders this panel only while its tab is selected, so being constructed is the
  // signal to load. A parent-driven trigger cannot work here: the app is zoneless, so the pass
  // that creates this component is scheduled as a macrotask, and anything the parent queues on
  // selection runs while its own view query is still empty.
  public ngOnInit(): void {
    this.loadIfNeeded();
  }

  /**
   * Loads the roster once the tab is showing. Idempotent: a second call after the first
   * request or a completed load is a no-op. The parent used to drive this; construction is
   * now the same moment (the panel is created only while the tab is selected).
   */
  public loadIfNeeded(): void {
    if (!this.signed() || this.loading() || this.managers() !== null || this.loadFailed()) return;
    this.fetchManagers();
  }

  protected retry(): void {
    this.fetchManagers();
  }

  protected becomeInitialManager(): void {
    if (!this.canBecomeInitial() || this.writing() || this.loading()) return;

    const target = this.writeTarget();
    if (!target) return;

    this.writing.set(true);
    this.claService
      .claimInitialManager(target.orgUid, target.signatureId)
      .pipe(
        finalize(() => {
          if (!this.destroyed) this.writing.set(false);
        })
      )
      .subscribe({
        next: () => {
          if (this.destroyed) {
            this.selfClaims.record(target.orgUid, target.signatureId);
            return;
          }
          if (!this.stillOn(target)) {
            this.rosterChanged.emit();
            return;
          }
          this.messageService.add({
            severity: 'success',
            summary: this.copy.becomeSucceeded,
            detail: this.copy.becomeSucceededDetail,
          });
          this.fetchManagers();
          this.rosterChanged.emit();
          this.recheckWriteGrants(target);
        },
        error: (error: unknown) => {
          if (this.destroyed || !this.stillOn(target)) return;
          this.reportRefusal(error);
        },
      });
  }

  protected openAdd(): void {
    if (!this.canAdd() || this.writing() || this.loading() || this.loadFailed()) return;

    const target = this.writeTarget();
    if (!target) return;

    this.addDialog?.close();
    const ref = this.dialogService.open(OrgEasyclaAddManagerDialogComponent, orgClaAddManagerDialogConfig());
    if (!ref) return;

    this.addDialog = ref;
    ref.onClose.pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe((request?: OrgClaManagerAddRequest) => {
      this.addDialog = null;
      if (request) this.addManager(request, target);
    });
  }

  protected confirmRemove(manager: OrgClaManager): void {
    if (!this.canRemove() || this.writing() || this.loading() || this.lastManager()) return;

    const target = this.writeTarget();
    if (!target) return;

    const label = this.displayName(manager);
    this.confirmationService.confirm({
      header: ORG_CLA_MANAGER_REMOVE_COPY.title(label),
      message: this.isSelf(manager) ? ORG_CLA_MANAGER_REMOVE_COPY.self : ORG_CLA_MANAGER_REMOVE_COPY.other(label),
      acceptLabel: this.copy.removeAction,
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'p-button-danger p-button-sm',
      rejectButtonStyleClass: 'p-button-secondary p-button-sm p-button-outlined',
      accept: () => this.removeManager(manager, target),
    });
  }

  protected displayName(manager: OrgClaManager): string {
    return manager.name?.trim() || manager.lfUsername;
  }

  protected isSelf(manager: OrgClaManager): boolean {
    return manager.isViewer === true;
  }

  private initWriteGrantPair(): string {
    if (!this.signed()) return '';
    const orgUid = this.orgUid();
    const group = this.claGroup();
    const projectSfid = orgClaPairProjectSfid(group);
    const foundationSfid = orgClaPairFoundationSfid(group) ?? '';
    return orgUid && projectSfid ? `${orgUid}::${projectSfid}::${foundationSfid}` : '';
  }

  private fetchWriteGrants(pair: string): Observable<{ add: boolean; remove: boolean }> {
    if (!pair) return of({ add: false, remove: false });
    const [orgUid, projectSfid, foundationSfid] = pair.split('::');
    const foundation = foundationSfid || undefined;
    return forkJoin({
      add: this.claService.checkPermission(orgUid, 'approval-list-update', projectSfid, foundation),
      remove: this.claService.checkPermission(orgUid, 'cla-manager-delete', projectSfid, foundation),
    });
  }

  private fetchLatestWriteGrants(pair: string): Observable<{ add: boolean; remove: boolean; request: number }> {
    const request = ++this.grantRequest;
    return this.fetchWriteGrants(pair).pipe(map((grants) => ({ ...grants, request })));
  }

  private applyWriteGrants({ add, remove, request }: { add: boolean; remove: boolean; request: number }): void {
    if (request !== this.grantRequest) return;
    this.addGrant.set(add);
    this.removeGrant.set(remove);
  }

  /**
   * The grants loaded with the panel predate the claim, and their pair key does not change when
   * the caller joins the roster. ACS can take a while to reflect the new manager, so ask again now
   * and a few more times, stopping at the first Add grant. Add stays disabled until ACS says yes.
   */
  private recheckWriteGrants(target: { orgUid: string; signatureId: string }): void {
    const pair = this.initWriteGrantPair();
    if (!pair) return;

    this.grantRecheck?.unsubscribe();
    this.grantRecheck = interval(ORG_CLA_MANAGER_GRANT_RECHECK_INTERVAL_MS)
      .pipe(
        startWith(-1),
        take(ORG_CLA_MANAGER_GRANT_RECHECK_ATTEMPTS),
        takeWhile(() => this.recheckStillApplies(target, pair)),
        // A queued attempt starts only once the one before it answers, which can be after a context
        // change; it must not take a request number then, or the new context's answer is dropped.
        concatMap(() => (this.recheckStillApplies(target, pair) ? this.fetchLatestWriteGrants(pair) : EMPTY)),
        takeWhile(({ add }) => !add, true),
        takeUntil(this.contextChanged$),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((grants) => {
        if (!this.recheckStillApplies(target, pair)) return;
        this.applyWriteGrants(grants);
      });
  }

  private recheckStillApplies(target: { orgUid: string; signatureId: string }, pair: string): boolean {
    return !this.destroyed && this.stillOn(target) && this.initWriteGrantPair() === pair;
  }

  private initAddAriaLabel(): string {
    const reason = this.addBlockedReason();
    return reason ? `${this.copy.addAction}. ${reason}` : this.copy.addAction;
  }

  private initRows(): OrgClaManagerRow[] | null {
    const managers = this.managers();
    if (!managers) return null;

    return managers.map((manager) => {
      const displayName = this.displayName(manager);
      return {
        manager,
        displayName,
        removeLabel: `Remove ${displayName} as CLA Manager`,
        mailtoHref: buildMeetingOrganizerMailto({ email: manager.email }),
      };
    });
  }

  private fetchManagers(): void {
    const orgUid = this.orgUid();
    const signatureId = this.signatureId();
    if (!orgUid || !signatureId) return;

    const request = { orgUid, signatureId };
    this.loading.set(true);
    this.loadFailed.set(false);

    // `loading` is cleared on each outcome rather than in `finalize`, because a cancellation is
    // not an outcome: the context-change handler starts the replacement fetch before the
    // cancelled stream would unwind, so a `finalize` would clear the flag the new request just
    // set and leave the panel showing neither skeleton, error, nor table.
    this.claService
      .getManagers(orgUid, signatureId)
      .pipe(takeUntil(this.contextChanged$), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          // `contextChanged$` re-emits a cycle after the inputs change, so `takeUntil` can let one
          // response for the previous agreement through. The echoed id is what tells them apart;
          // the context-change handler that is already queued refetches.
          if (!this.stillOn(request) || result.signatureId !== this.signatureId()) return;

          this.loading.set(false);
          this.loadFailed.set(false);
          this.managers.set(result.managers);
          this.managerCountChanged.emit(result.managers.length);
        },
        error: () => {
          if (!this.stillOn(request)) return;
          this.loading.set(false);
          this.loadFailed.set(true);
          this.managers.set(null);
        },
      });
  }

  private addManager(request: OrgClaManagerAddRequest, target: { orgUid: string; signatureId: string }): void {
    if (this.writing() || !this.stillOn(target)) return;

    this.writing.set(true);
    this.claService
      .addManager(target.orgUid, target.signatureId, request)
      .pipe(
        finalize(() => {
          if (!this.destroyed) this.writing.set(false);
        })
      )
      .subscribe({
        next: (manager) => {
          if (this.destroyed || !this.stillOn(target)) return;
          this.messageService.add({
            severity: 'success',
            summary: this.copy.addedTitle,
            detail: `${this.displayName(manager)} has been added as a CLA Manager for this CLA and can act immediately.`,
          });
          this.fetchManagers();
          this.rosterChanged.emit();
        },
        error: (error: unknown) => {
          if (this.destroyed || !this.stillOn(target)) return;
          this.reportRefusal(error);
        },
      });
  }

  private removeManager(manager: OrgClaManager, target: { orgUid: string; signatureId: string }): void {
    if (this.writing() || !this.stillOn(target)) return;

    this.writing.set(true);
    this.claService
      .removeManager(target.orgUid, target.signatureId, manager.lfUsername)
      .pipe(
        finalize(() => {
          if (!this.destroyed) this.writing.set(false);
        })
      )
      .subscribe({
        next: () => {
          if (this.isSelf(manager)) this.selfRemovals.record(target.orgUid, target.signatureId);
          if (this.destroyed || !this.stillOn(target)) return;
          if (this.isSelf(manager)) {
            this.grantRecheck?.unsubscribe();
            this.grantRequest++;
            this.addGrant.set(false);
            this.removeGrant.set(false);
          }
          this.messageService.add({
            severity: 'success',
            summary: 'CLA Manager removed',
            detail: `${this.displayName(manager)} is no longer a CLA Manager for this CLA.`,
          });
          this.fetchManagers();
          if (this.isSelf(manager)) this.rosterChanged.emit();
        },
        error: (error: unknown) => {
          if (this.destroyed || !this.stillOn(target)) return;
          this.reportRefusal(error);
        },
      });
  }

  private reportRefusal(error: unknown): void {
    this.messageService.add({
      severity: 'error',
      summary: 'Could not update CLA Managers',
      detail: this.refusalDetail(error),
    });
  }

  private refusalDetail(error: unknown): string {
    const http = error as { status?: number; error?: { code?: string } };
    if (http.status === 403 && http.error?.code === 'IMPERSONATION_READ_ONLY') {
      return 'This change is not available while impersonating a user.';
    }

    return ORG_CLA_MANAGER_REFUSAL_COPY[this.refusalFrom(error)];
  }

  // Membership is tested against the canonical list, not with `in` on the copy table: `in` walks
  // the prototype chain, so an upstream code of `toString` would pass and index a function.
  private refusalFrom(error: unknown): OrgClaManagerRefusal {
    const code = (error as { error?: { upstreamCode?: unknown } } | undefined)?.error?.upstreamCode;
    return ORG_CLA_MANAGER_REFUSALS.includes(code as OrgClaManagerRefusal) ? (code as OrgClaManagerRefusal) : 'unknown';
  }

  private writeTarget(): { orgUid: string; signatureId: string } | null {
    const orgUid = this.orgUid();
    const signatureId = this.signatureId();
    return orgUid && signatureId ? { orgUid, signatureId } : null;
  }

  private stillOn(target: { orgUid: string; signatureId: string }): boolean {
    const live = this.writeTarget();
    return !!live && live.orgUid === target.orgUid && live.signatureId === target.signatureId;
  }

  private dismissPendingWrites(): void {
    this.addDialog?.close();
    this.addDialog = null;
    this.confirmationService.close();
  }

  private onContextChanged(): void {
    this.dismissPendingWrites();
    this.managers.set(null);
    this.loadFailed.set(false);
    // Cancelled roster GETs do not run `next`/`error`, so `loading` can still be true here.
    this.loading.set(false);

    if (this.signed()) this.fetchManagers();
  }
}
