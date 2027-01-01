// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormControl, FormGroup, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { ButtonComponent } from '@components/button/button.component';
import { CalendarComponent } from '@components/calendar/calendar.component';
import { CheckboxComponent } from '@components/checkbox/checkbox.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { OrganizationSearchComponent } from '@components/organization-search/organization-search.component';
import { SelectComponent } from '@components/select/select.component';
import {
  APPOINTED_BY_OPTIONS,
  COMMITTEE_PERMISSION_OPTIONS,
  LINKEDIN_PROFILE_PATTERN,
  MEMBER_FORM_VOTING_STATUSES,
  MEMBER_ROLES,
  MEMBERSHIP_SEAT_COMPANY_NOTE,
  NO_COMPANY_LABEL,
  NO_COMPANY_ORGANIZATION,
  VOTING_STATUSES,
} from '@lfx-one/shared/constants';
import { CommitteeMemberAppointedBy } from '@lfx-one/shared/enums';
import {
  Committee,
  CommitteeMember,
  CommitteePermissionLevel,
  CommitteeUser,
  CreateCommitteeMemberRequest,
  MemberFormValue,
  MemberFormVotingStatusOption,
  OrganizationResolveResult,
} from '@lfx-one/shared/interfaces';
import { buildCommitteeOrganizationPayload, formatDateToISOString, isMembershipSeat, isNoCompanyOrganization, parseISODateString } from '@lfx-one/shared/utils';
import { acceptedMemberVotingStatus, trimmedRequired } from '@lfx-one/shared/validators';
import { CommitteeService } from '@services/committee.service';
import { MessageService } from 'primeng/api';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { catchError, of, startWith, switchMap, take } from 'rxjs';
import { getHttpErrorDetail } from '@shared/utils/http-error.utils';

@Component({
  selector: 'lfx-member-form',
  imports: [ReactiveFormsModule, ButtonComponent, CheckboxComponent, SelectComponent, InputTextComponent, CalendarComponent, OrganizationSearchComponent],
  templateUrl: './member-form.component.html',
  styleUrl: './member-form.component.scss',
})
export class MemberFormComponent {
  private readonly config = inject(DynamicDialogConfig);
  private readonly dialogRef = inject(DynamicDialogRef);
  private readonly committeeService = inject(CommitteeService);
  private readonly messageService = inject(MessageService);

  // Loading state for form submissions
  public submitting = signal<boolean>(false);

  // Form group created in constructor after committee is assigned from config
  public form!: ReturnType<typeof signal<FormGroup>>;
  public loading = signal<boolean>(false);

  // Config-based properties (static, set once on dialog open)
  public readonly isEditing: boolean;
  public readonly memberId: string | undefined;
  public readonly member: CommitteeMember | undefined;
  // Add-mode starting values (e.g. the signed-in user's details from "Add myself")
  public readonly prefill: Partial<Pick<CreateCommitteeMemberRequest, 'email' | 'first_name' | 'last_name'>> | undefined;
  public readonly committee: Committee | undefined;
  // Wizard mode: returns data instead of calling API (used when committee doesn't exist yet)
  public readonly wizardMode: boolean;

  // Member options
  public roleOptions = MEMBER_ROLES;
  public votingStatusOptions: MemberFormVotingStatusOption[];
  public appointedByOptions = APPOINTED_BY_OPTIONS;
  public permissionOptions = [...COMMITTEE_PERMISSION_OPTIONS];
  protected readonly noCompanyLabel = NO_COMPANY_LABEL;
  /** Mirrors the "Individual" checkbox; the company search is disabled while it is on. */
  protected readonly noCompany = signal<boolean>(false);
  protected readonly membershipSeatNote = MEMBERSHIP_SEAT_COMPANY_NOTE;
  /** The seat comes from a company's membership in a group that requires a company, so "Individual" isn't offered. */
  protected readonly membershipSeat = signal<boolean>(false);

  private resolvedOrganizationName: string | null = null;

