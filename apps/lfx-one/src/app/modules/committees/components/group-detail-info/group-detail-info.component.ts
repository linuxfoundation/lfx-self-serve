// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { _IdGenerator } from '@angular/cdk/a11y';
import { DatePipe, formatDate, NgTemplateOutlet } from '@angular/common';
import { afterNextRender, afterRenderEffect, Component, computed, DestroyRef, ElementRef, inject, input, output, signal, Signal } from '@angular/core';
import {
  BEHAVIORAL_CLASS_CONFIG,
  COMMITTEE_ENGAGEMENT_DEFAULT_WINDOW,
  COMMITTEE_ENGAGEMENT_WINDOW_OPTIONS,
  GROUP_ENGAGEMENT_ROWS,
  GROUP_JOIN_MODE_CHOICES,
  GROUP_LEADERSHIP_ROLES,
} from '@lfx-one/shared/constants';
import {
  Committee,
  CommitteeEngagementResponse,
  CommitteeEngagementWindow,
  CommitteeMember,
  GroupDetailChannel,
  GroupDetailEngagementRow,
  GroupsIOMailingList,
  Meeting,
} from '@lfx-one/shared/interfaces';
import {
  buildCommitteeCadenceSummary,
  canViewCommitteeRoster,
  getChatPlatformIcon,
  getChatPlatformLabel,
  getCommitteeEngagementActiveMembersLabel,
  getCommitteeEngagementAttendanceRateLabel,
  getGroupBehavioralClass,
  getMailingListEmail,
  getRepoPlatformIcon,
  getRepoPlatformLabel,
  toCommitteeEngagementWindow,
} from '@lfx-one/shared/utils';
import { CompanyNamePipe } from '@pipes/company-name.pipe';
import { JoinModeLabelPipe } from '@pipes/join-mode-label.pipe';
import { SafeUrlPipe } from '@pipes/safe-url.pipe';
import { UiAvatarComponent } from '@shared/uikit/avatar/avatar.component';
import { UiBadgeComponent } from '@shared/uikit/badge/badge.component';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiSkeletonComponent } from '@shared/uikit/skeleton/skeleton.component';
import { UiSwitchOptionComponent } from '@shared/uikit/switch/switch-option.component';
import { UiSwitchComponent } from '@shared/uikit/switch/switch.component';
import { UiTooltipDirective } from '@shared/uikit/tooltip/tooltip.directive';

/** The group page's right column: Channels, Leadership, Engagement and Group details. Also the content of the info drawer at narrow widths. */
@Component({
  selector: 'lfx-group-detail-info',
  imports: [
    DatePipe,
    NgTemplateOutlet,
    CompanyNamePipe,
    JoinModeLabelPipe,
    UiAvatarComponent,
    UiBadgeComponent,
    UiButtonComponent,
    UiSkeletonComponent,
    UiSwitchComponent,
    UiSwitchOptionComponent,
    UiTooltipDirective,
  ],
  templateUrl: './group-detail-info.component.html',
  styleUrl: './group-detail-info.component.scss',
  host: { class: 'flex flex-col gap-[26px]' },
})
export class GroupDetailInfoComponent {
  private readonly host: HTMLElement = inject(ElementRef).nativeElement;
  private readonly destroyRef = inject(DestroyRef);

  /** The column and the drawer can both be in the DOM, so heading ids are per instance. */
  protected readonly idPrefix = inject(_IdGenerator).getId('gd-info-');

  public readonly group = input.required<Committee>();
  public readonly members = input<CommitteeMember[]>([]);
  public readonly membersLoading = input(false);
  public readonly membersError = input(false);
  public readonly mailingLists = input<GroupsIOMailingList[]>([]);
  /** Visitors see public mailing lists only. */
  public readonly isVisitor = input(false);
  public readonly canEdit = input(false);
  public readonly parentGroup = input<Committee | null>(null);
  public readonly subGroups = input<Committee[]>([]);
  public readonly subGroupsLoading = input(false);
  public readonly meetings = input<Meeting[]>([]);
  public readonly meetingsLoading = input(false);
  /** Managers and auditors with the engagement flag on; the page decides. */
  public readonly showEngagement = input(false);
  public readonly engagement = input<CommitteeEngagementResponse | null>(null);
  public readonly engagementLoading = input(false);
  public readonly engagementWindow = input<CommitteeEngagementWindow>(COMMITTEE_ENGAGEMENT_DEFAULT_WINDOW);

  /** The page runs Edit Chairs, so a save outlives this column or drawer. */
  public readonly editChairsRequested = output<void>();
  public readonly editCharterRequested = output<void>();
  public readonly subscribeRequested = output<void>();
  public readonly addChannelRequested = output<void>();
  public readonly projectNavigationRequested = output<void>();
  public readonly parentGroupNavigationRequested = output<void>();
  public readonly subGroupNavigationRequested = output<Committee>();
  public readonly engagementWindowChange = output<CommitteeEngagementWindow>();

  protected readonly windowOptions = COMMITTEE_ENGAGEMENT_WINDOW_OPTIONS;

