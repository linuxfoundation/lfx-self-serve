// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Pure matching for the LF-wide registration template (#6532): Cvent question -> template key, Cvent registration type ->
// public / internal. Shared by registration setup and the coverage script so both run the same rules.
import {
  CventQuestion,
  CventRegistrationType,
  RegistrationTemplate,
  RegistrationTemplateQuestion,
  RegistrationTypeClass,
} from '../interfaces/event-registration.interface';

/** Lower case, anything that is not a letter or digit (punctuation, merge-tag braces) reduced to single spaces. */
export function normalizeRegistrationText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * The template key for a Cvent question, or null. The event's own question map (`overrides`, Cvent question id -> key) wins,
 * then codes across every key, then exact text, then contained text; within a pass the template's key order decides.
 */
export function matchRegistrationQuestion(
  question: Pick<CventQuestion, 'id' | 'code' | 'text'>,
  template: RegistrationTemplate,
  overrides: Record<string, string> = {}
): string | null {
  const keys = Object.keys(template.questions);

  const overrideKey = Object.entries(overrides).find(([id]) => id.toLowerCase() === question.id.toLowerCase())?.[1];
  if (overrideKey) {
    const known = keys.find((key) => key.toLowerCase() === overrideKey.toLowerCase());
    if (known) return known;
  }

  const code = question.code?.trim().toLowerCase();
  if (code) {
    const byCode = keys.find((key) => template.questions[key].match.codes.some((candidate) => candidate.toLowerCase() === code));
    if (byCode) return byCode;
  }

  const text = normalizeRegistrationText(question.text);
  if (text.length === 0) return null;
  const byExact = keys.find((key) => template.questions[key].match.textExact.includes(text));
  if (byExact) return byExact;
  return keys.find((key) => template.questions[key].match.textContains.some((pattern) => text.includes(pattern))) ?? null;
}

/** The template rule for a key, resolved case-insensitively. */
export function findTemplateQuestion(template: RegistrationTemplate, key: string): RegistrationTemplateQuestion | undefined {
  const known = Object.keys(template.questions).find((candidate) => candidate.toLowerCase() === key.toLowerCase());
  return known ? template.questions[known] : undefined;
}

/** Name and code as written, so a parenthetical such as "Attendee (Speaker)" still counts for the internal check. */
function fullIdentities(type: Pick<CventRegistrationType, 'name' | 'code'>): string[] {
  return [type.name, type.code].map(normalizeRegistrationText).filter((value) => value.length > 0);
}

/** Name and code without parentheticals, for public matching only ("Attendee (Credit Transfer)" is still an Attendee). */
function typeIdentities(type: Pick<CventRegistrationType, 'name' | 'code'>): string[] {
  return [type.name, type.code].map((value) => normalizeRegistrationText(value.replace(/\([^)]*\)/g, ' '))).filter((value) => value.length > 0);
}

/** Public entries are strict (equal, or a prefix followed by a space: "Day Pass Thursday"), so a type only gets offered by looking like a public one. */
function matchesPublicEntry(type: Pick<CventRegistrationType, 'name' | 'code'>, entry: string): boolean {
  const wanted = normalizeRegistrationText(entry);
  return typeIdentities(type).some((identity) => identity === wanted || identity.startsWith(`${wanted} `));
}

/**
 * Internal entries match as whole words anywhere in the full normalized name or code, parentheticals included, so "Attendee Speaker",
 * "Attendee (Speaker)" and "Corporate (LF Staff)" are internal, not public by prefix.
 */
function matchesInternalEntry(type: Pick<CventRegistrationType, 'name' | 'code'>, entry: string): boolean {
  const wanted = ` ${normalizeRegistrationText(entry)} `;
  return fullIdentities(type).some((identity) => ` ${identity} `.includes(wanted));
}

/** Whether a Cvent registration type is public, internal, or in neither list. Internal wins; unlisted types are never offered. */
export function classifyRegistrationType(type: Pick<CventRegistrationType, 'name' | 'code'>, template: RegistrationTemplate): RegistrationTypeClass {
  if (template.registrationTypes.internal.some((entry) => matchesInternalEntry(type, entry))) return 'internal';
  if (template.registrationTypes.public.some((entry) => matchesPublicEntry(type, entry))) return 'public';
  return 'unlisted';
}

/** Whether a public type continues on Cvent when the event carries a handoff question. */
export function isHandoffRegistrationType(type: Pick<CventRegistrationType, 'name' | 'code'>, template: RegistrationTemplate): boolean {
  return template.registrationTypes.handoff.some((entry) => matchesPublicEntry(type, entry));
}

/** Whether a question's `showForTypes` rule lets it appear for this registration type. No rule (or an empty one) means every type. */
export function questionAppliesToRegistrationType(showForTypes: string[] | undefined, type: Pick<CventRegistrationType, 'name' | 'code'>): boolean {
  if (!showForTypes || showForTypes.length === 0) return true;
  return showForTypes.some((entry) => matchesPublicEntry(type, entry));
}
