// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { NgClass } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, Signal, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormArray, FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ButtonComponent } from '@components/button/button.component';
import { CheckboxComponent } from '@components/checkbox/checkbox.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { LfAccountBadgeComponent } from '@components/lf-account-badge/lf-account-badge.component';
import { OrganizationSearchComponent } from '@components/organization-search/organization-search.component';
import { SelectComponent } from '@components/select/select.component';
import { TextareaComponent } from '@components/textarea/textarea.component';
import {
  ADD_MEMBER_DIRECT_ADD_MAX_EMAILS,
  ADD_MEMBER_NAME_LOOKUP_DEBOUNCE_MS,
  ADD_MEMBER_SEARCH_LOOKUP_HELP,
  ADD_MEMBER_SEARCH_PLACEHOLDER,
  ADD_MEMBER_SEARCH_PLACEHOLDER_MANAGER,
  COMMITTEE_INVITE_ACCOUNT_RECONCILE_MAX_ITEMS,
  COMMITTEE_INVITE_CONCURRENCY,
  MEMBER_FORM_VOTING_STATUSES,
  MEMBER_IMPORT_NAME_SOURCE_LABELS,
  MEMBER_ROLES,
  NO_COMPANY_LABEL,
  NO_COMPANY_ORGANIZATION,
  PEOPLE_SEARCH_EMPTY_ADD_BY_EMAIL,
  PEOPLE_SEARCH_EMPTY_INVITE_BY_EMAIL,
  PEOPLE_SEARCH_EMPTY_NO_ACCOUNT_NOTE,
  PEOPLE_SEARCH_GROUPS_HELP,
  PEOPLE_SEARCH_UNLINKED_INVITE_NOTE,
  PEOPLE_SEARCH_UNLINKED_NOTE,
} from '@lfx-one/shared/constants';
import { CommitteeMemberRole, CommitteeMemberVotingStatus } from '@lfx-one/shared/enums';
import {
  AddMemberDialogMode,
  AddMemberNameControls,
  CategorizedCommitteeEmails,
  Committee,
  CommitteeInvite,
  CommitteeInviteAccountReconcileResponse,
  CommitteeInviteResult,
  CommitteeMember,
  CommitteeMemberNameLookupResult,
  CommitteeOrganizationReference,
  CreateCommitteeInviteRequest,
  CreateCommitteeMemberRequest,
  DecoratedCommitteeSearchResult,
  EmailListParseResult,
  MeetingRegistrant,
  MeetingSelectOption,
  MemberImportNameColumn,
  MemberImportPastePrefill,
  MemberImportRecord,
  OrganizationResolveResult,
  UserSearchResult,
} from '@lfx-one/shared/interfaces';
import {
  buildCommitteeOrganizationPayload,
  buildImportSummary,
  committeeOrganizationFormComplete,
  committeeRequiresOrganization,
  extractRegistrantEmails,
  filterUnlistedEmails,
  formatPeopleSearchEmptyTitle,
  hasLfAccount,
  isEmailShape,
  isInviteExpired,
  normalizeToUrl,
  parseMemberEmailList,
  parsePastedMembers,
  rankUserSearchResults,
} from '@lfx-one/shared/utils';
import { maxCodePointsValidator, trimmedRequired } from '@lfx-one/shared/validators';
import { UserAvatarColorPipe } from '@pipes/user-avatar-color.pipe';
import { UserInitialsPipe } from '@pipes/user-initials.pipe';
import { CommitteeMemberImportDialogService } from '@services/committee-member-import-dialog.service';
import { CommitteeMemberImportService } from '@services/committee-member-import.service';
import { CommitteeService } from '@services/committee.service';
import { MeetingService } from '@services/meeting.service';
import { SearchService } from '@services/search.service';
import { UserService } from '@services/user.service';
import { extractErrorMessage } from '@shared/utils/http-error.utils';
import { MessageService } from 'primeng/api';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { SkeletonModule } from 'primeng/skeleton';
import {
  catchError,
  debounceTime,
  defaultIfEmpty,
  distinctUntilChanged,
  EMPTY,
  expand,
  filter,
  finalize,
  forkJoin,
  from,
  map,
  mergeMap,
  Observable,
  of,
  startWith,
  Subject,
  switchMap,
  take,
  tap,
  toArray,
} from 'rxjs';

interface DirectAddResult {
  email: string;
  success: boolean;
  reason?: string;
  inviteCleanupFailed?: boolean;
}

/**
 * Add people to a committee by email — single or bulk.
 *
 * Supports two modes (see {@link AddMemberDialogMode}):
 * - `direct-add` — writers add members immediately via POST /members (LFXV2-2690).
 * - `invite` — non-writer members in invite_only groups send email invites.
 *
 * The typeahead is a convenience for finding people already known to v2 and appending
 * their email — never a gate.
 *
 * In direct-add, names for typed addresses come from `Name <email>` in the box, then from LFX records through the
 * writer-only name lookup (#7799). A name typed into a field is never replaced.
 *
 * In direct-add, more than ADD_MEMBER_DIRECT_ADD_MAX_EMAILS addresses are handed to the Import members
 * preview, which looks up names and writes them in bulk (#7154). A group that requires a company keeps
 * adding one person at a time, since a pasted list can't carry one.
 */
@Component({
  selector: 'lfx-add-member-dialog',
  imports: [
    ReactiveFormsModule,
    NgClass,
    UserInitialsPipe,
    UserAvatarColorPipe,
    ButtonComponent,
    CheckboxComponent,
    InputTextComponent,
    LfAccountBadgeComponent,
    OrganizationSearchComponent,
    SelectComponent,
    TextareaComponent,
    SkeletonModule,
  ],
  templateUrl: './add-member-dialog.component.html',
  styleUrl: './add-member-dialog.component.scss',
})
export class AddMemberDialogComponent {
  private readonly committeeService = inject(CommitteeService);
  private readonly meetingService = inject(MeetingService);
  private readonly searchService = inject(SearchService);
  private readonly messageService = inject(MessageService);
  private readonly importDialogService = inject(CommitteeMemberImportDialogService);
  private readonly importService = inject(CommitteeMemberImportService);
  private readonly userService = inject(UserService);
  private readonly dialogRef = inject(DynamicDialogRef);
  private readonly config = inject(DynamicDialogConfig);
  private readonly destroyRef = inject(DestroyRef);

