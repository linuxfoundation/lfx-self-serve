// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DialogRef } from '@angular/cdk/dialog';
import { CdkMenuTrigger } from '@angular/cdk/menu';
import { isPlatformBrowser, NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  linkedSignal,
  PLATFORM_ID,
  Signal,
  signal,
  TemplateRef,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationStart, Router } from '@angular/router';
import { ToastMessageComponent } from '@components/toast-message/toast-message.component';
import {
  BEHAVIORAL_CLASS_CONFIG,
  BEHAVIORAL_CLASS_TONE,
  GROUP_DETAIL_INFO_DRAWER_WIDTH,
  GROUP_DETAIL_TABS,
  IMPERSONATION_BANNER_HEIGHT_PX,
  VOTE_METHOD_OPTIONS,
} from '@lfx-one/shared/constants';
import { PollType } from '@lfx-one/shared/enums';
import { Committee, CommitteeMember, CommitteeTab, EditChairsDialogResult, GroupDetailTypeBadge, Survey, UiTabItem } from '@lfx-one/shared/interfaces';
import {
  buildCommitteeCreateQueryParams,
  canManageCommitteeMembers,
  committeeRouteIdMatches,
  getGroupBehavioralClass,
  isDayHeadingStuck,
  voteMethodCreateLabel,
} from '@lfx-one/shared/utils';
import { MeetingComposerService } from '@app/modules/meetings/meeting-composer/meeting-composer.service';
import { DocumentFormComponent } from '@components/document-form/document-form.component';
import { InvitationSubtextPipe } from '@pipes/invitation-subtext.pipe';
import { JoinModeLabelPipe } from '@pipes/join-mode-label.pipe';
import { CommitteeService } from '@services/committee.service';
import { LensService } from '@services/lens.service';
import { SurveyService } from '@services/survey.service';
import { UiBadgeComponent } from '@shared/uikit/badge/badge.component';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiDrawerComponent } from '@shared/uikit/drawer/drawer.component';
import { UiDrawerService } from '@shared/uikit/drawer/drawer.service';
import { UiEmptyStateComponent } from '@shared/uikit/empty-state/empty-state.component';
import { UiInputComponent } from '@shared/uikit/input/input.component';
import { UiMenuGroupComponent } from '@shared/uikit/menu/menu-group.component';
import { UiMenuItemComponent } from '@shared/uikit/menu/menu-item.component';
import { UiMenuSeparatorComponent } from '@shared/uikit/menu/menu-separator.component';
import { UiMenuComponent } from '@shared/uikit/menu/menu.component';
import { UiModalComponent } from '@shared/uikit/modal/modal.component';
import { UiModalService } from '@shared/uikit/modal/modal.service';
import { UiSpinnerComponent } from '@shared/uikit/spinner/spinner.component';
import { UiTabsComponent } from '@shared/uikit/tabs/tabs.component';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { UiTooltipDirective } from '@shared/uikit/tooltip/tooltip.directive';
import { getHttpErrorDetail } from '@shared/utils/http-error.utils';
import { RouteLoadingComponent } from '@components/loading/route-loading.component';
import { UserService } from '@services/user.service';
import { DialogService, DynamicDialogRef } from 'primeng/dynamicdialog';
import { ToastModule } from 'primeng/toast';
import { distinctUntilChanged, EMPTY, filter, finalize, map, merge, Observable, skip, Subscription, switchMap, take } from 'rxjs';

import { CommitteeViewComponent } from '../committee-view/committee-view.component';
import { AddMemberDialogComponent } from '../components/add-member-dialog/add-member-dialog.component';
import { CommitteeOverviewComponent } from '../components/committee-overview/committee-overview.component';
import { CommitteeSettingsTabComponent } from '../components/committee-settings-tab/committee-settings-tab.component';
import { GroupSettingsDrawerComponent } from '../groups-redesign/components/group-settings-drawer/group-settings-drawer.component';
import { GroupMeetingSpotlightComponent } from './group-meeting-spotlight/group-meeting-spotlight.component';
import { GroupDocumentsComponent } from './group-documents/group-documents.component';
import { GroupMeetingsComponent } from './group-meetings/group-meetings.component';
import { GroupMembersComponent } from './group-members/group-members.component';
import { GroupSurveysComponent } from './group-surveys/group-surveys.component';
import { GroupVotesComponent } from './group-votes/group-votes.component';
import { GroupRecentActivityComponent } from './group-recent-activity/group-recent-activity.component';
import { GroupDetailInfoComponent } from '../components/group-detail-info/group-detail-info.component';
import { openEditChairsDialog, saveCommitteeChairs } from '../utils/committee-chairs.util';
import { openIcalSubscribeDialog } from '../utils/ical-subscribe.util';
import { waitForMemberCount } from '../utils/committee-member-poll.util';

