// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Validates the LF-wide registration template (`apps/lfx-one/content/registration/registration-template.json`, #6526) and parses
// per-event entries of the `event-registration-config` flag. The template is edited by PR, so unknown keys, unknown reuse
// modes and duplicate keys fail instead of being ignored; the flag is edited in LaunchDarkly, so a malformed entry is rejected whole.
import { z } from 'zod';

import { CVENT_ID_PATTERN, REGISTRATION_QUESTION_REUSE_MODES } from '../constants/event-registration.constants';
import { EventRegistrationConfigEntry, RegistrationTemplate, RegistrationTemplateValidationResult } from '../interfaces/event-registration.interface';

const reuse = z.enum(REGISTRATION_QUESTION_REUSE_MODES);

const questionRule = z
  .object({
    profileField: z.string().trim().min(1).nullable(),
    required: z.boolean(),
    reuse,
    sensitive: z.boolean().optional(),
  })
  .strict();

const unmappedRule = z.object({ required: z.boolean(), reuse }).strict();

/** Question keys compare case-insensitively at runtime, so two keys that differ only by case are duplicates. */
function findDuplicateKeys(keys: string[]): string[] {
  const seen = new Map<string, string>();
  const duplicates: string[] = [];
  for (const key of keys) {
    const normalized = key.trim().toLowerCase();
    const first = seen.get(normalized);
    if (first !== undefined) {
      duplicates.push(`"${key}" duplicates "${first}"`);
    } else {
      seen.set(normalized, key);
    }
  }
  return duplicates;
}

export const registrationTemplateSchema = z
  .object({
    questions: z.record(z.string().trim().min(1), questionRule),
    unmapped: unmappedRule,
  })
  .strict()
  .superRefine((template, ctx) => {
    for (const message of findDuplicateKeys(Object.keys(template.questions))) {
      ctx.addIssue({ code: 'custom', message: `question key ${message}`, path: ['questions'] });
    }
  });

/** Validates the raw registration template. Problems read `path: message`. */
export function validateRegistrationTemplate(raw: unknown): RegistrationTemplateValidationResult {
  const parsed = registrationTemplateSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, problems: parsed.error.issues.map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`) };
  }
  return { ok: true, template: parsed.data as RegistrationTemplate, problems: [] };
}

// Not strict: the flag may carry keys this reader does not use (`memberCodes`, parked with #6555).
const eventRegistrationConfigEntrySchema = z.object({
  enabled: z.boolean(),
  testersOnly: z.boolean().optional(),
  cventEventId: z.string().regex(CVENT_ID_PATTERN).optional(),
  registrationTypes: z.array(z.string().trim().min(1)).default([]),
  questions: z.record(z.string().trim().min(1), z.string().trim().min(1)).default({}),
});

/** Parses one event's entry from the `event-registration-config` flag. A malformed entry returns null instead of being partly honoured. */
export function parseEventRegistrationConfigEntry(raw: unknown): EventRegistrationConfigEntry | null {
  const parsed = eventRegistrationConfigEntrySchema.safeParse(raw);
  return parsed.success ? (parsed.data as EventRegistrationConfigEntry) : null;
}