  private readonly organizationSearch = viewChild(OrganizationSearchComponent);
  private resolvedOrganizationName = '';
  /** Set by onCancel() — lets a still-pending async org resolution's collect-only close no-op. */
  private cancelled = false;
  /** Account identities known from search picks, not from manually entered addresses. */
  private readonly pickedUsernamesByEmail = new Map<string, string>();
  /** Fires on every change to the list; the lookup runs once it settles. */
  private readonly nameLookup$ = new Subject<void>();
  /** Counts list changes, so a failed lookup knows whether one settled while it was in flight. */
  private listVersion = 0;
  /** Addresses already asked about, so none is looked up twice. */
  private readonly askedNameEmails = new Set<string>();
  /** Lookup hits by lowercased address, to refill a row that leaves the list and comes back. */
  private readonly foundNames = new Map<string, CommitteeMemberNameLookupResult>();
  /** Name fields whose value came from the lookup. */
  private readonly lookupFilled = new WeakSet<FormControl<string>>();
  /** Name fields whose value came from `Name <email>` in the box, to clear when it leaves the box. */
  private readonly boxFilled = new WeakSet<FormControl<string>>();

  public readonly committee: Committee | null = this.config.data?.committee ?? null;
  public readonly mode: AddMemberDialogMode = this.config.data?.mode ?? 'direct-add';
  public readonly isDirectAdd = computed(() => this.mode === 'direct-add');
  /**
   * Collect-only mode: instead of sending invites immediately (POST /invites), validate + build
   * the invite payloads and return them to the caller to stage. Used by the create-group wizard so
   * invites are only sent when the wizard is completed — cancelling sends nothing (LFXV2-2606).
   */
  public readonly collectOnly: boolean = this.config.data?.collectOnly ?? false;
  /** True when the committee requires organization (voting or business email). */
  public readonly showOrganizationField = computed(() => (this.committee ? committeeRequiresOrganization(this.committee) : false));
  /** Direct-add must include a valid organization before members can be created upstream. */
  public readonly organizationRequiredForDirectAdd = computed(() => this.showOrganizationField() && this.isDirectAdd());
  /** Voting status is set at creation only on direct-add; invites and staged wizard invites carry no voting status. */
  public readonly showVotingStatusField = computed(() => !!this.committee?.enable_voting && this.isDirectAdd() && !this.collectOnly);
  /**
   * Group writers (including those inherited from the project or foundation) may look a full email up
   * in the LF account directory (#7229). Everyone else only searches people in groups they can see, so
   * the search can't be used to check whether an address has an LF account; the server enforces the
   * same gate.
   */
  public readonly canLookupAccounts = computed(() => !!this.committee?.uid && !!this.committee?.writer);
  public readonly searchPlaceholder = computed(() => (this.canLookupAccounts() ? ADD_MEMBER_SEARCH_PLACEHOLDER_MANAGER : ADD_MEMBER_SEARCH_PLACEHOLDER));
  private readonly existingMemberEmails = new Set<string>(
    ((this.config.data?.existingMembers as CommitteeMember[]) ?? []).map((m) => (m.email ?? '').trim().toLowerCase()).filter(Boolean)
  );
  /** Lets a directory row found by a member's secondary email still read "Already member". */
  private readonly existingMemberUsernames = new Set<string>(
    ((this.config.data?.existingMembers as CommitteeMember[]) ?? []).map((m) => (m.username ?? '').trim()).filter(Boolean)
  );
  // An expired invite no longer blocks a new one: inviting the same email reinstates it with a fresh expiry.
  private readonly existingInviteEmails = new Set<string>(
    ((this.config.data?.existingInvites as CommitteeInvite[]) ?? [])
      .filter((i) => !isInviteExpired(i.expires_at))
      .map((i) => (i.invitee_email ?? '').trim().toLowerCase())
      .filter(Boolean)
  );
  /** Pending invite UID by email — used to revoke stale invites after admin direct-add. */
  private readonly pendingInviteUidByEmail = new Map<string, string>(
    ((this.config.data?.existingInvites as CommitteeInvite[]) ?? [])
      .filter((invite) => (invite.status ?? '').toLowerCase() === 'pending')
      .flatMap((invite) => {
        const email = (invite.invitee_email ?? '').trim().toLowerCase();
        return email && invite.uid ? [[email, invite.uid] as const] : [];
      })
  );

  public readonly form = new FormGroup({
    emails: new FormControl<string>('', { nonNullable: true }),
    role: new FormControl<string | null>(null),
    voting_status: new FormControl<string | null>(null),
    organization: new FormControl(''),
    organization_url: new FormControl(''),
    organization_id: new FormControl<string | null>(null),
    no_company: new FormControl<boolean>(false, { nonNullable: true }),
    send_notification: new FormControl<boolean>(true, { nonNullable: true }),
  });
  public readonly searchForm = new FormGroup({ query: new FormControl('') });
  /** Picker for "import registrants from a meeting" (LFXV2-2607). */
  public readonly importForm = new FormGroup({ meeting: new FormControl<string | null>(null) });
  public readonly memberNamesForm = new FormArray<FormGroup<AddMemberNameControls>>([]);

  public submitting = signal(false);
  public searchLoading = signal(false);
  public importing = signal(false);
  /** Human-readable outcome of the last import, shown under the picker. */
  public importSummary = signal<string | null>(null);
  private readonly orgSubmitAttempted = signal(false);
  /** Where each row's name came from, by address, labelled as the import preview labels it. */
  public readonly nameSourceLabels = signal<Record<string, string>>({});
  /** Name lookups in flight. */
  public readonly pendingNameLookups = signal(0);

  private readonly rawEmails = toSignal(this.form.get('emails')!.valueChanges.pipe(startWith(this.form.get('emails')!.value)), { initialValue: '' });
  private readonly memberNamesStatus = toSignal(this.memberNamesForm.statusChanges, { initialValue: this.memberNamesForm.status });
  /** Bridges the meeting picker's plain FormControl value into a signal so the Import button's
   * `[disabled]` binding reliably re-evaluates under zoneless change detection. */
  public readonly selectedMeetingId = toSignal(this.importForm.get('meeting')!.valueChanges.pipe(startWith(this.importForm.get('meeting')!.value)), {
    initialValue: null as string | null,
  });
  protected readonly noCompanyLabel = NO_COMPANY_LABEL;
  private readonly noCompanyChecked = toSignal(this.form.controls.no_company.valueChanges, { initialValue: false });
  /** The person being added explicitly has no company. Offered only where a company is otherwise required. */
  public readonly noCompany = computed(() => this.organizationRequiredForDirectAdd() && this.noCompanyChecked());
  private readonly orgFormValues = this.initOrgFormValues();
  private readonly orgUrlStatus = toSignal(this.form.get('organization_url')!.statusChanges.pipe(startWith(this.form.get('organization_url')!.status)), {
    initialValue: this.form.get('organization_url')!.status,
  });

