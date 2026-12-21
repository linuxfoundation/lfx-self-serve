// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DatePipe } from '@angular/common';
import { Component, computed, DestroyRef, inject, Injector, signal, Signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import {
  ORG_PROFILE_ACCOUNT_FIELD_STATES_MEASURED,
  ORG_PROFILE_ADDRESS_FIELD_STATES_MEASURED,
  ORG_PROFILE_ADDRESS_FIELD_STATES_UNAVAILABLE,
  ORG_PROFILE_NO_LINKED_ACCOUNT_LABEL,
  ORG_PROFILE_UNAVAILABLE_VALUE,
} from '@lfx-one/shared/constants';
import type { OrgAddressesResponse, OrgCanonicalRecord, OrgLensEmptyStateName } from '@lfx-one/shared/interfaces';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { SkeletonModule } from 'primeng/skeleton';
import { ToastModule } from 'primeng/toast';
import { TooltipModule } from 'primeng/tooltip';
import { catchError, combineLatest, distinctUntilChanged, filter, forkJoin, map, of, switchMap, tap } from 'rxjs';

import { OrgLensEmptyStateComponent } from '@components/org-lens-empty-state/org-lens-empty-state.component';
import { DisplayValuePipe } from '@pipes/display-value.pipe';
import { AccountContextService } from '@services/account-context.service';
import { OrgEditAccessService } from '@services/org-edit-access.service';
import { OrgLensEmptyStateService } from '@services/org-lens-empty-state.service';
import { OrgOverviewCompanyService } from '@services/org-overview-company.service';
import { OrgProfileService } from '@services/org-profile.service';
import { OrgRoleGrantsService } from '@services/org-role-grants.service';

import { cdpReadEmptyState, formatCdpCompanyMonth } from '../../company/cdp-company.util';
import { OrgProfileEditComponent } from './org-profile-edit.component';

/**
 * Company Profile for an account company (member or non-member) or a CDP company. Both kinds use the same layout and the
 * same account endpoints, keyed by the company from `OrgOverviewCompanyService` (the CDP id for a CDP company). A CDP
 * company's account fields are unavailable, its open source facts are shown, and it has no Edit action.
 */
@Component({
  selector: 'lfx-org-profile',
  standalone: true,
  imports: [DatePipe, SkeletonModule, ButtonModule, ToastModule, TooltipModule, OrgProfileEditComponent, OrgLensEmptyStateComponent, DisplayValuePipe],
  providers: [MessageService],
  templateUrl: './org-profile.component.html',
})
export class OrgProfileComponent {
  private readonly accountContext = inject(AccountContextService);
  private readonly lensCompany = inject(OrgOverviewCompanyService);
  private readonly orgProfileService = inject(OrgProfileService);
  private readonly orgRoleGrants = inject(OrgRoleGrantsService);
  private readonly orgEditAccess = inject(OrgEditAccessService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  protected readonly emptyState = inject(OrgLensEmptyStateService);

  /** A CDP company: read-only profile with account fields unavailable. */
  protected readonly isCdp: Signal<boolean> = this.lensCompany.isCdp;
  protected readonly unavailableValue = ORG_PROFILE_UNAVAILABLE_VALUE;
  protected readonly noLinkedAccountLabel = ORG_PROFILE_NO_LINKED_ACCOUNT_LABEL;

  /** US2 toggle — true when the user has clicked "Edit Profile". Reset on org change (US3) and after save/cancel. */
  protected readonly editMode = signal(false);
  protected readonly record = signal<OrgCanonicalRecord | null>(null);
  protected readonly addresses = signal<OrgAddressesResponse | null>(null);
  /** A broken logo falls back to the "No logo" tile, as on a CDP company's page header. */
  protected readonly logoFailed = signal(false);
  protected readonly logoUrl = computed(() => (this.logoFailed() ? null : (this.record()?.logoUrl ?? null)));
  protected readonly state: Signal<'loading' | 'loaded' | 'error'>;

  // Spec 053 — the page-level state replacing the profile (e.g. `contractor-no-grant`, `could-not-load`),
  // or null when the page renders. A CDP company's page is decided by the CDP shell, so no account state applies.
  protected readonly pageState: Signal<OrgLensEmptyStateName | null> = computed(() => (this.isCdp() ? null : this.emptyState.pageState()));
  protected readonly correlationId = this.orgRoleGrants.correlationId;

  private readonly retryTrigger = signal(0);
  private readonly loadState = signal<'loading' | 'loaded' | 'error'>('loading');
  /** The shared Company Lens empty state for a failed CDP profile read; null for account companies. */
  protected readonly errorState = signal<OrgLensEmptyStateName | null>(null);

  /** Edit gate (UX, #3136): roster editor (direct or roll-up, LFXV2-3029) or authorizer `writer`; never for a CDP company. */
  protected readonly canEdit = computed(() => !this.isCdp() && this.orgEditAccess.canEditSelected());

  protected readonly fieldStates = computed(() => this.record()?.fieldStates ?? ORG_PROFILE_ACCOUNT_FIELD_STATES_MEASURED);
  protected readonly addressFieldStates = computed(() => this.addresses()?.fieldStates ?? ORG_PROFILE_ADDRESS_FIELD_STATES_MEASURED);
  protected readonly websiteUnavailable = computed(() => this.fieldStates().website === 'unavailable');
  protected readonly updatedAtUnavailable = computed(() => this.fieldStates().updatedAt === 'unavailable');
  protected readonly billingAddressUnavailable = computed(() => this.addressFieldStates().billingAddress === 'unavailable');
  protected readonly accountFieldValues = computed(() => {
    const states = this.fieldStates();
    const record = this.record();
    return {
      description: states.description === 'unavailable' ? ORG_PROFILE_UNAVAILABLE_VALUE : (record?.description ?? null),
      numberOfEmployees: states.numberOfEmployees === 'unavailable' ? ORG_PROFILE_UNAVAILABLE_VALUE : (record?.numberOfEmployees ?? null),
      industry: states.industry === 'unavailable' ? ORG_PROFILE_UNAVAILABLE_VALUE : (record?.industry ?? null),
      sector: states.sector === 'unavailable' ? ORG_PROFILE_UNAVAILABLE_VALUE : (record?.sector ?? null),
    };
  });

  /** Auto-prepend `https://` when the stored value lacks a protocol (FR-003). */
  protected readonly websiteHref = computed(() => (this.fieldStates().website === 'unavailable' ? null : this.computeUrlHref(this.record()?.website ?? null)));
  protected readonly crunchbaseHref = computed(() =>
    this.fieldStates().crunchBaseUrl === 'unavailable' ? null : this.computeUrlHref(this.record()?.crunchBaseUrl ?? null)
  );
  protected readonly cdpFacts = computed(() => this.record()?.cdpFacts ?? null);
  protected readonly cdpTopProject = computed(() => {
    const facts = this.cdpFacts();
    return facts?.topProjectState === 'measured' && facts.topProjectName ? facts.topProjectName : ORG_PROFILE_UNAVAILABLE_VALUE;
  });
  protected readonly cdpLastActive = computed(() => {
    const facts = this.cdpFacts();
    const month = facts?.lastActiveState === 'measured' ? formatCdpCompanyMonth(facts.lastActiveMonth) : null;
    return month ?? ORG_PROFILE_UNAVAILABLE_VALUE;
  });
  protected readonly loading = computed(() => this.loadState() === 'loading' || (!this.isCdp() && !this.emptyState.settled()));

  public constructor() {
    this.state = this.loadState.asReadonly();
    this.initLoadPipeline();
  }

  protected enterEditMode(): void {
    if (this.isCdp() || !this.canEdit() || !this.record()) return;
    this.editMode.set(true);
  }

  protected exitEditMode(): void {
    this.editMode.set(false);
  }

  /** Called by the edit component after a successful save (FR-009) — refresh the local record and pop back to read-only. */
  protected onProfileSaved(updated: OrgCanonicalRecord): void {
    this.logoFailed.set(false);
    this.record.set(updated);
    this.accountContext.updateCanonicalRecord(updated);
    this.editMode.set(false);
    this.messageService.add({
      severity: 'success',
      summary: 'Profile updated',
      detail: 'Your company profile has been saved.',
      life: 3000,
    });
  }

  /** LFXV2-3288 — logo saves immediately (like avatar upload), independent of the form's Save/Cancel; patch the cached record without exiting edit mode or duplicating the child's own success toast. */
  protected onLogoUpdated(updated: OrgCanonicalRecord): void {
    this.logoFailed.set(false);
    this.record.set(updated);
    this.accountContext.updateCanonicalRecord(updated);
  }

  protected retry(): void {
    this.retryTrigger.update((v) => v + 1);
  }

  private initLoadPipeline(): void {
    // One company key for both kinds: an account company's org uid, or a CDP company's CDP id.
    const companyKey$ = toObservable(this.lensCompany.company, { injector: this.injector }).pipe(
      map((company) => company.lensKey || null),
      filter((key): key is string => !!key),
      distinctUntilChanged()
    );
    const retryTrigger$ = toObservable(this.retryTrigger, { injector: this.injector });

    combineLatest([companyKey$, retryTrigger$])
      .pipe(
        tap(() => {
          this.loadState.set('loading');
          this.record.set(null);
          this.addresses.set(null);
          this.logoFailed.set(false);
          this.errorState.set(null);
          // Exiting edit mode whenever the underlying org changes preserves the "discard unsaved changes" guarantee (FR-019).
          this.editMode.set(false);
        }),
        switchMap(([key]) => {
          return this.orgProfileService.getCanonicalRecord(key).pipe(
            switchMap((record) =>
              forkJoin({
                record: of(record),
                addresses: this.orgProfileService
                  .getAddresses(record.uid)
                  .pipe(
                    catchError(() =>
                      of(this.isCdp() ? { primaryAddress: null, billingAddress: null, fieldStates: ORG_PROFILE_ADDRESS_FIELD_STATES_UNAVAILABLE } : null)
                    )
                  ),
              })
            ),
            catchError((error: unknown) => {
              if (this.isCdp()) this.errorState.set(cdpReadEmptyState(error));
              this.loadState.set('error');
              return of(null);
            })
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((result) => {
        if (!result) return;
        this.record.set(result.record);
        this.addresses.set(result.addresses);
        this.loadState.set('loaded');
      });
  }

  private computeUrlHref(raw: string | null): string | null {
    if (!raw) return null;
    const trimmed = raw.trim();
    return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  }
}
