// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { afterNextRender, Component, computed, DestroyRef, inject, Signal, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ButtonComponent } from '@components/button/button.component';
import { CardComponent } from '@components/card/card.component';
import { CheckboxComponent } from '@components/checkbox/checkbox.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { OrganizationSearchComponent } from '@components/organization-search/organization-search.component';
import { SelectComponent } from '@components/select/select.component';
import {
  CONFIRM_COMPANY_COPY,
  CONFIRM_COMPANY_SNOOZE_MS,
  CONFIRM_COMPANY_STORAGE_PREFIX,
  LFX_ONE_WORK_EXPERIENCE_SOURCE,
  MONTH_OPTIONS,
  PENDING_PROFILE_SAVE_KEY,
  PERSONAL_INFORMATION_FIELD_LIMITS,
  YEAR_OPTIONS,
} from '@lfx-one/shared/constants';
import type { CombinedProfile, ConfirmCompanyDismissal, UserMetadata } from '@lfx-one/shared/interfaces';
import { canSaveConfirmCompany, isConfirmCompanyDismissed, isFutureMonthYear, monthYearToIsoDate } from '@lfx-one/shared/utils';
import { ProfileSaveSyncService } from '@services/profile-save-sync.service';
import { ProfileSavedFieldsService } from '@services/profile-saved-fields.service';
import { UserService } from '@services/user.service';
import { MessageService } from 'primeng/api';
import { catchError, concatMap, finalize, forkJoin, map, Observable, of, startWith, take, throwError } from 'rxjs';

/**
 * The dashboard's "Confirm your name and company" card (#7801), for a signed-in user with no current job in their work
 * history. A card, never a wall: it can be dismissed and blocks nothing. It renders only in the browser, never while
 * impersonating, and stays hidden whenever the employer cannot be read.
 */
