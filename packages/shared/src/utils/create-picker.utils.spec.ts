// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { CreatePickerCommitteeNode, CreatePickerProjectNode } from '../interfaces/create-picker.interface';
import { createPickerNodeIcon, sortCreatePickerResult } from './create-picker.utils';

const project = (name: string, isFoundation = false): CreatePickerProjectNode => ({ kind: 'project', uid: name, name, slug: name, isFoundation });
const committee = (name: string): CreatePickerCommitteeNode => ({
  kind: 'committee',
  uid: name,
  name,
  projectUid: 'p',
  projectSlug: 'p',
  projectName: 'P',
  isFoundation: false,
});

describe('sortCreatePickerResult', () => {
  it('lists foundations before projects and sorts each list A–Z, ignoring case', () => {
    const sorted = sortCreatePickerResult({
      projects: [project('zeta'), project('Beta Foundation', true), project('alpha'), project('Acme Foundation', true)],
      committees: [committee('TSC'), committee('board')],
    });

    expect(sorted.projects.map((node) => node.name)).toEqual(['Acme Foundation', 'Beta Foundation', 'alpha', 'zeta']);
    expect(sorted.committees.map((node) => node.name)).toEqual(['board', 'TSC']);
  });

  it('leaves the given lists untouched', () => {
    const projects = [project('b'), project('a')];
    sortCreatePickerResult({ projects, committees: [] });
    expect(projects.map((node) => node.name)).toEqual(['b', 'a']);
  });
});

describe('createPickerNodeIcon', () => {
  it('tells foundations, projects and groups apart', () => {
    expect(createPickerNodeIcon(project('f', true))).toBe('fa-light fa-landmark');
    expect(createPickerNodeIcon(project('p'))).toBe('fa-light fa-layer-group');
    expect(createPickerNodeIcon(committee('g'))).toBe('fa-light fa-people-group');
  });
});
