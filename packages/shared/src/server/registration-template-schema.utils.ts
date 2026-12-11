// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Validates the LF-wide registration template (`apps/lfx-one/content/registration/registration-template.json`, #6532) and parses
// per-event entries of the `event-registration-config` flag. The template is edited by PR, so unknown keys, unknown enum
// values, duplicate keys, and codes, exact texts or orders claimed by two keys fail instead of being ignored; the flag is edited in LaunchDarkly, so a malformed entry is rejected whole.
import { z } from 'zod';

import {
  CVENT_ID_PATTERN,
  REGISTRATION_QUESTION_GROUPS,
  REGISTRATION_QUESTION_SOURCES,
  REGISTRATION_QUESTION_VISIBILITIES,
} from '../constants/event-registration.constants';
import { LFX_EVENT_ID_PATTERN } from '../constants/events.constants';
import { SHARE_KIT_SLUG_PATTERN } from '../constants/share-kit.constants';
import { EventRegistrationConfigEntry, RegistrationTemplate, RegistrationTemplateValidationResult } from '../interfaces/event-registration.interface';
import { normalizeRegistrationText } from './registration-template-match.utils';

const visibility = z.enum(REGISTRATION_QUESTION_VISIBILITIES);
const source = z.enum(REGISTRATION_QUESTION_SOURCES);
const group = z.enum(REGISTRATION_QUESTION_GROUPS);

/**
 * A record key: non-empty and exactly as typed. Keys are never trimmed (a trimming key schema would collapse `"dietary"` and
 * `" dietary "` into one entry and silently overwrite a rule before any duplicate check runs), so surrounding whitespace is
 * rejected. Used where only a yes/no answer is needed (the flag parser); the template reports the offending key by name.
 */
const recordKey = z
  .string()
  .min(1)
  .refine((key) => key === key.trim(), 'must not have leading or trailing whitespace');

/** A text pattern is compared against normalized question text, so it must already be normalized or it could never match. */
const textPattern = z
  .string()
  .min(1)
  .refine(
    (pattern) => pattern === normalizeRegistrationText(pattern) && pattern.length > 0,
    'must be normalized: lower case, letters and digits separated by single spaces'
  );

const code = z
  .string()
  .min(1)
  .refine((value) => value === value.trim(), 'must not have leading or trailing whitespace');

const typeEntry = z
  .string()
  .trim()
  .min(1)
  .refine((entry) => normalizeRegistrationText(entry).length > 0, 'must contain a letter or digit');

const matchRule = z
  .object({
    codes: z.array(code).default([]),
    textExact: z.array(textPattern).default([]),
    textContains: z.array(textPattern).default([]),
  })
  .strict();

const questionRule = z
  .object({
    visibility,
    source,
    required: z.boolean(),
    order: z.number().int().min(0),
    group,
    label: z.string().trim().min(1),
    sensitive: z.boolean().optional(),
    match: matchRule,
    legalTextRef: z.string().trim().min(1).optional(),
    handoff: z.boolean().optional(),
    showForTypes: z.array(typeEntry).min(1).optional(),
  })
  .strict()
  .superRefine((rule, ctx) => {
    if (rule.visibility === 'hide' && rule.required) {
      ctx.addIssue({ code: 'custom', message: 'a hidden question cannot be required', path: ['required'] });
    }
    if (rule.visibility === 'hide' && rule.handoff) {
      ctx.addIssue({ code: 'custom', message: 'a hidden question cannot hand off', path: ['handoff'] });
    }
    if (rule.visibility === 'hide' && rule.showForTypes) {
      ctx.addIssue({ code: 'custom', message: 'a hidden question cannot name registration types', path: ['showForTypes'] });
    }
    if (rule.legalTextRef !== undefined && rule.group !== 'agreements') {
      ctx.addIssue({ code: 'custom', message: 'legalTextRef is only allowed on questions in the agreements group', path: ['legalTextRef'] });
    }
  });

