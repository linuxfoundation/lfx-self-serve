// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CdkMenuTrigger } from '@angular/cdk/menu';
import { Component, DestroyRef, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AccountCardComponent } from '@components/account-card/account-card.component';
import { ACCOUNT_IDENTITIES_PATH, ACCOUNT_WORK_HISTORY_COPY } from '@lfx-one/shared/constants';
import { AffiliationSegment, MaintainerConfirmationResult } from '@lfx-one/shared/interfaces';
import { UiBadgeComponent } from '@shared/uikit/badge/badge.component';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiEmptyStateComponent } from '@shared/uikit/empty-state/empty-state.component';
import { UiMenuItemComponent } from '@shared/uikit/menu/menu-item.component';
import { UiMenuComponent } from '@shared/uikit/menu/menu.component';
import { UiModalService } from '@shared/uikit/modal/modal.service';
import { UiSkeletonComponent } from '@shared/uikit/skeleton/skeleton.component';
import { UiTooltipDirective } from '@shared/uikit/tooltip/tooltip.directive';
import { DialogService } from 'primeng/dynamicdialog';
import { map, Observable, take } from 'rxjs';

import { ProfileAffiliationsComponent } from '../../../profile/affiliations/profile-affiliations.component';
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
  // The hub opens its affiliation dialog through PrimeNG's service until it has its own (#6073 part 3).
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

  /** The link for a role read from a repository file: only an http(s) address, so nothing else reaches an `href`. */
  protected sourceUrl(segment: AffiliationSegment): string | null {
    const url = segment.roleSourceUrl?.trim();
    return segment.role === 'Maintainer' && segment.roleSource === 'repo-file' && url && /^https?:\/\//i.test(url) ? url : null;
  }

  protected override confirmMaintainerRole(projectName: string): Observable<MaintainerConfirmationResult | null> {
    const dialogRef = this.modal.open<MaintainerConfirmationResult, string>(AccountVerifyRoleDialogComponent, {
      data: projectName,
      autoFocus: '[data-autofocus] button',
    });
    // The modal is root-owned: it closes with the page, which then changes nothing.
    const stop = this.pageDestroyRef.onDestroy(() => dialogRef.close());
    dialogRef.closed.pipe(take(1)).subscribe(() => stop());
    return dialogRef.closed.pipe(
      take(1),
      map((result) => result ?? null)
    );
  }
}
