// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CreatePickerResultSet } from '@lfx-one/shared/interfaces';
import { IntercomService } from '@services/intercom.service';
import { CreateTargetPickerService } from '@services/create-target-picker.service';
import { WriterGrantsService } from '@services/writer-grants.service';
import { MessageService } from 'primeng/api';
import { Observable, of, Subject, throwError } from 'rxjs';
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

const CHILDREN: CreatePickerResultSet = {
  projects: [{ kind: 'project', uid: 'p-child', name: 'Child Project', slug: 'child', isFoundation: false }],
  committees: [],
};

interface Grants {
  resolved?: boolean;
  failed?: boolean;
  writer?: boolean;
  /** The meeting tree, which lists the projects the user coordinates; the tree given to `mount` when left out. */
  meetingTree?: CreatePickerResultSet;
  /** Every tree request fails. */
  treeFails?: boolean;
  /** Answers Zeta's retry, which stays in flight until it emits; the retry finds no children when left out. */
  zetaRetry?: Subject<CreatePickerResultSet>;
}

/** Mounts the picker for one type over a stubbed tree and writer summary; only the Acme foundation has a child. */
async function mount(artifactType: string, tree: CreatePickerResultSet, grants: Grants = {}): Promise<ComponentFixture<CreateTargetPickerComponent>> {
  let zetaFailedOnce = false;
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  TestBed.configureTestingModule({
    providers: [
      {
        provide: CreateTargetPickerService,
        useValue: {
          getTree: (type: string): Observable<CreatePickerResultSet> => {
            if (grants.treeFails) return throwError(() => new Error('tree failed'));
            return of(type === 'meeting' && grants.meetingTree ? grants.meetingTree : tree);
          },
          search: () => of(EMPTY),
          getChildren: (_type: string, uid: string): Observable<CreatePickerResultSet> => {
            if (uid === 'f-acme') return of(CHILDREN);
            // Zeta's first load fails, so its chevron shows until a retry finds no children.
            if (uid === 'p-zeta' && !zetaFailedOnce) {
              zetaFailedOnce = true;
              return throwError(() => new Error('children failed'));
            }
            if (uid === 'p-zeta' && grants.zetaRetry) return grants.zetaRetry;
            return of(EMPTY);
          },
        },
      },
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
  return fixture;
}

async function render(artifactType: string, tree: CreatePickerResultSet, grants: Grants = {}): Promise<HTMLElement> {
  return (await mount(artifactType, tree, grants)).nativeElement as HTMLElement;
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

  it('shows a chevron only on rows whose children loaded and are there, or failed to load', async () => {
    const root = await render('meeting', TREE);
    const toggleOf = (uid: string): HTMLElement | null | undefined =>
      testId(root, `create-target-node-${uid}`)?.parentElement?.querySelector('[data-testid="create-target-toggle"]');

    expect(toggleOf('f-acme')).not.toBeNull();
    expect(toggleOf('p-zeta')).not.toBeNull();
    expect(toggleOf('c-tsc')).toBeNull();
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
    ['a tree that failed to load', { treeFails: true }],
  ])('keeps the field, for searching, with an empty tree and %s', async (_case, grants) => {
    const root = await render('meeting', EMPTY, grants);

    expect(testId(root, 'create-target-no-access')).toBeNull();
    expect(testId(root, 'create-target-picker')).not.toBeNull();
    expect(testId(root, 'create-target-empty-state')?.textContent).toContain('try searching');
  });

  it('keeps the field for a vote when the user coordinates meetings for a project, which makes them a writer of its groups', async () => {
    const root = await render('vote', EMPTY, { meetingTree: TREE });

    expect(testId(root, 'create-target-no-access')).toBeNull();
    expect(testId(root, 'create-target-picker')).not.toBeNull();
  });

  it('shows the empty state for a vote once the meeting tree is empty too', async () => {
    const root = await render('vote', EMPTY, { meetingTree: EMPTY });

    expect(testId(root, 'create-target-no-access')).not.toBeNull();
  });

  describe('tree keys', () => {
    /** Presses a key on the focused row and lets the tree render what it opened or closed. */
    async function press(fixture: ComponentFixture<CreateTargetPickerComponent>, key: string): Promise<void> {
      (document.activeElement as HTMLElement).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      await fixture.whenStable();
      fixture.detectChanges();
    }
    const row = (root: HTMLElement, uid: string): HTMLElement => testId(root, `create-target-node-${uid}`) as HTMLElement;

    it('moves between rows with Up, Down, Home and End', async () => {
      const fixture = await mount('meeting', TREE);
      const root = fixture.nativeElement as HTMLElement;
      document.body.appendChild(root);
      row(root, 'f-acme').focus();

      await press(fixture, 'ArrowDown');
      expect(document.activeElement).toBe(row(root, 'p-zeta'));
      await press(fixture, 'End');
      expect(document.activeElement).toBe(row(root, 'c-tsc'));
      await press(fixture, 'Home');
      expect(document.activeElement).toBe(row(root, 'f-acme'));
      root.remove();
    });

    it('opens a row and steps into it with Right, and steps out and closes it with Left', async () => {
      const fixture = await mount('meeting', TREE);
      const root = fixture.nativeElement as HTMLElement;
      document.body.appendChild(root);
      row(root, 'f-acme').focus();

      await press(fixture, 'ArrowRight');
      expect(row(root, 'p-child')).not.toBeNull();
      expect(document.activeElement).toBe(row(root, 'f-acme'));

      await press(fixture, 'ArrowRight');
      expect(document.activeElement).toBe(row(root, 'p-child'));

      await press(fixture, 'ArrowLeft');
      expect(document.activeElement).toBe(row(root, 'f-acme'));

      await press(fixture, 'ArrowLeft');
      expect(row(root, 'p-child')).toBeNull();
      expect(document.activeElement).toBe(row(root, 'f-acme'));
      root.remove();
    });

    it('moves focus from the chevron to the row when a retried load shows the row has no children', async () => {
      const fixture = await mount('meeting', TREE);
      const root = fixture.nativeElement as HTMLElement;
      document.body.appendChild(root);
      const toggle = root
        .querySelector<HTMLElement>('[data-tree-row][data-testid="create-target-node-p-zeta"]')
        ?.parentElement?.querySelector<HTMLElement>('[data-testid="create-target-toggle"]');
      toggle?.focus();

      toggle?.click();
      await fixture.whenStable();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(toggle?.isConnected).toBe(false);
      expect(document.activeElement).toBe(row(root, 'p-zeta'));
      root.remove();
    });

    it('keeps the chevron, and focus on it, when the row is closed while a retried load runs', async () => {
      const zetaRetry = new Subject<CreatePickerResultSet>();
      const fixture = await mount('meeting', TREE, { zetaRetry });
      const root = fixture.nativeElement as HTMLElement;
      document.body.appendChild(root);
      const toggle = (): HTMLElement | null | undefined =>
        row(root, 'p-zeta').parentElement?.querySelector<HTMLElement>('[data-testid="create-target-toggle"]');
      const first = toggle();
      first?.focus();

      first?.click();
      await fixture.whenStable();
      first?.click();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(toggle()).toBe(first);
      expect(first?.getAttribute('aria-expanded')).toBe('false');
      expect(document.activeElement).toBe(first);

      zetaRetry.next(CHILDREN);
      await fixture.whenStable();
      fixture.detectChanges();

      expect(toggle()).toBe(first);
      expect(document.activeElement).toBe(first);
      root.remove();
    });
  });
});
