// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CdkMenuTrigger } from '@angular/cdk/menu';
import { Component, DestroyRef, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AccountCardComponent } from '@components/account-card/account-card.component';
import { ACCOUNT_IDENTITIES_PATH, ACCOUNT_WORK_HISTORY_COPY } from '@lfx-one/shared/constants';
import {
  AffiliationTimelineDialogData,
  AffiliationTimelineResult,
  MaintainerConfirmationResult,
  ProjectGroup,
  TimelineProjectData,
} from '@lfx-one/shared/interfaces';
import { UiBadgeComponent } from '@shared/uikit/badge/badge.component';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiEmptyStateComponent } from '@shared/uikit/empty-state/empty-state.component';
import { UiMenuItemComponent } from '@shared/uikit/menu/menu-item.component';
import { UiMenuComponent } from '@shared/uikit/menu/menu.component';
import { UiModalService } from '@shared/uikit/modal/modal.service';
import { UiSkeletonComponent } from '@shared/uikit/skeleton/skeleton.component';
import { UiTooltipDirective } from '@shared/uikit/tooltip/tooltip.directive';
import { DialogRef } from '@angular/cdk/dialog';
import { DialogService, DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { map, Observable, take } from 'rxjs';

import { ProfileAffiliationsComponent } from '../../../profile/affiliations/profile-affiliations.component';
import { AccountAffiliationDialogComponent } from './affiliation-dialog/account-affiliation-dialog.component';
import { AccountVerifyRoleDialogComponent } from './verify-role-dialog/account-verify-role-dialog.component';

/**
 * The Project Involvement card on Account & Settings › Work history & Affiliations (#6073): a grid of compact project cards, A–Z,
 * three across or one when the card is 700px or narrower. Each shows the role (a detected maintainer role to confirm, a maintainer
 * role to switch to contributor, or a contributor), the Source of a role read from a repository file, and the companies the
 * project's contributions are credited to. It keeps the hub's loading, grouping and role handling by extending it.
 */
@Component({
  selector: 'lfx-account-project-involvement',
  imports: [
    CdkMenuTrigger,
    AccountCardComponent,
    UiBadgeComponent,
    UiButtonComponent,
    UiEmptyStateComponent,
    UiMenuComponent,
    UiMenuItemComponent,
    UiSkeletonComponent,
    UiTooltipDirective,
  ],
  // The hub opens its dialogs through PrimeNG's service, which this card replaces with its own.
  providers: [DialogService],
  templateUrl: './account-project-involvement.component.html',
})
export class AccountProjectInvolvementComponent extends ProfileAffiliationsComponent {
  private readonly modal = inject(UiModalService);
  private readonly pageDestroyRef = inject(DestroyRef);
  private readonly accountRouter = inject(Router);

  protected readonly copy = ACCOUNT_WORK_HISTORY_COPY;

  public override navigateToIdentities(): void {
    void this.accountRouter.navigateByUrl(ACCOUNT_IDENTITIES_PATH);
  }

  protected override confirmMaintainerRole(projectName: string): Observable<MaintainerConfirmationResult | null> {
    const dialogRef = this.modal.open<MaintainerConfirmationResult, string>(AccountVerifyRoleDialogComponent, {
      data: projectName,
      autoFocus: '[data-autofocus] button',
    });
    this.closeWithPage(dialogRef);
    return dialogRef.closed.pipe(
      take(1),
      map((result) => result ?? null)
    );
  }

  /** Opens the Account & Settings affiliation dialog. Saving keeps each project's role, which the hub dialog resets to Contributor. */
  protected override openTimelineDialog(data: AffiliationTimelineDialogData): Observable<AffiliationTimelineResult | null> {
    const dialogRef = this.modal.open<AffiliationTimelineResult | null>(
      AccountAffiliationDialogComponent,
      { closeOnBackdropClick: false },
      {
        // The dialog extends the hub's PrimeNG one, which closes through DynamicDialogRef and reads DynamicDialogConfig.
        providers: (ref) => [
          { provide: DynamicDialogRef, useValue: { close: (result?: AffiliationTimelineResult | null) => ref.close(result) } },
          { provide: DynamicDialogConfig, useValue: { data } },
        ],
      }
    );
    this.closeWithPage(dialogRef);
    return dialogRef.closed.pipe(
      take(1),
      map((result) => (result ? { projects: result.projects.map((project) => this.withRole(project)) } : null))
    );
  }

  /** Gives the saved periods the project's role: the one shown on its card, else the one CDP reports. Saving confirms it. */
  private withRole(project: TimelineProjectData): TimelineProjectData {
    const group: ProjectGroup | undefined = this.projectGroups().find((g) => g.projectName === project.projectName);
    const shown = group?.segments[0];
    const cdpProject = this.cdpAffiliations().find((p) => p.id === group?.id);
    const fallback = cdpProject ? this.projectRole(cdpProject) : undefined;
    const role = shown ?? fallback;
    if (!role) return project;
    return {
      ...project,
      segments: project.segments.map((segment) => ({
        ...segment,
        role: role.role,
        roleSource: role.roleSource,
        roleSourceUrl: role.roleSourceUrl,
        needsConfirmation: false,
      })),
    };
  }

  // The modals are root-owned: they close with the page, which then changes nothing.
  private closeWithPage<R, C>(dialogRef: DialogRef<R, C>): void {
    const stop = this.pageDestroyRef.onDestroy(() => dialogRef.close());
    dialogRef.closed.pipe(take(1)).subscribe(() => stop());
  }
}
