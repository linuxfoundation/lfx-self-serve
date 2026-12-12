// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { TagSeverity } from './components.interface';
import type { FormationPipelineStage } from './formation-pipeline.interface';

/**
 * How complete a My Formations read is. `partial` means a membership source failed, so the list may be missing formations; with no rows
 * it must not read as "no formations yet". `unavailable` means nothing could be read.
 */
export type MyFormationsState = 'complete' | 'partial' | 'unavailable';

/** One project in formation (Draft, Exploratory, Engaged or On hold) the caller belongs to, as `GET /api/user/formations` serves it. */
export interface MyFormationRow {
  uid: string;
  slug: string;
  name: string;
  stage: FormationPipelineStage;
  /** Expected launch (`project_settings.announcement_date`); `null` when unset or when the caller cannot read the project's settings. */
  announcement_date: string | null;
  /** RFC3339 start of the project's next upcoming meeting the caller can see; `null` when there is none. */
  next_meeting_start: string | null;
}

/** Response body for `GET /api/user/formations`. */
export interface MyFormationsResponse {
  formations: MyFormationRow[];
  state: MyFormationsState;
}

/** A {@link MyFormationRow} with the strings the My Formations table renders, so the template calls no functions. */
export interface DecoratedMyFormationRow extends MyFormationRow {
  stageLabel: string;
  stageSeverity: TagSeverity;
  launchLabel: string;
  launchRelativeLabel: string;
  launchOverdue: boolean;
  nextMeetingLabel: string;
  openAriaLabel: string;
}

/** A project in formation, as resolved from the caller's direct grants or group seats before enrichment. */
export type MyFormationProjectRef = Pick<MyFormationRow, 'uid' | 'slug' | 'name' | 'stage'>;