/**
 * The redesigned group page behind `GROUPS_REDESIGN_FLAG`: header, badges, tabs and "…" menu over the legacy page's data,
 * access and join flows, which it inherits. The v1 tab components render as the tab content until each tab is redesigned.
 */
@Component({
  selector: 'lfx-group-detail',
  imports: [
    CdkMenuTrigger,
    NgTemplateOutlet,
    RouteLoadingComponent,
    ToastMessageComponent,
    ToastModule,
    InvitationSubtextPipe,
    JoinModeLabelPipe,
    UiBadgeComponent,
    UiButtonComponent,
    UiDrawerComponent,
    UiEmptyStateComponent,
    UiInputComponent,
    UiMenuComponent,
    UiMenuGroupComponent,
    UiMenuItemComponent,
    UiMenuSeparatorComponent,
    UiModalComponent,
    UiSpinnerComponent,
    UiTabsComponent,
    UiTooltipDirective,
    GroupDocumentsComponent,
    GroupMeetingsComponent,
    GroupMembersComponent,
    GroupVotesComponent,
    CommitteeOverviewComponent,
    CommitteeSettingsTabComponent,
    GroupSurveysComponent,
    GroupMeetingSpotlightComponent,
    GroupRecentActivityComponent,
    GroupDetailInfoComponent,
    GroupSettingsDrawerComponent,
  ],
  providers: [DialogService],
  templateUrl: './group-detail.component.html',
  styleUrl: './group-detail.component.scss',
  host: {
    class: 'block -mx-5 -my-6 bg-white md:-mx-8',
    '(window:resize)': 'measure(); closeInfoWhenWide()',
    '(window:scroll)': 'updateScroll()',
  },
})
export class GroupDetailComponent extends CommitteeViewComponent {
  private readonly groupService = inject(CommitteeService);
  private readonly navigator = inject(Router);
  private readonly pageDestroyRef = inject(DestroyRef);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly modal = inject(UiModalService);
  private readonly uiToast = inject(UiToastService);
  private readonly surveyApi = inject(SurveyService);
  private readonly viewer = inject(UserService);
  private readonly addDialogs = inject(DialogService);
  private readonly meetingComposer = inject(MeetingComposerService);
  private readonly lens = inject(LensService);
  private readonly pageRoute = inject(ActivatedRoute);
  private readonly membersTab = viewChild(GroupMembersComponent);
  private readonly documentsTab = viewChild(GroupDocumentsComponent);
  private readonly meetingsTab = viewChild(GroupMeetingsComponent);
  private readonly header = viewChild<ElementRef<HTMLElement>>('header');
  private readonly drawer = inject(UiDrawerService);
  private readonly leaveDialog = viewChild.required<TemplateRef<unknown>>('leaveDialog');
  private readonly deleteDialog = viewChild.required<TemplateRef<unknown>>('deleteDialog');
  private readonly infoDrawer = viewChild.required<TemplateRef<unknown>>('infoDrawer');
  private readonly infoButton = viewChild<string, ElementRef<HTMLElement>>('infoButton', { read: ElementRef });
  private readonly description = viewChild<ElementRef<HTMLElement>>('description');
  private readonly settingsDrawer = viewChild(GroupSettingsDrawerComponent);
  private dialogRef: DialogRef | null = null;
  /** The Add/Create dialog, closed with the page or on a group switch. */
  private addDialogRef: DynamicDialogRef | null = null;
  private infoRef: DialogRef | null = null;
  /** A dialog waiting for the info drawer to close; dropped if the page or group goes away first. */
  private pendingDialog: Subscription | null = null;
  /** Add channel waiting for the info drawer to close; dropped on a group switch. */
  private pendingChannels: Subscription | null = null;
  /** Bumped whenever the dialog goes away, so a delete still in flight from before stops touching the page. */
  private deleteRun = 0;

