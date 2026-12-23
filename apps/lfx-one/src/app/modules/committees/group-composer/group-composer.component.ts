// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { A11yModule } from '@angular/cdk/a11y';
import { Overlay } from '@angular/cdk/overlay';
import { NgClass } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { afterNextRender, afterRenderEffect, Component, computed, DestroyRef, ElementRef, inject, type Signal, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import {
  GROUP_CHAT_CHANNEL_MAX_LENGTH,
  GROUP_COMPOSER_STEPS,
  GROUP_NAME_MAX_LENGTH,
  GROUP_TYPE_OPTIONS,
  MEMBER_IMPORT_BULK_CHUNK_SIZE_MAX,
  PHONE_MEDIA_QUERY,
} from '@lfx-one/shared/constants';
import { CommitteeMemberRole, CommitteeMemberVisibility, MailingListSyncMode } from '@lfx-one/shared/enums';
import type {
  Committee,
  CommitteeCreateRequest,
  GroupComposerRailRow,
  GroupComposerStep,
  GroupComposerStepId,
  GroupsIOMailingList,
  GroupTypeOption,
  JoinMode,
  ParentCommitteeOption,
  StagedCommitteeMemberRequest,
  UiButtonSize,
} from '@lfx-one/shared/interfaces';
import {
  buildMailingListUpdatePayload,
  buildParentCommitteeOptions,
  buildStagedMemberBatches,
  buildSelfMemberRequest,
  canGroupGrantSocialListening,
  getGroupCommands,
  getGroupCreatedToast,
  getMissingStagedMemberDetails,
} from '@lfx-one/shared/utils';
import { groupLinkUrl } from '@lfx-one/shared/validators';
import { CommitteeService } from '@services/committee.service';
import { MailingListService } from '@services/mailing-list.service';
import { UserService } from '@services/user.service';
import { UiAvatarComponent } from '@shared/uikit/avatar/avatar.component';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiModalService } from '@shared/uikit/modal/modal.service';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { getHttpErrorDetail } from '@shared/utils/http-error.utils';
import { injectIsMobileViewport } from '@shared/utils/mobile-viewport.util';
import { PrimeNG } from 'primeng/config';
import { ZIndexUtils } from 'primeng/utils';
import { Router } from '@angular/router';
import { catchError, concatMap, filter, finalize, from, map, Observable, of, reduce, switchMap, take } from 'rxjs';

import { GroupComposerDiscardDialogComponent } from './group-composer-discard-dialog.component';
import { GroupComposerPreviewComponent } from './group-composer-preview.component';
import { GroupComposerService } from './group-composer.service';
import { GroupBasicInfoStepComponent } from './steps/group-basic-info-step.component';
import { GroupMembersStepComponent } from './steps/group-members-step.component';
import { GroupSettingsStepComponent } from './steps/group-settings-step.component';
import { GroupTypeStepComponent } from './steps/group-type-step.component';

/** Create Group composer behind `groups-redesign`: step rail, step form, footer and live preview over the page. */
@Component({
  selector: 'lfx-group-composer',
  imports: [
    A11yModule,
    NgClass,
    UiAvatarComponent,
    UiButtonComponent,
    GroupComposerPreviewComponent,
    GroupTypeStepComponent,
    GroupBasicInfoStepComponent,
    GroupSettingsStepComponent,
    GroupMembersStepComponent,
  ],
  templateUrl: './group-composer.component.html',
})
export class GroupComposerComponent {
  private readonly committeeService = inject(CommitteeService);
  private readonly mailingListService = inject(MailingListService);
  private readonly primeng = inject(PrimeNG);
  private readonly overlay = inject(Overlay);
  private readonly destroyRef = inject(DestroyRef);
  private readonly modal = inject(UiModalService);
  private readonly toast = inject(UiToastService);
  private readonly router = inject(Router);
  private readonly userService = inject(UserService);

  protected readonly composer = inject(GroupComposerService);

  protected readonly root = viewChild.required<ElementRef<HTMLElement>>('root');
  protected readonly scroll = viewChild<ElementRef<HTMLElement>>('scroll');

