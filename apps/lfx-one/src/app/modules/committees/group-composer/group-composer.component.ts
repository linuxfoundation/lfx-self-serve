// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { A11yModule } from '@angular/cdk/a11y';
import { Overlay } from '@angular/cdk/overlay';
import { NgClass } from '@angular/common';
import { afterNextRender, afterRenderEffect, Component, computed, DestroyRef, ElementRef, inject, type Signal, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormControl, FormGroup, ValidationErrors, Validators } from '@angular/forms';
import { GROUP_COMPOSER_STEPS, GROUP_TYPE_OPTIONS, GROUP_WEBSITE_PATTERN, PHONE_MEDIA_QUERY } from '@lfx-one/shared/constants';
import { CommitteeMemberVisibility } from '@lfx-one/shared/enums';
import type {
  GroupComposerRailRow,
  GroupComposerStep,
  GroupComposerStepId,
  GroupsIOMailingList,
  GroupTypeOption,
  JoinMode,
  ParentCommitteeOption,
  UiButtonSize,
} from '@lfx-one/shared/interfaces';
import { buildParentCommitteeOptions, canGroupGrantSocialListening, isValidUrl } from '@lfx-one/shared/utils';
import { CommitteeService } from '@services/committee.service';
import { MailingListService } from '@services/mailing-list.service';
import { UiAvatarComponent } from '@shared/uikit/avatar/avatar.component';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiModalService } from '@shared/uikit/modal/modal.service';
import { injectIsMobileViewport } from '@shared/utils/mobile-viewport.util';
import { PrimeNG } from 'primeng/config';
import { ZIndexUtils } from 'primeng/utils';
import { catchError, filter, map, of, switchMap, take } from 'rxjs';

import { GroupComposerDiscardDialogComponent } from './group-composer-discard-dialog.component';
import { GroupComposerPreviewComponent } from './group-composer-preview.component';
import { GroupComposerService } from './group-composer.service';
import { GroupBasicInfoStepComponent } from './steps/group-basic-info-step.component';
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

  protected readonly composer = inject(GroupComposerService);

  protected readonly root = viewChild.required<ElementRef<HTMLElement>>('root');
  protected readonly scroll = viewChild<ElementRef<HTMLElement>>('scroll');

  protected readonly steps = GROUP_COMPOSER_STEPS;
  protected readonly form = new FormGroup({
    category: new FormControl<string | null>(null, Validators.required),
    name: new FormControl('', [Validators.required, Validators.pattern(/\S/)]),
    // Empty means top-level.
    parent_uid: new FormControl(''),
    description: new FormControl(''),
    website: new FormControl('', (control: AbstractControl) => this.validateTrimmedUrl(control)),
    join_mode: new FormControl<JoinMode>('invite_only'),
    member_visibility: new FormControl<CommitteeMemberVisibility>(CommitteeMemberVisibility.HIDDEN),
    chat_channel: new FormControl('', (control: AbstractControl) => this.validateTrimmedUrl(control)),
    repository: new FormControl('', (control: AbstractControl) => this.validateTrimmedUrl(control)),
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
  protected readonly parentLoadFailed = signal(false);
  private readonly parentAttempt = signal(0);
  protected readonly mailingListsLoadFailed = signal(false);
  private readonly mailingListsAttempt = signal(0);

  // Form state isn't a signal; its event stream makes everything read from it below reactive.
  private readonly formEvent = toSignal(this.form.events);
  protected readonly value = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });
  protected readonly activeStep: Signal<GroupComposerStep> = computed(() => this.steps[this.activeIndex()]);
  protected readonly isLastStep: Signal<boolean> = computed(() => this.activeIndex() === this.steps.length - 1);
  protected readonly canProceed: Signal<boolean> = computed(() => this.isStepValid(this.activeStep().id));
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

  protected onRetryParents(): void {
    this.parentAttempt.update((attempt) => attempt + 1);
  }

  protected onRetryMailingLists(): void {
    this.mailingListsAttempt.update((attempt) => attempt + 1);
  }

  /** Cancel, X and Escape close through here, asking first when anything has been entered. */
  protected onClose(): void {
    if (this.discardOpen()) {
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
          return this.mailingListService.getMailingListsByProject(project!.uid).pipe(
            map((lists) => lists.filter((list) => list.writer === true)),
            catchError((error: unknown) => {
              console.error('Failed to load project mailing lists', error);
              this.mailingListsLoadFailed.set(true);
              return of([] as GroupsIOMailingList[]);
            })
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

  // Checked without surrounding spaces, which the steps trim on blur.
  private validateTrimmedUrl(control: AbstractControl): ValidationErrors | null {
    const value = ((control.value as string | null) ?? '').trim();
    // The parse rejects what the pattern lets through, such as a malformed port or a non-http(s) scheme.
    return !value || (GROUP_WEBSITE_PATTERN.test(value) && isValidUrl(value)) ? null : { pattern: true };
  }
}