  protected readonly idPrefix = 'group-detail';
  /** Where the sticky header stops: below the mobile menu bar and impersonation banner. */
  protected readonly stickyTop = signal(0);
  /** Measured sticky header height; the Meetings tab's day headings stick right below it. */
  protected readonly headerHeight = signal(0);
  protected readonly dayHeadingTop: Signal<number> = computed(() => this.stickyTop() + this.headerHeight());
  /** True once the page has scrolled past the top; shows the fade under the header. */
  protected readonly scrolled = signal(false);
  /** True while a Meetings tab day heading is stuck under the header; the fade then sits under the heading. */
  protected readonly dayHeadingStuck = signal(false);
  /** The sticky header cancels the column's top padding only when the invitation banner isn't above it. */
  protected readonly headerFirst: Signal<boolean> = computed(() => !this.pendingInvitation());
  protected readonly deleting = signal(false);
  protected readonly infoOpen = signal(false);
  /** The header shows two lines of the description; past that, a toggle reveals the rest. */
  protected readonly descriptionClamped = signal(false);
  /** Collapses again when the group or its description changes. */
  protected readonly descriptionExpanded = linkedSignal({
    source: () => `${this.committee()?.uid}|${this.committee()?.description}`,
    computation: () => false,
  });
  /** The name typed in the delete confirmation. */
  protected readonly deleteName = signal('');
  protected readonly deleteMatches: Signal<boolean> = computed(() => this.deleteName().trim() === this.committee()?.name);
  protected readonly canLeave: Signal<boolean> = computed(() => this.myRole() !== null && !this.myRoleLoading());
  protected readonly hasMenu: Signal<boolean> = computed(() => this.canLeave() || this.canEdit());
  /** Add/Create shows its progress while it re-checks access or loads folders. */
  protected readonly preparingAdd = signal(false);
  protected readonly deletingSurvey = signal(false);
  /** Drafts deleted here; the eventually consistent survey index may still return them for a while. */
  private readonly deletedSurveyUids = signal<ReadonlySet<string>>(new Set());
  protected readonly shownSurveys: Signal<Survey[]> = computed(() => {
    const deleted = this.deletedSurveyUids();
    return deleted.size ? this.surveys().filter((survey) => !deleted.has(survey.uid)) : this.surveys();
  });
  /** The Add menu's Create Vote submenu: the same methods, in the same order, as the Votes tab's Create Vote menu. */
  protected readonly voteMethods = VOTE_METHOD_OPTIONS.map((option) => ({ ...option, label: voteMethodCreateLabel(option) }));
  /** The route's group id; the loaded group lags it on a switch, so Add/Create checks against it. */
  private readonly routeId: Signal<string | null> = toSignal(this.pageRoute.paramMap.pipe(map((params) => params.get('id'))), {
    initialValue: this.pageRoute.snapshot?.paramMap.get('id') ?? null,
  });
  protected readonly canAddMember: Signal<boolean> = computed(() => canManageCommitteeMembers(this.committee()));
  protected readonly addMemberBlockedReason: Signal<string> = computed(() =>
    this.membersError() ? "Members couldn't load. Try again from the Members tab." : 'Members are still loading'
  );
  protected readonly typeBadge: Signal<GroupDetailTypeBadge | null> = this.initTypeBadge();
  /** The role tooltip's bullets, one per line. */
  protected readonly roleTooltipText: Signal<string> = computed(() => (this.membershipTooltip()?.bullets ?? []).map((b) => `• ${b}`).join('\n'));
  protected readonly settingsGroup: Signal<Committee[]> = computed(() => {
    const group = this.committee();
    return group ? [group] : [];
  });
  /** About has no tab here: its charter and calendar buttons sit atop the right column. */
  public override visibleTabs = computed(() =>
    this.tabConfig
      .filter((tab) => tab.key in GROUP_DETAIL_TABS && tab.visible())
      .map((tab) => ({ ...tab, label: typeof tab.label === 'function' ? tab.label() : tab.label }))
  );
  protected readonly tabItems: Signal<UiTabItem[]> = this.initTabItems();
  /** Visitors see meetings only on a public calendar, as on the Meetings tab; a silent refresh keeps the cards. */
  protected readonly showMeetingSpotlight: Signal<boolean> = computed(
    () => !this.loading() && (!this.isVisitorForPrivacy() || !!this.committee()?.calendar?.public)
  );