const unmappedRule = z
  .object({ visibility, required: z.boolean(), source })
  .strict()
  .superRefine((rule, ctx) => {
    if (rule.visibility === 'hide' && rule.required) {
      ctx.addIssue({ code: 'custom', message: 'a hidden question cannot be required', path: ['required'] });
    }
  });

const registrationTypesRule = z
  .object({
    public: z.array(typeEntry),
    internal: z.array(typeEntry),
    handoff: z.array(typeEntry),
  })
  .strict()
  .superRefine((types, ctx) => {
    const publicSet = new Set(types.public.map(normalizeRegistrationText));
    const internalSet = new Set(types.internal.map(normalizeRegistrationText));
    for (const entry of types.public) {
      if (internalSet.has(normalizeRegistrationText(entry))) {
        ctx.addIssue({ code: 'custom', message: `registration type "${entry}" is listed as both public and internal`, path: ['public'] });
      }
    }
    for (const entry of types.handoff) {
      if (!publicSet.has(normalizeRegistrationText(entry))) {
        ctx.addIssue({ code: 'custom', message: `handoff registration type "${entry}" must also be listed as public`, path: ['handoff'] });
      }
    }
  });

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
    questions: z.record(z.string().min(1), questionRule),
    unmapped: unmappedRule,
    registrationTypes: registrationTypesRule,
  })
  .strict()
  .superRefine((template, ctx) => {
    // Keys are kept exactly as typed (see `recordKey`), so whitespace is reported here with the key named.
    for (const key of Object.keys(template.questions)) {
      if (key !== key.trim()) {
        ctx.addIssue({ code: 'custom', message: `question key ${JSON.stringify(key)} must not have leading or trailing whitespace`, path: ['questions'] });
      }
    }
    for (const message of findDuplicateKeys(Object.keys(template.questions))) {
      ctx.addIssue({ code: 'custom', message: `question key ${message}`, path: ['questions'] });
    }
    // Codes, exact texts and orders must identify one key, or matching and ordering would depend on file order.
    const claimed = new Map<string, string>();
    const orders = new Map<number, string>();
    for (const [key, rule] of Object.entries(template.questions)) {
      const identities = [...rule.match.codes.map((value) => `code:${value.toLowerCase()}`), ...rule.match.textExact.map((value) => `text:${value}`)];
      for (const identity of identities) {
        const owner = claimed.get(identity);
        if (owner !== undefined && owner !== key) {
          ctx.addIssue({ code: 'custom', message: `${identity} is matched by both "${owner}" and "${key}"`, path: ['questions', key, 'match'] });
        }
        claimed.set(identity, key);
      }
      const sameOrder = orders.get(rule.order);
      if (sameOrder !== undefined) {
        ctx.addIssue({ code: 'custom', message: `order ${rule.order} is used by both "${sameOrder}" and "${key}"`, path: ['questions', key, 'order'] });
      } else {
        orders.set(rule.order, key);
      }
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
  slug: z.string().regex(SHARE_KIT_SLUG_PATTERN).optional(),
  enabled: z.boolean(),
  testersOnly: z.boolean().optional(),
  cventEventId: z.string().regex(CVENT_ID_PATTERN).optional(),
  lfxEventId: z.string().regex(LFX_EVENT_ID_PATTERN).optional(),
  // Cosmetic fields for the Me lens card: a bad value is dropped, never allowed to disable the event's registration.
  name: z.string().trim().min(1).max(200).optional().catch(undefined),
  startDate: z.string().trim().min(1).max(40).optional().catch(undefined),
  endDate: z.string().trim().min(1).max(40).optional().catch(undefined),
  location: z.string().trim().min(1).max(200).optional().catch(undefined),
  registrationTypes: z.array(z.string().trim().min(1)).default([]),
  questions: z.record(recordKey, z.string().trim().min(1)).default({}),
});

/** Parses one event's entry from the `event-registration-config` flag. A malformed entry returns null instead of being partly honoured. */
export function parseEventRegistrationConfigEntry(raw: unknown): EventRegistrationConfigEntry | null {
  const parsed = eventRegistrationConfigEntrySchema.safeParse(raw);
  return parsed.success ? (parsed.data as EventRegistrationConfigEntry) : null;
}
