#!/usr/bin/env node
// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Dev tool, not part of the app bundle: runs the LF-wide registration template (content/registration/registration-template.json)
// over the Cvent question matrix and registration-type exports and prints a markdown coverage report (#6532).
//
//   node apps/lfx-one/scripts/dev-template-coverage.mjs <cvent-question-matrix.csv> [cvent-regtypes-fees.csv] [--out report.md]
//
// The CSVs hold questions, choices and registration types only (no attendee data) and are never committed. Matching uses the
// same functions registration setup runs (packages/shared/src/server), so this report is what production would do. The shared
// package ships extensionless TypeScript imports that plain Node cannot load, so the script bundles those sources in memory with
// esbuild (a declared devDependency of apps/lfx-one, pinned to the version the lockfile already resolved) instead of importing the built package.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { build } from 'esbuild';

const SHARED_SRC = resolve(import.meta.dirname, '..', '..', '..', 'packages', 'shared', 'src');

async function loadShared() {
  const bundle = await build({
    stdin: {
      contents: `export { classifyRegistrationType, matchRegistrationQuestion, validateRegistrationTemplate } from './server/index';
export { CVENT_FILE_UPLOAD_QUESTION_TYPE, REGISTRATION_QUESTION_SOURCES } from './constants/event-registration.constants';`,
      resolveDir: SHARED_SRC,
      loader: 'ts',
    },
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    logLevel: 'error',
  });
  const code = bundle.outputFiles[0].text;
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
}

const { classifyRegistrationType, matchRegistrationQuestion, validateRegistrationTemplate, CVENT_FILE_UPLOAD_QUESTION_TYPE, REGISTRATION_QUESTION_SOURCES } = await loadShared();

const TEMPLATE_PATH = resolve(import.meta.dirname, '..', 'content', 'registration', 'registration-template.json');

/** Minimal RFC 4180 reader: quoted fields, doubled quotes, embedded newlines. Returns objects keyed by the header row. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') {
        quoted = false;
      } else {
        field += c;
      }
    } else if (c === '"') {
      quoted = true;
    } else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else {
      field += c;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  const [header, ...body] = rows;
  return body.map((cells) => Object.fromEntries(header.map((name, index) => [name, cells[index] ?? ''])));
}

function loadTemplate() {
  const result = validateRegistrationTemplate(JSON.parse(readFileSync(TEMPLATE_PATH, 'utf8')));
  if (!result.ok) {
    console.error(`Template invalid:\n${result.problems.join('\n')}`);
    process.exit(1);
  }
  return result.template;
}

/** Classifies one CSV row against the template. */
export function classifyQuestion(row, template) {
  const question = { id: `${row.event}|${row.question_text}`, code: row.code.trim() || null, text: row.question_text };
  const key = matchRegistrationQuestion(question, template);
  if (!key) {
    const handoff = row.type === CVENT_FILE_UPLOAD_QUESTION_TYPE;
    return { key: null, outcome: 'unmatched', source: template.unmapped.source, handoff, shown: template.unmapped.visibility === 'show' };
  }
  const rule = template.questions[key];
  return {
    key,
    outcome: rule.visibility === 'show' ? 'shown' : 'hidden',
    source: rule.source,
    handoff: rule.handoff === true || row.type === CVENT_FILE_UPLOAD_QUESTION_TYPE,
    typeLimited: Array.isArray(rule.showForTypes) && rule.showForTypes.length > 0,
    shown: rule.visibility === 'show',
  };
}