  public constructor() {
    super();
    afterNextRender(() => this.measure());
    // The header renders once the group loads and changes height with it, so observe whichever element is there.
    toObservable(this.header)
      .pipe(
        switchMap((header) =>
          header && this.isBrowser
            ? new Observable<void>((subscriber) => {
                const observer = new ResizeObserver(() => subscriber.next());
                observer.observe(header.nativeElement);
                return () => observer.disconnect();
              })
            : EMPTY
        ),
        takeUntilDestroyed(this.pageDestroyRef)
      )
      .subscribe(() => this.measure());
    // The Meetings list comes and goes with the tab without a scroll, so re-check the stuck day heading then.
    afterRenderEffect(() => {
      this.meetingsTab()?.list();
      untracked(() => this.updateScroll());
    });
    afterRenderEffect(() => this.measureDescription());
    // The page is reused across groups, so a dialog opened for one group closes when another loads.
    toObservable(computed(() => this.committee()?.uid))
      .pipe(distinctUntilChanged(), skip(1), takeUntilDestroyed(this.pageDestroyRef))
      .subscribe(() => {
        this.closeDialog();
        this.closeInfo();
      });
    // A header dialog closes as soon as the route leaves its group, before the next group loads.
    this.pageRoute.paramMap
      .pipe(
        map((params) => params.get('id')),
        distinctUntilChanged(),
        takeUntilDestroyed(this.pageDestroyRef)
      )
      .subscribe((id) => {
        if (committeeRouteIdMatches(id, this.committee())) return;
        this.addDialogRef?.close();
        this.addDialogRef = null;
        this.pendingDialog?.unsubscribe();
        this.pendingDialog = null;
        this.pendingChannels?.unsubscribe();
        this.pendingChannels = null;
        this.closeInfo();
      });
    // Leaving for another page mid-delete: the delete still completes, but it no longer navigates.
    this.navigator.events
      .pipe(
        filter((event) => event instanceof NavigationStart && this.deleting() && this.urlPath(event.url) !== this.urlPath(this.navigator.url)),
        takeUntilDestroyed(this.pageDestroyRef)
      )
      .subscribe(() => this.closeDialog());
    // The dialogs live in a body overlay, so close them with the page.
    this.pageDestroyRef.onDestroy(() => {
      this.closeDialog();
      this.closeInfo();
    });
  }

  protected onTabChange(value: string): void {
    this.activeTab.set(value as CommitteeTab);
  }

  protected openGroupSettings(): void {
    this.settingsDrawer()?.open();
  }

  /** At 1080px and below the right column is hidden; the info button shows it in a drawer. */
  protected openInfo(): void {
    if (this.infoRef) return;
    const ref = this.drawer.open(this.infoDrawer(), { width: GROUP_DETAIL_INFO_DRAWER_WIDTH, bare: true });
    this.infoRef = ref;
    this.infoOpen.set(true);
    ref.closed.subscribe(() => {
      if (this.infoRef === ref) this.infoRef = null;
      this.infoOpen.set(false);
    });
  }

  protected closeInfo(): void {
    this.infoRef?.close();
  }

  /** Committee-only writers can't open the edit wizard, so they get the Settings tab instead. */
  protected addChannel(): void {
    if (!this.editLink()) {
      this.closeInfo();
      this.activeTab.set('settings');
      return;
    }
    // Opened once the info drawer has gone, so its scroll-lock release can't unlock the page under Settings.
    if (!this.infoRef) {
      this.settingsDrawer()?.open('channels');
      return;
    }
    this.pendingChannels = this.infoRef.closed.pipe(take(1), takeUntilDestroyed(this.pageDestroyRef)).subscribe(() => {
      this.pendingChannels = null;
      this.settingsDrawer()?.open('channels');
    });
    this.closeInfo();
  }

  protected editChairs(): void {
    const groupId = this.committee()?.uid;
    if (!groupId) return;
    const members = this.members();
    this.afterInfoClosed(() => {
      const ref = openEditChairsDialog(this.addDialogs, members);
      this.addDialogRef = ref;
      ref?.onClose.pipe(take(1)).subscribe((result: EditChairsDialogResult | undefined) => {
        if (this.addDialogRef === ref) this.addDialogRef = null;
        if (result) this.saveChairs(groupId, members, result);
      });
    });
  }

