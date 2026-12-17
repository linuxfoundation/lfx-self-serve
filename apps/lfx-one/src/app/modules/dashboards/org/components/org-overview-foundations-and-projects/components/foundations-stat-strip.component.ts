// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, input, output } from '@angular/core';

import { TagComponent } from '@components/tag/tag.component';
import { MEMBERSHIP_TIER_ORDER, ORG_LENS_MEMBERSHIP_UNAVAILABLE_TAG, ORG_LENS_MEMBERSHIP_UNAVAILABLE_TOOLTIP } from '@lfx-one/shared/constants';
import type { OrgLensFoundationsStatStrip, OrgLensGovernanceSeatsState, OrgLensStatTile, OrgLensTilePanelKind } from '@lfx-one/shared/interfaces';

/** Foundations / Projects / Governance / Meetings stat strip; zero-bucket entries suppressed, single em-dash detail when a tile is fully zero. */
@Component({
  selector: 'lfx-foundations-stat-strip',
  imports: [NgTemplateOutlet, TagComponent],
  templateUrl: './foundations-stat-strip.component.html',
})
export class FoundationsStatStripComponent {
  public readonly strip = input.required<OrgLensFoundationsStatStrip>();
  /** False when the member-foundations count is not known (a company with no linked account): the tile shows the default "0" with the "Not available" tag. */
  public readonly membershipAvailable = input<boolean>(true);

  /** The tiles that open a detail panel: a tile whose destination is hidden (all employee view) or whose figure is unavailable stays a plain figure. */
  public readonly openable = input<Record<OrgLensTilePanelKind, boolean>>({ foundations: true, projects: true, governance: true, meetings: true });
  /** The section's named Governance seats: once read, the Governance Roles tile counts them instead of the warehouse figure. */
  public readonly governance = input<OrgLensGovernanceSeatsState>({ status: 'off', seats: [] });
  /** A tile was activated; the parent opens that tile's panel. */
  public readonly tileOpen = output<OrgLensTilePanelKind>();

  protected readonly membershipUnavailableTag = ORG_LENS_MEMBERSHIP_UNAVAILABLE_TAG;
  protected readonly governanceFallbackTooltip = 'The named seat count could not be read, so this is the reporting count.';
  protected readonly membershipUnavailableTooltip = ORG_LENS_MEMBERSHIP_UNAVAILABLE_TOOLTIP;

  protected readonly tiles = computed(() => this.initTiles());

  private static readonly emptyDetail = '—';

  /** `null` (membership not known) renders the non-member default, 0; the tag beside it says it was not measured. */
  protected readonly foundationsTotal = computed(() => this.strip().foundations.total ?? 0);
  protected readonly projectsTotal = computed(() => this.strip().projects.total);
  /** `null` while the named seats load: the tile shows a dash. A failed read falls back to the warehouse figure, tagged. */
  protected readonly governanceTotal = computed<number | null>(() => {
    const g = this.governance();
    if (g.status === 'loading') return null;
    return g.status === 'ready' ? g.seats.length : this.strip().governanceRoles.total;
  });
  protected readonly governanceFallback = computed(() => this.governance().status === 'error');

  protected readonly meetingsTotal = computed(() => this.strip().meetingsThisWeek.total);

  protected readonly foundationsDetail = computed<string>(() => this.initFoundationsDetail());
  protected readonly projectsDetail = computed<string>(() => this.initProjectsDetail());
  protected readonly governanceDetail = computed<string>(() => this.initGovernanceDetail());
  protected readonly meetingsDetail = computed<string>(() => this.initMeetingsDetail());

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

  private initGovernanceDetail(): string {
    const named = this.governance();
    if (named.status === 'loading') return FoundationsStatStripComponent.emptyDetail;
    const warehouse = this.strip().governanceRoles;
    const ready = named.status === 'ready';
    const board = ready ? named.seats.filter((seat) => seat.kind === 'Board').length : warehouse.boardMembers;
    const committee = ready ? named.seats.length - board : warehouse.committeeMembers;
    const parts: string[] = [];
    if (board > 0) parts.push(`Board members (${board})`);
    if (committee > 0) parts.push(`Committee members (${committee})`);
    return parts.length > 0 ? parts.join('\u00A0\u00A0\u00A0') : FoundationsStatStripComponent.emptyDetail;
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
        total: this.governanceTotal(),
        notAvailable: this.governanceFallback(),
        detail: this.governanceDetail(),
        icon: 'fa-light fa-users',
        iconClass: 'bg-emerald-100 text-emerald-700',
        borderClass: 'border-b md:border-r md:border-b-0',
        openable: open.governance,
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
    return tiles.map((tile) => ({ ...tile, ariaLabel: this.tileAriaLabel(tile) }));
  }

  /** The tile button's accessible name: the figure, and when it is a fallback or unknown, that it is. */
  private tileAriaLabel(tile: Omit<OrgLensStatTile, 'ariaLabel'>): string {
    if (tile.total === null) return `${tile.label}: ${tile.notAvailable ? 'not available' : 'loading'}. Show details`;
    const fallback = tile.notAvailable ? ' (not available: this is the reporting count)' : '';
    return `${tile.label}: ${tile.total}${fallback}. Show details`;
  }
}