  protected readonly steps = GROUP_COMPOSER_STEPS;
  protected readonly form = new FormGroup({
    category: new FormControl<string | null>(null, Validators.required),
    name: new FormControl('', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(GROUP_NAME_MAX_LENGTH)]),
    // Empty means top-level.
    parent_uid: new FormControl(''),
    description: new FormControl(''),
    website: new FormControl('', groupLinkUrl()),
    join_mode: new FormControl<JoinMode>('invite_only'),
    member_visibility: new FormControl<CommitteeMemberVisibility>(CommitteeMemberVisibility.HIDDEN),
    chat_channel: new FormControl('', [groupLinkUrl(), Validators.maxLength(GROUP_CHAT_CHANNEL_MAX_LENGTH)]),
    repository: new FormControl('', groupLinkUrl()),
    // Staged here; linked to the group once it is created.
    mailing_list_uid: new FormControl<string | null>(null),
    business_email_required: new FormControl(false),
    enable_voting: new FormControl(false),
    is_audit_enabled: new FormControl(false),
    public: new FormControl(false),
    sso_group_enabled: new FormControl(false),
    show_meeting_attendees: new FormControl(false),
    members_can_view_social_listening: new FormControl(false),
  });

  protected readonly activeIndex = signal(0);
  protected readonly visited = signal<ReadonlySet<GroupComposerStepId>>(new Set([GROUP_COMPOSER_STEPS[0].id]));
  protected readonly discardOpen = signal(false);
  // The service doesn't add the creator, so they start on the list.
  protected readonly members = signal<StagedCommitteeMemberRequest[]>(this.initialMembers());
  protected readonly submitting = signal(false);
  protected readonly parentLoadFailed = signal(false);
  private readonly parentAttempt = signal(0);
  protected readonly mailingListsLoadFailed = signal(false);
  protected readonly mailingListsLoading = signal(false);
  private readonly mailingListsAttempt = signal(0);
  /** Set when the list link was refused because the list changed after it was picked (HTTP 412). */
  private linkRefused = false;

  // Form state isn't a signal; its event stream makes everything read from it below reactive.
  private readonly formEvent = toSignal(this.form.events);
  protected readonly value = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });
  protected readonly activeStep: Signal<GroupComposerStep> = computed(() => this.steps[this.activeIndex()]);
  protected readonly isLastStep: Signal<boolean> = computed(() => this.activeIndex() === this.steps.length - 1);
  protected readonly canProceed: Signal<boolean> = computed(() => this.isStepValid(this.activeStep().id));
  protected readonly canSubmit: Signal<boolean> = computed(() => !this.submitting() && this.steps.every((step) => this.isStepValid(step.id)));
  protected readonly rows: Signal<GroupComposerRailRow[]> = this.initRows();
  protected readonly parentOptions: Signal<ParentCommitteeOption[]> = this.initParentOptions();
  protected readonly selectedType: Signal<GroupTypeOption | null> = this.initSelectedType();
  protected readonly parentName: Signal<string> = this.initParentName();
  protected readonly mailingLists: Signal<GroupsIOMailingList[]> = this.initMailingLists();
  protected readonly phone: Signal<boolean> = injectIsMobileViewport(PHONE_MEDIA_QUERY);
  // Phones get smaller footer buttons so Cancel, Back and the primary action fit on one row.
  protected readonly footerButtonSize: Signal<UiButtonSize> = computed(() => (this.phone() ? 'default' : 'large'));

  public constructor() {
    // On PrimeNG's modal layer so select overlays stack above it; uikit dialogs open above both.
    afterNextRender(() => {
      const root = this.root().nativeElement;
      const scrollBlock = this.overlay.scrollStrategies.block();

      ZIndexUtils.set('modal', root, this.primeng.zIndex.modal);
      scrollBlock.enable();
      this.destroyRef.onDestroy(() => {
        ZIndexUtils.clear(root);
        scrollBlock.disable();
      });
    });

    // Social Listening is Board only, so another type turns it off.
    this.form.controls.category.valueChanges.pipe(takeUntilDestroyed()).subscribe((category) => {
      if (!canGroupGrantSocialListening(category)) {
        this.form.controls.members_can_view_social_listening.setValue(false);
      }
    });

    // Each step starts at its top.
    afterRenderEffect(() => {
      this.activeIndex();
      const scroll = this.scroll()?.nativeElement;
      if (scroll) {
        scroll.scrollTop = 0;
      }
    });
  }

  protected goTo(index: number): void {
    this.activeIndex.set(index);
    this.visited.update((visited) => new Set(visited).add(this.steps[index].id));
  }

  protected onNext(): void {
    if (this.canProceed() && !this.isLastStep()) {
      this.goTo(this.activeIndex() + 1);
    }
  }

  protected onBack(): void {
    if (this.activeIndex() > 0) {
      this.goTo(this.activeIndex() - 1);
    }
  }

  protected onSelectRow(row: GroupComposerRailRow, index: number): void {
    if (!row.active && row.reachable) {
      this.goTo(index);
    }
  }

  protected onMembersChange(members: StagedCommitteeMemberRequest[]): void {
    this.members.set(members);
    this.form.markAsDirty();
  }

  /** Creates the group, links the staged list, adds the staged members, then opens the group. */
  protected onCreate(): void {
    const project = this.composer.project();
    if (!this.canSubmit() || !project) {
      return;
    }

    const value = this.form.getRawValue();
    const requirements = { enable_voting: !!value.enable_voting, business_email_required: !!value.business_email_required };
    const incomplete = this.members()
      .map((member) => ({ member, missing: getMissingStagedMemberDetails(member, requirements) }))
      .find(({ missing }) => missing.length > 0);
    if (incomplete) {
      this.toast.show({
        variant: 'error',
        message: 'Member details required',
        description: `Complete ${incomplete.member.email}: ${incomplete.missing.join(', ')}.`,
      });
      return;
    }

    const name = (value.name ?? '').trim();
    // Upstream matches the scheme case-sensitively, so it goes up lowercase.
    const link = (url: string | null): string | null => url?.trim().replace(/^https?:/i, (scheme) => scheme.toLowerCase()) || null;
    const payload: CommitteeCreateRequest = {
      name,
      // Derived like the old wizard, which falls back to the name when no alias is set.
      display_name: name,
      category: value.category ?? '',
      description: value.description?.trim() || undefined,
      parent_uid: value.parent_uid || null,
      website: link(value.website),
      repository: link(value.repository),
      chat_channel: link(value.chat_channel),
      project_uid: project.uid,
      join_mode: value.join_mode ?? undefined,
      member_visibility: value.member_visibility ?? undefined,
      business_email_required: !!value.business_email_required,
      enable_voting: !!value.enable_voting,
      is_audit_enabled: !!value.is_audit_enabled,
      public: !!value.public,
      calendar: { public: !!value.public },
      sso_group_enabled: !!value.sso_group_enabled,
      show_meeting_attendees: !!value.show_meeting_attendees,
      members_can_view_social_listening: canGroupGrantSocialListening(value.category) && !!value.members_can_view_social_listening,
    };
    const members = this.members();

    this.linkRefused = false;
    this.submitting.set(true);
    this.committeeService
      .createCommittee(payload)
      .pipe(
        switchMap((committee) =>
          this.linkMailingList(committee.uid, value.mailing_list_uid).pipe(
            switchMap((linked) => this.addMembers(committee.uid, members).pipe(map((failed) => ({ committee, linked, failed }))))
          )
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: ({ committee, linked, failed }) => this.onCreated(committee, name, members.length, linked, failed),
        error: (error: HttpErrorResponse) => {
          this.submitting.set(false);
          this.toast.show({ variant: 'error', message: 'Couldn’t create group', description: getHttpErrorDetail(error, 'Please try again.') });
        },
      });
  }

  protected onRetryParents(): void {
    this.parentAttempt.update((attempt) => attempt + 1);
  }

  protected onRetryMailingLists(): void {
    this.mailingListsAttempt.update((attempt) => attempt + 1);
  }

  /** Cancel, X and Escape close through here, asking first when anything has been entered. */
  protected onClose(): void {
    if (this.discardOpen() || this.submitting()) {
      return;
    }

    if (!this.form.dirty) {
      this.composer.close();
      return;
    }

    this.discardOpen.set(true);
    const ref = this.modal.open<boolean>(GroupComposerDiscardDialogComponent, {
      role: 'alertdialog',
      describedBy: true,
      autoFocus: '[data-autofocus] button',
    });
    this.destroyRef.onDestroy(() => ref.close());
    ref.closed.pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe((discard) => {
      this.discardOpen.set(false);
      if (discard) {
        this.composer.close();
      }
    });
  }

  protected onEscape(event: KeyboardEvent): void {
    // Left to an input method's composition, or to the open overlay of the focused select.
    const target = event.target instanceof Element ? event.target : null;
    if (
      event.defaultPrevented ||
      event.isComposing ||
      event.keyCode === 229 ||
      target?.closest('[aria-expanded="true"]:is([role="combobox"], [aria-haspopup])')
    ) {
      return;
    }

    // Stopped here so the discard dialog this may open doesn't read the same key as its own Escape.
    event.preventDefault();
    event.stopPropagation();
    this.onClose();
  }

  /** Add members has no required fields yet. */
  private isStepValid(id: GroupComposerStepId): boolean {
    this.formEvent();
    const { category, name, website } = this.form.controls;

    switch (id) {
      case 'type':
        return category.valid;
      case 'basic':
        return name.valid && website.valid;
      case 'settings':
        return this.form.controls.chat_channel.valid && this.form.controls.repository.valid;
      default:
        return true;
    }
  }

  private initialMembers(): StagedCommitteeMemberRequest[] {
    const self = buildSelfMemberRequest(this.userService.user());
    return self ? [{ ...self, role: { name: CommitteeMemberRole.CHAIR }, createOptions: { skipNotification: true }, isSelfAddition: true }] : [];
  }

  private onCreated(committee: Committee, name: string, total: number, linked: boolean, failed: number): void {
    this.toast.show(getGroupCreatedToast(name, total, linked, failed, this.linkRefused));
    void this.router.navigate(getGroupCommands(committee) ?? ['/groups', committee.uid]).finally(() => this.composer.close());
  }

  /** Links the staged list to the new group; emits whether that worked. */
  private linkMailingList(committeeUid: string, listUid: string | null): Observable<boolean> {
    if (!listUid) {
      return of(true);
    }
    return this.mailingListService.getMailingListForEdit(listUid).pipe(
      switchMap(({ mailingList: list, etag }) =>
        this.mailingListService.updateMailingList(
          listUid,
          // Auto-sync keeps the step's promise; a new group has no other auto-sync list to clash with.
          buildMailingListUpdatePayload(list, {
            committee_uid: committeeUid,
            sync_mode: MailingListSyncMode.AUTO_COMMITTEE_TO_MAILING_LIST,
            committee_filters: [],
            committee_role_filters: [],
          }),
          etag
        )
      ),
      map(() => true),
      catchError((error: unknown) => {
        console.error('Failed to link the mailing list to the new group', error);
        this.linkRefused = (error as { status?: number })?.status === 412;
        return of(false);
      })
    );
  }

  /** Adds the staged members in bulk, one request per notification choice and chunk; emits how many failed. */
  private addMembers(committeeUid: string, members: StagedCommitteeMemberRequest[]): Observable<number> {
    return from(buildStagedMemberBatches(members, MEMBER_IMPORT_BULK_CHUNK_SIZE_MAX)).pipe(
      concatMap(({ skipNotification, rows }) =>
        this.committeeService.bulkCreateCommitteeMembers(committeeUid, rows, { skipNotification }).pipe(
          map((result) => result.failed),
          catchError((error: unknown) => {
            console.error('Failed to add members to the new group', error);
            return of(rows.length);
          })
        )
      ),
      reduce((failed, count) => failed + count, 0)
    );
  }

  private initRows(): Signal<GroupComposerRailRow[]> {
    return computed(() => {
      const active = this.activeIndex();
      const visited = this.visited();
      const firstInvalid = this.steps.findIndex((step) => !this.isStepValid(step.id));
      // A step unlocks once every step before it is valid.
      const limit = firstInvalid === -1 ? this.steps.length - 1 : firstInvalid;

      return this.steps.map((step, index) => {
        const isActive = index === active;
        const reachable = isActive || index <= limit;
        const valid = this.isStepValid(step.id);
        const seen = visited.has(step.id);

        return {
          step,
          active: isActive,
          reachable,
          complete: !isActive && reachable && seen && valid,
          needsAttention: !isActive && seen && !valid,
        };
      });
    });
  }

  private initParentOptions(): Signal<ParentCommitteeOption[]> {
    const request = computed(() => ({ project: this.composer.project(), attempt: this.parentAttempt() }));
    const committees = toSignal(
      toObservable(request).pipe(
        filter(({ project }) => !!project),
        switchMap(({ project }) => {
          this.parentLoadFailed.set(false);
          return this.committeeService.getCommitteesByProjectOrThrow(project!.uid).pipe(
            map((list) => buildParentCommitteeOptions(list, null, 'group').filter((option) => option.value !== null)),
            catchError((error: unknown) => {
              console.error('Failed to load parent groups for the group composer', error);
              this.parentLoadFailed.set(true);
              return of([] as ParentCommitteeOption[]);
            })
          );
        })
      ),
      { initialValue: [] as ParentCommitteeOption[] }
    );

    return computed(() => [{ label: 'No parent group', value: null }, ...committees()]);
  }

  /** Project lists the user can link; linking updates the list, so it needs write access. */
  private initMailingLists(): Signal<GroupsIOMailingList[]> {
    const request = computed(() => ({ project: this.composer.project(), attempt: this.mailingListsAttempt() }));
    return toSignal(
      toObservable(request).pipe(
        filter(({ project }) => !!project),
        switchMap(({ project }) => {
          this.mailingListsLoadFailed.set(false);
          this.mailingListsLoading.set(true);
          return this.mailingListService.getMailingListsByProject(project!.uid).pipe(
            map((lists) => lists.filter((list) => list.writer === true)),
            catchError((error: unknown) => {
              console.error('Failed to load project mailing lists', error);
              this.mailingListsLoadFailed.set(true);
              return of([] as GroupsIOMailingList[]);
            }),
            finalize(() => this.mailingListsLoading.set(false))
          );
        })
      ),
      { initialValue: [] as GroupsIOMailingList[] }
    );
  }

  private initSelectedType(): Signal<GroupTypeOption | null> {
    return computed(() => {
      this.formEvent();
      return GROUP_TYPE_OPTIONS.find((option) => option.value === this.form.controls.category.value) ?? null;
    });
  }

  private initParentName(): Signal<string> {
    return computed(() => {
      this.formEvent();
      const uid = this.form.controls.parent_uid.value;
      return (uid && this.parentOptions().find((option) => option.value === uid)?.label) || '';
    });
  }
}