  protected editCharter(): void {
    this.afterInfoClosed(() => this.trackDialog(this.openEditCharter()));
  }

  protected subscribeToCalendar(): void {
    const group = this.committee();
    if (group?.uid) this.afterInfoClosed(() => this.trackDialog(openIcalSubscribeDialog(this.addDialogs, group)));
  }

  /** Width changes don't reach the drawer, so it closes once the column shows again. */
  protected closeInfoWhenWide(): void {
    if (this.infoRef && this.infoButton()?.nativeElement.offsetParent === null) this.closeInfo();
  }

  protected confirmLeave(): void {
    this.dialogRef = this.modal.open(this.leaveDialog(), { role: 'alertdialog', describedBy: true, autoFocus: '[data-autofocus] button' });
  }

  /** The legacy leave flow keeps its toasts and post-leave refresh; the menu trigger shows its progress. */
  protected leave(): void {
    this.dialogRef?.close();
    this.handleLeaveRequest();
  }

  protected confirmDelete(): void {
    this.deleteName.set('');
    this.dialogRef = this.modal.open(
      this.deleteDialog(),
      { role: 'alertdialog', describedBy: true, autoFocus: '[data-autofocus] input' },
      { closePredicate: () => !this.deleting() }
    );
  }

  protected delete(): void {
    const committee = this.committee();
    if (!committee || this.deleting() || !this.deleteMatches()) return;
    const run = this.deleteRun;
    this.deleting.set(true);
    // A confirmed delete always completes; only the run whose dialog is still open updates the page.
    this.groupService.deleteCommittee(committee.uid).subscribe({
      next: () => {
        this.uiToast.show({ variant: 'dark', message: 'Group deleted', description: `"${committee.name}" and its data were permanently deleted.` });
        if (run !== this.deleteRun) return;
        this.closeDialog();
        this.goBack();
      },
      error: () => {
        this.uiToast.show({ variant: 'error', message: 'Unable to Delete', description: 'Failed to delete group. Please try again.' });
        if (run === this.deleteRun) this.deleting.set(false);
      },
    });
  }

  /** The open Members tab adds with its own flow, which waits for the roster to catch up. */
  protected addMember(): void {
    const committee = this.shownGroup();
    if (!committee) return;
    const tab = this.membersTab();
    if (tab) {
      tab.openAddMemberDialog();
      return;
    }
    if (!this.membersReady()) return;
    const countBefore = this.members().length;
    this.addDialogRef = this.addDialogs.open(AddMemberDialogComponent, {
      header: 'Add Member',
      width: '540px',
      modal: true,
      closable: true,
      data: { committee, existingMembers: this.members(), existingInvites: this.invites(), mode: 'direct-add' },
    });
    this.addDialogRef?.onClose.pipe(take(1), takeUntilDestroyed(this.pageDestroyRef)).subscribe((added: number | undefined) => {
      if (typeof added !== 'number' || added <= 0) return;
      this.refreshMembers();
      waitForMemberCount(this.groupService, committee.uid, countBefore + added)
        .pipe(takeUntilDestroyed(this.pageDestroyRef))
        .subscribe(() => {
          if (this.committee()?.uid === committee.uid) this.refreshMembers();
        });
    });
  }

  protected createMeeting(): void {
    this.withFreshWriter('meetings', (committee, fresh) =>
      this.meetingComposer.open({ mode: 'create', committeeUid: committee.uid, projectUid: fresh.project_uid })
    );
  }

  protected createVote(pollType: PollType): void {
    this.withFreshWriter(
      'votes',
      (committee) => void this.navigator.navigate(['/votes', 'create'], { queryParams: { ...buildCommitteeCreateQueryParams(committee), poll_type: pollType } })
    );
  }