export function buildReport(questionRows, typeRows, template) {
  const events = [...new Set(questionRows.map((row) => row.event))];
  const out = [];
  out.push('## Registration template coverage', '');
  out.push(`${questionRows.length} questions, ${events.length} events, ${Object.keys(template.questions).length} template keys.`, '');
  out.push('| Event | Questions | Shown | Hidden | Unmatched | profile | remembered | derived | ask | Handoff |');
  out.push('|---|---|---|---|---|---|---|---|---|---|');
  const unmatched = [];
  const matchedKeys = new Set();
  for (const event of events) {
    const rows = questionRows.filter((row) => row.event === event);
    const results = rows.map((row) => ({ row, ...classifyQuestion(row, template) }));
    for (const result of results) {
      if (result.key) matchedKeys.add(result.key);
      if (result.outcome === 'unmatched') unmatched.push(result.row);
    }
    const count = (outcome) => results.filter((result) => result.outcome === outcome).length;
    const bySource = REGISTRATION_QUESTION_SOURCES.map((source) => results.filter((result) => result.shown && result.source === source).length);
    const handoff = results.filter((result) => result.shown && result.handoff).length;
    out.push(`| ${event} | ${rows.length} | ${count('shown')} | ${count('hidden')} | ${count('unmatched')} | ${bySource.join(' | ')} | ${handoff} |`);
  }
  out.push('', 'Shown and unmatched-shown questions count once in the source columns (unmatched take the `unmapped` default). Handoff counts shown questions LFX cannot render natively.', '');

  out.push(`### Unmatched questions (${unmatched.length})`, '', '| Event | Code | Type | Question |', '|---|---|---|---|');
  for (const row of unmatched) {
    out.push(`| ${row.event} | ${row.code || ''} | ${row.type} | ${row.question_text.replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\s+/g, ' ').slice(0, 140)} |`);
  }

  const unusedKeys = Object.entries(template.questions).filter(([key, rule]) => !matchedKeys.has(key) && (rule.match.codes.length > 0 || rule.match.textExact.length > 0 || rule.match.textContains.length > 0));
  out.push('', `### Template keys that matched no question (${unusedKeys.length})`, '', unusedKeys.map(([key]) => `\`${key}\``).join(', ') || 'none', '');

  const kube = events.find((event) => /kubecon eu 2027$/i.test(event.trim()));
  if (kube) {
    // A question limited to one registration type (the Individual attestation) is not asked of a person on another type.
    const results = questionRows.filter((row) => row.event === kube).map((row) => classifyQuestion(row, template)).filter((result) => result.shown && !result.typeLimited);
    const contactFields = Object.entries(template.questions).filter(([, rule]) => rule.visibility === 'show' && rule.source === 'profile' && rule.match.codes.length === 0 && rule.match.textExact.length === 0 && rule.match.textContains.length === 0);
    const asked = results.filter((result) => result.source === 'ask');
    const askedNative = asked.filter((result) => !result.handoff);
    const nativeFields = contactFields.length + results.filter((result) => !result.handoff).length;
    out.push(
      `### ${kube}: returning person`,
      '',
      `${contactFields.length + results.length} fields: ${contactFields.length} contact fields from the profile (not Cvent questions) plus ${results.length} shown questions (type-limited questions such as the Individual attestation excluded). Asked fresh (source ask): ${asked.length} of ${contactFields.length + results.length}. Without the ${asked.length - askedNative.length} handoff questions (Academic proof, never shown to other types): ${askedNative.length} of ${nativeFields}. Required consents count as asked.`,
      ''
    );
  }

  if (typeRows) {
    const counts = { public: [], internal: [], unlisted: [] };
    for (const row of typeRows) {
      if (!row.reg_type) continue;
      counts[classifyRegistrationType({ name: row.reg_type, code: row.code }, template)].push(row);
    }
    out.push('### Registration types', '', `${counts.public.length} public, ${counts.internal.length} internal, ${counts.unlisted.length} unlisted (never offered unless an event adds them).`, '');
    const names = (rows) => [...new Set(rows.map((row) => row.reg_type))].sort().join(', ');
    out.push(`Unlisted: ${names(counts.unlisted) || 'none'}`, '');
  }
  return out.join('\n');
}

function main() {
  const args = process.argv.slice(2);
  const outIndex = args.indexOf('--out');
  const outFile = outIndex >= 0 ? args.splice(outIndex, 2)[1] : null;
  const [questionsCsv, typesCsv] = args;
  if (!questionsCsv) {
    console.error('usage: dev-template-coverage.mjs <cvent-question-matrix.csv> [cvent-regtypes-fees.csv] [--out report.md]');
    process.exit(2);
  }
  const template = loadTemplate();
  const report = buildReport(parseCsv(readFileSync(questionsCsv, 'utf8')), typesCsv ? parseCsv(readFileSync(typesCsv, 'utf8')) : null, template);
  if (outFile) writeFileSync(outFile, `${report}\n`);
  console.log(report);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
