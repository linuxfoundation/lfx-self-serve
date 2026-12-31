// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MENTORSHIP_MENTEE_DETAILS_OTHER_EMPTY, MENTORSHIP_MENTEE_DETAILS_OTHER_FOOTER } from '@lfx-one/shared/constants';
import { MentorshipMenteeDetailsOtherApplication } from '@lfx-one/shared/interfaces';
import { toMentorshipMenteeDetailsRow } from '@lfx-one/shared/utils';

import { ProgramLinkComponent } from '../../../components/program-link/program-link.component';

/** The mentee's applications in other programs on Mentee details, in every status and in upstream's order, newest first. Each program's name opens its public page. */
@Component({
  selector: 'lfx-mentorship-mentee-details-other-applications',
  imports: [ProgramLinkComponent],
  templateUrl: './mentee-details-other-applications.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MenteeDetailsOtherApplicationsComponent {
  public readonly applications = input.required<MentorshipMenteeDetailsOtherApplication[]>();

  protected readonly emptyMessage = MENTORSHIP_MENTEE_DETAILS_OTHER_EMPTY;
  protected readonly footer = MENTORSHIP_MENTEE_DETAILS_OTHER_FOOTER;
  protected readonly rows = computed(() => this.applications().map(toMentorshipMenteeDetailsRow));
}