  /** Runs here, not in the tab, so switching tabs doesn't cancel the delete or the list reload. */
  protected deleteSurvey(survey: Survey): void {
    if (this.deletingSurvey()) return;
    this.deletingSurvey.set(true);
    this.surveyApi
      .deleteSurvey(survey.uid)
      .pipe(
        finalize(() => this.deletingSurvey.set(false)),
        takeUntilDestroyed(this.pageDestroyRef)
      )
      .subscribe({
        next: () => {
          this.uiToast.show({ variant: 'dark', message: 'Survey deleted' });
          this.deletedSurveyUids.update((uids) => new Set(uids).add(survey.uid));
          this.onSurveysRefreshed();
        },
        error: () => this.uiToast.show({ variant: 'error', message: 'Unable to Delete', description: 'Failed to delete the survey. Please try again.' }),
      });
  }

  protected createSurvey(): void {
    this.withFreshWriter(
      'surveys',
      (committee) => void this.navigator.navigate(['/surveys', 'create'], { queryParams: buildCommitteeCreateQueryParams(committee) })
    );
  }

  /** The open Documents tab adds into the folder it shows; otherwise the dialog loads the folders first. */
  protected addDocument(mode: 'file' | 'link'): void {
    const committee = this.shownGroup();
    if (!committee) return;
    const tab = this.documentsTab();
    if (tab) {
      if (mode === 'file') tab.openUploadFileDialog();
      else tab.openAddLinkDialog();
      return;
    }
    if (this.preparingAdd()) return;
    this.preparingAdd.set(true);
    this.groupService
      .getCommitteeDocuments(committee.uid)
      .pipe(
        finalize(() => this.preparingAdd.set(false)),
        takeUntilDestroyed(this.pageDestroyRef)
      )
      .subscribe((documents) => {
        if (!committeeRouteIdMatches(this.routeId(), committee)) return;
        const folders = documents.filter((doc) => doc.type === 'folder').map((folder) => ({ label: folder.name, value: folder.uid }));
        // An upload can partly succeed, so only Cancel or Done close it, as on the Documents tab.
        this.addDialogRef = this.addDialogs.open(DocumentFormComponent, {
          header: mode === 'file' ? 'Upload Files' : 'Add Link',
          width: '560px',
          modal: true,
          closable: mode === 'link',
          closeOnEscape: mode === 'link',
          data: { mode, entityType: 'committee', entityId: committee.uid, folders, defaultParentUid: null },
        });
        this.addDialogRef?.onClose.pipe(take(1), takeUntilDestroyed(this.pageDestroyRef)).subscribe((saved: boolean | undefined) => {
          if (!saved) return;
          // The Documents tab may have opened meanwhile; refresh its list too.
          const openTab = this.documentsTab();
          if (openTab) openTab.onDocumentsChanged();
          else this.onDocumentsChanged();
        });
      });
  }

  protected measure(): void {
    // The layout's mobile menu bar is `sticky top-0` (below the banner while impersonating) and hidden on desktop.
    const menuBar = document.querySelector<HTMLElement>('[data-testid="mobile-menu-button"]')?.parentElement;
    this.stickyTop.set((this.viewer.impersonating() ? IMPERSONATION_BANNER_HEIGHT_PX : 0) + (menuBar?.offsetHeight ?? 0));
    this.headerHeight.set(this.header()?.nativeElement.offsetHeight ?? 0);
    this.updateScroll();
    this.measureDescription();
  }

  protected updateScroll(): void {
    this.scrolled.set(window.scrollY > 2);
    const list = this.meetingsTab()?.list()?.nativeElement.getBoundingClientRect();
    this.dayHeadingStuck.set(!!list && isDayHeadingStuck(list.top, list.bottom, this.dayHeadingTop()));
  }

  /** The drawer closes first, since a PrimeNG dialog would open beneath its overlay. */
  private afterInfoClosed(open: () => void): void {
    if (!this.infoRef) {
      open();
      return;
    }
    this.pendingDialog = this.infoRef.closed.pipe(take(1)).subscribe(() => {
      this.pendingDialog = null;
      open();
    });
    this.closeInfo();
  }

  /** Reads the description so the render effect re-measures when it changes; an expanded one keeps its toggle. */
  /** Keeps the ref so a group switch or leaving the page closes the dialog; X and Escape only destroy it. */
  private trackDialog(ref: DynamicDialogRef | null): void {
    this.addDialogRef = ref;
    if (!ref) return;
    merge(ref.onClose, ref.onDestroy)
      .pipe(take(1), takeUntilDestroyed(this.pageDestroyRef))
      .subscribe(() => {
        if (this.addDialogRef === ref) this.addDialogRef = null;
      });
  }

