// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  MARKETING_OS_BRAND_FIELD_MAX_LENGTH,
  MARKETING_OS_BRAND_FIELDS,
  MARKETING_OS_BRAND_FRAMEWORK_FIELDS,
  MARKETING_OS_BRAND_KIT_FIELDS,
  MARKETING_OS_BRAND_KIT_LISTS,
  MARKETING_OS_BRAND_KIT_MAX_BYTES,
  MARKETING_OS_BRAND_MAX_PROOF_POINTS,
  MARKETING_OS_BRAND_MAX_QUOTES,
  MARKETING_OS_BRAND_MAX_RULES,
  MARKETING_OS_BRAND_PILLAR_LIST,
} from '../constants/marketing-os.constants';
import type {
  MarketingOsBrandAsset,
  MarketingOsBrandBook,
  MarketingOsBrandBookChanges,
  MarketingOsBrandBookDraft,
  MarketingOsBrandBookEntry,
  MarketingOsBrandBookRevision,
  MarketingOsBrandBookSection,
  MarketingOsBrandBookState,
  MarketingOsBrandEditorField,
  MarketingOsBrandEditorList,
  MarketingOsBrandEditorResult,
  MarketingOsBrandEditorRow,
  MarketingOsBrandEditorValue,
  MarketingOsBrandFieldChange,
  MarketingOsBrandFramework,
  MarketingOsBrandKit,
  MarketingOsBrandPillar,
  MarketingOsBrandSwatch,
  MarketingOsBrandVersionOption,
  MarketingOsSession,
} from '../interfaces/marketing-os.interface';
import { marketingOsMatchedPassages } from './marketing-os-wording.utils';

