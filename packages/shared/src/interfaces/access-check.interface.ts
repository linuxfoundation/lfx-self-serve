// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * Access check request for a single resource
 */
export interface AccessCheckRequest {
  /** Resource type (project, meeting, committee) */
  resource: AccessCheckResourceType;
  /** Resource unique identifier */
  id: string;
  /** Access type to check (writer, viewer, etc.) */
  access: AccessCheckAccessType;
}

/**
 * Internal format for the microservice access check API
 */
export interface AccessCheckApiRequest {
  /** Array of access check strings in format "resource:id#access" */
  requests: string[];
}

/**
 * Response from the access check microservice
 */
export interface AccessCheckApiResponse {
  /** Array of result strings in format "resource:id#access@user:username\ttrue/false" */
  results: string[];
}

/**
 * Resource types
 */
export type AccessCheckResourceType =
  | 'project'
  | 'meeting'
  | 'committee'
  | 'past_meeting'
  | 'v1_meeting'
  | 'v1_past_meeting'
  | 'groupsio_service'
  | 'groupsio_mailing_list'
  | 'team'
  /** LFXV2-3029 — b2b_org, so the BFF can ask the authorizer to classify connected-component candidates instead of re-deriving the hierarchy rule locally. No access-type change needed: `writer` and `auditor` are already in the union below. */
  | 'b2b_org'
  /** #3769 — vote, so the BFF can gate vote-manager reads (e.g. reminder recipients) on `vote#writer`. */
  | 'vote'
  /** lfx-mentorship#503 — mentorship_program, so the BFF can gate the program Activity tab on `mentorship_program#auditor`. */
  | 'mentorship_program';
export type AccessCheckAccessType =
  | 'writer'
  /** `project` only: `writer or global_writer`. Staff whose access is a per-project global-team grant hold this, not bare `writer`. */
  | 'writer_guard'
  | 'viewer'
  | 'auditor'
  /** `project` only: `auditor or global_writer or global_auditor`. Every `writer_guard` holder also holds it. */
  | 'auditor_guard'
  | 'organizer'
  | 'meeting_coordinator'
  | 'host'
  /** `v1_past_meeting` only: `organizer or host`. Who may review, edit and approve a past meeting's AI summary; hosts hold it without holding `organizer`. */
  | 'summary_approver'
  | 'member'
  | 'marketing_auditor'
  | 'campaign_manager'
  | 'global_marketing_ops';