  /** The box read with its `Name <email>` names, by address. */
  private readonly typedEntries: Signal<Map<string, MemberImportRecord>> = computed(
    () => new Map(parsePastedMembers(this.rawEmails()).records.map((record) => [record.cells.email ?? '', record]))
  );
  public readonly parsed: Signal<EmailListParseResult> = computed(() => parseMemberEmailList(this.rawEmails()));
  public readonly categorized: Signal<CategorizedCommitteeEmails> = computed(() => {
    const result: CategorizedCommitteeEmails = { toInvite: [], alreadyMembers: [], alreadyInvited: [] };
    const skipPendingInvites = this.isDirectAdd();
    for (const email of this.parsed().valid) {
      if (this.existingMemberEmails.has(email)) {
        result.alreadyMembers.push(email);
      } else if (!skipPendingInvites && this.existingInviteEmails.has(email)) {
        result.alreadyInvited.push(email);
      } else {
        result.toInvite.push(email);
      }
    }
    return result;
  });
  /** Org-required direct-add uses one shared organization field — bulk add would mis-assign employers. */
  public readonly directAddRequiresSingleEmail = computed(() => this.organizationRequiredForDirectAdd() && this.categorized().toInvite.length > 1);
  /** True when this list goes to the Import members preview instead of one request per address. */
  public readonly handsOffToImport: Signal<boolean> = this.initHandsOffToImport();
  /** A retained run would be shown instead of the list: says what has to happen first, or null when nothing blocks. */
  public readonly importBlockedNote: Signal<string | null> = this.initImportBlockedNote();
  /** Blocks submit while an import is in flight — otherwise submitting closes the dialog,
   * destroying the import's subscription and silently dropping the selected meeting's
   * registrants before they're appended to the textarea. */
  public readonly canSubmit = computed(
    () =>
      !this.submitting() &&
      !this.importing() &&
      this.categorized().toInvite.length > 0 &&
      (!this.isDirectAdd() || this.collectOnly || this.handsOffToImport() || this.memberNamesStatus() === 'VALID') &&
      !this.importBlockedNote() &&
      !this.directAddRequiresSingleEmail() &&
      !(this.showOrganizationField() && this.orgInvalid())
  );
  public readonly orgInvalid: Signal<boolean> = this.initOrgInvalid();
  public readonly showOrgError: Signal<boolean> = this.initShowOrgError();
  public readonly orgErrorMessage: Signal<string | null> = this.initOrgErrorMessage();
  /** Comma-joined invalid tokens for the preview — precomputed so the template reads a signal, not a function call. */
  public readonly invalidSummary = computed(() => this.parsed().invalid.join(', '));
  /** Submit button copy — three distinct destinations (stage / add directly / send invite), so not a single ternary. */
  public readonly submitLabel = computed(() => {
    if (this.collectOnly) {
      return 'Add to invitations';
    }
    if (this.handsOffToImport()) {
      return `Review ${this.parsed().valid.length} addresses`;
    }
    return this.isDirectAdd() ? 'Add Members' : 'Send Invites';
  });
  public readonly submitIcon = computed(() => {
    if (this.collectOnly || this.handsOffToImport()) {
      return 'fa-light fa-list-check';
    }
    return this.isDirectAdd() ? 'fa-light fa-user-plus' : 'fa-light fa-paper-plane';
  });

  public readonly queryValue = toSignal(
    this.searchForm.get('query')!.valueChanges.pipe(
      startWith(''),
      map((v) => (v ?? '').trim())
    ),
    { initialValue: '' }
  );
  /** Shared people-search copy for the helper, the unlinked-row note and the no-results state (#7346). */
  protected readonly groupsHelp = PEOPLE_SEARCH_GROUPS_HELP;
  protected readonly lookupHelp = ADD_MEMBER_SEARCH_LOOKUP_HELP;
  /** The unlinked-row remedy names the path this dialog offers, like the no-results line below. */
  protected readonly unlinkedNote: Signal<string> = computed(() => (this.isDirectAdd() ? PEOPLE_SEARCH_UNLINKED_NOTE : PEOPLE_SEARCH_UNLINKED_INVITE_NOTE));
  protected readonly emptyNoAccountNote = PEOPLE_SEARCH_EMPTY_NO_ACCOUNT_NOTE;
  protected readonly emptyTitle: Signal<string> = computed(() => formatPeopleSearchEmptyTitle(this.queryValue()));
  /** The no-results line names the path this dialog offers: adding by email, or inviting by email. */
  protected readonly emptyByEmail: Signal<string> = computed(() =>
    this.isDirectAdd() ? PEOPLE_SEARCH_EMPTY_ADD_BY_EMAIL : PEOPLE_SEARCH_EMPTY_INVITE_BY_EMAIL
  );
  public searchResults: Signal<DecoratedCommitteeSearchResult[]> = this.initSearchResults();
  /** Meetings in the committee's project that the caller organizes, for the import picker. Empty when none / no project. */
  public readonly meetingOptions: Signal<MeetingSelectOption[]> = this.initMeetingOptions();

  public readonly roleOptions = MEMBER_ROLES;
  public readonly votingStatusOptions = [...MEMBER_FORM_VOTING_STATUSES];

  public constructor() {
    this.initNameLookup();
    this.form.controls.emails.valueChanges.pipe(startWith(''), takeUntilDestroyed()).subscribe(() => {
      if (this.pickedUsernamesByEmail.size) {
        const listedEmails = new Set(this.parsed().valid);
        for (const email of this.pickedUsernamesByEmail.keys()) {
          if (!listedEmails.has(email)) {
            this.pickedUsernamesByEmail.delete(email);
          }
        }
      }
      this.syncMemberNameForms();
    });
    this.form
      .get('organization')!
      .valueChanges.pipe(takeUntilDestroyed())
      .subscribe((name) => {
        if (this.organizationSearch()?.manualMode()) return;
        const normalizedName = (name ?? '').trim();
        if (!normalizedName || normalizedName !== this.resolvedOrganizationName) {
          this.resolvedOrganizationName = '';
          this.form.patchValue({ organization_id: null, organization_url: '' });
        }
      });
  }

