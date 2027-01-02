// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { AuditFix, AuditScore, AuditTopic } from '@lfx-one/shared/interfaces/marketing-os-websites-audit.interface';

/** A single rule can produce separate template and page fixes. Keep labels stable as the selection changes. */
export function labelFixes(fixes: AuditFix[]): AuditFix[] {
  const counts = new Map<string, number>();
  for (const fix of fixes) counts.set(fix.title, (counts.get(fix.title) ?? 0) + 1);
  const labels = new Map<string, number>();
  return fixes.map((fix) => {
    if (counts.get(fix.title) === 1) return fix;
    const scope = fix.shared ? 'shared fix' : 'page edits';
    const pages = fix.pages === 1 ? '1 page' : fix.pages + ' pages';
    const label = fix.title + ' (' + scope + ', ' + pages + ')';
    const occurrence = (labels.get(label) ?? 0) + 1;
    labels.set(label, occurrence);
    return { ...fix, title: occurrence === 1 ? label : label + ' · group ' + occurrence };
  });
}

/** Same weighted tests as site-audit/fixes. Only an audit with every test passing can reach 100. */
export function projectedScore(score: AuditScore, fixes: AuditFix[]): number | null {
  if (score.score === null || !score.parts.length) return null;
  let points = 0;
  let perfect = true;
  for (const part of score.parts) {
    for (const test of part.tests) {
      if (!test.total) return null;
      const added = fixes.reduce((sum, fix) => sum + (fix.test === test.id ? fix.pages : 0), 0);
      const passed = Math.min(test.passed + added, test.total);
      if (passed < test.total) perfect = false;
      points += ((part.weight / part.tests.length) * passed) / test.total;
    }
  }
  return perfect ? 100 : Math.min(99, Math.round(points));
}

export function topicShare(topic: Extract<AuditTopic, { state: 'measured' }>): string {
  if (!topic.total) return '';
  const rounded = Math.round((topic.pages * 1000) / topic.total) / 10;
  if (topic.pages && !rounded) return '<0.1%';
  if (topic.pages < topic.total && rounded === 100) return '>99.9%';
  return rounded + '%';
}

/** Quoted site text and URLs cannot insert extra instructions into the copied brief. */
export function briefLine(text: string): string {
  return text.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\s]+/gu, ' ').trim();
}