  public constructor() {
    // Initialize config-based properties
    this.isEditing = this.config.data?.isEditing || false;
    this.memberId = this.config.data?.memberId;
    this.member = this.config.data?.member;
    this.prefill = this.config.data?.prefill;
    this.committee = this.config.data?.committee;
    this.wizardMode = this.config.data?.wizardMode || false;

    // Surface a legacy voting status (excluded from the form options) as a display-only option
    this.votingStatusOptions = this.buildVotingStatusOptions();

    // Create form group after committee is assigned so enable_voting validators work
    this.form = signal<FormGroup>(this.createMemberFormGroup());

    // Initialize form with data when component is created
    this.initializeForm();

    // Reset organization_id whenever org name diverges from the last CDP-resolved
    // name, preventing a stale id when the user edits to a different non-empty value.
    this.form()
      .get('organization')!
      .valueChanges.pipe(takeUntilDestroyed())
      .subscribe((name) => {
        const normalizedName = (name ?? '').trim();
        if (!normalizedName || normalizedName !== this.resolvedOrganizationName) {
          this.form().patchValue({ organization_id: null }, { emitEvent: false });
        }
      });

    this.form()
      .get('no_company')!
      .valueChanges.pipe(startWith(this.form().get('no_company')!.value), takeUntilDestroyed())
      .subscribe((noCompany: boolean) => this.applyNoCompany(noCompany));

    this.form()
      .get('appointed_by')!
      .valueChanges.pipe(startWith(this.form().get('appointed_by')!.value), takeUntilDestroyed())
      .subscribe((appointedBy: CommitteeMemberAppointedBy | '' | null) => this.applyMembershipSeat(appointedBy));
  }

  public clearRoleDates(): void {
    this.form().get('role_start')?.reset();
    this.form().get('role_end')?.reset();
    this.form().updateValueAndValidity();
  }

  public clearVotingDates(): void {
    this.form().get('voting_status_start')?.reset();
    this.form().get('voting_status_end')?.reset();
    this.form().updateValueAndValidity();
  }

  public onCancel(): void {
    this.config.data?.onCancel?.();
    this.dialogRef.close();
  }

  public onOrgResolved(result: OrganizationResolveResult): void {
    this.resolvedOrganizationName = result.name;
    this.form().patchValue({ organization_id: result.id || null });
  }

  public onSubmit(): void {
    if (this.form().valid) {
      this.submitting.set(true);
      const formValue = this.form().getRawValue() as MemberFormValue;

      // Prepare member data using form values, mapping to new structure
      const memberData: CreateCommitteeMemberRequest = {
        first_name: formValue.first_name.trim() || null,
        last_name: formValue.last_name.trim() || null,
        email: formValue.email,
        job_title: formValue.job_title || null,
        linkedin_profile: formValue.linkedin_profile || null,
        appointed_by: formValue.appointed_by || null,
        role: formValue.role
          ? {
              name: formValue.role,
              start_date: formatDateToISOString(formValue.role_start) || null,
              end_date: formatDateToISOString(formValue.role_end) || null,
            }
          : null,
        voting: formValue.voting_status
          ? {
              status: formValue.voting_status,
              start_date: formatDateToISOString(formValue.voting_status_start) || null,
              end_date: formatDateToISOString(formValue.voting_status_end) || null,
            }
          : null,
        organization: this.buildOrganizationPayload(formValue),
      };

      // In wizard mode, return the data without calling API
      if (this.wizardMode) {
        this.submitting.set(false);
        this.dialogRef.close(memberData);
        return;
      }

      // Normal mode: call API
      const committeeId = this.committee?.uid;
      if (!committeeId) {
        this.messageService.add({
          severity: 'error',
          summary: 'Error',
          detail: 'Committee ID is required',
        });
        this.submitting.set(false);
        return;
      }

      const operation = this.isEditing
        ? this.committeeService.updateCommitteeMember(committeeId, this.member!.uid as string, memberData)
        : this.committeeService.createCommitteeMember(committeeId, memberData, {
            skipNotification: !this.form().get('send_notification')!.value,
          });

      operation
        .pipe(
          take(1),
          switchMap((savedMember: CommitteeMember) => {
            const permission = formValue.permission;
            const username = savedMember.username || this.member?.username;

            if (username) {
              const { writers, auditors } = this.buildPermissionArrays(username, savedMember, permission);
              return this.committeeService.updateCommitteePermissions(committeeId, writers, auditors).pipe(
                catchError(() => {
                  this.messageService.add({
                    severity: 'warn',
                    summary: 'Permission Update Failed',
                    detail: `Member ${this.isEditing ? 'updated' : 'created'}, but the permission could not be saved. Please try again from the member menu.`,
                    life: 6000,
                  });
                  return of(null);
                })
              );
            }

            if (permission !== 'member') {
              this.messageService.add({
                severity: 'warn',
                summary: 'Permission Pending',
                detail: 'Member saved. Elevated permissions require a user account — grant this permission once the user signs in.',
                life: 6000,
              });
            }

            return of(savedMember);
          })
        )
        .subscribe({
          next: () => {
            this.submitting.set(false);
            this.messageService.add({
              severity: 'success',
              summary: 'Success',
              detail: `Member ${this.isEditing ? 'updated' : 'created'} successfully`,
            });
            this.dialogRef.close(true);
          },
          error: (err: HttpErrorResponse) => {
            this.submitting.set(false);
            if (err.status === 409) {
              this.messageService.add({
                severity: 'error',
                summary: 'Error',
                detail: 'Member already exists',
              });
            } else {
              this.messageService.add({
                severity: 'error',
                summary: 'Error',
                detail: getHttpErrorDetail(err, `Failed to ${this.isEditing ? 'update' : 'create'} member. Please try again.`),
              });
            }
          },
        });
    } else {
      this.form().markAllAsTouched();
    }
  }

