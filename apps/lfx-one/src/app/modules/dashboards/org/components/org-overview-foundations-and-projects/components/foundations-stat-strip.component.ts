// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, input, output } from '@angular/core';

import { TagComponent } from '@components/tag/tag.component';
import { MEMBERSHIP_TIER_ORDER, ORG_LENS_MEMBERSHIP_UNAVAILABLE_TAG, ORG_LENS_MEMBERSHIP_UNAVAILABLE_TOOLTIP } from '@lfx-one/shared/constants';
import type { OrgLensFoundationsStatStrip, OrgLensGovernanceRolesState, OrgLensStatTile, OrgLensTilePanelKind } from '@lfx-one/shared/interfaces';

/** The governance count loads independently of the other three figures. */
@Component({
  selector: 'lfx-foundations-stat-strip',
  imports: [NgTemplateOutlet, TagComponent],
  templateUrl: './foundations-stat-strip.component.html',
})
export class FoundationsStatStripComponent {
  public readonly strip = input.required<OrgLensFoundationsStatStrip>();
  public readonly governanceOnly = input(false);
  /** False when the member-foundations count is not known (a company with no linked account): the tile shows the default "0" with the "Not available" tag. */
  public readonly membershipAvailable = input<boolean>(true);

  /** The tiles that open a detail panel: a tile whose destination is hidden (all employee view) or whose figure is unavailable stays a plain figure. */
  public readonly openable = input<Record<OrgLensTilePanelKind, boolean>>({ foundations: true, projects: true, governance: true, meetings: true });
  public readonly governance = input.required<OrgLensGovernanceRolesState>();
  public readonly governanceRetry = output<void>();
  /** A tile was activated; the parent opens that tile's panel. */
  public readonly tileOpen = output<OrgLensTilePanelKind>();

  protected readonly membershipUnavailableTag = ORG_LENS_MEMBERSHIP_UNAVAILABLE_TAG;
  protected readonly governanceNote = 'Company-wide counts from People: Board members plus Committee individuals. Someone in both groups counts in both.';
  protected readonly membershipUnavailableTooltip = ORG_LENS_MEMBERSHIP_UNAVAILABLE_TOOLTIP;

  protected readonly tiles = computed(() => this.initTiles());

  private static readonly emptyDetail = '—';

  /** `null` (membership not known) renders the non-member default, 0; the tag beside it says it was not measured. */
  protected readonly foundationsTotal = computed(() => this.strip().foundations.total ?? 0);
  protected readonly projectsTotal = computed(() => this.strip().projects.total);
  protected readonly governanceCounts = computed(() => {
    const state = this.governance();
    return state.status === 'ready' ? state.counts : null;
  });

  protected readonly meetingsTotal = computed(() => this.strip().meetingsThisWeek.total);

  protected readonly foundationsDetail = computed<string>(() => this.initFoundationsDetail());
  protected readonly projectsDetail = computed<string>(() => this.initProjectsDetail());
  protected readonly meetingsDetail = computed<string>(() => this.initMeetingsDetail());

  protected activate(tile: OrgLensStatTile): void {
    if (tile.openable) this.tileOpen.emit(tile.kind);
    else if (tile.kind === 'governance' && this.governance().status === 'error') this.governanceRetry.emit();
  }

  private initFoundationsDetail(): string {
    const breakdown = this.strip().foundations.breakdown;
    const parts: string[] = [];
    for (const tier of MEMBERSHIP_TIER_ORDER) {
      const count = breakdown[tier];
      if (count && count > 0) {
        parts.push(`${tier} (${count})`);
      }
    }
    return parts.length > 0 ? parts.join(', ') : FoundationsStatStripComponent.emptyDetail;
  }

  private initProjectsDetail(): string {
    const p = this.strip().projects;
    const parts: string[] = [];
    if (p.leading > 0) parts.push(`Leading (${p.leading})`);
    if (p.contributing > 0) parts.push(`Contributing (${p.contributing})`);
    if (p.participating > 0) parts.push(`Participating (${p.participating})`);
    if (p.silent > 0) parts.push(`Silent (${p.silent})`);
    return parts.length > 0 ? parts.join(', ') : FoundationsStatStripComponent.emptyDetail;
  }

  private initMeetingsDetail(): string {
    const m = this.strip().meetingsThisWeek;
    const parts: string[] = [];
    if (m.board > 0) parts.push(`Board (${m.board})`);
    if (m.technical > 0) parts.push(`Technical (${m.technical})`);
    if (m.marketing > 0) parts.push(`Marketing (${m.marketing})`);
    if (m.workingGroup > 0) parts.push(`Working Group (${m.workingGroup})`);
    if (m.other > 0) parts.push(`Other (${m.other})`);
    return parts.length > 0 ? parts.join(', ') : FoundationsStatStripComponent.emptyDetail;
  }

  private initTiles(): OrgLensStatTile[] {
    const open = this.openable();
    const counts = this.governanceCounts();
    const tiles: Omit<OrgLensStatTile, 'ariaLabel'>[] = [
      {
        kind: 'foundations',
        label: 'Foundations',
        total: this.foundationsTotal(),
        notAvailable: !this.membershipAvailable(),
        detail: this.foundationsDetail(),
        icon: 'fa-light fa-building-columns',
        iconClass: 'bg-violet-100 text-violet-700',
        borderClass: 'border-b md:border-r xl:border-b-0',
        openable: open.foundations,
      },
      {
        kind: 'projects',
        label: 'Projects',
        total: this.projectsTotal(),
        notAvailable: false,
        detail: this.projectsDetail(),
        icon: 'fa-light fa-code',
        iconClass: 'bg-blue-100 text-blue-700',
        borderClass: 'border-b xl:border-r xl:border-b-0',
        openable: open.projects,
      },
      {
        kind: 'governance',
        label: 'Governance Roles',
        total: counts?.total ?? null,
        notAvailable: !counts && this.governance().status !== 'loading',
        detail: counts ? `Board members (${counts.boardMembers}) · Committee individuals (${counts.committeeMembers})` : '',
        icon: 'fa-light fa-users',
        iconClass: 'bg-emerald-100 text-emerald-700',
        borderClass: 'border-b md:border-r md:border-b-0',
        openable: open.governance && !!counts,
      },
      {
        kind: 'meetings',
        label: 'Meetings This Week',
        total: this.meetingsTotal(),
        notAvailable: false,
        detail: this.meetingsDetail(),
        icon: 'fa-light fa-calendar',
        iconClass: 'bg-gray-200 text-gray-600',
        borderClass: '',
        openable: open.meetings,
      },
    ];
    const visible = this.governanceOnly() ? tiles.filter((tile) => tile.kind === 'governance') : tiles;
    return visible.map((tile) => ({ ...tile, ariaLabel: this.tileAriaLabel(tile) }));
  }

  private tileAriaLabel(tile: Omit<OrgLensStatTile, 'ariaLabel'>): string {
    if (!tile.openable) return '';
    const details = tile.kind === 'governance' ? ` ${tile.detail}. ${this.governanceNote}` : '';
    return `${tile.label}: ${tile.total}.${details} Show details`;
  }
}
