// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { MarketingOsFailure, MarketingOsOrgAccessLogEntry, MarketingOsOrgInvite, MarketingOsOrgRole } from '@lfx-one/shared/interfaces';
import { MarketingOsService } from '@services/marketing-os.service';

import { UiBadgeComponent } from '../../../../shared/uikit/badge/badge.component';
import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';
import { UiEmptyStateComponent } from '../../../../shared/uikit/empty-state/empty-state.component';
import { UiNoteComponent } from '../../../../shared/uikit/note/note.component';
import { UiSearchInputComponent } from '../../../../shared/uikit/search-input/search-input.component';
import { UiSpinnerComponent } from '../../../../shared/uikit/spinner/spinner.component';

/** Admin -> Pending invites tab. */
@Component({
  selector: 'lfx-marketing-os-admin-invites',
  imports: [DatePipe, RouterLink, UiBadgeComponent, UiButtonComponent, UiEmptyStateComponent, UiNoteComponent, UiSpinnerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './marketing-os-admin-invites.component.html',
})
export class MarketingOsAdminInvitesComponent {
  private readonly marketingOs = inject(MarketingOsService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly activeTab: 'people' | 'invites' | 'roles' | 'access-log' = 'invites';
  protected readonly invites = signal<MarketingOsOrgInvite[] | null>(null);
  protected readonly loading = signal(false);
  protected readonly busyIds = signal<ReadonlySet<string>>(new Set());
  protected readonly failure = signal<MarketingOsFailure | null>(null);

  public constructor() {
    this.load();
  }

  protected isBusy(id: string): boolean {
    return this.busyIds().has(id);
  }

  protected load(): void {
    this.loading.set(true);
    this.marketingOs
      .get<{ invites: MarketingOsOrgInvite[] }>('/admin/org/invites')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ invites }) => {
          this.invites.set(invites);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.failure.set(this.marketingOs.failure(error, 'Invites couldn’t be loaded.'));
        },
      });
  }

  protected accept(id: string): void {
    if (this.isBusy(id)) return;
    this.busyIds.update((prev) => new Set(prev).add(id));
    this.marketingOs
      .post(`/admin/org/invites/${id}/accept`, {})
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.clearBusy(id);
          this.load();
        },
        error: (error: unknown) => {
          this.clearBusy(id);
          this.failure.set(this.marketingOs.failure(error, 'Couldn’t activate invite.'));
        },
      });
  }

  protected revoke(id: string): void {
    if (this.isBusy(id)) return;
    this.busyIds.update((prev) => new Set(prev).add(id));
    this.marketingOs
      .post(`/admin/org/invites/${id}/revoke`, {})
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.clearBusy(id);
          this.load();
        },
        error: (error: unknown) => {
          this.clearBusy(id);
          this.failure.set(this.marketingOs.failure(error, 'Couldn’t revoke invite.'));
        },
      });
  }

  private clearBusy(id: string): void {
    this.busyIds.update((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }
}

/** Admin -> Roles directory tab. */
@Component({
  selector: 'lfx-marketing-os-admin-roles',
  imports: [RouterLink, UiBadgeComponent, UiNoteComponent, UiSpinnerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './marketing-os-admin-roles.component.html',
})
export class MarketingOsAdminRolesComponent {
  private readonly marketingOs = inject(MarketingOsService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly activeTab: 'people' | 'invites' | 'roles' | 'access-log' = 'roles';
  protected readonly roles = signal<MarketingOsOrgRole[]>([]);
  protected readonly loading = signal(false);
  protected readonly failure = signal<MarketingOsFailure | null>(null);

  public constructor() {
    this.loading.set(true);
    this.marketingOs
      .get<{ roles: MarketingOsOrgRole[] }>('/admin/org/roles')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ roles }) => {
          this.roles.set(roles);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.failure.set(this.marketingOs.failure(error, 'Roles couldn’t be loaded.'));
        },
      });
  }
}

/** Admin -> Roles & access log tab. */
@Component({
  selector: 'lfx-marketing-os-admin-access-log',
  imports: [DatePipe, RouterLink, UiBadgeComponent, UiButtonComponent, UiEmptyStateComponent, UiNoteComponent, UiSearchInputComponent, UiSpinnerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './marketing-os-admin-access-log.component.html',
})
export class MarketingOsAdminAccessLogComponent {
  private readonly marketingOs = inject(MarketingOsService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly activeTab: 'people' | 'invites' | 'roles' | 'access-log' = 'access-log';
  protected readonly search = signal('');
  protected readonly allEntries = signal<MarketingOsOrgAccessLogEntry[] | null>(null);
  protected readonly entries = computed(() => {
    const rows = this.allEntries();
    if (!rows) return null;
    const term = this.search().trim().toLowerCase();
    if (!term) return rows;
    return rows.filter(
      (r) =>
        r.action.toLowerCase().includes(term) ||
        r.target.toLowerCase().includes(term) ||
        r.summary.toLowerCase().includes(term) ||
        r.actorId.toLowerCase().includes(term)
    );
  });
  protected readonly loading = signal(false);
  protected readonly failure = signal<MarketingOsFailure | null>(null);

  public constructor() {
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.failure.set(null);
    // Filter search client-side so free-text actor/target queries never appear in GET request logs.
    this.marketingOs
      .get<{ entries: MarketingOsOrgAccessLogEntry[] }>('/admin/org/access-log')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ entries }) => {
          this.allEntries.set(entries);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.failure.set(this.marketingOs.failure(error, 'Access log couldn’t be loaded.'));
        },
      });
  }
}