  private initializeForm(): void {
    if (this.isEditing && this.member) {
      const member = this.member;
      const noCompany = isNoCompanyOrganization(member.organization);
      this.form().patchValue({
        first_name: member.first_name,
        last_name: member.last_name,
        email: member.email,
        job_title: member.job_title,
        linkedin_profile: member.linkedin_profile,
        organization: noCompany ? '' : member.organization?.name,
        organization_url: noCompany ? '' : member.organization?.website,
        no_company: noCompany,
        role: member.role?.name,
        voting_status: member.voting?.status,
        appointed_by: member.appointed_by,
        role_start: parseISODateString(member.role?.start_date),
        role_end: parseISODateString(member.role?.end_date),
        voting_status_start: parseISODateString(member.voting?.start_date),
        voting_status_end: parseISODateString(member.voting?.end_date),
        permission: this.deriveInitialPermission(member),
      });
    } else if (!this.isEditing && this.prefill) {
      this.form().patchValue({
        email: this.prefill.email,
        first_name: this.prefill.first_name,
        last_name: this.prefill.last_name,
      });
    }
  }

  /**
   * When editing a member whose voting status is excluded from the form options
   * (legacy `None`, which the committee service rejects on voting-enabled committees),
   * prepend it as a disabled display-only option so the select renders the member's
   * current status instead of an empty placeholder.
   */
  private buildVotingStatusOptions(): MemberFormVotingStatusOption[] {
    const legacyStatus = this.isEditing ? this.member?.voting?.status : undefined;
    if (!legacyStatus || MEMBER_FORM_VOTING_STATUSES.some(({ value }) => value === legacyStatus)) {
      return [...MEMBER_FORM_VOTING_STATUSES];
    }

    const known = VOTING_STATUSES.find(({ value }) => value === legacyStatus);
    return [{ label: known ? known.label : `${legacyStatus} (unrecognized)`, value: legacyStatus, disabled: true }, ...MEMBER_FORM_VOTING_STATUSES];
  }

  private buildPermissionArrays(
    username: string,
    member: CommitteeMember,
    permission: CommitteePermissionLevel
  ): { writers: CommitteeUser[]; auditors: CommitteeUser[] } {
    const committee = this.committee;
    const existingWriters = committee?.writers ?? [];
    const existingAuditors = committee?.auditors ?? [];

    const memberAsUser: CommitteeUser = {
      username,
      email: member.email,
      name: [member.first_name, member.last_name].filter(Boolean).join(' ') || member.email,
    };

    const memberEmail = member.email?.toLowerCase();
    const matchesMember = (u: CommitteeUser) => u.username === username || u.email?.toLowerCase() === memberEmail;

    const writers = existingWriters.filter((w) => !matchesMember(w));
    const auditors = existingAuditors.filter((a) => !matchesMember(a));

    if (permission === 'manage') writers.push(memberAsUser);
    else if (permission === 'review') auditors.push(memberAsUser);

    return { writers, auditors };
  }

