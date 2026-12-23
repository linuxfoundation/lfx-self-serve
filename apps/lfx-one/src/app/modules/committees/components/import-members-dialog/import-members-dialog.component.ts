// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { afterNextRender, Component, computed, DestroyRef, ElementRef, inject, Injector, PLATFORM_ID, Signal, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ButtonComponent } from '@components/button/button.component';
import { CheckboxComponent } from '@components/checkbox/checkbox.component';
import { FileUploadComponent } from '@components/file-upload/file-upload.component';
import { FilterPillsComponent } from '@components/filter-pills/filter-pills.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { TableComponent } from '@components/table/table.component';
import { TagComponent } from '@components/tag/tag.component';
import { TextareaComponent } from '@components/textarea/textarea.component';
import {
  MEMBER_IMPORT_INPUT_TABS,
  MEMBER_IMPORT_INVALID_ROWS_FILENAME,
  MEMBER_IMPORT_MAX_FILE_BYTES,
  MEMBER_IMPORT_MAX_PAUSES,
  MEMBER_IMPORT_MAX_RECORDS,
  MEMBER_IMPORT_MISSING_NAMES_FILENAME,
  MEMBER_IMPORT_NAME_MAX_LENGTH,
  MEMBER_IMPORT_NAME_SOURCE_LABELS,
  MEMBER_IMPORT_PAGE_SIZE,
  MEMBER_IMPORT_PASTE_MAX_CHARS,
  MEMBER_IMPORT_PASTE_MAX_EMAILS,
  MEMBER_IMPORT_PASTE_REPORTED_INVALID_MAX,
  MEMBER_IMPORT_STATUS_DISPLAY,
  MEMBER_IMPORT_TEMPLATE_FILENAME,
  MEMBER_NAME_LOOKUP_MAX_EMAILS,
} from '@lfx-one/shared/constants';
import {
  CommitteeInvite,
  CommitteeMemberNameLookupResponse,
  FilterPillColor,
  FilterPillOption,
  MemberImportDialogData,
  MemberImportDialogPhase,
  MemberImportFieldGuide,
  MemberImportGroupRules,
  MemberImportInputMode,
  MemberImportNameColumn,
  MemberImportNameControls,
  MemberImportRecord,
  MemberImportRow,
  MemberImportRowStatus,
  MemberImportRowView,
  MemberImportRun,
  MemberImportStatusFilter,
  MemberImportTabDraft,
  StagedCommitteeMemberRequest,
  UiTabItem,
} from '@lfx-one/shared/interfaces';
import {
  applyMemberImportPastePrefill,
  applyMemberNameLookup,
  buildMemberImportInvalidRowsCsv,
  committeeRequiresOrganization,
  decodeMemberImportFile,
  downloadCsv,
  getMemberImportFieldGuide,
  getMemberImportTemplateHeaders,
  hasMemberNames,
  isMemberImportRowRetryable,
  parseMemberImportCsv,
  parsePastedMembers,
  prepareMemberImportRows,
} from '@lfx-one/shared/utils';
import { CommitteeMemberImportService } from '@services/committee-member-import.service';
import { CommitteeService } from '@services/committee.service';
import { UiSpinnerComponent } from '@shared/uikit/spinner/spinner.component';
import { UiTabsComponent } from '@shared/uikit/tabs/tabs.component';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { FileSelectEvent } from 'primeng/fileupload';
import { TablePageEvent } from 'primeng/table';
import { catchError, concatMap, from, of, pairwise, Subscription, takeWhile } from 'rxjs';

/**
 * Import members into an existing group from a CSV (GH-3849).
 *
 * The file is read and validated locally into a read-only preview; nothing is written until the
 * user confirms. CommitteeMemberImportService then runs the confirmed rows against the committee bulk
 * member route (GH-5111) and retains the run per group (#5730); this dialog only projects that run.
 * Each row keeps its own outcome; Retry resubmits rows that were not sent and failures that can still
 * succeed. Continue in background, Close, Escape and navigation only hide the view (#5731): the run
 * keeps going in this tab, and its report stays until it is dismissed from the Members tab. Escape is
 * handled here, because PrimeNG ignores `closeOnEscape` on a dialog that is not `closable`; it hides a
 * running import or a report and is ignored while choosing or previewing a file, so a keystroke never
 * discards a parsed file. Reopening (`attach`) shows the retained run, with the rules its rows were
 * validated against, instead of a new preview, and closes if that run is gone. Stop
 * import is separate. An inline spinner stays active through automatic recovery; processed counts
 * come only from results. Never resolves organizations, creates invitations, or changes permissions.
 * The two tabs, Upload CSV and Paste emails, each keep their own preview. A pasted email list (#7154) takes the
 * place of the file: names are looked up once per
 * paste for the addresses that lack one, rows still missing a name take first and last name inline, and
 * the rows then go through the same preview and write path. A group not created yet has no writer grant
 * to check, so it gets no lookup.
 * In collect-only mode, confirmation returns validated member requests to the create or edit wizard
 * instead of writing them; the wizard saves them with Done or Update Group.
 */
