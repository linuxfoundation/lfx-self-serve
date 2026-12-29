// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, SecurityContext } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import {
  MENTORSHIP_MENTEE_DETAILS_IMPROVEMENT_EMPTY,
  MENTORSHIP_MENTEE_DETAILS_INTRODUCTION_EMPTY,
  MENTORSHIP_MENTEE_DETAILS_LINKS_EMPTY,
  MENTORSHIP_MENTEE_DETAILS_NOTES_EMPTY,
  MENTORSHIP_MENTEE_DETAILS_PRIVATE_LABEL,
  MENTORSHIP_MENTEE_DETAILS_PRIVATE_NOTE,
  MENTORSHIP_MENTEE_DETAILS_SKILLS_EMPTY,
  MENTORSHIP_MENTEE_PROFILE_ABOUT_LABEL,
  MENTORSHIP_MENTEE_PROFILE_NOTES_LABEL,
  MENTORSHIP_MENTEE_PROFILE_SKILLS_HAVE_LABEL,
  MENTORSHIP_MENTEE_PROFILE_SKILLS_WANT_LABEL,
} from '@lfx-one/shared/constants';
import { MentorshipMenteeDetails } from '@lfx-one/shared/interfaces';
import { mentorshipDescriptionLength, plainTextToHtml } from '@lfx-one/shared/utils';

/** The mentee's own answers on Mentee details, with the ones the public site never shows set apart. */
@Component({
  selector: 'lfx-mentorship-mentee-details-profile',
  imports: [NgTemplateOutlet],
  templateUrl: './mentee-details-profile.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MenteeDetailsProfileComponent {
  private readonly sanitizer = inject(DomSanitizer);

  public readonly details = input.required<MentorshipMenteeDetails>();

  protected readonly introductionLabel = MENTORSHIP_MENTEE_PROFILE_ABOUT_LABEL;
  protected readonly skillsLabel = MENTORSHIP_MENTEE_PROFILE_SKILLS_HAVE_LABEL;
  protected readonly improvementLabel = MENTORSHIP_MENTEE_PROFILE_SKILLS_WANT_LABEL;
  protected readonly notesLabel = MENTORSHIP_MENTEE_PROFILE_NOTES_LABEL;
  protected readonly privateLabel = MENTORSHIP_MENTEE_DETAILS_PRIVATE_LABEL;
  protected readonly privateNote = MENTORSHIP_MENTEE_DETAILS_PRIVATE_NOTE;
  protected readonly introductionEmpty = MENTORSHIP_MENTEE_DETAILS_INTRODUCTION_EMPTY;
  protected readonly skillsEmpty = MENTORSHIP_MENTEE_DETAILS_SKILLS_EMPTY;
  protected readonly improvementEmpty = MENTORSHIP_MENTEE_DETAILS_IMPROVEMENT_EMPTY;
  protected readonly notesEmpty = MENTORSHIP_MENTEE_DETAILS_NOTES_EMPTY;
  protected readonly linksEmpty = MENTORSHIP_MENTEE_DETAILS_LINKS_EMPTY;

  /**
   * Written in a rich editor, so it is HTML; a profile older than the editor may hold plain text, whose line breaks would
   * collapse. An empty answer is stored as empty tags, so emptiness is judged on the text.
   */
  protected readonly introductionHtml = computed(() => this.sanitizer.sanitize(SecurityContext.HTML, plainTextToHtml(this.details().introduction)) ?? '');
  protected readonly hasIntroduction = computed(() => mentorshipDescriptionLength(this.introductionHtml()) > 0);
}