  /** Keys of the labels that are cut off; only those get a tooltip. */
  protected readonly truncated = signal<ReadonlySet<string>>(new Set());
  protected readonly channels: Signal<GroupDetailChannel[]> = this.initChannels();
  protected readonly canViewRoster: Signal<boolean> = computed(() => canViewCommitteeRoster(this.group()));
  protected readonly leaders: Signal<CommitteeMember[]> = this.initLeaders();
  protected readonly typeIcon: Signal<string> = computed(() => BEHAVIORAL_CLASS_CONFIG[getGroupBehavioralClass(this.group().category ?? '')].icon);
  protected readonly joinModeIcon: Signal<string> = computed(
    () => GROUP_JOIN_MODE_CHOICES.find((choice) => choice.value === this.group().join_mode)?.icon ?? 'fa-light fa-door-open'
  );
  protected readonly cadence: Signal<string> = computed(() => buildCommitteeCadenceSummary(this.meetings()));
  protected readonly engagementAvailable: Signal<boolean> = computed(() => this.engagement()?.data_available === true);
  protected readonly engagementRows: Signal<GroupDetailEngagementRow[]> = this.initEngagementRows();
  /** A removed charter keeps its record with an empty url. */
  protected readonly charterUrl: Signal<string> = computed(() => this.group().charter?.url ?? '');
  protected readonly charterUpdated: Signal<string> = this.initCharterUpdated();
  protected readonly parentProjectName: Signal<string> = computed(() => this.group().project_name || this.group().foundation_name || '');

  public constructor() {
    // Measured before any hover, so the first pointer over a cut-off label already gets its tooltip.
    afterRenderEffect(() => {
      this.channels();
      this.leaders();
      this.membersLoading();
      this.membersError();
      this.measureTruncation();
    });
    afterNextRender(() => {
      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(() => this.measureTruncation());
      observer.observe(this.host);
      this.destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  protected onWindowChange(value: string | null): void {
    const window = value ? toCommitteeEngagementWindow(value) : null;
    if (window) this.engagementWindowChange.emit(window);
  }

  private initEngagementRows(): Signal<GroupDetailEngagementRow[]> {
    return computed(() => {
      const engagement = this.engagement();
      if (!engagement) return [];
      const atRisk = engagement.summary.at_risk_count;
      const values = {
        attendance: getCommitteeEngagementAttendanceRateLabel(engagement),
        active: getCommitteeEngagementActiveMembersLabel(engagement.summary),
        'at-risk': String(atRisk),
      };
      return GROUP_ENGAGEMENT_ROWS.map((row) => ({ ...row, value: values[row.key], warn: row.key === 'at-risk' && atRisk > 0 }));
    });
  }

  private initCharterUpdated(): Signal<string> {
    return computed(() => {
      const charter = this.group().charter;
      if (!charter?.url || !charter.updated_at) return '';
      const who = charter.updated_by?.name || charter.updated_by?.username || 'someone';
      return `Last updated by ${who} on ${formatDate(charter.updated_at, 'MMM d, y', 'en-US', 'UTC')}`;
    });
  }

  private initChannels(): Signal<GroupDetailChannel[]> {
    return computed(() => {
      const group = this.group();
      const safeUrl = new SafeUrlPipe();
      const lists = this.isVisitor() ? this.mailingLists().filter((list) => list.public) : this.mailingLists();
      const channels: GroupDetailChannel[] = lists.map((list) => {
        const email = getMailingListEmail(list);
        const subscribers = `${list.subscriber_count.toLocaleString('en-US')} subscribers`;
        return {
          key: `list-${list.uid}`,
          title: list.group_name,
          handle: email ? `${email} · ${subscribers}` : subscribers,
          href: email ? `mailto:${email}` : null,
          icon: 'fa-light fa-envelope',
          isPublic: list.public,
        };
      });
      // Chat stores a URL only, so the platform name is the title and the URL the handle.
      if (group.chat_channel) {
        const href = safeUrl.transform(group.chat_channel);
        channels.push({
          key: 'chat',
          title: getChatPlatformLabel(group.chat_channel),
          handle: group.chat_channel,
          href,
          icon: getChatPlatformIcon(group.chat_channel),
          tileClass: getChatPlatformLabel(group.chat_channel) === 'Discord' ? 'bg-discord text-white' : undefined,
        });
      }
      if (group.website) {
        const href = safeUrl.transform(group.website);
        channels.push({ key: 'website', title: getRepoPlatformLabel(group.website), handle: group.website, href, icon: getRepoPlatformIcon(group.website) });
      }
      return channels;
    });
  }

  private initLeaders(): Signal<CommitteeMember[]> {
    const rank = (member: CommitteeMember): number => (member.role ? GROUP_LEADERSHIP_ROLES.indexOf(member.role.name) : -1);
    return computed(() =>
      this.members()
        .filter((member) => rank(member) >= 0)
        .sort((a, b) => rank(a) - rank(b))
    );
  }

  private measureTruncation(): void {
    const keys = new Set<string>();
    for (const el of Array.from(this.host.querySelectorAll<HTMLElement>('[data-truncate-key]'))) {
      if (el.scrollWidth > el.clientWidth) keys.add(el.dataset['truncateKey'] ?? '');
    }
    const current = this.truncated();
    if (keys.size !== current.size || [...keys].some((key) => !current.has(key))) this.truncated.set(keys);
  }
}