  /** Append a searched person's email to the textarea (autofill convenience). */
  public addEmail(user: DecoratedCommitteeSearchResult): void {
    if (user.alreadyMember || user.added || (!this.isDirectAdd() && user.alreadyInvited)) {
      return;
    }
    const email = (user.email ?? '').trim();
    if (!email) {
      return;
    }
    const username = user.username?.trim();
    if (username) {
      this.pickedUsernamesByEmail.set(email.toLowerCase(), username);
    }
    const current = this.form.get('emails')!.value.trim();
    this.form.get('emails')!.setValue(current ? `${current}\n${email}` : email);
    this.prefillMemberNames(email, user.first_name, user.last_name);
    this.searchForm.get('query')!.setValue('');

    // Pre-fill organization from search result / profile when the field is shown.
    if (this.showOrganizationField()) {
      const searchOrg = user.organization;
      if (!this.form.get('organization')!.value?.trim() && searchOrg?.name) {
        this.prefillOrganization(searchOrg.name, searchOrg.website);
      }
      if (user.username && !committeeOrganizationFormComplete(this.organizationFormValue())) {
        this.searchService
          .getUserCurrentEmployer(user.username)
          .pipe(take(1), takeUntilDestroyed(this.destroyRef))
          .subscribe((employer) => {
            if (!employer?.name) {
              return;
            }
            if (!this.form.get('organization')!.value?.trim()) {
              this.prefillOrganization(employer.name, employer.website);
              return;
            }
            if (!committeeOrganizationFormComplete(this.organizationFormValue()) && employer.website) {
              const normalizedUrl = normalizeToUrl(employer.website) ?? employer.website.trim();
              this.form.patchValue({ organization_url: normalizedUrl });
            }
          });
      }
    }
  }

  public onOrgResolved(result: OrganizationResolveResult): void {
    this.resolvedOrganizationName = result.name;
    this.form.patchValue({ organization_id: result.id || null });
  }

  public onCancel(): void {
    // Collect-only submit can still be mid-flight (awaiting async org resolution) when Cancel is
    // clicked — dialogRef.close(false) here would otherwise be silently followed by a second,
    // ignored close(staged) once resolution finishes, discarding the staged invites with no
    // feedback. Guard that late close instead of re-disabling Cancel (see onSubmit's comment).
    this.cancelled = true;
    this.dialogRef.close(false);
  }

