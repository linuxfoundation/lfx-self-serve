// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { WeeklyBriefOwnerGroup } from './weekly-brief.interface';
import { MeetingType } from '../enums';
import { AttendanceReconciliationCandidate, AttendanceReconciliationConfidence } from './meeting.interface';

/**
 * Request interface for AI agenda generation
 */
export interface GenerateAgendaRequest {
  /**
   * Type of meeting for agenda generation.
   * Optional: the composer can reach the helper before a type is chosen, in which case the prompt
   * describes a project team meeting.
   */
  meetingType?: MeetingType;
  /** Meeting title. Optional — omitted from the prompt when the user hasn't set one yet. */
  title?: string;
  /** Name of the project for contextualized agenda. Optional, same reason as `title`. */
  projectName?: string;
  /** Additional context or specific requirements. Required when `title` is absent. */
  context?: string;
  /** Maximum characters allowed for the generated agenda. Clamped server-side to `1..MEETING_AGENDA_MAX_LENGTH`. */
  maxCharacters?: number;
}

/**
 * Response interface for AI agenda generation
 */
export interface GenerateAgendaResponse {
  /** Generated agenda content in markdown format */
  agenda: string;
  /** AI-estimated duration in minutes (30-240 range) */
  estimatedDuration: number;
}

/**
 * Request interface for AI newsletter generation
 */
export interface GenerateNewsletterRequest {
  /** Raw user-supplied content (bullets, paragraphs, links, snippets) */
  rawContent: string;
  /** Whether the newsletter is being composed in a foundation or project context */
  contextType: 'foundation' | 'project';
  /** Display name of the foundation or project (for prompt context) */
  contextName: string;
  /** Optional override for the system prompt — when omitted, the default is used */
  systemPromptOverride?: string;
}

/**
 * Response interface for AI newsletter generation
 */
export interface GenerateNewsletterResponse {
  /** Generated subject line */
  subject: string;
  /** Generated HTML body, constrained to the sanitizer's allowed tags */
  bodyHtml: string;
}

/**
 * Request interface for AI weekly-brief action-item extraction
 */
export interface ExtractActionItemsRequest {
  /** The brief's `brief_text` to extract follow-up items from */
  brief_text: string;
}

/**
 * Response interface for AI weekly-brief action-item extraction
 */
export interface ExtractActionItemsResponse {
  /** Extracted action items, empty when the brief has no actionable content */
  items: {
    /** Action item description text */
    text: string;
    /** Suggested owner role/persona for the item, when the model can infer one */
    suggested_owner_role?: string;
    /** Which side that owner is on; `community` when the model did not say */
    owner_group: WeeklyBriefOwnerGroup;
  }[];
}

/**
 * Request interface for AI-assisted attendance reconciliation — sent only for attendees the
 * deterministic pass (exact email/username/lf_user_id match) couldn't resolve.
 */
export interface ReconcileAttendeesRequest {
  attendees: {
    attendee_id: string;
    zoom_user_name?: string;
  }[];
  candidates: AttendanceReconciliationCandidate[];
}

/**
 * Response interface for AI-assisted attendance reconciliation. `matched_candidate_id` must be
 * validated by the caller against the `candidate_id`s it sent — the model can hallucinate one
 * (see AiService.reconcileAttendees). Every input `attendee_id` should appear exactly once; any
 * omitted by the model is treated as `confidence: 'none'` by the caller rather than lost.
 */
export interface ReconcileAttendeesResponse {
  matches: {
    attendee_id: string;
    matched_candidate_id: string | null;
    confidence: AttendanceReconciliationConfidence;
  }[];
}

/**
 * OpenAI chat message interface
 */
export interface OpenAIChatMessage {
  /** Role of the message sender */
  role: 'system' | 'user' | 'assistant';
  /** Content of the message */
  content: string;
}

/**
 * Which sampling parameters a model's contract accepts on the wire.
 * `temperature` sends `AI_REQUEST_CONFIG.TEMPERATURE` alone; `none` sends no sampling parameter.
 */
export type AiSamplingMode = 'temperature' | 'none';

/**
 * One row of `AI_SAMPLING_COMPATIBILITY` — the first row whose pattern matches a model name decides
 * that model's sampling mode.
 */
export interface AiSamplingCompatibilityRule {
  /** Matched against the full model name the proxy is sent */
  pattern: RegExp;
  /** Sampling parameters a matching model accepts */
  mode: AiSamplingMode;
  /** Which models the row covers, for the startup log and for readers of the table */
  family: string;
}

/**
 * The sampling fields of a chat request, as the guard emits them — spread into the request body
 */
export type AiSamplingParams = Pick<OpenAIChatRequest, 'temperature' | 'top_p'>;

/**
 * OpenAI chat completion request interface
 */
export interface OpenAIChatRequest {
  /** Model identifier */
  model: string;
  /** Array of chat messages */
  messages: OpenAIChatMessage[];
  /** Maximum tokens to generate */
  max_tokens?: number;
  /** Sampling temperature for response variability — present only when the model's sampling contract accepts it */
  temperature?: number;
  /** Nucleus sampling cutoff — never sent today; typed so the sampling guard can name it */
  top_p?: number;
  /** Response format specification */
  response_format?: {
    /** Type of response format */
    type: 'text' | 'json_object' | 'json_schema';
    /** JSON schema definition when type is json_schema */
    json_schema?: {
      /** Schema name */
      name: string;
      /** Schema description */
      description?: string;
      /** JSON schema definition */
      schema: Record<string, any>;
    };
    /** Strict mode for JSON schema validation */
    strict?: boolean;
  };
}

/**
 * OpenAI chat completion response interface
 */
export interface OpenAIChatResponse {
  /** Array of response choices */
  choices: Array<{
    /** Generated message */
    message: {
      /** Content of the generated message */
      content: string;
    };
  }>;
}
