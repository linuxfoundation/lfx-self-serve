// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * Artifact types a permitted user can create from the Create dialog.
 * Values map 1:1 to the existing creation routes (see `CREATABLE_ARTIFACTS`).
 */
export type CreatableArtifactType = 'meeting' | 'newsletter' | 'vote' | 'survey' | 'group' | 'mailing-list';

/**
 * Static, non-permission config for a creatable artifact type — drives the type choices of the
 * Create dialog and its type field.
 */
export interface CreatableArtifactConfig {
  /** Stable identifier used for filtering, routing, and test ids. */
  type: CreatableArtifactType;
  /** Row title, e.g. "Meeting". */
  label: string;
  /** Supporting copy describing what the type is for. */
  description: string;
  /** Font Awesome icon class, e.g. 'fa-light fa-calendar'. */
  icon: string;
  /** Absolute route to the existing creation flow, e.g. '/meetings/create'. */
  createRoute: string;
  /**
   * Font Awesome icon name without a style, e.g. 'fa-calendar-days', of a featured type: its card draws it in light and in duotone.
   * Absent on the types listed below the divider.
   */
  featuredIcon?: string;
}

/** What the Create dialog opens with: a page's own Create CTA passes its type and skips the type step; the sidebar passes none. */
export interface CreateArtifactDialogData {
  type?: CreatableArtifactType;
}