  /**
   * Pull the selected meeting's registrant emails into the email list (LFXV2-2607).
   * The BFF returns the full roster in one call (it auto-pages), so the imported
   * emails just flow through the existing parse/dedupe/preview and invite fan-out —
   * no invite logic is duplicated here.
   */
  public onImportFromMeeting(): void {
    const meetingId = this.importForm.get('meeting')!.value;
    if (!meetingId || this.importing()) {
      return;
    }

    this.importing.set(true);
    this.meetingService
      .getMeetingRegistrants(meetingId, false, undefined, true, this.committee?.uid)
      .pipe(take(1), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (registrants) => this.applyImportedRegistrants(meetingId, registrants),
        error: (error: unknown) => {
          this.importing.set(false);
          this.importSummary.set(null);
          this.messageService.add({
            severity: 'warn',
            summary: 'Import Failed',
            detail: extractErrorMessage(error, 'Could not load registrants for that meeting. Please try again.'),
            life: 5000,
          });
        },
      });
  }

  public onSubmit(): void {
    const committeeId = this.committee?.uid;
    const emails = this.categorized().toInvite;
    // Immediate mode POSTs to a committee, so it needs one; collect mode only stages payloads.
    // Also refuses while an import is in flight — see canSubmit.
    if ((!this.collectOnly && !committeeId) || emails.length === 0 || this.importing() || this.submitting()) {
      return;
    }

    const handOff = this.handsOffToImport();
    if (handOff && this.importBlockedNote()) {
      return;
    }
    if (this.isDirectAdd() && !this.collectOnly && !handOff && this.memberNamesForm.invalid) {
      this.memberNamesForm.markAllAsTouched();
      return;
    }
    // Snapshot each person's names with their email before asynchronous company resolution.
    const members: CreateCommitteeMemberRequest[] = this.memberNamesForm.getRawValue().map((row) => ({
      email: row.email,
      first_name: row.first_name.trim(),
      last_name: row.last_name.trim(),
    }));

    if (this.organizationRequiredForDirectAdd() && emails.length > 1) {
      this.messageService.add({
        severity: 'warn',
        summary: 'Add one member at a time',
        detail: 'This group requires a company for each member. Add people individually so each company is recorded correctly.',
        life: 6000,
      });
      return;
    }

    if (this.showOrganizationField() && !this.noCompany()) {
      this.orgSubmitAttempted.set(true);
      this.form.get('organization')?.markAsTouched();
      if (this.organizationSearch()?.manualMode()) {
        this.form.get('organization_url')?.markAsTouched();
      }
      if (this.orgInvalid()) {
        return;
      }
    }

    // Disable the submit button up front — org resolution below is async, and leaving it enabled
    // during that window allows a double-click that fires a second resolve → invite chain. Cancel
    // stays enabled in collect-only mode (see the template) so the dialog is never unresponsive —
    // but if the user cancels while org resolution below is still pending, the collect-only close
    // in complete() below must no-op (see the `cancelled` guard) rather than staging after the
    // dialog already closed. Cancel stays disabled while submitting in the immediate-send modes,
    // since canceling mid-flight can abort in-progress member/invite POSTs after some have already
    // succeeded, with no summary toast and no parent refresh.
    this.submitting.set(true);
    const role = this.form.get('role')!.value || null;
    const votingStatus = this.showVotingStatusField() ? (this.form.get('voting_status')!.value as CommitteeMemberVotingStatus | null) || null : null;

    const complete = (organization: CommitteeOrganizationReference | null | undefined): void => {
      // Collect-only: return the built invites for the caller to stage; do not send them now.
      if (this.collectOnly) {
        if (this.cancelled) {
          return;
        }
        const staged: CreateCommitteeInviteRequest[] = emails.map((email) => ({ invitee_email: email, role, organization: organization ?? null }));
        this.dialogRef.close(staged);
        return;
      }

      if (handOff) {
        this.handOffToImport(committeeId!, role);
        return;
      }

      if (this.isDirectAdd()) {
        this.fanOutDirectAdd(committeeId!, members, role, organization, votingStatus);
        return;
      }
      this.fanOutInvites(committeeId!, emails, role, organization);
    };

    if (this.noCompany()) {
      complete({ ...NO_COMPANY_ORGANIZATION });
      return;
    }

    if (this.showOrganizationField()) {
      const orgSearch = this.organizationSearch();
      const resolve$ = orgSearch ? orgSearch.resolveCurrentEntry() : of(null);
      resolve$.pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (result) => {
          if (result) {
            this.resolvedOrganizationName = result.name;
            this.form.patchValue({ organization_id: result.id || null, organization: result.name });
          }
          const formValue = this.organizationFormValue();
          if (this.organizationRequiredForDirectAdd() && !committeeOrganizationFormComplete(formValue)) {
            this.orgSubmitAttempted.set(true);
            this.submitting.set(false);
            return;
          }
          complete(buildCommitteeOrganizationPayload(formValue));
        },
      });
      return;
    }

    complete(undefined);
  }

  /**
   * Closes only once the preview's data is read, so a failed read keeps the typed list. The preview opens after this
   * dialog is destroyed, so this dialog's leave animation can't release the preview's scroll lock.
   */
  private handOffToImport(committeeId: string, role: string | null): void {
    const names: NonNullable<MemberImportPastePrefill['names']> = {};
    for (const { email, first_name, last_name } of this.memberNamesForm.getRawValue()) {
      const controls = this.nameRow(email)!.controls;
      // Looked-up names stay behind: the preview runs its own lookup, and would label these as typed.
      const reviewed = (column: MemberImportNameColumn, value: string): string => (this.isLookupValue(controls[column]) ? '' : value.trim());
      const pair = { first_name: reviewed('first_name', first_name), last_name: reviewed('last_name', last_name) };
      if (pair.first_name || pair.last_name) {
        names[email] = pair;
      }
    }
    const prefill: MemberImportPastePrefill = {
      text: this.form.controls.emails.value,
      names,
      ...(role && { role }),
    };

    this.importDialogService
      .preparePastedList({ ...this.committee!, uid: committeeId }, prefill)
      .pipe(defaultIfEmpty(undefined), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          // The page was left during the read: nothing is in the way, so there is nothing to say.
          if (data === undefined) {
            this.submitting.set(false);
            return;
          }
          if (!data) {
            this.submitting.set(false);
            this.warnImportNotOpened('Import members could not open, so your list is still here. Close or dismiss any import for this group, then try again.');
            return;
          }
          // The service holds this: it outlives the component, and leaving the page cancels it.
          this.importDialogService.openWhenClosed(data, this.dialogRef.onDestroy, () =>
            this.warnImportNotOpened('Your list was not carried over. Open Import members and paste it again.')
          );
          this.dialogRef.close(false);
        },
        error: (error: HttpErrorResponse) => {
          this.submitting.set(false);
          console.error('Failed to open the member import preview', { status: error.status });
          this.warnImportNotOpened('Could not load members and pending invitations. Please try again.');
        },
      });
  }

  private warnImportNotOpened(detail: string): void {
    this.messageService.add({ severity: 'error', summary: 'Unable to Open Import', detail, life: 6000 });
  }

  private initImportBlockedNote(): Signal<string | null> {
    return computed(() => {
      const run = this.handsOffToImport() && this.committee?.uid ? this.importService.getRun(this.committee.uid) : undefined;
      if (!run) return null;
      // A run in progress has no report to dismiss yet.
      if (run.status === 'importing') return 'An import is running for this group; wait for it to finish.';
      return 'This group has an import report. Dismiss it on the Members tab first.';
    });
  }

  private initHandsOffToImport(): Signal<boolean> {
    return computed(
      () =>
        this.isDirectAdd() &&
        !this.collectOnly &&
        !this.organizationRequiredForDirectAdd() &&
        this.parsed().valid.length > ADD_MEMBER_DIRECT_ADD_MAX_EMAILS &&
        this.categorized().toInvite.length > 0
    );
  }

  private fanOutDirectAdd(
    committeeId: string,
    members: CreateCommitteeMemberRequest[],
    role: string | null,
    organization: CommitteeOrganizationReference | null | undefined,
    votingStatus: CommitteeMemberVotingStatus | null
  ): void {
    const skipNotification = !this.form.get('send_notification')!.value;

    from(members)
      .pipe(
        mergeMap((memberData): Observable<DirectAddResult> => {
          const email = memberData.email;
          if (role) {
            memberData.role = { name: role as CommitteeMemberRole };
          }
          if (votingStatus) {
            memberData.voting = { status: votingStatus };
          }
          if (organization) {
            memberData.organization = organization;
          }
          return this.committeeService.createCommitteeMember(committeeId, memberData, { skipNotification }).pipe(
            switchMap(() => {
              const inviteUid = this.pendingInviteUidByEmail.get(email.toLowerCase());
              if (!inviteUid) {
                return of({ email, success: true, inviteCleanupFailed: false } satisfies DirectAddResult);
              }
              // Reconcile stale pending invite so the roster does not show member + invite.
              return this.committeeService.revokeCommitteeInvite(committeeId, inviteUid).pipe(
                map(() => ({ email, success: true, inviteCleanupFailed: false }) satisfies DirectAddResult),
                catchError(() => of({ email, success: true, inviteCleanupFailed: true } satisfies DirectAddResult))
              );
            }),
            catchError((err: HttpErrorResponse) => of({ email, success: false, reason: this.directAddFailureReason(err) } satisfies DirectAddResult))
          );
        }, COMMITTEE_INVITE_CONCURRENCY),
        toArray(),
        switchMap((results) => this.reconcileAccountInvites(committeeId, results).pipe(map((reconcile) => ({ results, reconcile })))),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(({ results, reconcile }) => {
        this.submitting.set(false);
        this.summarizeDirectAdd(results);
        this.warnIncompleteAccountReconcile(reconcile);
        const succeeded = results.filter((r) => r.success).length;
        if (succeeded > 0) {
          // Close with the count of successfully added members so the caller's poller can
          // wait until all of them are indexed, not just the first one.
          this.dialogRef.close(succeeded);
        }
      });
  }

  private fanOutInvites(committeeId: string, emails: string[], role: string | null, organization: CommitteeOrganizationReference | null | undefined): void {
    from(emails)
      .pipe(
        mergeMap(
          (email): Observable<CommitteeInviteResult> =>
            this.committeeService.createCommitteeInvite(committeeId, { invitee_email: email, role, organization }).pipe(
              map(() => ({ email, success: true })),
              catchError((err: HttpErrorResponse) => of({ email, success: false, reason: this.inviteFailureReason(err) }))
            ),
          COMMITTEE_INVITE_CONCURRENCY
        ),
        toArray(),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((results) => {
        this.submitting.set(false);
        this.summarizeInvites(results);
        const succeeded = results.filter((r) => r.success).length;
        if (succeeded > 0) {
          // Close with the count of successfully sent invites so the caller's poller can
          // wait until all of them are indexed, not just the first one.
          this.dialogRef.close(succeeded);
        }
      });
  }

  private summarizeDirectAdd(results: DirectAddResult[]): void {
    const succeeded = results.filter((r) => r.success);
    const failed = results.filter((r) => !r.success);
    const cleanupFailed = succeeded.filter((r) => r.inviteCleanupFailed);

    if (failed.length === 0) {
      this.messageService.add({
        severity: 'success',
        summary: 'Members Added',
        detail: succeeded.length === 1 ? `Added ${succeeded[0].email}.` : `Added ${succeeded.length} people to the group.`,
      });
    } else if (succeeded.length === 0) {
      this.messageService.add({
        severity: 'error',
        summary: 'Unable to Add',
        detail: failed.length === 1 ? `Could not add ${failed[0].email}: ${failed[0].reason}.` : `None of the ${failed.length} members could be added.`,
        life: 6000,
      });
    } else {
      this.messageService.add({
        severity: 'warn',
        summary: 'Some Adds Failed',
        detail: `Added ${succeeded.length} of ${results.length}. Could not add: ${failed.map((f) => f.email).join(', ')}.`,
        life: 8000,
      });
    }

    this.warnInviteCleanupFailures(cleanupFailed);
  }

  /**
   * After a direct add, revokes pending invites sent to another verified email of an added member's LF
   * account (#7277). Sends only the emails that were added and the pending invites whose email matched none
   * of them (same-email invites of added members are already handled above). An invite to an email whose add
   * failed is still sent, so it is revoked when another email in the batch added the same LF account. Emits `undefined` when there
   * is nothing to check (no call is made), `null` when the check could not run or finish (over the per-list
   * cap, an error or the time budget), and otherwise the server's counts.
   */
  private reconcileAccountInvites(committeeId: string, results: DirectAddResult[]): Observable<CommitteeInviteAccountReconcileResponse | null | undefined> {
    const memberEmails = results.filter((result) => result.success).map((result) => result.email);
    const added = new Set(memberEmails.map((email) => email.trim().toLowerCase()));
    const inviteUids = [...this.pendingInviteUidByEmail].filter(([email]) => !added.has(email)).map(([, uid]) => uid);

    if (memberEmails.length === 0 || inviteUids.length === 0) {
      return of(undefined);
    }
    if (memberEmails.length > COMMITTEE_INVITE_ACCOUNT_RECONCILE_MAX_ITEMS || inviteUids.length > COMMITTEE_INVITE_ACCOUNT_RECONCILE_MAX_ITEMS) {
      return of(null);
    }
    return this.committeeService.reconcileAccountInvites(committeeId, { member_emails: memberEmails, invite_uids: inviteUids });
  }

  /** Warns, without naming any address, when the account invite check could not cover every pending invite (#7277). */
  private warnIncompleteAccountReconcile(reconcile: CommitteeInviteAccountReconcileResponse | null | undefined): void {
    if (reconcile === undefined || (reconcile !== null && reconcile.unresolved === 0 && reconcile.failed === 0)) {
      return;
    }

    this.messageService.add({
      severity: 'warn',
      summary: 'Invitation Check Incomplete',
      detail: "Added the members, but couldn't check every pending invitation for the same LF accounts. Review the Pending tab.",
      life: 8000,
    });
  }

  private warnInviteCleanupFailures(cleanupFailed: DirectAddResult[]): void {
    if (cleanupFailed.length === 0) {
      return;
    }

    this.messageService.add({
      severity: 'warn',
      summary: 'Invite Cleanup Failed',
      detail:
        cleanupFailed.length === 1
          ? `Added ${cleanupFailed[0].email}, but could not remove their stale invitation.`
          : `Added ${cleanupFailed.length} people, but could not remove stale invitations for: ${cleanupFailed.map((r) => r.email).join(', ')}.`,
      life: 8000,
    });
  }

  private summarizeInvites(results: CommitteeInviteResult[]): void {
    const succeeded = results.filter((r) => r.success);
    const failed = results.filter((r) => !r.success);

    if (failed.length === 0) {
      this.messageService.add({
        severity: 'success',
        summary: 'Invitations Sent',
        detail: succeeded.length === 1 ? `Invited ${succeeded[0].email}.` : `Invited ${succeeded.length} people to the group.`,
      });
      return;
    }

    if (succeeded.length === 0) {
      this.messageService.add({
        severity: 'error',
        summary: 'Unable to Invite',
        detail: failed.length === 1 ? `Could not invite ${failed[0].email}: ${failed[0].reason}.` : `None of the ${failed.length} invitations could be sent.`,
        life: 6000,
      });
      return;
    }

    this.messageService.add({
      severity: 'warn',
      summary: 'Some Invitations Failed',
      detail: `Invited ${succeeded.length} of ${results.length}. Could not invite: ${failed.map((f) => f.email).join(', ')}.`,
      life: 8000,
    });
  }

  private directAddFailureReason(err: HttpErrorResponse): string {
    if (err.status === 409) {
      return 'already a member';
    }
    return this.asSentenceFragment(extractErrorMessage(err, 'add failed'));
  }

  private inviteFailureReason(err: HttpErrorResponse): string {
    if (err.status === 409) {
      return 'already invited or a member';
    }
    return this.asSentenceFragment(extractErrorMessage(err, 'invite failed'));
  }

  /**
   * Both reasons above are interpolated mid-sentence and the caller supplies the period
   * (`Could not invite ${email}: ${reason}.`). The hard-coded reasons are written as fragments to suit
   * that, but a server message is a whole sentence and usually ends in one — so without this a toast
   * reads "Email address is required..". Only a trailing period is dropped; a "?" or "!" is left alone
   * on the grounds that a server sentence ending in either is deliberate enough to keep.
   */
  private asSentenceFragment(reason: string): string {
    return reason.endsWith('.') ? reason.slice(0, -1) : reason;
  }

  private organizationFormValue(): {
    organization: string;
    organization_url: string;
    organization_id: string | null;
  } {
    const raw = this.form.getRawValue();
    return {
      organization: raw.organization ?? '',
      organization_url: raw.organization_url ?? '',
      organization_id: raw.organization_id,
    };
  }

  private initOrgFormValues() {
    return toSignal(this.form.valueChanges.pipe(startWith(this.form.value)), { initialValue: this.form.value });
  }

  private initOrgInvalid(): Signal<boolean> {
    return computed(() => {
      if (!this.showOrganizationField() || this.noCompany()) {
        return false;
      }

      const required = this.organizationRequiredForDirectAdd();
      const formValue = this.organizationFormValue();
      const hasName = !!formValue.organization.trim();
      const pendingSearch = this.organizationSearch()?.searchTerm() ?? '';

      if (this.organizationSearch()?.manualMode()) {
        if (required && !hasName) {
          return true;
        }
        return this.orgUrlStatus() === 'INVALID';
      }

      if (!hasName && pendingSearch) {
        return true;
      }
      if (!hasName) {
        return required;
      }

      return !committeeOrganizationFormComplete(formValue);
    });
  }

  private initShowOrgError(): Signal<boolean> {
    return computed(() => {
      if (!this.orgInvalid()) {
        return false;
      }
      if (this.orgSubmitAttempted()) {
        return true;
      }
      if (this.organizationSearch()?.manualMode()) {
        return false;
      }
      const hasName = !!(this.orgFormValues().organization ?? '').trim();
      return !hasName && !!(this.organizationSearch()?.searchTerm() ?? '');
    });
  }

  private initOrgErrorMessage(): Signal<string | null> {
    return computed(() => {
      if (!this.showOrgError()) {
        return null;
      }
      const formValue = this.organizationFormValue();
      if (this.organizationRequiredForDirectAdd() && !formValue.organization.trim()) {
        return 'Company is required. Search for a company or enter the name and website.';
      }
      if (this.organizationSearch()?.manualMode()) {
        return 'Enter the company name and a valid https:// website.';
      }
      return 'Select a company from the search results, or enter the name and website.';
    });
  }

  private prefillOrganization(name: string, website?: string | null): void {
    const trimmedName = name.trim();
    const normalizedUrl = website ? (normalizeToUrl(website) ?? website.trim()) : '';
    this.resolvedOrganizationName = trimmedName;
    this.form.patchValue({
      organization: trimmedName,
      organization_id: null,
      organization_url: normalizedUrl,
    });
  }

  private syncMemberNameForms(): void {
    if (!this.isDirectAdd() || this.collectOnly) return;
    const existing = new Map(this.memberNamesForm.controls.map((form) => [form.controls.email.value, form]));
    this.memberNamesForm.clear({ emitEvent: false });
    for (const email of this.categorized().toInvite) {
      const form = existing.get(email) ?? this.createNameRow(email);
      this.memberNamesForm.push(form, { emitEvent: false });
      this.fillNames(form);
    }
    this.memberNamesForm.updateValueAndValidity();
    this.refreshNameSources();
    this.listVersion++;
    this.nameLookup$.next();
  }

  private createNameRow(email: string): FormGroup<AddMemberNameControls> {
    const nameControl = (): FormControl<string> =>
      new FormControl('', { nonNullable: true, validators: [Validators.required, trimmedRequired(), maxCodePointsValidator(100, { trim: true })] });
    const form = new FormGroup<AddMemberNameControls>({
      email: new FormControl(email, { nonNullable: true }),
      first_name: nameControl(),
      last_name: nameControl(),
    });
    form.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.refreshNameSources());
    return form;
  }

  private nameRow(email: string): FormGroup<AddMemberNameControls> | undefined {
    return this.memberNamesForm.controls.find((row) => row.controls.email.value === email);
  }

  /** A field the manager edited is left alone; else `Name <email>` in the box wins, and the lookup only fills a blank. */
  private fillNames(form: FormGroup<AddMemberNameControls>): void {
    const email = form.controls.email.value;
    const typed = this.typedEntries().get(email)?.cells;
    const found = this.foundNames.get(email);
    for (const column of ['first_name', 'last_name'] as const) {
      const control = form.controls[column];
      if (control.dirty) continue;
      const fromBox = typed?.[column];
      if (fromBox) {
        this.lookupFilled.delete(control);
        this.boxFilled.add(control);
        if (control.value !== fromBox) control.setValue(fromBox);
        continue;
      }
      if (this.boxFilled.delete(control)) control.setValue('');
      if (found && !control.value.trim()) {
        this.lookupFilled.add(control);
        control.setValue(found[column]);
      }
    }
  }

  private isLookupValue(control: FormControl<string>): boolean {
    return !control.dirty && this.lookupFilled.has(control);
  }

  private refreshNameSources(): void {
    const labels: Record<string, string> = {};
    for (const { controls } of this.memberNamesForm.controls) {
      const email = controls.email.value;
      const fields = [controls.first_name, controls.last_name];
      const typed = this.typedEntries().get(email)?.cells;
      const found = this.foundNames.get(email);
      if (typed?.first_name || typed?.last_name || fields.some((field) => field.dirty && field.value.trim())) {
        labels[email] = MEMBER_IMPORT_NAME_SOURCE_LABELS.typed;
      } else if (found && fields.some((field) => this.isLookupValue(field))) {
        labels[email] = MEMBER_IMPORT_NAME_SOURCE_LABELS[found.source];
      }
    }
    this.nameSourceLabels.set(labels);
  }

  private initNameLookup(): void {
    this.nameLookup$
      .pipe(
        debounceTime(ADD_MEMBER_NAME_LOOKUP_DEBOUNCE_MS),
        map(() => this.takeEmailsToLookUp()),
        filter((emails) => emails.length > 0),
        tap(() => this.pendingNameLookups.update((count) => count + 1)),
        mergeMap((emails) => {
          const version = this.listVersion;
          return this.committeeService.lookupMemberNames(this.committee!.uid, emails).pipe(
            catchError((error: unknown) => {
              // The fields stay empty and required. A change to the list asks again, including one made while this was in flight.
              emails.forEach((email) => this.askedNameEmails.delete(email.toLowerCase()));
              if (version !== this.listVersion) this.nameLookup$.next();
              // The status only, since the request holds addresses.
              console.error('Member name lookup failed', { status: error instanceof HttpErrorResponse ? error.status : 0 });
              return of({ results: [] as CommitteeMemberNameLookupResult[] });
            }),
            finalize(() => this.pendingNameLookups.update((count) => count - 1))
          );
        }),
        takeUntilDestroyed()
      )
      .subscribe(({ results }) => {
        for (const result of results) {
          this.foundNames.set(result.email.toLowerCase(), result);
        }
        this.memberNamesForm.controls.forEach((form) => this.fillNames(form));
        this.refreshNameSources();
      });
  }

  /**
   * The direct-add addresses still missing a name and not asked about yet, spelled as typed (the record search is
   * case-sensitive). None for a list bound for the import preview or with more new people than direct-add takes, for a
   * non-writer, or while impersonating.
   */
  private takeEmailsToLookUp(): string[] {
    const tooMany = this.handsOffToImport() || this.categorized().toInvite.length > ADD_MEMBER_DIRECT_ADD_MAX_EMAILS;
    if (!this.canLookupAccounts() || this.userService.impersonating() || tooMany) {
      return [];
    }
    const emails: string[] = [];
    for (const { controls } of this.memberNamesForm.controls) {
      const email = controls.email.value;
      if (this.askedNameEmails.has(email) || (controls.first_name.value.trim() && controls.last_name.value.trim())) continue;
      this.askedNameEmails.add(email);
      emails.push(this.typedEntries().get(email)?.pastedEmail ?? email);
    }
    return emails;
  }

  private prefillMemberNames(email: string, firstName?: string | null, lastName?: string | null): void {
    const form = this.nameRow(email.trim().toLowerCase());
    if (!form) return;
    // Imported or searched names fill gaps and replace looked-up values; never a person's reviewed details.
    for (const [control, name] of [
      [form.controls.first_name, firstName?.trim() ?? ''],
      [form.controls.last_name, lastName?.trim() ?? ''],
    ] as const) {
      if (!control.value.trim() || (name && this.isLookupValue(control))) {
        this.lookupFilled.delete(control);
        control.setValue(name);
      }
    }
  }

  /**
   * Append imported emails not already listed to the emails textarea and report the outcome.
   * Filters against `parsed().valid` (already lowercased) so re-imports don't re-add rows and
   * the summary's "already listed" count is accurate.
   */
  private applyImportedRegistrants(meetingId: string, registrants: MeetingRegistrant[]): void {
    const { emails, skippedNoEmail } = extractRegistrantEmails(registrants);
    const meetingTitle = this.meetingOptions().find((option) => option.value === meetingId)?.title ?? 'the meeting';

    const toAppend = filterUnlistedEmails(emails, this.parsed().valid);
    if (toAppend.length > 0) {
      const current = this.form.get('emails')!.value.trim();
      const appended = toAppend.join('\n');
      this.form.get('emails')!.setValue(current ? `${current}\n${appended}` : appended);
    }
    for (const registrant of registrants) {
      this.prefillMemberNames(registrant.email ?? '', registrant.first_name, registrant.last_name);
    }

    this.importSummary.set(buildImportSummary(meetingTitle, toAppend.length, emails.length - toAppend.length, skippedNoEmail));
    this.importForm.get('meeting')!.setValue(null);
    this.importing.set(false);
  }

  private initMeetingOptions(): Signal<MeetingSelectOption[]> {
    const projectUid = this.committee?.project_uid;
    if (!projectUid) {
      return signal<MeetingSelectOption[]>([]);
    }

    const fetchPage = (pageToken?: string) => this.meetingService.getMeetingsByProjectPaginated(projectUid, undefined, pageToken);

    return toSignal(
      fetchPage().pipe(
        expand((response) => (response.page_token ? fetchPage(response.page_token) : EMPTY)),
        toArray(),
        map((responses) =>
          responses
            .flatMap((response) => response.data)
            // The BFF refuses imports from meetings the caller does not organize.
            .filter((meeting) => meeting.organizer)
            .sort((a, b) => this.meetingStartMs(b.start_time) - this.meetingStartMs(a.start_time))
            .map((meeting) => ({ value: meeting.id, label: this.buildMeetingLabel(meeting.title, meeting.start_time), title: meeting.title }))
        ),
        catchError(() => of([] as MeetingSelectOption[]))
      ),
      { initialValue: [] as MeetingSelectOption[] }
    );
  }

  /** Epoch ms for a meeting start, or 0 when missing/unparseable so the sort stays stable. */
  private meetingStartMs(startTime: string | null | undefined): number {
    if (!startTime) {
      return 0;
    }
    const ms = new Date(startTime).getTime();
    return Number.isNaN(ms) ? 0 : ms;
  }

  /** "<title> — <Mon D, YYYY>", or just the title when start_time is missing/unparseable. */
  private buildMeetingLabel(title: string, startTime: string | null | undefined): string {
    if (!startTime) {
      return title;
    }
    const date = new Date(startTime);
    if (Number.isNaN(date.getTime())) {
      return title;
    }
    return `${title} — ${date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`;
  }

  private initSearchResults(): Signal<DecoratedCommitteeSearchResult[]> {
    const rawResults = toSignal(
      this.searchForm.get('query')!.valueChanges.pipe(
        startWith(''),
        debounceTime(300),
        distinctUntilChanged(),
        switchMap((q) => {
          if (typeof q !== 'string' || q.trim().length < 2) {
            this.searchLoading.set(false);
            return of([] as UserSearchResult[]);
          }
          this.searchLoading.set(true);
          const trimmed = q.trim();
          return this.searchWithAccountLookup(trimmed).pipe(
            map((users) => rankUserSearchResults(users, trimmed)),
            tap(() => this.searchLoading.set(false)),
            catchError(() => {
              this.searchLoading.set(false);
              this.messageService.add({
                severity: 'warn',
                summary: 'Search Unavailable',
                detail: 'Could not reach the user search service. Please try again.',
                life: 4000,
              });
              return of([] as UserSearchResult[]);
            })
          );
        })
      ),
      { initialValue: [] as UserSearchResult[] }
    );

    return computed(() => {
      const added = new Set(this.parsed().valid);
      const addedUsernames = new Set(this.pickedUsernamesByEmail.values());
      const seen = new Set<string>();
      return rawResults()
        .filter((r) => {
          const key = (r.email ?? '').toLowerCase();
          if (!key || seen.has(key)) {
            return false;
          }
          seen.add(key);
          return true;
        })
        .map((r) => {
          const email = (r.email ?? '').toLowerCase();
          const username = (r.username ?? '').trim();
          return {
            ...r,
            added: added.has(email) || (!!username && addedUsernames.has(username)),
            alreadyMember: this.existingMemberEmails.has(email) || (!!username && this.existingMemberUsernames.has(username)),
            alreadyInvited: !this.isDirectAdd() && this.existingInviteEmails.has(email),
            lfAccount: hasLfAccount(r),
          };
        });
    });
  }

  /**
   * Group search, plus — for a writer typing a full email — the exact-email LF account lookup (#7229).
   * Keep richer group details only when the LFID matches the verified account. A blank or different
   * LFID could belong to a previous owner of the address. On failure or timeout, group results remain available.
   */
  private searchWithAccountLookup(query: string): Observable<UserSearchResult[]> {
    const groupSearch = this.searchService.searchUsers(query, 'committee_member');
    const committeeUid = this.committee?.uid;
    if (!committeeUid || !this.canLookupAccounts() || !isEmailShape(query)) {
      return groupSearch;
    }

    return forkJoin([groupSearch, this.committeeService.lookupMemberAccount(committeeUid, query)]).pipe(
      map(([users, account]) => {
        const accountEmail = (account?.email ?? '').toLowerCase();
        if (!account || !accountEmail) {
          return users;
        }
        const matchesEmail = (user: UserSearchResult): boolean => (user.email ?? '').toLowerCase() === accountEmail;
        const accountUsername = account.username?.trim();
        const groupRow = accountUsername ? users.find((user) => matchesEmail(user) && user.username?.trim() === accountUsername) : undefined;
        return [groupRow ?? account, ...users.filter((user) => !matchesEmail(user))];
      })
    );
  }
}
