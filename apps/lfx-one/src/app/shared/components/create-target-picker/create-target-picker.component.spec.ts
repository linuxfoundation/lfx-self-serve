// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CreatePickerResultSet } from '@lfx-one/shared/interfaces';
import { IntercomService } from '@services/intercom.service';
import { CreateTargetPickerService } from '@services/create-target-picker.service';
import { WriterGrantsService } from '@services/writer-grants.service';
import { MessageService } from 'primeng/api';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { CreateTargetPickerComponent } from './create-target-picker.component';

const EMPTY: CreatePickerResultSet = { projects: [], committees: [] };
const TREE: CreatePickerResultSet = {
  projects: [
    { kind: 'project', uid: 'p-zeta', name: 'Zeta', slug: 'zeta', isFoundation: false },
    { kind: 'project', uid: 'f-acme', name: 'Acme Foundation', slug: 'acme', isFoundation: true },
  ],
  committees: [{ kind: 'committee', uid: 'c-tsc', name: 'TSC', projectUid: 'p', projectSlug: 'p', projectName: 'P', isFoundation: false }],
};

interface Grants {
  resolved?: boolean;
  failed?: boolean;
  writer?: boolean;
}

/** Renders the picker for one type over a stubbed tree and writer summary. */
async function render(artifactType: string, tree: CreatePickerResultSet, grants: Grants = {}): Promise<HTMLElement> {
  TestBed.configureTestingModule({
    providers: [
      { provide: CreateTargetPickerService, useValue: { getTree: () => of(tree), search: () => of(EMPTY), getChildren: () => of(EMPTY) } },
      {
        provide: WriterGrantsService,
        useValue: {
          summaryResolved: signal(grants.resolved ?? true),
          lookupFailed: signal(grants.failed ?? false),
          hasWriterFoundation: signal(false),
          hasWriterProject: signal(grants.writer ?? false),
        },
      },
      { provide: IntercomService, useValue: { show: vi.fn(), showNewMessage: vi.fn() } },
      { provide: MessageService, useValue: { add: vi.fn() } },
    ],
  });
  const fixture = TestBed.createComponent(CreateTargetPickerComponent);
  fixture.componentRef.setInput('artifactType', artifactType);
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

const testId = (root: HTMLElement, id: string): HTMLElement | null => root.querySelector(`[data-testid="${id}"]`);

describe('CreateTargetPickerComponent', () => {
  it('lists foundations, then projects, then groups, each with its own icon', async () => {
    const root = await render('meeting', TREE);

    const rows = Array.from(root.querySelectorAll<HTMLElement>('[data-tree-row]'));
    expect(rows.map((row) => row.textContent?.trim())).toEqual(['Acme Foundation', 'Zeta', 'TSC']);
    expect(rows.map((row) => row.querySelector('i')?.className)).toEqual([
      expect.stringContaining('fa-landmark'),
      expect.stringContaining('fa-layer-group'),
      expect.stringContaining('fa-people-group'),
    ]);
  });

  it('labels the field with groups for a type that can target one', async () => {
    expect(testId(await render('vote', TREE), 'create-target-picker')?.textContent).toContain('Select Foundation/Project/Group');
  });

  it('labels the field without groups for a type that cannot target one', async () => {
    const label = testId(await render('newsletter', TREE), 'create-target-picker')?.textContent;

    expect(label).toContain('Select Foundation/Project');
    expect(label).not.toContain('/Group');
  });

  it('explains how to get access, with a support message for the type, when the user can create it nowhere', async () => {
    const root = await render('meeting', EMPTY);

    const empty = testId(root, 'create-target-no-access');
    expect(testId(root, 'create-target-picker')).toBeNull();
    expect(empty?.textContent).toContain('No foundations, projects or groups available');
    expect(empty?.textContent).toContain('You need write access to a foundation or project, or to manage a group, to create a meeting.');
    expect(empty?.textContent).toContain('Join a project or group');
    expect(empty?.textContent).toContain('Request write access');
    expect(testId(root, 'create-target-contact-support')).not.toBeNull();
  });

  it('leaves the group wording out of the empty state for a type that cannot target a group', async () => {
    const empty = testId(await render('mailing-list', EMPTY), 'create-target-no-access');

    expect(empty?.textContent).toContain('No foundations or projects available');
    expect(empty?.textContent).toContain('You need write access to a foundation or project to create a mailing list.');
    expect(empty?.textContent).toContain('Join a project');
    expect(empty?.textContent).not.toContain('group');
  });

  it.each<[string, Grants]>([
    ['an inherited or global writer grant', { writer: true }],
    ['a writer summary still loading', { resolved: false }],
    ['a failed writer summary', { failed: true }],
  ])('keeps the field, for searching, with an empty tree and %s', async (_case, grants) => {
    const root = await render('meeting', EMPTY, grants);

    expect(testId(root, 'create-target-no-access')).toBeNull();
    expect(testId(root, 'create-target-picker')).not.toBeNull();
    expect(testId(root, 'create-target-empty-state')?.textContent).toContain('try searching');
  });
});
