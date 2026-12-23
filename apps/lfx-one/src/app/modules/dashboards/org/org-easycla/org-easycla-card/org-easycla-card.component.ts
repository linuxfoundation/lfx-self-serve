// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { OrgClaCoverageChip, OrgClaGroup } from '@lfx-one/shared/interfaces';
import { ORG_CLA_STATUS_DISPLAY, ORG_CLA_VIEW_ONLY_COPY } from '@lfx-one/shared/constants';
import { orgClaCoverageChips, orgClaIsViewOnly } from '@lfx-one/shared/utils';

import { TagComponent } from '@components/tag/tag.component';

/**
 * One corporate CLA on the Organization Lens EasyCLA list (#1978).
 *
 * Presentational only — it takes a row and renders it, injecting no service and holding no state,
 * so the page's retrieval and paging logic and this card's display rules are testable apart.
 */
@Component({
  selector: 'lfx-org-easycla-card',
  imports: [TagComponent],
  templateUrl: './org-easycla-card.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrgEasyclaCardComponent {
  public readonly claGroup = input.required<OrgClaGroup>();
  public readonly canEditCompany = input(false);

  /**
   * Asks the page to show what this agreement covers.
   *
   * An event rather than a `DialogService` call, so the card stays presentational: the page already
   * owns the row it rendered, and injecting a dialog here would make every card test stand up a
   * dialog host to assert on a chip.
   */
  public readonly coverageRequested = output<void>();

  protected readonly status = computed(() => ORG_CLA_STATUS_DISPLAY[this.claGroup().status]);

  protected readonly viewOnly = computed(() => orgClaIsViewOnly(this.claGroup(), this.canEditCompany()));

  protected readonly viewOnlyLabel = ORG_CLA_VIEW_ONLY_COPY.label;

  /**
   * Coverage as the approved design frames it: name the project when there is exactly one,
   * otherwise name the foundation and say how many projects are covered.
   *
   * `opensCoverage` decides which chip is a control. Only the projects count is: a foundation name
   * and a lone project name have no list to open, so the treatment on them would advertise an
   * action that isn't there.
   */
  protected readonly coverageChips = computed<OrgClaCoverageChip[]>(() => orgClaCoverageChips(this.claGroup()));

  /**
   * Names the signing entity, and says it signed only where the status says so.
   *
   * "Signed by" is an assertion in its own right, sitting under a pill that may read "Not
   * started" — the card would then both deny and affirm the same agreement. Only `signed`
   * licenses the word: `not-started` has not been signed, and `sanctioned` deliberately says
   * nothing about signedness, since it is what the status collapses toward when both are true.
   */
  protected readonly signingEntityLabel = computed(() => {
    const { signingEntityName, status } = this.claGroup();
    return status === 'signed' ? `Signed by ${signingEntityName}` : `Signing entity: ${signingEntityName}`;
  });

  protected readonly managersLabel = computed(() => {
    const count = this.claGroup().claManagersCount;
    return `CLA Manager${count === 1 ? '' : 's'}`;
  });

  /**
   * The approval-criteria count — how many rules decide who may be covered.
   *
   * Absent when the CLA service deployment does not return the count, in which case the card
   * shows an em dash rather than a number — true, where a 0 would assert the agreement approves
   * nobody. A real 0 from a deployment that does return it renders as 0, which is the honest
   * answer for an agreement with no rules yet.
   *
   * Never filled from the employee acknowledgement count, which counts the people covered
   * rather than the rules covering them: a real number under a label naming a different
   * quantity is worse than a visible gap.
   */
  protected readonly approvalCriteriaValue = computed(() => {
    const count = this.claGroup().approvalCriteriaCount;
    return count === undefined ? '—' : String(count);
  });

  /**
   * Agrees in number with the value beside it, as the manager label does.
   *
   * The unavailable case takes the plural, because no count has been stated for it to agree
   * with — "— approval entry" would read as a singular claim about an agreement whose count
   * is precisely what is unknown.
   */
  protected readonly approvalCriteriaLabel = computed(() => {
    const count = this.claGroup().approvalCriteriaCount;
    return `approval entr${count === 1 ? 'y' : 'ies'}`;
  });
}
