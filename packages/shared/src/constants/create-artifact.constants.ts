// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CreatableArtifactConfig, CreatableArtifactType } from '../interfaces/create-artifact.interface';

/**
 * The Create dialog's types, in render order: the featured types (with a `featuredIcon`) as cards, then the others as a list below
 * an "OR" divider. The step-2 type field lists all of them in this order.
 */
export const CREATABLE_ARTIFACTS: CreatableArtifactConfig[] = [
  {
    type: 'meeting',
    label: 'Meeting',
    description: 'Schedule a one-time or recurring call.',
    icon: 'fa-light fa-calendar',
    featuredIcon: 'fa-duotone fa-calendar-days',
    createRoute: '/meetings/create',
  },
  {
    type: 'vote',
    label: 'Vote',
    description: 'Reach a community decision.',
    icon: 'fa-light fa-check-to-slot',
    featuredIcon: 'fa-duotone fa-check-to-slot',
    createRoute: '/votes/create',
  },
  {
    type: 'survey',
    label: 'Survey',
    description: 'Gather structured feedback.',
    icon: 'fa-light fa-clipboard-list',
    featuredIcon: 'fa-duotone fa-clipboard-list-check',
    createRoute: '/surveys/create',
  },
  {
    type: 'group',
    label: 'Group',
    description: 'Organize members around a project.',
    icon: 'fa-light fa-people-group',
    createRoute: '/groups/create',
  },
  {
    type: 'newsletter',
    label: 'Newsletter',
    description: 'Keep your community informed.',
    icon: 'fa-light fa-paper-plane',
    createRoute: '/newsletters/create',
  },
  {
    type: 'mailing-list',
    label: 'Mailing List',
    description: 'Set up project communications.',
    icon: 'fa-light fa-envelope',
    createRoute: '/mailing-lists/create',
  },
];

/**
 * Artifact types (singular `CreatableArtifactType` form) that a committee writer — not just a
 * project writer — may create against, provided a `committee_uid` is carried into the flow. Must
 * stay in sync with `COMMITTEE_WRITE_FEATURES` below, which mirrors the same set in the plural
 * `data.writeFeature` route-config vocabulary already used by `meetings.routes.ts`,
 * `surveys.routes.ts`, and `votes.routes.ts`.
 */
export const COMMITTEE_WRITE_ARTIFACT_TYPES: CreatableArtifactType[] = ['meeting', 'survey', 'vote'];

/**
 * Same set as `COMMITTEE_WRITE_ARTIFACT_TYPES`, spelled in the plural `writeFeature` vocabulary
 * that route `data` blocks and `writerGuard` already use. Derived (every entry here is a regular
 * "+s" plural of its `COMMITTEE_WRITE_ARTIFACT_TYPES` counterpart) rather than hand-maintained, so
 * the guard and the create-picker backend can't drift apart on which types allow a committee target.
 */
export const COMMITTEE_WRITE_FEATURES: readonly string[] = COMMITTEE_WRITE_ARTIFACT_TYPES.map((type) => `${type}s`);
