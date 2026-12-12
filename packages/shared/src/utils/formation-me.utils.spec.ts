// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import type { FormationItemStatus, MyFormationSummary } from '../interfaces/formation.interface';
import { formatMyFormationSubtitle, isAssignedItemOpen, summarizeMyFormationItems } from './formation-me.utils';

const formationSummary = (overrides: Partial<MyFormationSummary> = {}): MyFormationSummary => ({
  formation_uid: 'formation-1',
  project_uid: 'project-1',
  project_slug: 'acme-project',
  project_name: 'Acme Project',
  sub_stage: 'exploratory',
  sub_stage_raw: 'Formation - Exploratory',
  announcement_date: null,
  assigned_to_do: 1,
  assigned_done: 0,
  assigned_skipped: 0,
  items_done: 0,
  items_total: 2,
  gating_done: 0,
  gating_total: 1,
  blocking_item_title: null,
  blocking_item_blocked: false,
  gates_cleared: false,
  ...overrides,
});

describe('isAssignedItemOpen', () => {
  it('excludes done and skipped', () => {
    expect(isAssignedItemOpen('done')).toBe(false);
    expect(isAssignedItemOpen('skipped')).toBe(false);
  });

  it('keeps every other status', () => {
    expect(isAssignedItemOpen('not_started')).toBe(true);
    expect(isAssignedItemOpen('in_progress')).toBe(true);
    expect(isAssignedItemOpen('blocked')).toBe(true);
  });
});

describe('summarizeMyFormationItems', () => {
  const item = (status: FormationItemStatus) => ({ status });

  it('buckets every status into its subtitle count', () => {
    expect(summarizeMyFormationItems([item('not_started'), item('in_progress'), item('blocked'), item('done'), item('skipped')])).toEqual({
      assigned_to_do: 3,
      assigned_done: 1,
      assigned_skipped: 1,
    });
  });

  it('returns all-zero buckets for an empty array', () => {
    expect(summarizeMyFormationItems([])).toEqual({ assigned_to_do: 0, assigned_done: 0, assigned_skipped: 0 });
  });
});

describe('formatMyFormationSubtitle', () => {
  it('renders all three buckets joined with middle dots', () => {
    expect(formatMyFormationSubtitle({ assigned_to_do: 2, assigned_done: 1, assigned_skipped: 1 })).toBe('2 to do · 1 done · 1 skipped');
  });

  it('drops zero-count buckets instead of padding with "0 done"', () => {
    expect(formatMyFormationSubtitle({ assigned_to_do: 1, assigned_done: 0, assigned_skipped: 0 })).toBe('1 to do');
  });

  it('keeps skipped its own segment rather than folding it into done', () => {
    expect(formatMyFormationSubtitle({ assigned_to_do: 0, assigned_done: 0, assigned_skipped: 1 })).toBe('1 skipped');
  });

  it('returns an empty string when every bucket is zero', () => {
    expect(formatMyFormationSubtitle({ assigned_to_do: 0, assigned_done: 0, assigned_skipped: 0 })).toBe('');
  });
});