  private measureDescription(): void {
    const el = this.description()?.nativeElement;
    if (this.descriptionExpanded()) return;
    this.descriptionClamped.set(!!this.committee()?.description && !!el && el.scrollHeight > el.clientHeight);
  }

  private initTypeBadge(): Signal<GroupDetailTypeBadge | null> {
    return computed(() => {
      const category = this.committee()?.category?.trim();
      if (!category) return null;
      const behavioralClass = getGroupBehavioralClass(category);
      return { label: category, icon: BEHAVIORAL_CLASS_CONFIG[behavioralClass].icon, tone: BEHAVIORAL_CLASS_TONE[behavioralClass] };
    });
  }

  private initTabItems(): Signal<UiTabItem[]> {
    const order = Object.keys(GROUP_DETAIL_TABS) as CommitteeTab[];
    return computed(() =>
      this.visibleTabs()
        .map((tab) => {
          let count = tab.key === 'surveys' && !this.surveysLoading() ? this.shownSurveys().length : (tab.badge?.() ?? null);
          // The Meetings list shows dated rows from another feed, so v1's series count would not match it.
          if (tab.key === 'meetings') count = null;
          return { value: tab.key, label: tab.label, icon: tab.icon, ...GROUP_DETAIL_TABS[tab.key], ...(count ? { count } : {}) };
        })
        .sort((a, b) => order.indexOf(a.value) - order.indexOf(b.value))
    );
  }

  /** Re-checks write access before a create flow, as the v1 tabs do; a demoted manager goes to the overview notice. */
  private withFreshWriter(notice: 'meetings' | 'votes' | 'surveys', open: (committee: Committee, fresh: Committee) => void): void {
    const committee = this.shownGroup();
    if (!committee || this.preparingAdd()) return;
    const overviewPath = this.lens.activeLens() === 'foundation' ? '/foundation/overview' : '/project/overview';
    const queryParams: Record<string, string> = { _notice: notice };
    if (committee.project_slug) queryParams['project'] = committee.project_slug;
    const deny = () => void this.navigator.navigate([overviewPath], { queryParams });
    this.preparingAdd.set(true);
    // An uncached probe that fails instead of reporting no access when the check can't complete.
    this.groupService
      .getCommitteeDetail(committee.uid, { strictWriter: true })
      .pipe(
        finalize(() => this.preparingAdd.set(false)),
        takeUntilDestroyed(this.pageDestroyRef)
      )
      .subscribe({
        next: (fresh) => {
          if (!committeeRouteIdMatches(this.routeId(), committee)) return;
          if (fresh?.writer === true) open(committee, fresh);
          else deny();
        },
        error: () => {
          if (committeeRouteIdMatches(this.routeId(), committee)) deny();
        },
      });
  }

  /** The loaded group, while the route still names it. */
  private shownGroup(): Committee | null {
    const committee = this.committee();
    return committee && committeeRouteIdMatches(this.routeId(), committee) ? committee : null;
  }

  /** Not tied to the page: a cancelled save could leave the old chairs removed and none assigned. */
  private saveChairs(groupId: string, members: CommitteeMember[], result: EditChairsDialogResult): void {
    saveCommitteeChairs(this.groupService, groupId, members, result)?.subscribe({
      next: () => {
        this.uiToast.show({ variant: 'dark', message: 'Chairs updated' });
        if (this.committee()?.uid === groupId) this.refreshMembers();
      },
      error: (err: HttpErrorResponse) => {
        this.uiToast.show({ variant: 'error', message: 'Unable to Save', description: getHttpErrorDetail(err, 'Failed to update chairs. Please try again.') });
      },
    });
  }

  /** Clears the busy state first, since a running delete otherwise vetoes the close. */
  private closeDialog(): void {
    this.pendingDialog?.unsubscribe();
    this.pendingDialog = null;
    this.deleteRun++;
    this.deleting.set(false);
    this.dialogRef?.close();
    this.dialogRef = null;
    this.addDialogRef?.close();
    this.addDialogRef = null;
  }

  /** A URL without its query and fragment. */
  private urlPath(url: string): string {
    return url.split(/[?#]/)[0];
  }
}
