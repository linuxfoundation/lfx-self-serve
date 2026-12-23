// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, PLATFORM_ID, signal, Signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ButtonComponent } from '@components/button/button.component';
import { CardComponent } from '@components/card/card.component';
import { MenuComponent } from '@components/menu/menu.component';
import { TableComponent } from '@components/table/table.component';
import { TagComponent } from '@components/tag/tag.component';
import {
  AffiliationSegment,
  AffiliationTimelineDialogData,
  AffiliationTimelineResult,
  CdpProjectAffiliation,
  CdpProjectAffiliationEntry,
  DisabledOrgSuggestion,
  EnrichedIdentity,
  FlatAffiliationRow,
  MaintainerConfirmationResult,
  ProjectAffiliationPatchBody,
  ProjectGroup,
  TimelineProjectData,
  WorkExperienceEntry,
} from '@lfx-one/shared/interfaces';
import { LFX_ONE_WORK_EXPERIENCE_SOURCE } from '@lfx-one/shared/constants';
import { abbreviatedMonthYearToIsoDate, isoDateToMonthYear } from '@lfx-one/shared/utils';
import { Router } from '@angular/router';
import { MenuItem, MessageService } from 'primeng/api';
import { DialogService, DynamicDialogRef } from 'primeng/dynamicdialog';
import { TooltipModule } from 'primeng/tooltip';
import { catchError, forkJoin, map, Observable, of, take } from 'rxjs';

import { ProjectService } from '../../../shared/services/project.service';
import { UserService } from '../../../shared/services/user.service';
import { AffiliationTimelineDialogComponent } from '../components/affiliation-timeline-dialog/affiliation-timeline-dialog.component';
import { HowAffiliationsWorkDialogComponent } from '../components/how-affiliations-work-dialog/how-affiliations-work-dialog.component';
import { MaintainerConfirmationDialogComponent } from '../components/maintainer-confirmation-dialog/maintainer-confirmation-dialog.component';

