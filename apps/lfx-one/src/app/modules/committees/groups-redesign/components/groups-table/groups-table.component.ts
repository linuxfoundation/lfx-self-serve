// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { booleanAttribute, ChangeDetectionStrategy, Component, computed, inject, input, Signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { BEHAVIORAL_CLASS_CONFIG, BEHAVIORAL_CLASS_TONE, GROUPS_HOME_LINK_STATE } from '@lfx-one/shared/constants';
import { GroupLinkState, GroupsPageGroup, GroupsTableRow, MemberImportTableStatus, UiTableColumn } from '@lfx-one/shared/interfaces';
import { getGroupCommands, getGroupRoleLabel } from '@lfx-one/shared/utils';
import { CommitteeMemberImportDialogService } from '@services/committee-member-import-dialog.service';
import { CommitteeMemberImportService } from '@services/committee-member-import.service';
import { UiBadgeComponent } from '@shared/uikit/badge/badge.component';
import { UiTableCellDirective } from '@shared/uikit/table/table-cell.directive';
import { UiTableComponent } from '@shared/uikit/table/table.component';
import { combineLatest, map, switchMap } from 'rxjs';

import { GroupActionsComponent } from '../group-actions/group-actions.component';
import { GroupChannelsComponent } from '../group-channels/group-channels.component';
import { GroupScopeLinkComponent } from '../group-scope-link/group-scope-link.component';
import { GroupVisibilityComponent } from '../group-visibility/group-visibility.component';
import { GroupsTableRowPipe } from './groups-table-row.pipe';

/** The Groups page list view: one table row per group, opening the group on click. */
@Component({
  selector: 'lfx-groups-table',
  imports: [
    RouterLink,
    UiBadgeComponent,
    UiTableComponent,
    UiTableCellDirective,
    GroupActionsComponent,
    GroupChannelsComponent,
    GroupScopeLinkComponent,
    GroupVisibilityComponent,
    GroupsTableRowPipe,
  ],
  templateUrl: './groups-table.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class GroupsTableComponent {
  private readonly router = inject(Router);
  private readonly importService = inject(CommitteeMemberImportService);
  private readonly importDialogService = inject(CommitteeMemberImportDialogService);

  public readonly groups = input.required<GroupsPageGroup[]>();
  /** Navigation state for the group links, so the group page's Back returns to this list. */
  public readonly linkState = input<GroupLinkState | typeof GROUPS_HOME_LINK_STATE>(GROUPS_HOME_LINK_STATE);
  /** A project or foundation page: no scope link or My Role column; the role is a badge after the name. */
  public readonly projectScope = input<boolean, unknown>(false, { transform: booleanAttribute });

  protected readonly columns: Signal<UiTableColumn[]> = computed(() => [
    { key: 'name', header: 'Group' },
    { key: 'type', header: 'Type' },
    ...(this.projectScope() ? [] : [{ key: 'role', header: 'My Role' }]),
    { key: 'members', header: 'Members', align: 'end' as const },
    { key: 'channels', header: 'Channels' },
    { key: 'voting', header: 'Voting' },
    { key: 'actions', header: '', align: 'end' as const },
  ]);
  protected readonly rows: Signal<GroupsTableRow[]> = this.initRows();
  protected readonly importStatusByUid: Signal<ReadonlyMap<string, MemberImportTableStatus>> = this.initImportStatusByUid();

  public constructor() {
    this.initImportAccessProbes();
  }

  protected openImportStatus(event: Event, uid: string): void {
    event.stopPropagation();
    this.importDialogService.openRun(uid);
  }

  protected openGroup(row: Record<string, unknown>): void {
    const { commands, queryParams } = row as GroupsTableRow;
    void this.router.navigate(commands, { queryParams, state: this.linkState() });
  }

  private initImportStatusByUid(): Signal<ReadonlyMap<string, MemberImportTableStatus>> {
    return computed(() => {
      const access = this.importDialogService.accessByUid();
      const statuses = new Map<string, MemberImportTableStatus>();
      for (const group of this.groups()) {
        const summary = this.importService.getSummary(group.uid);
        if (!summary || access.get(group.uid) !== 'authorized') continue;
        const label = {
          importing: `Importing ${summary.batchSettled}/${summary.batchTotal}`,
          paused: `Importing ${summary.batchSettled}/${summary.batchTotal}`,
          stopping: 'Stopping import',
          settled: 'View import report',
        }[summary.phase];
        const opens = summary.phase === 'settled' ? 'report' : 'progress';
        statuses.set(group.uid, { committeeUid: group.uid, phase: summary.phase, label, ariaLabel: `${label} for ${group.name}. Opens the import ${opens}.` });
      }
      return statuses;
    });
  }

  private initImportAccessProbes(): void {
    const retainedRuns = computed(() =>
      this.groups()
        .flatMap((group) => {
          const summary = this.importService.getSummary(group.uid);
          return summary ? [`${group.uid}|${summary.runId}`] : [];
        })
        .join(',')
    );
    combineLatest([toObservable(this.groups), toObservable(retainedRuns)])
      .pipe(
        map(([, runs]) => (runs ? runs.split(',').map((entry) => entry.split('|')[0]) : [])),
        switchMap((uids) => this.importDialogService.probeAccess(uids)),
        takeUntilDestroyed()
      )
      .subscribe();
  }

  private initRows(): Signal<GroupsTableRow[]> {
    return computed(() =>
      this.groups().map((group) => {
        const behavioralClass = group.behavioralClass ?? 'other';
        const display = group.classDisplay ?? BEHAVIORAL_CLASS_CONFIG[behavioralClass];
        // The last word goes with the role badge, so the badge never wraps away from the name.
        const name = group.name.trim();
        const lastSpace = name.lastIndexOf(' ');
        return {
          uid: group.uid,
          group,
          nameLead: name.slice(0, lastSpace + 1),
          nameLast: name.slice(lastSpace + 1),
          description: group.description?.trim() ?? '',
          typeLabel: group.category?.trim() || display.label,
          typeIcon: display.icon,
          typeTone: BEHAVIORAL_CLASS_TONE[behavioralClass],
          role: getGroupRoleLabel(group.my_role),
          members: (group.total_members ?? 0).toLocaleString('en-US'),
          commands: getGroupCommands(group) ?? ['/groups', group.uid],
          queryParams: group.project_slug ? { project: group.project_slug } : null,
        };
      })
    );
  }
}