@Component({
  selector: 'lfx-confirm-company-card',
  imports: [ReactiveFormsModule, ButtonComponent, CardComponent, CheckboxComponent, InputTextComponent, OrganizationSearchComponent, SelectComponent],
  templateUrl: './confirm-company-card.component.html',
})
export class ConfirmCompanyCardComponent {
  private readonly userService = inject(UserService);
  private readonly messageService = inject(MessageService);
  private readonly saveSync = inject(ProfileSaveSyncService);
  private readonly savedFields = inject(ProfileSavedFieldsService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly orgSearch = viewChild(OrganizationSearchComponent);

  protected readonly copy = CONFIRM_COMPANY_COPY;
  protected readonly limits = PERSONAL_INFORMATION_FIELD_LIMITS;
  protected readonly monthOptions = MONTH_OPTIONS;
  protected readonly yearOptions = YEAR_OPTIONS;

  protected readonly form = new FormGroup({
    firstName: new FormControl<string>('', { nonNullable: true }),
    lastName: new FormControl<string>('', { nonNullable: true }),
    organization: new FormControl<string>('', { nonNullable: true }),
    organizationId: new FormControl<string>('', { nonNullable: true }),
    domain: new FormControl<string>('', { nonNullable: true }),
    individual: new FormControl<boolean>(false, { nonNullable: true }),
    jobTitle: new FormControl<string>('', { nonNullable: true }),
    startMonth: new FormControl<string>('', { nonNullable: true }),
    startYear: new FormControl<string>('', { nonNullable: true }),
  });

  private readonly eligible = signal(false);
  protected readonly saving = signal(false);
  protected readonly companyError = signal(false);
  protected readonly visible = computed(() => this.eligible() && !this.userService.impersonating());

  private readonly formValue = toSignal(
    this.form.valueChanges.pipe(
      startWith(null),
      map(() => this.form.getRawValue())
    ),
    { initialValue: this.form.getRawValue() }
  );

  protected readonly individual = computed(() => this.formValue().individual);
  protected readonly futureStart: Signal<boolean> = this.initFutureStart();
  protected readonly canSave: Signal<boolean> = this.initCanSave();

  private originalName = { given_name: '', family_name: '' };
  private savedUser: CombinedProfile['user'] | null = null;

  public constructor() {
    // The search component sets website validators that outlive it, so "no company" clears the company fields.
    this.form.controls.individual.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.form.controls.domain.clearValidators();
      this.form.patchValue({ organization: '', organizationId: '', domain: '' });
      this.companyError.set(false);
    });
    afterNextRender(() => this.load());
  }

  protected save(): void {
    if (!this.canSave() || this.saving() || !this.visible()) return;
    this.saving.set(true);
    this.companyError.set(false);
    // Neither write below is tied to the card's lifetime: leaving the dashboard must not drop half of a confirmed save.

    if (this.individual()) {
      this.saveName(true);
      return;
    }
    this.resolveOrganizationId()
      .pipe(concatMap((organizationId) => this.createCurrentJob(organizationId)))
      .subscribe({
        next: () => this.saveName(false),
        error: () => {
          this.saving.set(false);
          this.messageService.add({ severity: 'error', summary: 'Error', detail: this.copy.saveFailed });
        },
      });
  }

  protected notNow(): void {
    this.dismiss({ until: Date.now() + CONFIRM_COMPANY_SNOOZE_MS });
  }

  protected never(): void {
    this.dismiss({ never: true });
  }

  protected onOrganizationResolved(id: string | null | undefined): void {
    this.companyError.set(false);
    this.form.patchValue({ organizationId: id ?? '' });
  }

  private initFutureStart(): Signal<boolean> {
    return computed(() => {
      const { startMonth, startYear } = this.formValue();
      return isFutureMonthYear(startMonth, startYear, new Date());
    });
  }

  private initCanSave(): Signal<boolean> {
    // `formValue` changes whenever the domain control's validators do, so its validity is re-read with it. A company
    // still being found or created blocks Save, or a second request could create it twice.
    return computed(() => {
      const value = this.formValue();
      return !this.orgSearch()?.resolvingOrg() && canSaveConfirmCompany(value, this.form.controls.domain.valid, new Date());
    });
  }

  private load(): void {
    if (this.userService.impersonating() || isConfirmCompanyDismissed(this.readDismissal(), Date.now())) return;

    forkJoin([this.userService.getEmployerAffiliation().pipe(take(1)), this.userService.getCurrentUserProfile().pipe(take(1))])
      .pipe(
        catchError((error: HttpErrorResponse) => {
          console.warn('Confirm-company card hidden: the profile could not be read', error.status);
          return of(null);
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((result) => {
        if (!result || result[0].employerName) return;
        const metadata = result[1].profile;
        this.savedUser = result[1].user;
        const user = this.userService.user();
        this.originalName = {
          given_name: (metadata?.given_name ?? user?.given_name ?? '').trim(),
          family_name: (metadata?.family_name ?? user?.family_name ?? '').trim(),
        };
        this.form.patchValue({ firstName: this.originalName.given_name, lastName: this.originalName.family_name });
        this.eligible.set(true);
      });
  }

  /** The CDP id of the picked or typed company; a typed one is found or created first. */
  private resolveOrganizationId(): Observable<string> {
    const picked = this.form.controls.organizationId.value;
    if (picked) return of(picked);

    const search = this.orgSearch();
    const resolved = search ? search.resolveCurrentEntry().pipe(take(1)) : of(null);
    return resolved.pipe(
      concatMap((result) => {
        if (result?.id) return of(result.id);
        this.companyError.set(true);
        return throwError(() => new Error('Company not resolved'));
      })
    );
  }

  private createCurrentJob(organizationId: string): Observable<unknown> {
    const { jobTitle, startMonth, startYear } = this.form.getRawValue();
    return this.userService.createWorkExperience({
      organizationId,
      jobTitle: jobTitle.trim(),
      source: LFX_ONE_WORK_EXPERIENCE_SOURCE,
      startDate: monthYearToIsoDate(startMonth, startYear),
      endDate: null,
    });
  }

  /** The last step: saves the name when it changed, then closes the card. */
  private saveName(individual: boolean): void {
    const { firstName, lastName } = this.form.getRawValue();
    const userMetadata: UserMetadata = { given_name: firstName.trim(), family_name: lastName.trim() };
    const changed = userMetadata.given_name !== this.originalName.given_name || userMetadata.family_name !== this.originalName.family_name;
    if (!changed) {
      this.finish(individual);
      return;
    }

    this.userService
      .updateUserProfile({ user_metadata: userMetadata })
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => {
          this.saveSync.apply(userMetadata, this.savedUser);
          this.savedFields.record(userMetadata);
          this.finish(individual);
        },
        error: (error: HttpErrorResponse) => {
          const authorizeUrl = error.error?.authorize_url;
          if (error.status === 403 && error.error?.error === 'management_token_required' && authorizeUrl) {
            this.leaveForAuthorization(authorizeUrl, userMetadata, individual);
            return;
          }
          if (individual) {
            this.messageService.add({ severity: 'error', summary: 'Error', detail: this.copy.nameFailedIndividual });
            return;
          }
          // The company is already in the work history, so asking again would add a second job.
          this.eligible.set(false);
          this.messageService.add({ severity: 'warn', summary: 'Name not saved', detail: this.copy.nameFailed });
        },
      });
  }

  /** Flow C: the profile page replays the stashed name once the user returns, the same path the profile editor uses. */
  private leaveForAuthorization(authorizeUrl: string, userMetadata: UserMetadata, individual: boolean): void {
    try {
      sessionStorage.setItem(PENDING_PROFILE_SAVE_KEY, JSON.stringify({ savedAt: Date.now(), userMetadata }));
    } catch {
      // Blocked storage: the name is not replayed, and the user can set it on their profile.
    }
    // The job is already saved, so Save must not be offered again if the user comes back. With no company nothing is saved
    // yet: the card stays, and is not dismissed until a name save succeeds.
    if (!individual) this.eligible.set(false);
    window.location.href = authorizeUrl;
  }

  private finish(individual: boolean): void {
    if (individual) this.writeDismissal({ never: true });
    this.saving.set(false);
    this.eligible.set(false);
    this.messageService.add({ severity: 'success', summary: 'Success', detail: this.copy.saved });
  }

  private dismiss(dismissal: ConfirmCompanyDismissal): void {
    this.writeDismissal(dismissal);
    this.eligible.set(false);
  }

  private storageKey(): string {
    const user = this.userService.user();
    return `${CONFIRM_COMPANY_STORAGE_PREFIX}${user?.username ?? user?.sub ?? ''}`;
  }

  private readDismissal(): string | null {
    try {
      return localStorage.getItem(this.storageKey());
    } catch {
      return null;
    }
  }

  private writeDismissal(dismissal: ConfirmCompanyDismissal): void {
    try {
      localStorage.setItem(this.storageKey(), JSON.stringify(dismissal));
    } catch {
      // Blocked storage: the card stays hidden for this page view only.
    }
  }
}