@Component({
  selector: 'lfx-import-members-dialog',
  imports: [
    ReactiveFormsModule,
    ButtonComponent,
    CheckboxComponent,
    FileUploadComponent,
    FilterPillsComponent,
    InputTextComponent,
    TableComponent,
    TagComponent,
    TextareaComponent,
    UiSpinnerComponent,
    UiTabsComponent,
  ],
  templateUrl: './import-members-dialog.component.html',
  styleUrl: './import-members-dialog.component.scss',
  host: { '(document:keydown.escape)': 'onEscape()' },
})
export class ImportMembersDialogComponent {
  private readonly importService = inject(CommitteeMemberImportService);
  private readonly committeeService = inject(CommitteeService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialogRef = inject(DynamicDialogRef);
  private readonly config = inject(DynamicDialogConfig);
  private readonly injector = inject(Injector);
  private readonly platformId = inject(PLATFORM_ID);
  /** The subject that opened the dialog; a different observed subject closes it without a result. */
  private readonly viewerSubject = this.importService.viewerSubject();

  private readonly resultSummary = viewChild<ElementRef<HTMLElement>>('resultSummary');

  private readonly data: MemberImportDialogData = this.config.data;
  /** Handed-over addresses whose name the manager has since edited in the list. */
  private readonly editedPasteNames = new Set<string>();
  /** Pinned at open — every write targets this group even if the page navigates elsewhere. */
  private readonly committeeUid: string = this.data.committee.uid;
  public readonly committeeName: string = this.data.committee.name;
  public readonly collectOnly = !!this.data.collectOnly;
  /** The chosen tab; a retained run overrides it (see `mode`). */
  private readonly inputTab = signal<MemberImportInputMode>(this.data.inputMode ?? 'csv');
  /** The other tab's preview, so switching tabs discards nothing. */
  private readonly drafts = new Map<MemberImportInputMode, MemberImportTabDraft>();
  public readonly maxPastedEmails = MEMBER_IMPORT_PASTE_MAX_EMAILS;
  public readonly nameMaxLength = MEMBER_IMPORT_NAME_MAX_LENGTH;
  /** A retained run keeps the rules its rows were validated against; only a new preview uses the group's current rules. */
  public readonly rules: MemberImportGroupRules = this.initRules();
  public readonly fieldGuide: MemberImportFieldGuide[] = getMemberImportFieldGuide(this.rules);
  public readonly maxRecords = MEMBER_IMPORT_MAX_RECORDS;
  public readonly maxFileMegabytes = MEMBER_IMPORT_MAX_FILE_BYTES / (1024 * 1024);
  private readonly existingMemberEmails = new Set<string>(
    (this.data.existingMembers ?? []).map((member) => (member.email ?? '').trim().toLowerCase()).filter(Boolean)
  );
  /** Pending invite UID by email — revoked after a direct add so the roster does not show member + invite. */
  private readonly pendingInviteUidByEmail: Record<string, string> = this.initPendingInvites(this.data.existingInvites ?? []);

  public readonly form = new FormGroup({
    send_notification: new FormControl<boolean>(false, { nonNullable: true }),
  });
  public readonly pasteForm = new FormGroup({
    emails: new FormControl<string>('', { nonNullable: true }),
  });
  /** True while names are being looked up; rows can't be edited or imported until it ends. */
  public readonly lookingUp = signal(false);
  /**
   * Name inputs of the pasted rows that lacked a name after the lookup, by row number; they stay once filled. The control keeps
   * the text as typed, so trimming never edits what is in the box; the row gets the trimmed value.
   */
  private readonly nameForms = signal<ReadonlyMap<number, FormGroup<MemberImportNameControls>>>(new Map());
  private lookup?: Subscription;

  public fileName = signal<string | null>(null);
  public fileErrors = signal<string[]>([]);
  /** Non-blocking notes about how the chosen file was read (encoding fallback, ignored columns). */
  public fileNotices = signal<string[]>([]);
  public reading = signal(false);
  public readonly maxPauses = MEMBER_IMPORT_MAX_PAUSES;
  public readonly tablePageSize = MEMBER_IMPORT_PAGE_SIZE;
  /** Status chosen in the table's filter pills; see activeStatusFilter for the one applied. */
  public statusFilter = signal<MemberImportStatusFilter>('all');
  /** Index of the first table row shown, so a filter change can return to page 1. */
  public tableFirst = signal(0);
  /** Local file selection and preview; replaced by the run's projection once an import starts. */
  private readonly previewPhase = signal<'select' | 'preview'>('select');
  private readonly previewRows = signal<MemberImportRow[]>([]);
  private readonly closing = signal(false);

  /** This subject's retained run for the pinned group; wizard collection never starts or shows one. */
  private readonly run: Signal<MemberImportRun | undefined> = this.initRun();
  public readonly phase: Signal<MemberImportDialogPhase> = this.initPhase();
  /** A retained run shows the labels of the tab it came from: only a CSV run has a file name. */
  public readonly mode: Signal<MemberImportInputMode> = this.initMode();
  public readonly pasteMode: Signal<boolean> = computed(() => this.mode() === 'paste');
  public readonly tabs: Signal<UiTabItem[]> = this.initTabs();
  /** Hidden where nothing can be imported: the paste tab of a group that requires a company. */
  public readonly showNotificationChoice: Signal<boolean> = computed(() => !this.pasteMode() || !this.rules.requiresOrganization);
  public readonly rows: Signal<MemberImportRow[]> = computed(() => this.run()?.rows ?? this.previewRows());
  /** The confirmed file, kept with the run so a reopened view still names it. */
  public readonly runFileName = computed(() => this.run()?.fileName ?? null);
  /** Set when auth/not-found, the pause cap, an excessive server cooldown or Stop import ends the run. */
  public readonly stopReason = computed(() => this.run()?.stopReason ?? null);
  public readonly batchTotal = computed(() => this.run()?.batchTotal ?? 0);
  public readonly batchSettled = computed(() => this.run()?.batchSettled ?? 0);
  /** Epoch ms when a paused run resumes automatically; null while not paused. */
  public readonly resumeAt = computed(() => this.run()?.resumeAt ?? null);
  /** Length of the current pause, rounded up to whole seconds, for the paused notice. */
  public readonly resumeInSeconds = computed(() => this.run()?.resumeInSeconds ?? 0);
  /** Automatic pauses taken by the current run (at most MEMBER_IMPORT_MAX_PAUSES). */
  public readonly pauseCount = computed(() => this.run()?.pauseCount ?? 0);
  /** Minimum server deadline, retained even if automatic recovery or a pause is stopped. */
  public readonly retryNotBefore = computed(() => this.run()?.retryNotBefore ?? 0);
  /** Distinguishes the manager's Stop action from fatal errors and automatic recovery limits. */
  private readonly manualStopRequested = computed(() => !!this.run()?.manualStopRequested);

  public readonly busy = computed(() => this.closing() || this.reading() || this.phase() === 'importing');
  public readonly readyCount = computed(() => this.countRows('ready'));
  public readonly invalidCount = computed(() => this.countRows('invalid'));
  public readonly skippedCount = computed(() => this.countRows('skipped'));
  public readonly addedCount = computed(() => this.countRows('added'));
  public readonly failedCount = computed(() => this.countRows('failed'));
  public readonly unknownCount = computed(() => this.countRows('unknown'));
  public readonly waitingCount = computed(() => this.countRows('waiting'));
  public readonly notSubmittedCount = computed(() => this.countRows('not_submitted'));
  public readonly retryableCount = computed(() => this.rows().filter(isMemberImportRowRetryable).length);
  public readonly paused = computed(() => this.resumeAt() !== null);
  /** The manager requested a stop outside a pause; the in-flight batch settles before the run ends. */
  public readonly stopping = computed(() => this.phase() === 'importing' && !this.paused() && this.manualStopRequested());
  public readonly conflictCount = computed(() => this.rows().filter((row) => row.conflict).length);
  public readonly cleanupWarningCount = computed(() => this.rows().filter((row) => row.cleanupWarning).length);
  public readonly canImport = computed(
    () =>
      !this.closing() && !this.lookingUp() && this.phase() === 'preview' && this.readyCount() > 0 && this.importService.viewerSubject() === this.viewerSubject
  );
  public readonly canRetry = computed(() => !this.closing() && this.phase() === 'results' && this.retryableCount() > 0);
  public readonly retryDeadlineLabel = computed(() => {
    if (!this.canRetry() || this.retryNotBefore() === 0) {
      return null;
    }
    const deadline = new Date(this.retryNotBefore());
    return Number.isNaN(deadline.getTime())
      ? 'The service requested an unsupported cooldown. Close and try again later.'
      : `Retry no earlier than ${deadline.toLocaleString()}. Retry is unavailable until this cooldown ends.`;
  });
  public readonly canChooseFile = computed(() => (this.phase() === 'select' || this.phase() === 'preview') && !this.busy());
  public readonly closeLabel = computed(() => (this.phase() === 'results' ? 'Close' : 'Cancel'));
  public readonly submitLabel: Signal<string> = this.initSubmitLabel();
  public readonly rowViews: Signal<MemberImportRowView[]> = this.initRowViews();
  /** The selected status, or `all` once no row has it (e.g. the last invalid row was removed or Ready rows were sent). */
  public readonly activeStatusFilter: Signal<MemberImportStatusFilter> = this.initActiveStatusFilter();
  public readonly statusFilterOptions: Signal<FilterPillOption[]> = this.initStatusFilterOptions();
  public readonly filteredRowViews: Signal<MemberImportRowView[]> = this.initFilteredRowViews();
  public readonly statusMessage: Signal<string> = this.initStatusMessage();

  public constructor() {
    this.initStatusFilterReset();
    this.initTablePageBounds();
    this.initRunNotification();
    this.initRunTransitions();
    this.initSubjectChange();
    this.initRunLoss();
    this.initPastePrefill();
  }

  /** Shows the other tab with its own preview. Refused while a file is being read or names are being looked up. */
  public selectTab(value: string): void {
    const next = value as MemberImportInputMode;
    if (next === this.mode() || !this.canChooseFile() || this.lookingUp()) {
      return;
    }
    this.drafts.set(this.inputTab(), {
      previewPhase: this.previewPhase(),
      previewRows: this.previewRows(),
      nameForms: this.nameForms(),
      fileName: this.fileName(),
      fileErrors: this.fileErrors(),
      fileNotices: this.fileNotices(),
      statusFilter: this.statusFilter(),
      tableFirst: this.tableFirst(),
    });
    const draft = this.drafts.get(next);
    this.inputTab.set(next);
    this.previewPhase.set(draft?.previewPhase ?? 'select');
    this.previewRows.set(draft?.previewRows ?? []);
    this.nameForms.set(draft?.nameForms ?? new Map());
    this.fileName.set(draft?.fileName ?? null);
    this.fileErrors.set(draft?.fileErrors ?? []);
    this.fileNotices.set(draft?.fileNotices ?? []);
    this.statusFilter.set(draft?.statusFilter ?? 'all');
    this.tableFirst.set(draft?.tableFirst ?? 0);
  }

  /** Table row identity, so typing a name doesn't rebuild the row and drop focus. */
  public trackRow(_index: number, view: MemberImportRowView): number {
    return view.row.rowNumber;
  }

  public downloadTemplate(): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }
    downloadCsv(MEMBER_IMPORT_TEMPLATE_FILENAME, [getMemberImportTemplateHeaders(this.rules)]);
  }

  /** Reads the pasted list into preview rows, then looks up the missing names. Replaces any earlier preview. */
  public previewPaste(): void {
    if (!this.pasteMode() || !this.canChooseFile()) {
      return;
    }
    this.resetPreview();
    const pasted = this.pasteForm.controls.emails.value;
    if (pasted.length > MEMBER_IMPORT_PASTE_MAX_CHARS) {
      this.fileErrors.set(['The pasted text is too long to read. Paste it in smaller parts.']);
      return;
    }

    const parsed = parsePastedMembers(pasted);
    const { invalid, duplicates } = parsed;
    const records = this.data.paste ? applyMemberImportPastePrefill(parsed.records, this.data.paste, this.editedPasteNames) : parsed.records;
    if (records.length === 0) {
      this.fileErrors.set(['No email addresses found. Paste one or more addresses.']);
      return;
    }
    if (records.length > MEMBER_IMPORT_PASTE_MAX_EMAILS) {
      this.fileErrors.set([`The list has more than ${MEMBER_IMPORT_PASTE_MAX_EMAILS} addresses. Paste it in smaller parts.`]);
      return;
    }
    const notices: string[] = [];
    if (invalid.length > 0) {
      const listed = invalid.slice(0, MEMBER_IMPORT_PASTE_REPORTED_INVALID_MAX).join(', ');
      const more = invalid.length - MEMBER_IMPORT_PASTE_REPORTED_INVALID_MAX;
      notices.push(
        `Left out ${invalid.length} ${invalid.length === 1 ? 'entry that is' : 'entries that are'} not an email address: ${listed}${more > 0 ? ` and ${more} more` : ''}`
      );
    }
    if (duplicates.length > 0) {
      notices.push(`Listed once: ${duplicates.length} repeated ${duplicates.length === 1 ? 'address' : 'addresses'}.`);
    }
    this.fileNotices.set(notices);
    this.setPreviewRecords(records);
    this.previewPhase.set('preview');
    this.lookUpNames(records);
  }

  /** Invalid rows with their original values and problems, to fix and import again. */
  public downloadInvalidRows(): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }
    const fileName = this.pasteMode() ? MEMBER_IMPORT_MISSING_NAMES_FILENAME : MEMBER_IMPORT_INVALID_ROWS_FILENAME;
    downloadCsv(fileName, buildMemberImportInvalidRowsCsv(this.rows(), this.rules));
  }

  public onStatusFilterChange(filter: string): void {
    this.statusFilter.set(filter as MemberImportStatusFilter);
    this.tableFirst.set(0);
  }

  public onTablePage(event: TablePageEvent): void {
    this.tableFirst.set(event.first);
  }

  public onFileSelect(event: FileSelectEvent): void {
    const file = event.files?.[0];
    if (!file || !this.canChooseFile() || !isPlatformBrowser(this.platformId)) {
      return;
    }

    this.fileName.set(file.name);
    this.previewRows.set([]);
    this.fileNotices.set([]);
    this.previewPhase.set('select');
    this.statusFilter.set('all');
    this.tableFirst.set(0);

    if (!file.name.toLowerCase().endsWith('.csv')) {
      this.fileErrors.set(['Choose a .csv file. Save spreadsheets as "CSV UTF-8 (comma delimited)".']);
      return;
    }
    if (file.size > MEMBER_IMPORT_MAX_FILE_BYTES) {
      this.fileErrors.set([`The file is larger than ${this.maxFileMegabytes} MB. Split it into smaller files.`]);
      return;
    }

    this.fileErrors.set([]);
    this.reading.set(true);
    file
      .arrayBuffer()
      .then((buffer) => {
        const { text, encoding } = decodeMemberImportFile(buffer);
        if (encoding === 'windows-1252') {
          this.fileNotices.set([
            "This file wasn't saved as UTF-8, so it was read as Windows (Western European) text. Check that names with accents look right before adding.",
          ]);
        }
        this.applyFileText(text);
      })
      .catch(() => this.fileErrors.set(['The file could not be read. Choose it again.']))
      .finally(() => this.reading.set(false));
  }

  public removeRow(rowNumber: number): void {
    if (this.closing() || this.phase() !== 'preview') {
      return;
    }
    // Removing the retained occurrence releases the next duplicate, keeping original source row numbers.
    this.setPreviewRecords(this.toRecords(this.previewRows()).filter((record) => record.rowNumber !== rowNumber));
  }

  public startImport(): void {
    if (!this.canImport()) {
      return;
    }
    if (this.collectOnly) {
      const members: StagedCommitteeMemberRequest[] = this.rows().flatMap((row) => {
        if (row.status !== 'ready' || !row.payload) {
          return [];
        }
        const pendingInviteUids = (this.data.existingInvites ?? [])
          .filter((invite) => (invite.status ?? '').toLowerCase() === 'pending' && (invite.invitee_email ?? '').trim().toLowerCase() === row.normalizedEmail)
          .map((invite) => invite.uid)
          .filter(Boolean);
        return [
          { ...row.payload, createOptions: { skipNotification: !this.form.controls.send_notification.value }, pendingInviteUids, importSource: 'csv' as const },
        ];
      });
      this.closing.set(true);
      this.form.controls.send_notification.disable();
      this.dialogRef.close(members);
      return;
    }
    const started = this.importService.start({
      committeeUid: this.committeeUid,
      committeeName: this.committeeName,
      rules: this.rules,
      fileName: this.fileName(),
      rows: this.rows(),
      skipNotification: !this.form.controls.send_notification.value,
      pendingInviteUidByEmail: this.pendingInviteUidByEmail,
      baselineMemberCount: (this.data.existingMembers ?? []).length,
    });
    if (started) {
      this.form.controls.send_notification.disable();
    }
  }

  public retryFailed(): void {
    if (!this.canRetry() || Date.now() < this.retryNotBefore()) {
      return;
    }
    if (this.importService.retry(this.committeeUid, { skipNotification: !this.form.controls.send_notification.value })) {
      this.form.controls.send_notification.disable();
    }
  }

  /**
   * Ends the run after the in-flight batch settles, or ends a pause immediately, without losing
   * unknown outcomes; genuinely unsent rows remain Not yet submitted.
   */
  public stopImport(): void {
    if (this.phase() !== 'importing' || this.stopReason()) {
      return;
    }
    this.importService.stop(this.committeeUid);
  }

  /** Cancels a preview before any write, or hides a settled report; neither dismisses the retained run. */
  public close(): void {
    if (this.busy()) {
      return;
    }
    this.detach();
  }

  /** Hides the running import; the service keeps sending its rows while this tab stays open. */
  public continueInBackground(): void {
    if (this.closing() || this.phase() !== 'importing') {
      return;
    }
    this.detach();
  }

  /** Escape hides a running import or a report; file selection and preview ignore it, so a preview is never lost to a keystroke. */
  public onEscape(): void {
    if (this.phase() === 'importing') {
      this.continueInBackground();
    } else if (this.phase() === 'results') {
      this.close();
    }
  }

  private initRules(): MemberImportGroupRules {
    const retained = this.collectOnly ? undefined : this.importService.getRun(this.committeeUid);
    return (
      retained?.rules ?? {
        requiresOrganization: committeeRequiresOrganization(this.data.committee),
        votingEnabled: !!this.data.committee.enable_voting,
      }
    );
  }

  private initMode(): Signal<MemberImportInputMode> {
    return computed(() => {
      const run = this.run();
      if (!run) return this.inputTab();
      return run.fileName === null ? 'paste' : 'csv';
    });
  }

  private initTabs(): Signal<UiTabItem[]> {
    return computed(() => {
      const locked = this.reading() || this.lookingUp();
      return MEMBER_IMPORT_INPUT_TABS.map((tab) => ({ ...tab, disabled: locked && tab.value !== this.mode() }));
    });
  }

  private initPastePrefill(): void {
    if (!this.data.paste || this.data.attach || this.run()) return;
    this.pasteForm.controls.emails.setValue(this.data.paste.text);
    this.previewPaste();
  }

  private initPendingInvites(invites: CommitteeInvite[]): Record<string, string> {
    const byEmail: Record<string, string> = {};
    for (const invite of invites) {
      const email = (invite.invitee_email ?? '').trim().toLowerCase();
      if (email && invite.uid && (invite.status ?? '').toLowerCase() === 'pending') {
        byEmail[email] = invite.uid;
      }
    }
    return byEmail;
  }

  private initRun(): Signal<MemberImportRun | undefined> {
    return computed(() => {
      if (this.collectOnly || this.importService.viewerSubject() !== this.viewerSubject) return undefined;
      return this.importService.getRun(this.committeeUid);
    });
  }

  private initPhase(): Signal<MemberImportDialogPhase> {
    return computed(() => {
      const run = this.run();
      if (!run) {
        return this.previewPhase();
      }
      return run.status === 'importing' ? 'importing' : 'results';
    });
  }

  private initRowViews(): Signal<MemberImportRowView[]> {
    return computed(() =>
      this.rows().map((row) => {
        const { cells } = row;
        const display = MEMBER_IMPORT_STATUS_DISPLAY[row.status];
        return {
          row,
          name: [cells.first_name, cells.last_name].filter(Boolean).join(' '),
          organization: cells.organization_name ?? '',
          governance: [cells.role, cells.voting_status].filter(Boolean).join(' · '),
          nameSourceLabel: row.nameSource ? MEMBER_IMPORT_NAME_SOURCE_LABELS[row.nameSource] : '',
          nameEditable: this.phase() === 'preview' && !this.lookingUp() && row.status !== 'skipped' && this.nameForms().has(row.rowNumber),
          nameForm: this.nameForms().get(row.rowNumber) ?? null,
          statusLabel: display.label,
          statusSeverity: display.severity,
          details: this.fieldGuide.flatMap(({ column }) => (cells[column] ? [{ column, value: cells[column] }] : [])),
        };
      })
    );
  }

  private initSubmitLabel(): Signal<string> {
    return computed(() => {
      const verb = this.collectOnly ? 'Import' : 'Add';
      const ready = this.readyCount();
      const skip = this.invalidCount() > 0 ? ` (skip ${this.invalidCount()} invalid)` : '';
      return `${verb} ${ready} ${ready === 1 ? 'member' : 'members'}${skip}`;
    });
  }

  private initActiveStatusFilter(): Signal<MemberImportStatusFilter> {
    return computed(() => {
      const filter = this.statusFilter();
      return filter === 'all' || this.rows().some((row) => this.matchesFilter(row, filter)) ? filter : 'all';
    });
  }

  /** `All` plus one pill per status present, in lifecycle order, each labelled with its row count. */
  private initStatusFilterOptions(): Signal<FilterPillOption[]> {
    return computed(() => {
      const statuses = Object.keys(MEMBER_IMPORT_STATUS_DISPLAY) as MemberImportRowStatus[];
      const options = statuses.flatMap((status): FilterPillOption[] => {
        // While Invalid is selected its pill counts what the table shows, so it stays after the last name is typed.
        const count =
          status === 'invalid' && this.statusFilter() === status ? this.rows().filter((row) => this.matchesFilter(row, status)).length : this.countRows(status);
        if (count === 0) {
          return [];
        }
        const { label, severity } = MEMBER_IMPORT_STATUS_DISPLAY[status];
        return [{ id: status, label: `${label} (${count})`, color: this.statusFilterColor(severity) }];
      });
      return [{ id: 'all', label: `All (${this.rows().length})` }, ...options];
    });
  }

  private initFilteredRowViews(): Signal<MemberImportRowView[]> {
    return computed(() => {
      const filter = this.activeStatusFilter();
      return filter === 'all' ? this.rowViews() : this.rowViews().filter((view) => this.matchesFilter(view.row, filter));
    });
  }

  /** Keep All selected after a disappearing status triggers the fallback. */
  private initStatusFilterReset(): void {
    toObservable(this.activeStatusFilter)
      .pipe(takeUntilDestroyed())
      .subscribe((filter) => {
        if (filter === 'all' && this.statusFilter() !== 'all') this.statusFilter.set('all');
      });
  }

  /** Synchronize the lock from snapshots, even if a fast attempt never emits an importing phase. */
  private initRunNotification(): void {
    const run = this.run();
    if (run) {
      this.form.controls.send_notification.setValue(!run.skipNotification);
    }
    if (run?.status === 'importing') {
      this.form.controls.send_notification.disable();
    }
    toObservable(this.run)
      .pipe(takeUntilDestroyed())
      .subscribe((current) => {
        if (this.closing() || current?.status === 'importing') {
          this.form.controls.send_notification.disable();
        } else {
          this.form.controls.send_notification.enable();
        }
      });
  }

  /** Move focus only on a phase transition, independently of notification-control synchronization. */
  private initRunTransitions(): void {
    toObservable(this.phase)
      .pipe(pairwise(), takeUntilDestroyed())
      .subscribe(([previous, current]) => {
        if (current === 'results' && previous !== 'results') {
          this.focusResultSummary();
        }
      });
  }

  /**
   * Like the vote summary dialog, closes without a result when the observed subject changes: the service has
   * already discarded the previous subject's run, and its file preview must not be shown or resubmitted.
   */
  private initSubjectChange(): void {
    toObservable(this.importService.viewerSubject)
      .pipe(takeUntilDestroyed())
      .subscribe((subject) => {
        if (subject === this.viewerSubject) return;
        this.fileName.set(null);
        this.detach();
      });
  }

  /**
   * A reattached view without a retained run, or a view whose run was revoked or dismissed elsewhere, closes
   * rather than falling back to a preview whose rows could be sent a second time.
   */
  private initRunLoss(): void {
    if (this.collectOnly) return;
    let observed = !!this.data.attach;
    toObservable(this.run)
      .pipe(takeUntilDestroyed())
      .subscribe((run) => {
        if (run) {
          observed = true;
        } else if (observed && !this.closing()) {
          this.detach();
        }
      });
  }

  /** Preserve valid pages, but keep live status-filter results within the current page bounds. */
  private initTablePageBounds(): void {
    toObservable(this.filteredRowViews)
      .pipe(takeUntilDestroyed())
      .subscribe((rows) => {
        const lastPageFirst = Math.max(0, Math.ceil(rows.length / this.tablePageSize) - 1) * this.tablePageSize;
        if (this.tableFirst() > lastPageFirst) this.tableFirst.set(lastPageFirst);
      });
  }

  private initStatusMessage(): Signal<string> {
    return computed(() => {
      switch (this.phase()) {
        case 'preview': {
          const notices = this.fileNotices().length > 0 ? ` ${this.fileNotices().join(' ')}` : '';
          const looking = this.lookingUp() ? ' Looking up names…' : '';
          return `${this.readyCount()} ready, ${this.invalidCount()} invalid, ${this.skippedCount()} skipped.${looking}${notices}`;
        }
        case 'importing':
          if (this.stopping()) {
            return `Stopping after the current batch: ${this.batchSettled()} of ${this.batchTotal()} processed.`;
          }
          return `Importing members: ${this.batchSettled()} of ${this.batchTotal()} processed.`;
        case 'results': {
          const notSubmitted = this.notSubmittedCount() > 0 ? `, ${this.notSubmittedCount()} not yet submitted` : '';
          const unknown = this.unknownCount() > 0 ? `, ${this.unknownCount()} outcome unknown` : '';
          return `${this.addedCount()} added, ${this.skippedCount()} skipped, ${this.failedCount()} failed${unknown}${notSubmitted}.`;
        }
        default:
          if (this.fileErrors().length === 0) return '';
          return `The ${this.pasteMode() ? 'list could not be previewed' : 'file could not be imported'}. See the errors below.`;
      }
    });
  }

  /** A row keeps its place under Invalid while its name is being typed, so the input doesn't vanish mid-word. */
  private matchesFilter(row: MemberImportRow, filter: MemberImportStatusFilter): boolean {
    return row.status === filter || (filter === 'invalid' && row.status === 'ready' && this.nameForms().has(row.rowNumber));
  }

  private toRecords(rows: MemberImportRow[]): MemberImportRecord[] {
    return rows.map(({ rowNumber, cells, nameSource }) => ({ rowNumber, cells, ...(nameSource && { nameSource }) }));
  }

  private setPreviewRecords(records: MemberImportRecord[]): void {
    this.previewRows.set(prepareMemberImportRows(records, this.rules, this.existingMemberEmails));
  }

  private resetPreview(): void {
    this.lookup?.unsubscribe();
    this.lookingUp.set(false);
    this.nameForms.set(new Map());
    this.previewRows.set([]);
    this.previewPhase.set('select');
    this.fileErrors.set([]);
    this.fileNotices.set([]);
    this.statusFilter.set('all');
    this.tableFirst.set(0);
  }

  /** One pass over the addresses still missing a name, in sequential chunks. A failure only means more names to type. */
  private lookUpNames(records: MemberImportRecord[]): void {
    const emails = records
      .filter(({ cells }) => !hasMemberNames(cells) && !this.existingMemberEmails.has(cells.email ?? ''))
      .map(({ cells, pastedEmail }) => pastedEmail ?? cells.email ?? '');
    if (emails.length === 0 || !this.committeeUid) {
      this.finishLookup();
      return;
    }
    const chunks: string[][] = [];
    for (let start = 0; start < emails.length; start += MEMBER_NAME_LOOKUP_MAX_EMAILS) {
      chunks.push(emails.slice(start, start + MEMBER_NAME_LOOKUP_MAX_EMAILS));
    }

    let unanswered = emails.length;
    this.lookingUp.set(true);
    this.lookup = from(chunks)
      .pipe(
        concatMap((chunk) =>
          this.committeeService.lookupMemberNames(this.committeeUid, chunk).pipe(
            concatMap((response) => of({ chunk, response })),
            // Status only: the addresses must not reach the console, which is shipped to CloudWatch.
            catchError((error: unknown) => {
              console.error('Member name lookup failed', { status: error instanceof HttpErrorResponse ? error.status : 0 });
              return of<{ chunk: string[]; response: CommitteeMemberNameLookupResponse | null }>({ chunk, response: null });
            })
          )
        ),
        // Later chunks would fail the same way, so the first failure ends the pass.
        takeWhile(({ response }) => response !== null),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: ({ chunk, response }) => {
          unanswered -= chunk.length;
          this.setPreviewRecords(applyMemberNameLookup(this.toRecords(this.previewRows()), response?.results ?? []));
        },
        complete: () => {
          if (unanswered > 0) {
            this.fileNotices.update((notices) => [...notices, `Couldn't look up names for ${unanswered} addresses. Type them below.`]);
          }
          this.finishLookup();
        },
      });
  }

  private finishLookup(): void {
    this.nameForms.set(new Map(this.previewRows().flatMap((row) => (row.status === 'invalid' ? [[row.rowNumber, this.createNameForm(row)] as const] : []))));
    this.lookingUp.set(false);
  }

  private createNameForm({ rowNumber, cells }: MemberImportRow): FormGroup<MemberImportNameControls> {
    const form = new FormGroup({
      first_name: new FormControl(cells.first_name ?? '', { nonNullable: true }),
      last_name: new FormControl(cells.last_name ?? '', { nonNullable: true }),
    });
    for (const column of ['first_name', 'last_name'] as const) {
      form.controls[column].valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((value) => this.setRowName(rowNumber, column, value));
    }
    return form;
  }

  private setRowName(rowNumber: number, column: MemberImportNameColumn, value: string): void {
    if (this.closing() || this.phase() !== 'preview') {
      return;
    }
    this.setPreviewRecords(
      this.toRecords(this.previewRows()).map((record) =>
        record.rowNumber === rowNumber ? { ...record, cells: { ...record.cells, [column]: value.trim() }, nameSource: 'typed' } : record
      )
    );
  }

  /** Problem statuses read red and added rows green; the rest keep the default pill style. */
  private statusFilterColor(severity: MemberImportRowView['statusSeverity']): FilterPillColor | undefined {
    if (severity === 'danger') {
      return 'red';
    }
    if (severity === 'success') {
      return 'green';
    }
    return undefined;
  }

  private applyFileText(text: string): void {
    const parsed = parseMemberImportCsv(text, this.rules);
    if (parsed.errors.length > 0) {
      this.fileErrors.set(parsed.errors);
      return;
    }
    if (parsed.ignoredColumns.length > 0) {
      this.fileNotices.update((notices) => [...notices, `Ignored columns: ${parsed.ignoredColumns.join(', ')}. The import doesn't use them.`]);
    }
    this.previewRows.set(prepareMemberImportRows(parsed.records, this.rules, this.existingMemberEmails));
    this.previewPhase.set('preview');
  }

  /** Closes only this view and clears its local preview; the retained run and its report are untouched. */
  private detach(): void {
    if (this.closing()) {
      return;
    }
    this.closing.set(true);
    this.lookup?.unsubscribe();
    this.form.controls.send_notification.disable();
    this.previewRows.set([]);
    this.previewPhase.set('select');
    this.dialogRef.close();
  }

  private countRows(status: MemberImportRow['status']): number {
    return this.rows().filter((row) => row.status === status).length;
  }

  /** Moves focus to the outcome summary — the Import button that had focus is gone once results show. */
  private focusResultSummary(): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }
    afterNextRender(() => this.resultSummary()?.nativeElement.focus(), { injector: this.injector });
  }
}
