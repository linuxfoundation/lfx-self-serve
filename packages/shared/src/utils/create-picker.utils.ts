// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CreatePickerNode, CreatePickerResultSet } from '../interfaces/create-picker.interface';

const byName = (a: { name: string }, b: { name: string }): number => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });

/**
 * Orders one level of the Create dialog's target tree: foundations, then projects, then groups, each A–Z.
 * @description The row order is projects before committees, so only the lists need sorting. A foundation-level group with no project
 * comes last, as a top-level committee row.
 */
export function sortCreatePickerResult(result: CreatePickerResultSet): CreatePickerResultSet {
  const projects = [...result.projects].sort((a, b) => Number(b.isFoundation) - Number(a.isFoundation) || byName(a, b));
  return { projects, committees: [...result.committees].sort(byName) };
}

/** The Create dialog's row icon for a target: a landmark for a foundation, layers for a project, people for a group. */
export function createPickerNodeIcon(node: CreatePickerNode): string {
  if (node.kind === 'committee') return 'fa-light fa-people-group';
  return node.isFoundation ? 'fa-light fa-landmark' : 'fa-light fa-layer-group';
}