@Component({
  selector: 'lfx-profile-affiliations',
  imports: [ButtonComponent, CardComponent, MenuComponent, TableComponent, TagComponent, TooltipModule],
  providers: [DialogService],
  templateUrl: './profile-affiliations.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfileAffiliationsComponent {
  private static readonly timelineDialogConfig = {
    styleClass: 'affiliation-timeline-dialog-top',
    style: { 'max-height': 'calc(100vh - 2rem)', display: 'flex', 'flex-direction': 'column' },
    contentStyle: { display: 'flex', 'flex-direction': 'column', flex: '1 1 auto', 'min-height': '0', overflow: 'hidden' },
  };

  private readonly dialogService = inject(DialogService);
  private readonly messageService = inject(MessageService);
  private readonly router = inject(Router);
  private readonly userService = inject(UserService);
  // Read-only when impersonating — affiliation mutations act on the real account and are blocked server-side.
  public readonly impersonating = this.userService.impersonating;
  private readonly projectService = inject(ProjectService);
  private readonly platformId = inject(PLATFORM_ID);

  public readonly hideHeader = input(false);
  public readonly compact = input(false);
  public readonly projectGroups = signal<ProjectGroup[]>([]);
  public readonly loading = signal(true);
  public readonly isAffiliationHistoryConfirmed = signal(false);
  public readonly workExperience = signal<WorkExperienceEntry[]>([]);
  public readonly addWorkExperience = output();

  protected readonly cdpAffiliations = signal<CdpProjectAffiliation[]>([]);
  private readonly lfxSlugs = signal<Set<string> | null>(new Set());
  private readonly connectedIdentities = signal<EnrichedIdentity[]>([]);
  private readonly identitiesLoadFailed = signal(false);

  public readonly apiProjectGroups: Signal<ProjectGroup[]> = this.initApiProjectGroups();
  public readonly sortedProjectGroups: Signal<ProjectGroup[]> = this.initSortedProjectGroups();
  public readonly isEmpty: Signal<boolean> = computed(() => this.projectGroups().length === 0);
  public readonly hasConnectedIdentities: Signal<boolean> = computed(() => this.connectedIdentities().length > 0);
  public readonly hasWorkExperience: Signal<boolean> = computed(() => this.workExperience().length > 0);
  // Treat a failed identities fetch as "set up" so a transient error can't downgrade the
  // empty state to the onboarding copy for a user who is otherwise configured.
  public readonly hasProfileSetup: Signal<boolean> = computed(() => this.hasConnectedIdentities() || this.hasWorkExperience() || this.identitiesLoadFailed());

  public readonly flattenedRows: Signal<FlatAffiliationRow[]> = this.initFlattenedRows();
  public readonly roleMenuItemsMap: Signal<Map<string, MenuItem[]>> = this.initRoleMenuItemsMap();
  public readonly projectMenuItemsMap: Signal<Map<string, MenuItem[]>> = this.initProjectMenuItemsMap();
  public readonly affiliationMenuItemsMap: Signal<Map<string, MenuItem[]>> = this.initAffiliationMenuItemsMap();

  public constructor() {
    effect(() => {
      const groups = this.apiProjectGroups();
      if (groups.length > 0 || !this.loading()) {
        this.projectGroups.set(groups);
        this.loading.set(false);
      }
    });
  }

  public refreshWorkExperience(): void {
    this.userService
      .getWorkExperiences()
      .pipe(take(1))
      .subscribe((we) => {
        this.workExperience.set(we);

        // Prune cached CDP affiliations: remove project-type entries
        // for orgs that no longer exist in work experience
        const currentOrgIds = new Set(we.filter((w) => w.organizationId).map((w) => w.organizationId!));
        const lfid = this.userService.user()?.username || this.userService.user()?.['https://sso.linuxfoundation.org/claims/username'] || '';

        const pruned = this.cdpAffiliations().map((project) => ({
          ...project,
          affiliations: project.affiliations.filter((aff) => {
            if (aff.type !== 'project') return true;
            if (currentOrgIds.has(aff.organizationId)) return true;
            if (aff.verifiedBy !== lfid) return true;
            return false;
          }),
        }));
        this.cdpAffiliations.set(pruned);

        if (this.cdpAffiliations().length > 0) {
          this.projectGroups.set(this.transformToProjectGroups(this.cdpAffiliations(), this.lfxSlugs()));
        }
      });
  }

  public openMaintainerConfirmation(project: ProjectGroup): void {
    this.confirmMaintainerRole(project.projectName).subscribe((result) => {
      if (result) {
        this.handleRoleChange(project.id, result === 'maintainer' ? 'Maintainer' : 'Contributor');
      }
    });
  }

  public openAffiliationTimeline(): void {
    const timelineProjects: TimelineProjectData[] = this.projectGroups().map((group) => ({
      projectName: group.projectName,
      segments: [...group.segments],
      disabledOrgSuggestions: group.disabledOrgSuggestions ?? [],
    }));

    const data: AffiliationTimelineDialogData = { projects: timelineProjects, workExperience: this.workExperience() };

    this.openTimelineDialog(data).subscribe((result) => {
      if (result) {
        this.isAffiliationHistoryConfirmed.set(true);
        this.mergeTimelineResult(result.projects);
        this.persistAffiliationChanges(result.projects);
      }
    });
  }

  public openHowItWorks(): void {
    this.dialogService.open(HowAffiliationsWorkDialogComponent, {
      header: 'How affiliations work',
      width: '520px',
      modal: true,
      closable: true,
      dismissableMask: false,
    });
  }

  public navigateToIdentities(): void {
    void this.router.navigate(['/profile', 'identities']);
  }

  protected openSingleProjectTimeline(project: ProjectGroup): void {
    const timelineProjects: TimelineProjectData[] = [
      {
        projectName: project.projectName,
        segments: [...project.segments],
        disabledOrgSuggestions: project.disabledOrgSuggestions ?? [],
      },
    ];

    const data: AffiliationTimelineDialogData = { projects: timelineProjects, startProjectIndex: 0, workExperience: this.workExperience() };

    this.openTimelineDialog(data).subscribe((result) => {
      if (result) {
        this.mergeTimelineResult(result.projects);
        this.persistAffiliationChanges(result.projects);
      }
    });
  }

  /** Opens the affiliation timeline; emits the edited projects, or null when cancelled. Account & Settings opens its own dialog. */
  protected openTimelineDialog(data: AffiliationTimelineDialogData): Observable<AffiliationTimelineResult | null> {
    const dialogRef = this.dialogService.open(AffiliationTimelineDialogComponent, {
      header: 'Edit project affiliation(s)',
      width: '720px',
      modal: true,
      closable: true,
      dismissableMask: false,
      ...ProfileAffiliationsComponent.timelineDialogConfig,
      data,
    }) as DynamicDialogRef;
    return dialogRef.onClose.pipe(take(1));
  }

  /** Asks whether the user maintains `projectName`; emits their answer, or nothing when dismissed. Account & Settings asks in its own dialog. */
  protected confirmMaintainerRole(projectName: string): Observable<MaintainerConfirmationResult | null> {
    const dialogRef = this.dialogService.open(MaintainerConfirmationDialogComponent, {
      header: 'Verify your role',
      width: '380px',
      modal: true,
      closable: true,
      dismissableMask: false,
      data: { projectName },
    }) as DynamicDialogRef;
    return dialogRef.onClose.pipe(take(1));
  }

  protected handleRoleChange(projectId: string, newRole: 'Maintainer' | 'Contributor'): void {
    const updated = this.projectGroups().map((group) => {
      if (group.id !== projectId) {
        return group;
      }
      return {
        ...group,
        segments: group.segments.map((seg) => ({
          ...seg,
          role: newRole,
          roleSource: 'user-overridden' as const,
          needsConfirmation: false,
        })),
      };
    });
    this.projectGroups.set(updated);
  }

  /** The project's role as CDP reports it, and the repository file it was read from. */
  protected projectRole(project: CdpProjectAffiliation): Pick<AffiliationSegment, 'role' | 'roleSource' | 'roleSourceUrl'> {
    const firstRole = project.roles.length > 0 ? project.roles[0] : undefined;
    const url = firstRole?.repoFileUrl?.trim() ?? '';
    return {
      role: firstRole?.role === 'Maintainer' ? 'Maintainer' : 'Contributor',
      roleSource: firstRole?.repoFileUrl ? 'repo-file' : 'cdp-detected',
      // Only an http(s) address reaches a Source link's href.
      roleSourceUrl: /^https?:\/\//i.test(url) ? url : undefined,
    };
  }

  private mergeTimelineResult(updatedProjects: TimelineProjectData[]): void {
    const groups = [...this.projectGroups()];
    for (const updated of updatedProjects) {
      const idx = groups.findIndex((g) => g.projectName === updated.projectName);
      if (idx === -1) continue;

      groups[idx] = { ...groups[idx], segments: updated.segments };
    }
    this.projectGroups.set(groups);
  }

  private persistAffiliationChanges(updatedProjects: TimelineProjectData[]): void {
    const lfid = this.userService.user()?.username || this.userService.user()?.['https://sso.linuxfoundation.org/claims/username'] || '';
    const cdpAffiliations = this.cdpAffiliations();
    const orgLookup = this.buildOrgLookup(cdpAffiliations);
    const ops: Observable<{ success: boolean }>[] = [];

    for (const updated of updatedProjects) {
      const cdpProject = cdpAffiliations.find((p) => p.projectName === updated.projectName);
      if (!cdpProject) continue;

      const affiliations: CdpProjectAffiliationEntry[] = updated.segments.map((seg) => {
        const orgMeta = orgLookup.get(seg.organization);
        const isTemporaryId = !seg.id || seg.id.startsWith('period-') || seg.id.endsWith('-independent');

        return {
          id: isTemporaryId ? '' : seg.id,
          organizationLogo: seg.organizationLogo || orgMeta?.organizationLogo || '',
          organizationId: orgMeta?.organizationId || '',
          organizationName: seg.organization,
          verified: true,
          verifiedBy: lfid,
          source: orgMeta?.source || LFX_ONE_WORK_EXPERIENCE_SOURCE,
          startDate: abbreviatedMonthYearToIsoDate(seg.startDate),
          endDate: seg.endDate ? abbreviatedMonthYearToIsoDate(seg.endDate) : null,
          type: 'project',
        };
      });

      const body: ProjectAffiliationPatchBody = {
        id: cdpProject.id,
        projectSlug: cdpProject.projectSlug,
        verified: true,
        verifiedBy: lfid,
        affiliations,
      };

      ops.push(this.userService.patchProjectAffiliation(cdpProject.id, body).pipe(catchError(() => of({ success: false }))));
    }

    if (ops.length > 0) {
      forkJoin(ops)
        .pipe(take(1))
        .subscribe({
          next: () => {
            this.messageService.add({ severity: 'success', summary: 'Success', detail: 'Affiliations updated successfully.' });
          },
          error: () => {
            this.messageService.add({ severity: 'error', summary: 'Error', detail: 'Failed to save some affiliation changes. Please try again.' });
          },
        });
    }
  }

  private buildOrgLookup(cdpAffiliations: CdpProjectAffiliation[]): Map<string, { organizationId: string; organizationLogo: string; source: string }> {
    const lookup = new Map<string, { organizationId: string; organizationLogo: string; source: string }>();

    for (const project of cdpAffiliations) {
      for (const aff of project.affiliations) {
        if (!lookup.has(aff.organizationName)) {
          lookup.set(aff.organizationName, {
            organizationId: aff.organizationId,
            organizationLogo: aff.organizationLogo,
            source: aff.source,
          });
        }
      }
    }

    for (const we of this.workExperience()) {
      if (we.organizationId && !lookup.has(we.organization)) {
        lookup.set(we.organization, {
          organizationId: we.organizationId,
          organizationLogo: we.organizationLogo || '',
          source: we.cdpSource || LFX_ONE_WORK_EXPERIENCE_SOURCE,
        });
      }
    }

    return lookup;
  }

  private initFlattenedRows(): Signal<FlatAffiliationRow[]> {
    return computed(() => {
      const groups = this.sortedProjectGroups();
      const rows: FlatAffiliationRow[] = [];
      for (let g = 0; g < groups.length; g++) {
        const group = groups[g];
        const isLastGroup = g === groups.length - 1;
        if (group.segments.length === 0) {
          rows.push({
            group,
            segment: {
              id: `${group.id}-empty`,
              role: 'Contributor',
              roleSource: 'cdp-detected',
              organization: '',
              startDate: '',
              sourceLabel: 'Derived from work experience',
              sourceType: 'inferred',
              needsConfirmation: false,
            },
            isFirstSegment: true,
            isLastSegmentInGroup: true,
            isLastGroup,
            isPlaceholder: true,
          });
        } else {
          for (let i = 0; i < group.segments.length; i++) {
            rows.push({
              group,
              segment: group.segments[i],
              isFirstSegment: i === 0,
              isLastSegmentInGroup: i === group.segments.length - 1,
              isLastGroup,
            });
          }
        }
      }
      return rows;
    });
  }

  private initRoleMenuItemsMap(): Signal<Map<string, MenuItem[]>> {
    return computed(() => {
      const map = new Map<string, MenuItem[]>();
      for (const project of this.sortedProjectGroups()) {
        map.set(project.id, [
          {
            label: 'Contributor',
            command: () => this.handleRoleChange(project.id, 'Contributor'),
          },
        ]);
      }
      return map;
    });
  }

  private initProjectMenuItemsMap(): Signal<Map<string, MenuItem[]>> {
    return computed(() => {
      const map = new Map<string, MenuItem[]>();
      for (const project of this.sortedProjectGroups()) {
        map.set(project.id, [
          {
            label: 'Edit Affiliation',
            icon: 'fa-light fa-pencil',
            command: () => this.openSingleProjectTimeline(project),
          },
        ]);
      }
      return map;
    });
  }

  private initAffiliationMenuItemsMap(): Signal<Map<string, MenuItem[]>> {
    return computed(() => {
      const map = new Map<string, MenuItem[]>();
      for (const project of this.sortedProjectGroups()) {
        const editItem = [{ label: 'Edit Affiliation', icon: 'fa-light fa-pencil', command: () => this.openSingleProjectTimeline(project) }];
        if (project.segments.length === 0) {
          map.set(`${project.id}-empty`, editItem);
        } else {
          for (const segment of project.segments) {
            map.set(segment.id, editItem);
          }
        }
      }
      return map;
    });
  }

  private initSortedProjectGroups(): Signal<ProjectGroup[]> {
    return computed(() => [...this.projectGroups()].sort((a, b) => a.projectName.localeCompare(b.projectName)));
  }

  private initApiProjectGroups(): Signal<ProjectGroup[]> {
    // Browser only (#6983): the four reads are credentialed, so a server-rendered copy can't reach the browser and the
    // page would fetch them twice. `loading` stays true, so the server renders the skeleton.
    if (!isPlatformBrowser(this.platformId)) {
      return signal<ProjectGroup[]>([]);
    }
    return toSignal(
      forkJoin([
        this.userService.getCdpProjectAffiliations(),
        this.projectService.getProjectSlugs(),
        this.userService.getWorkExperiences(),
        this.userService.getIdentities().pipe(
          catchError(() => {
            this.identitiesLoadFailed.set(true);
            return of([] as EnrichedIdentity[]);
          })
        ),
      ]).pipe(
        map(([cdpAffiliations, slugs, workExperiences, identities]) => {
          // null means the slug fetch failed — use null to skip LFX filtering so affiliations
          // are not silently hidden when the slug endpoint is temporarily unavailable.
          const lfxSlugs = slugs !== null ? new Set(slugs) : null;
          this.cdpAffiliations.set(cdpAffiliations);
          this.lfxSlugs.set(lfxSlugs);
          this.workExperience.set(workExperiences);
          // Count only user-connected identities: exclude the base LFID account and hidden entries,
          // matching how ProfileIdentitiesComponent defines a "connected" identity. The primary email
          // is always listed there, so it counts only when backed by a linked login (auth0UserId) —
          // otherwise every user would skip the "connect your identities" onboarding copy.
          this.connectedIdentities.set(identities.filter((id) => id.platform !== 'lfid' && id.displayState !== 'hidden' && !(id.isPrimary && !id.auth0UserId)));
          this.loading.set(false);
          return this.transformToProjectGroups(cdpAffiliations, lfxSlugs);
        }),
        catchError(() => {
          this.loading.set(false);
          return of([]);
        })
      ),
      { initialValue: [] }
    );
  }

  private transformToProjectGroups(cdpAffiliations: CdpProjectAffiliation[], lfxSlugs: Set<string> | null): ProjectGroup[] {
    const lfid = this.userService.user()?.username || this.userService.user()?.['https://sso.linuxfoundation.org/claims/username'] || '';

    const verifiedOrgIds = new Set(
      this.workExperience()
        .filter((we) => we.organizationId)
        .map((we) => we.organizationId!)
    );

    return cdpAffiliations
      .filter((project) => project.projectSlug && (!lfxSlugs || lfxSlugs.has(project.projectSlug)))
      .map((project) => {
        const { role, roleSource, roleSourceUrl } = this.projectRole(project);

        const projectAffiliations = project.affiliations.filter(
          (aff) => aff.type === 'project' && (aff.verifiedBy === lfid || verifiedOrgIds.has(aff.organizationId))
        );

        const segments: AffiliationSegment[] = projectAffiliations.map((aff) => ({
          id: aff.id ?? '',
          role,
          roleSource,
          organization: aff.organizationName,
          organizationLogo: aff.organizationLogo || undefined,
          startDate: isoDateToMonthYear(aff.startDate),
          endDate: aff.endDate ? isoDateToMonthYear(aff.endDate) : undefined,
          sourceLabel: aff.verified ? ('Confirmed by user' as const) : ('Derived from work experience' as const),
          sourceType: aff.verified ? ('user-confirmed' as const) : ('inferred' as const),
          needsConfirmation: !aff.verified && role === 'Maintainer' && roleSource === 'cdp-detected',
          roleSourceUrl,
        }));

        const enabledOrgIds = new Set(projectAffiliations.map((aff) => aff.organizationId));
        const disabledOrgSuggestions = this.buildDisabledOrgSuggestions(project, enabledOrgIds, lfid);

        return {
          id: project.id,
          projectName: project.projectName,
          projectLogo: project.projectLogo || undefined,
          segments,
          disabledOrgSuggestions,
        };
      });
  }

  private buildDisabledOrgSuggestions(project: CdpProjectAffiliation, enabledOrgIds: Set<string>, lfid: string): DisabledOrgSuggestion[] {
    const nonProjectAffs = project.affiliations.filter((aff) => aff.type !== 'project' && !enabledOrgIds.has(aff.organizationId) && aff.verifiedBy === lfid);

    const grouped = new Map<string, CdpProjectAffiliationEntry[]>();
    for (const aff of nonProjectAffs) {
      if (!aff.startDate) continue;
      const existing = grouped.get(aff.organizationId);
      if (existing) {
        existing.push(aff);
      } else {
        grouped.set(aff.organizationId, [aff]);
      }
    }

    const suggestions: DisabledOrgSuggestion[] = [];
    for (const [orgId, entries] of grouped) {
      const startDates = entries
        .map((e) => e.startDate)
        .filter(Boolean)
        .sort();
      const endDates = entries
        .map((e) => e.endDate)
        .filter((d): d is string => !!d)
        .sort();
      const first = entries[0];

      suggestions.push({
        organizationName: first.organizationName,
        organizationId: orgId,
        organizationLogo: first.organizationLogo || undefined,
        earliestStartDate: startDates[0],
        latestEndDate: endDates.length > 0 ? endDates[endDates.length - 1] : undefined,
      });
    }

    return suggestions;
  }
}