  private deriveInitialPermission(member: CommitteeMember): CommitteePermissionLevel {
    const committee = this.committee;
    if (!committee) return 'member';
    const memberEmail = member.email?.toLowerCase();
    const matches = (u: CommitteeUser) => (member.username && u.username === member.username) || u.email?.toLowerCase() === memberEmail;
    if (committee.writers?.some(matches)) return 'manage';
    if (committee.auditors?.some(matches)) return 'review';
    return 'member';
  }

  private buildOrganizationPayload(formValue: MemberFormValue): CreateCommitteeMemberRequest['organization'] {
    return formValue.no_company ? { ...NO_COMPANY_ORGANIZATION } : buildCommitteeOrganizationPayload(formValue);
  }

  /** Disabling the company controls drops their validators while "Individual" is on and keeps what was entered. */
  private applyNoCompany(noCompany: boolean): void {
    this.noCompany.set(noCompany);
    for (const name of ['organization', 'organization_url']) {
      const control = this.form().get(name)!;
      if (noCompany) {
        control.disable({ emitEvent: false });
      } else {
        control.enable({ emitEvent: false });
      }
    }
  }

  /** Where a company is required, a membership seat needs one, so it clears "Individual" and brings the company fields back. */
  private applyMembershipSeat(appointedBy: CommitteeMemberAppointedBy | '' | null): void {
    const companyRequired = !!(this.committee?.business_email_required || this.committee?.enable_voting);
    const membershipSeat = companyRequired && isMembershipSeat({ appointed_by: appointedBy || null });
    this.membershipSeat.set(membershipSeat);
    if (membershipSeat && this.noCompany()) {
      this.form().get('no_company')!.setValue(false);
    }
  }

  private createMemberFormGroup(): FormGroup {
    return new FormGroup(
      {
        first_name: new FormControl('', [Validators.required, trimmedRequired()]),
        last_name: new FormControl('', [Validators.required, trimmedRequired()]),
        email: new FormControl('', [Validators.required, Validators.email]),
        job_title: new FormControl(''),
        linkedin_profile: new FormControl('', [Validators.pattern(LINKEDIN_PROFILE_PATTERN)]),
        organization: new FormControl('', this.committee?.business_email_required || this.committee?.enable_voting ? [Validators.required] : []),
        organization_url: new FormControl(''),
        organization_id: new FormControl<string | null>(null),
        no_company: new FormControl<boolean>(false, { nonNullable: true }),
        role: new FormControl('', this.committee?.enable_voting ? [Validators.required] : []),
        voting_status: new FormControl('', this.committee?.enable_voting ? [Validators.required, acceptedMemberVotingStatus()] : []),
        appointed_by: new FormControl(''),
        role_start: new FormControl(null),
        role_end: new FormControl(null),
        voting_status_start: new FormControl(null),
        voting_status_end: new FormControl(null),
        permission: new FormControl<CommitteePermissionLevel>('member'),
        send_notification: new FormControl<boolean>(true, { nonNullable: true }),
      },
      {
        validators: this.committee?.enable_voting
          ? [
              MemberFormComponent.dateRangeValidator('role_start', 'role_end'),
              MemberFormComponent.dateRangeValidator('voting_status_start', 'voting_status_end'),
            ]
          : [],
      }
    );
  }

  private static dateRangeValidator(startKey: string, endKey: string) {
    return (group: AbstractControl): ValidationErrors | null => {
      const start = group.get(startKey)?.value;
      const end = group.get(endKey)?.value;
      if (start && end && new Date(start) > new Date(end)) {
        return { [`${startKey}_after_${endKey}`]: true };
      }
      return null;
    };
  }
}