/** Best WCAG contrast of black or white text on a `#RRGGBB` color, or `null` when the value is not one. */
export function marketingOsSwatch(name: string, value: string): MarketingOsBrandSwatch | null {
  if (!/^#[0-9a-f]{6}$/i.test(value)) return null;
  const [red, green, blue] = [1, 3, 5].map((at) => {
    const channel = parseInt(value.slice(at, at + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  const onWhite = 1.05 / (luminance + 0.05);
  const onBlack = (luminance + 0.05) / 0.05;
  const best = Math.max(onWhite, onBlack);
  return {
    name,
    value: value.toUpperCase(),
    contrast: (Math.floor(best * 10) / 10).toFixed(1),
    textOn: onBlack >= onWhite ? 'black' : 'white',
    passesAa: best >= 4.5,
  };
}

/** The address of a link or logo when it is a plain https one, otherwise `null`. */
export function marketingOsSafeUrl(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

/** A draft that starts from the approved book. Its wording is a person's, so it quotes no source. */
export function marketingOsDraftFromBook(book: MarketingOsBrandBook | null): MarketingOsBrandBookDraft {
  const field = (text: string | undefined) => ({ text: text ?? '', excerpt: null });
  const guidance = book?.guidance;
  return {
    summary: field(guidance?.summary),
    audience: field(guidance?.audience),
    voice: field(guidance?.voice),
    keyMessages: field(guidance?.keyMessages),
    terminology: field(guidance?.terminology),
    ...(guidance?.framework && { framework: guidance.framework }),
    ...(guidance?.kit && { kit: guidance.kit }),
  };
}

/** Addresses of the approved book's logos that the service can read. Any other logo is shown as a link. */
export function marketingOsReadableLogos(state: MarketingOsBrandBookState): string[] {
  const addresses = (state.current?.guidance.kit?.logos ?? []).map((logo) => logo.url);
  if (state.previewLogos) return addresses.filter((url) => state.previewLogos?.includes(url));
  return state.canDownloadLogos === true ? addresses : [];
}

/** Open for a decision: not answered yet, and made from the version that is approved now. */
export function isMarketingOsRevisionReviewable(revision: MarketingOsBrandBookRevision, current: MarketingOsBrandBook | null): boolean {
  return !revision.approvedAt && !revision.declinedAt && revision.baseId === (current?.id ?? null);
}

/** Versions for the revision selector: the approved one, the person's draft, then the rest, newest first. */
export function marketingOsVersions(state: MarketingOsBrandBookState): MarketingOsBrandVersionOption[] {
  const day = (value: string) => value.slice(0, 10);
  const options: MarketingOsBrandVersionOption[] = [];
  if (state.current) options.push({ id: state.current.id, label: `Approved ${day(state.current.approvedAt)}`, status: 'approved' });
  if (state.privateDraft) options.push({ id: state.privateDraft.id, label: `Your draft, saved ${day(state.privateDraft.updatedAt)}`, status: 'draft' });

  const rest = state.revisions.filter((revision) => revision.id !== state.current?.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  for (const revision of rest) {
    if (revision.approvedAt) {
      options.push({ id: revision.id, label: `Previously approved ${day(revision.approvedAt)}`, status: 'previous' });
    } else if (revision.declinedAt) {
      options.push({ id: revision.id, label: `Declined ${day(revision.declinedAt)}`, status: 'declined' });
    } else if (isMarketingOsRevisionReviewable(revision, state.current)) {
      options.push({ id: revision.id, label: `Needs review, sent ${day(revision.createdAt)}`, status: 'review' });
    } else {
      options.push({ id: revision.id, label: `Out of date, sent ${day(revision.createdAt)}`, status: 'outdated' });
    }
  }
  return options;
}

/** A book part by part, with every value it holds, for the page and for paper. */
export function marketingOsBookSections(draft: MarketingOsBrandBookDraft): MarketingOsBrandBookSection[] {
  const { fields, lists } = marketingOsEditorValue(draft);
  const entriesOf = (scope: string, inputs: readonly { key: string; label: string; format?: string }[]): MarketingOsBrandBookEntry[] =>
    inputs
      .map(({ key, label, format }) => ({
        label,
        value: fields[`${scope}.${key}`],
        href: format === 'url' ? marketingOsSafeUrl(fields[`${scope}.${key}`]) : null,
      }))
      .filter((entry) => entry.value);

  const chapters = MARKETING_OS_BRAND_FIELDS.filter(({ key }) => draft[key].text).map(({ key, label }) => ({
    label,
    value: draft[key].text,
    href: null,
    ...(draft[key].excerpt && { quoted: true }),
  }));
  const sections: MarketingOsBrandBookSection[] = [
    { key: 'chapters', label: 'Overview', kind: 'text', entries: chapters },
    { key: 'framework', label: 'Messaging framework', kind: 'text', entries: entriesOf('framework', MARKETING_OS_BRAND_FRAMEWORK_FIELDS) },
    listSection(MARKETING_OS_BRAND_PILLAR_LIST, lists['pillars'], draft),
    { key: 'kit', label: 'Brand details', kind: 'text', entries: entriesOf('kit', MARKETING_OS_BRAND_KIT_FIELDS) },
    ...MARKETING_OS_BRAND_KIT_LISTS.map((list) => listSection(list, lists[list.key], draft)),
  ];
  return sections.filter((section) => sectionSize(section) > 0);
}

/** What a reviewer has to look at: sections that differ from the approved book, and those that would disappear. */
export function marketingOsBookChanges(before: MarketingOsBrandBookDraft, after: MarketingOsBrandBookDraft): MarketingOsBrandBookChanges {
  // Whether a chapter quotes its source is not a change of its wording.
  const text = (section: MarketingOsBrandBookSection) => JSON.stringify(section, (key, value) => (key === 'quoted' ? undefined : value));
  const old = new Map(marketingOsBookSections(before).map((section) => [section.key, section]));
  const next = marketingOsBookSections(after);
  const kept = new Set(next.map((section) => section.key));
  return {
    changed: next.filter((section) => !old.has(section.key) || text(old.get(section.key)!) !== text(section)).map((section) => section.key),
    removed: [...old.values()].filter((section) => !kept.has(section.key)).map((section) => section.label),
  };
}

/** Nonempty fields left unchanged in a comparison, using the same labels as the diff. */
export function marketingOsUnchangedFields(before: MarketingOsBrandBookDraft, after: MarketingOsBrandBookDraft): { label: string; value: string }[] {
  const original = bookTexts(before);
  return Array.from(bookTexts(after))
    .filter(([label, field]) => sameRows(original.get(label)?.rows ?? [], field.rows))
    .map(([label, field]) => ({ label, value: field.rows.join('\n\n') }));
}

function sameRows(before: string[], after: string[]): boolean {
  return before.length === after.length && before.every((row, i) => row === after[i]);
}

/** Preserve complete values when a rewrite cannot be read as edits to matching lines. */
export function marketingOsFieldChanges(before: MarketingOsBrandBookDraft, after: MarketingOsBrandBookDraft): MarketingOsBrandFieldChange[] {
  const old = bookTexts(before);
  const next = bookTexts(after);
  const changes: MarketingOsBrandFieldChange[] = [];
  for (const label of new Set([...next.keys(), ...old.keys()])) {
    const previous = old.get(label);
    const proposed = next.get(label);
    const left = previous?.rows ?? [];
    const right = proposed?.rows ?? [];
    if (sameRows(left, right)) continue;
    const kind = proposed?.kind ?? previous?.kind;
    const passages = kind === 'text' || kind === 'list' ? marketingOsMatchedPassages(left, right) : [];
    changes.push({ label, before: left, after: right, list: kind !== 'text', passages });
  }
  return changes;
}

// ── Draft editor ────────────────────────────────────────────────────────────────

/**
 * Restore selected values directly from the approved version. Keep all unrelated data,
 * including source excerpts, asset identifiers and older pillar representations.
 */
export function marketingOsKeepApproved(
  approved: MarketingOsBrandBookDraft,
  draft: MarketingOsBrandBookDraft,
  choices: ReadonlySet<string>
): MarketingOsBrandBookDraft {
  const result = { ...draft };
  for (const field of MARKETING_OS_BRAND_FIELDS) {
    if (choices.has('Overview · ' + field.label)) result[field.key] = { text: approved[field.key].text, excerpt: null };
  }
  const restore = (target: Record<string, unknown>, original: Record<string, unknown>, key: string, label: string) => {
    if (!choices.has(label)) return;
    if (original[key] === undefined) delete target[key];
    else target[key] = original[key];
  };
  const framework = { ...draft.framework };
  const saved = asRecord(approved.framework);
  for (const field of MARKETING_OS_BRAND_FRAMEWORK_FIELDS) {
    restore(framework, saved, field.key, 'Messaging framework · ' + field.label);
  }
  restore(framework, saved, 'pillars', MARKETING_OS_BRAND_PILLAR_LIST.label);
  if (framework.pillars?.length || MARKETING_OS_BRAND_FRAMEWORK_FIELDS.some(({ key }) => asRecord(framework)[key])) {
    result.framework = { ...framework, pillars: framework.pillars ?? [] };
  } else delete result.framework;
  const kit = { ...draft.kit };
  for (const field of MARKETING_OS_BRAND_KIT_FIELDS) restore(kit, asRecord(approved.kit), field.key, 'Brand details · ' + field.label);
  for (const list of MARKETING_OS_BRAND_KIT_LISTS) restore(kit, asRecord(approved.kit), list.key, list.label);
  if (Object.keys(kit).length) result.kit = kit;
  else delete result.kit;
  return result;
}

/** The editor's working copy of a draft. */
export function marketingOsEditorValue(draft: MarketingOsBrandBookDraft): MarketingOsBrandEditorValue {
  const fields: Record<string, string> = {};
  for (const { key } of MARKETING_OS_BRAND_FIELDS) fields[`chapter.${key}`] = draft[key].text;
  const framework = asRecord(draft.framework);
  for (const { key } of MARKETING_OS_BRAND_FRAMEWORK_FIELDS) fields[`framework.${key}`] = asText(framework[key]);
  const kit = asRecord(draft.kit);
  for (const { key } of MARKETING_OS_BRAND_KIT_FIELDS) fields[`kit.${key}`] = asText(kit[key]);

  const lists: Record<string, MarketingOsBrandEditorRow[]> = { pillars: (draft.framework?.pillars ?? []).map(pillarRow) };
  for (const list of MARKETING_OS_BRAND_KIT_LISTS) {
    const items = Array.isArray(kit[list.key]) ? (kit[list.key] as unknown[]) : [];
    lists[list.key] = items.map((item) => listRow(list, item));
  }
  return { fields, lists };
}

/**
 * The draft to save, or the messages to show beside the fields. Empty fields and empty rows are left out, because the
 * service refuses them. A chapter keeps its quote from the source only while its text is untouched.
 */
export function marketingOsEditorDraft(value: MarketingOsBrandEditorValue, base: MarketingOsBrandBookDraft): MarketingOsBrandEditorResult {
  const errors: Record<string, string> = {};

  const chapters = {} as Pick<MarketingOsBrandBookDraft, (typeof MARKETING_OS_BRAND_FIELDS)[number]['key']>;
  for (const { key, label } of MARKETING_OS_BRAND_FIELDS) {
    const address = `chapter.${key}`;
    const text = (value.fields[address] ?? '').trim();
    const error = fieldError({ key, label, maxLength: MARKETING_OS_BRAND_FIELD_MAX_LENGTH, required: true }, text);
    if (error) errors[address] = error;
    chapters[key] = { text, excerpt: base[key].excerpt === text ? text : null };
  }

  const framework = frameworkFrom(value, errors);
  const kit = kitFrom(value, base.kit, errors);
  if (Object.keys(errors).length) return { draft: null, errors };
  return { draft: { ...chapters, ...(framework && { framework }), ...(kit && { kit }) }, errors };
}

/**
 * An empty row of a list.
 * @param id names the row of an identified list from the moment it is added, so saving the same text twice sends the same draft
 */
export function marketingOsEditorRow(list: MarketingOsBrandEditorList, id = ''): MarketingOsBrandEditorRow {
  const row = Object.fromEntries(list.fields.map((field) => [field.key, field.options?.[0]?.value ?? '']));
  return list.identified ? { ...row, id } : row;
}

/**
 * The inputs to draw for one row. A pillar has ten numbered inputs, so only the filled ones and the next empty one of
 * each group are shown, and the older single-text form only where it is in use.
 */
export function marketingOsVisibleFields(list: MarketingOsBrandEditorList, row: MarketingOsBrandEditorRow): MarketingOsBrandEditorField[] {
  if (list.key !== MARKETING_OS_BRAND_PILLAR_LIST.key) return [...list.fields];
  return list.fields.filter(({ key }) => {
    if (key === 'proof' || key === 'soundBites') return !!row[key];
    const [group, at] = key.split('.');
    if (at === undefined) return true;
    if (group === 'proofPoints' && row['proof']) return false;
    if (group === 'quotes' && row['soundBites']) return false;
    const index = Number(at);
    return !!row[key] || index === 0 || !!row[`${group}.${index - 1}`];
  });
}

/** The book as text by field, with a line for each row of a list. */
function bookTexts(draft: MarketingOsBrandBookDraft) {
  const texts = new Map<string, { kind: MarketingOsBrandBookSection['kind']; rows: string[] }>();
  for (const section of marketingOsBookSections(draft)) {
    const { kind, label } = section;
    switch (section.kind) {
      case 'text':
        for (const entry of section.entries) texts.set(`${label} · ${entry.label}`, { kind, rows: [entry.value] });
        break;
      case 'list':
        texts.set(label, { kind, rows: section.items });
        break;
      case 'colors':
        texts.set(label, { kind, rows: section.swatches.map(({ name, value }) => `${name}: ${value}`) });
        break;
      case 'records':
        texts.set(label, { kind, rows: section.records.map((record) => record.map(({ label, value }) => `${label}: ${value}`).join('\n')) });
        break;
    }
  }
  return texts;
}

function sectionSize(section: MarketingOsBrandBookSection): number {
  switch (section.kind) {
    case 'text':
      return section.entries.length;
    case 'list':
      return section.items.length;
    case 'records':
      return section.records.length;
    case 'colors':
      return section.swatches.length;
  }
}

function listSection(list: MarketingOsBrandEditorList, rows: MarketingOsBrandEditorRow[], draft: MarketingOsBrandBookDraft): MarketingOsBrandBookSection {
  const { key, label } = list;
  if (list.plain) return { key, label, kind: 'list', items: rows.map((row) => row[list.fields[0].key]) };
  if (key === 'colors') {
    const swatches = rows.map((row) => marketingOsSwatch(row['name'], row['value']));
    if (swatches.every((swatch) => swatch !== null)) return { key, label, kind: 'colors', swatches };
  }
  const records = rows.map((row) => {
    const entries = list.fields.filter((field) => row[field.key]).map((field) => rowEntry(field, row[field.key]));
    const replaced = key === 'assets' ? replacedAsset(draft, row['id']) : null;
    return replaced ? [...entries, { label: 'Replaces', value: replaced, href: null }] : entries;
  });
  return { key, label, kind: 'records', records };
}

function rowEntry(field: MarketingOsBrandEditorField, value: string): MarketingOsBrandBookEntry {
  return {
    // The editor's hint about how to type a date is not for readers.
    label: field.label.replace(' (YYYY-MM-DD)', ''),
    value: field.options?.find((option) => option.value === value)?.label ?? value,
    href: field.format === 'url' ? marketingOsSafeUrl(value) : null,
  };
}

function replacedAsset(draft: MarketingOsBrandBookDraft, id: string): string | null {
  const assets = draft.kit?.assets ?? [];
  const replaces = assets.find((asset) => asset.id === id)?.replaces;
  return replaces ? (assets.find((asset) => asset.id === replaces)?.label ?? replaces) : null;
}

function frameworkFrom(value: MarketingOsBrandEditorValue, errors: Record<string, string>): MarketingOsBrandFramework | undefined {
  const lines: Record<string, string> = {};
  for (const field of MARKETING_OS_BRAND_FRAMEWORK_FIELDS) readField(value, `framework.${field.key}`, field, lines, errors);

  const pillars: MarketingOsBrandPillar[] = filledRows(MARKETING_OS_BRAND_PILLAR_LIST, value).map(({ row, index }) => {
    checkRow(MARKETING_OS_BRAND_PILLAR_LIST, row, index, errors);
    const entries = (group: string, size: number) => Array.from({ length: size }, (_, at) => row[`${group}.${at}`]?.trim() ?? '').filter(Boolean);
    const proofPoints = entries('proofPoints', MARKETING_OS_BRAND_MAX_PROOF_POINTS);
    const quotes = entries('quotes', MARKETING_OS_BRAND_MAX_QUOTES);
    const proof = row['proof']?.trim();
    const soundBites = row['soundBites']?.trim();
    return {
      title: row['title']?.trim() ?? '',
      ...(row['value']?.trim() && { value: row['value'].trim() }),
      message: row['message']?.trim() ?? '',
      // The service takes one form of each, never both.
      ...(proof && { proof }),
      ...(!proof && proofPoints.length && { proofPoints }),
      ...(soundBites && { soundBites }),
      ...(!soundBites && quotes.length && { quotes }),
    };
  });
  if (!Object.keys(lines).length && !pillars.length) return undefined;
  return { ...lines, pillars };
}

function kitFrom(value: MarketingOsBrandEditorValue, base: MarketingOsBrandKit | undefined, errors: Record<string, string>): MarketingOsBrandKit | undefined {
  const kit: Record<string, unknown> = {};
  for (const field of MARKETING_OS_BRAND_KIT_FIELDS) readField(value, `kit.${field.key}`, field, kit, errors);
  for (const list of MARKETING_OS_BRAND_KIT_LISTS) {
    const rows = filledRows(list, value);
    if (!rows.length) continue;
    kit[list.key] = rows.map(({ row, index }) => {
      checkRow(list, row, index, errors);
      if (list.plain) return row[list.fields[0].key].trim();
      return recordFrom(list, row);
    });
  }
  keepReplacements(kit, base);
  checkKit(kit, value, errors);
  return Object.keys(kit).length ? (kit as MarketingOsBrandKit) : undefined;
}

/** `replaces` has no input here, so it is carried over while the asset it names is still in the book. */
function keepReplacements(kit: Record<string, unknown>, base: MarketingOsBrandKit | undefined): void {
  const assets = kit['assets'] as MarketingOsBrandAsset[] | undefined;
  if (!assets) return;
  const known = new Set(assets.map((asset) => asset.id));
  for (const asset of assets) {
    const replaces = base?.assets?.find((item) => item.id === asset.id)?.replaces;
    if (replaces && known.has(replaces)) asset.replaces = replaces;
  }
}

function checkKit(kit: Record<string, unknown>, value: MarketingOsBrandEditorValue, errors: Record<string, string>): void {
  const ruleCount = ((kit['rules'] as string[] | undefined)?.length ?? 0) + ((kit['lookupRules'] as string[] | undefined)?.length ?? 0);
  if (ruleCount > MARKETING_OS_BRAND_MAX_RULES) errors['rules'] = `A Brand Book can hold ${MARKETING_OS_BRAND_MAX_RULES} rules in total.`;
  for (const { row, index } of filledRows(listOf('assets'), value)) {
    if (!row['url']?.trim() && !row['text']?.trim()) errors[`assets.${index}.url`] = 'Add an address or the approved copy.';
  }
  for (const { row, index } of filledRows(listOf('claims'), value)) {
    if (row['verifiedOn']?.trim() > row['expiresOn']?.trim()) errors[`claims.${index}.expiresOn`] = 'Use a later end date.';
  }
  if (new TextEncoder().encode(JSON.stringify(kit)).length > MARKETING_OS_BRAND_KIT_MAX_BYTES) {
    errors['kit'] = 'The brand details are too long. Shorten some of them.';
  }
}

function listOf(key: string): MarketingOsBrandEditorList {
  return MARKETING_OS_BRAND_KIT_LISTS.find((list) => list.key === key)!;
}

function recordFrom(list: MarketingOsBrandEditorList, row: MarketingOsBrandEditorRow): Record<string, unknown> {
  const record: Record<string, unknown> = list.identified ? { id: row['id'] } : {};
  for (const field of list.fields) {
    const text = row[field.key]?.trim();
    if (!text) continue;
    if (field.format === 'color') record[field.key] = text.toUpperCase();
    else if (field.format === 'clear-space') record[field.key] = Number(text);
    else record[field.key] = text;
  }
  return record;
}

/** Rows with something typed in them. A fixed choice alone does not count, because it has a value from the start. */
function filledRows(list: MarketingOsBrandEditorList, value: MarketingOsBrandEditorValue): { row: MarketingOsBrandEditorRow; index: number }[] {
  return (value.lists[list.key] ?? [])
    .map((row, index) => ({ row, index }))
    .filter(({ row }) => list.fields.some((field) => !field.options && row[field.key]?.trim()));
}

function checkRow(list: MarketingOsBrandEditorList, row: MarketingOsBrandEditorRow, index: number, errors: Record<string, string>): void {
  for (const field of list.fields) {
    const error = fieldError(field, row[field.key]?.trim() ?? '');
    if (error) errors[`${list.key}.${index}.${field.key}`] = error;
  }
}

function readField(
  value: MarketingOsBrandEditorValue,
  address: string,
  field: MarketingOsBrandEditorField,
  target: Record<string, unknown>,
  errors: Record<string, string>
): void {
  const text = (value.fields[address] ?? '').trim();
  const error = fieldError(field, text);
  if (error) errors[address] = error;
  if (text) target[field.key] = text;
}

function fieldError(field: MarketingOsBrandEditorField, text: string): string | null {
  if (!text) return field.required ? `Enter ${field.label.toLowerCase()}.` : null;
  if (text.length > field.maxLength) return `Use ${field.maxLength} characters or fewer.`;
  switch (field.format) {
    case 'color':
      return /^#[0-9a-f]{6}$/i.test(text) ? null : 'Use a hex value such as #1A2B3C.';
    case 'url':
      return marketingOsSafeUrl(text) ? null : 'Use an address that starts with https://.';
    case 'date':
      return isCalendarDay(text) ? null : 'Use a date such as 2026-01-31.';
    case 'clear-space':
      return /^[1-9]\d{0,2}$/.test(text) && Number(text) <= 199 ? null : 'Use a whole number from 1 to 199.';
    default:
      return null;
  }
}

function isCalendarDay(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text);
}

function pillarRow(pillar: MarketingOsBrandPillar): MarketingOsBrandEditorRow {
  const row = marketingOsEditorRow(MARKETING_OS_BRAND_PILLAR_LIST);
  for (const key of ['title', 'value', 'message', 'proof', 'soundBites'] as const) row[key] = pillar[key] ?? '';
  pillar.proofPoints?.forEach((text, at) => (row[`proofPoints.${at}`] = text));
  pillar.quotes?.forEach((text, at) => (row[`quotes.${at}`] = text));
  return row;
}

function listRow(list: MarketingOsBrandEditorList, item: unknown): MarketingOsBrandEditorRow {
  if (list.plain) return { [list.fields[0].key]: asText(item) };
  const record = asRecord(item);
  const row = Object.fromEntries(list.fields.map((field) => [field.key, asText(record[field.key])]));
  return list.identified ? { ...row, id: asText(record['id']) } : row;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function asText(value: unknown): string {
  return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
}

/** Whether the project has a Brand Book turned on. The service says so in every session, so anything but `true` means no. */
export function marketingOsHasBrandBook(session: Partial<MarketingOsSession> | null): boolean {
  return session?.features?.brand === true;
}

/** Whether the project has approvals turned on. As with the Brand Book, anything but `true` means no. */
export function marketingOsHasApprovals(session: Partial<MarketingOsSession> | null): boolean {
  return session?.features?.approvals === true;
}

/** The gateway also enforces administrator access on each read, check and change. */
export function marketingOsHasModelSettings(session: Partial<MarketingOsSession> | null): boolean {
  return session?.role === 'admin' && session.features?.modelSettings === true;
}

/** Whether the caller can open foundation model usage and spend ceilings. */
export function marketingOsHasModelUsage(session: Partial<MarketingOsSession> | null): boolean {
  return session?.role === 'admin' && session.features?.usage === true;
}

/** Whether the caller holds an administrative Marketing OS role (`admin` or `marketing_admin`). */
export function marketingOsCanAccessAdmin(session: Partial<MarketingOsSession> | null): boolean {
  return session?.role === 'admin' || session?.role === 'marketing_admin';
}

/** A positive list, as in v2 approved-materials. Never search private input, source excerpts or discouraged wording. */
export function marketingOsApprovedMaterials(book: MarketingOsBrandBookDraft, today: string) {
  const { kit, framework } = book;
  const copy: { label: string; text: string }[] = [];
  const add = (label: string, text?: string) => {
    if (text?.trim()) copy.push({ label, text });
  };
  const claims = kit?.claims?.filter((c) => c.verifiedOn <= today && today <= c.expiresOn) ?? [];
  add('Tagline', framework?.tagline);
  add('Short introduction', book.summary.text);
  add('Boilerplate', kit?.boilerplate);
  kit?.audiences?.forEach((a) => add('Audience · ' + a.name, a.description));
  kit?.copy?.forEach((a) => add('Audience · ' + a.audience + ' · ' + a.purpose, a.text));
  claims.forEach((c) => add('Proof · ' + c.source + ' · ' + c.verifiedOn + ' – ' + c.expiresOn, c.text));
  add('Vision', framework?.vision);
  add('Mission', framework?.mission);
  add('Positioning', framework?.positioning);
  add('Products', kit?.products);
  kit?.features?.forEach((a) => add('Feature · ' + a.name, a.description));
  framework?.pillars.forEach((p) => {
    add('Key message · ' + p.title, p.message);
    add('Value proposition · ' + p.title, p.value);
    [p.proof, ...(p.proofPoints ?? [])].forEach((text) => add('Proof point · ' + p.title, text));
    [p.soundBites, ...(p.quotes ?? [])].forEach((text) => add('Sound bite · ' + p.title, text));
  });
  kit?.examples?.forEach((a) => add('Writing example', a.after));
  kit?.vocabulary?.forEach((a) => add('Preferred wording', a.use));
  kit?.colors?.forEach((a) => add('Color · ' + a.name, a.value));
  kit?.fonts?.forEach((a) => add('Font · ' + a.name, a.family));
  [...(kit?.rules ?? []), ...(kit?.lookupRules ?? [])].forEach((rule) => add('Rule', rule));

  // A managed address follows its own terms even if it is also listed as an ordinary logo.
  const managed = new Set(kit?.assets?.map((a) => a.url));
  const replaced = new Set(kit?.assets?.map((a) => a.replaces));
  const assets = (kit?.assets ?? []).filter((a) => !replaced.has(a.id) && (!a.expiresOn || a.expiresOn >= today));
  const links = (kit?.links ?? []).filter((a) => !managed.has(a.url) && marketingOsSafeUrl(a.url) && /\btemplates?\b/i.test(a.label));
  const logos = (kit?.logos ?? []).filter((a) => !managed.has(a.url) && marketingOsSafeUrl(a.url));
  const sharedLogos = [...logos];
  for (const asset of assets) {
    const { url, label, usage, kind } = asset;
    if (!url || !marketingOsSafeUrl(url)) continue;
    if ((usage === 'unrestricted' || usage === 'media-kit') && (kind === 'logo' || kind === 'lockup')) sharedLogos.push({ url, label });
    if (usage !== 'unrestricted') continue;
    if (kind === 'template') links.push({ url, label });
    if (kind === 'logo') logos.push({ url, label });
  }
  return { copy, logos, links, assets, claims, sharedLogos };
}
