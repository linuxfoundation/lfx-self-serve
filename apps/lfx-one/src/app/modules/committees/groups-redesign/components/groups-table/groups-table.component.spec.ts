// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { CommitteeMemberRole } from '@lfx-one/shared/enums';
import { MemberImportAccessState, MemberImportRunSummary, MyCommittee } from '@lfx-one/shared/interfaces';
import { CommitteeService } from '@services/committee.service';
import { ProjectContextService } from '@services/project-context.service';
import { CommitteeMemberImportDialogService } from '@services/committee-member-import-dialog.service';
import { CommitteeMemberImportService } from '@services/committee-member-import.service';
import { DialogService } from 'primeng/dynamicdialog';
import { EMPTY } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { GroupsHomeStore } from '../../services/groups-home.store';
import { GroupsTableComponent } from './groups-table.component';

const group = (uid: string, extra: Partial<MyCommittee> = {}): MyCommittee =>
  ({
    uid,
    name: `Group ${uid}`,
    category: 'Technical Advisory Committee',
    behavioralClass: 'oversight-committee',
    public: true,
    enable_voting: true,
    total_members: 1200,
    my_role: 'Chair',
    is_foundation: false,
    project_slug: 'synthetic-proj',
    project_name: 'Synthetic Project',
    ...extra,
  }) as MyCommittee;

describe('GroupsTableComponent', () => {
  let navigate: ReturnType<typeof vi.spyOn>;
  let summaries: ReturnType<typeof signal<ReadonlyMap<string, MemberImportRunSummary>>>;
  let access: ReturnType<typeof signal<ReadonlyMap<string, MemberImportAccessState>>>;
  let probeAccess: ReturnType<typeof vi.fn>;
  let openRun: ReturnType<typeof vi.fn>;

  const render = async (groups: MyCommittee[], projectScope = false): Promise<ComponentFixture<GroupsTableComponent>> => {
    const fixture = TestBed.createComponent(GroupsTableComponent);
    fixture.componentRef.setInput('groups', groups);
    fixture.componentRef.setInput('projectScope', projectScope);
    await fixture.whenStable();
    return fixture;
  };
  const rows = (fixture: ComponentFixture<GroupsTableComponent>): HTMLElement[] =>
    Array.from(fixture.nativeElement.querySelectorAll('[data-testid="ui-table-row"]'));
  const cells = (row: HTMLElement): string[] =>
    Array.from(row.querySelectorAll('[data-testid="ui-table-cell"]')).map((cell) => cell.textContent?.replace(/\s+/g, ' ').trim() ?? '');

  beforeEach(() => {
    summaries = signal<ReadonlyMap<string, MemberImportRunSummary>>(new Map());
    access = signal<ReadonlyMap<string, MemberImportAccessState>>(new Map());
    probeAccess = vi.fn(() => EMPTY);
    openRun = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        DialogService,
        provideRouter([]),
        { provide: CommitteeService, useValue: {} },
        { provide: GroupsHomeStore, useValue: {} },
        { provide: ProjectContextService, useValue: { canWrite: () => false } },
        { provide: CommitteeMemberImportService, useValue: { getSummary: (uid: string) => summaries().get(uid) } },
        { provide: CommitteeMemberImportDialogService, useValue: { accessByUid: access, probeAccess, openRun } },
      ],
    });
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });

  it("shows each group's name and project, own type, role, members and voting", async () => {
    const fixture = await render([group('a'), group('b', { category: '', my_role: CommitteeMemberRole.NONE, enable_voting: false, public: false })]);
    const [first, second] = rows(fixture);

    expect(cells(first).slice(0, 6)).toEqual(['Group aSynthetic Project', 'Technical Advisory Committee', 'Chair', '1,200', '', 'Enabled']);
    expect(cells(second)[1]).toBe('Oversight');
    expect(cells(second)[2]).toBe('Member');
    expect(cells(second)[5]).toBe('Disabled');
  });

  it('shows Manager as the role of a formation team member (#7894)', async () => {
    const fixture = await render([group('a', { viewer_is_formation_manager: true }), group('b', { my_role: 'Member' })]);
    const [first, second] = rows(fixture);

    expect(cells(first)[2]).toBe('Manager');
    expect(cells(second)[2]).toBe('Member');
  });

  it('shows the description under the project on the Me lens', async () => {
    const fixture = await render([group('a', { description: ' Writes the docs ' }), group('b')]);
    const [first, second] = rows(fixture);

    expect(first.querySelector('[data-testid="groups-table-description"]')?.textContent).toBe('Writes the docs');
    expect(second.querySelector('[data-testid="groups-table-description"]')).toBeNull();
  });

  it('shows the chat channel and the menu in their columns', async () => {
    const fixture = await render([group('a', { chat_channel: 'https://acme.slack.com/archives/C1' })]);
    const [row] = rows(fixture);

    expect(row.querySelector('[data-testid="group-channel-slack"]')).not.toBeNull();
    expect(row.querySelector('[data-testid="group-actions-trigger"]')).not.toBeNull();
  });

  it('opens the group on its tier when the row is clicked, keeping the back label', async () => {
    const fixture = await render([group('a')]);

    rows(fixture)[0].click();
    expect(navigate).toHaveBeenCalledWith(['/', 'project', 'groups', 'a'], {
      queryParams: { project: 'synthetic-proj' },
      state: { backLabel: 'Groups', fromMeLens: true },
    });
    expect(fixture.nativeElement.querySelector('[data-testid="groups-table-name"]')?.getAttribute('href')).toBe('/project/groups/a?project=synthetic-proj');
  });

  it('sends the list state it is given, so Back returns to a project page', async () => {
    const fixture = await render([group('a')]);
    const state = { backLabel: 'Groups', backPath: '/groups', fromMeLens: false, backLens: 'project' as const, backProject: 'synthetic-proj' };
    fixture.componentRef.setInput('linkState', state);
    await fixture.whenStable();

    rows(fixture)[0].click();
    expect(navigate).toHaveBeenCalledWith(['/', 'project', 'groups', 'a'], { queryParams: { project: 'synthetic-proj' }, state });
  });

  it.each(['importing', 'paused', 'stopping', 'settled'] as const)(
    'shows authorized %s status beneath the unchanged count and reopens without row navigation',
    async (phase) => {
      const summary = { committeeUid: 'a', runId: 'import-1', phase, batchSettled: 25, batchTotal: 30 } as MemberImportRunSummary;
      summaries.set(new Map([['a', summary]]));
      const fixture = await render([group('a')]);
      expect(probeAccess).toHaveBeenCalledWith(['a']);
      expect(fixture.nativeElement.querySelector('[data-testid="groups-table-import-status"]')).toBeNull();
      access.set(new Map([['a', 'authorized']]));
      await fixture.whenStable();
      const button = fixture.nativeElement.querySelector('[data-testid="groups-table-import-status"]') as HTMLButtonElement;
      expect(button).not.toBeNull();
      const labels = { importing: 'Importing 25/30', paused: 'Importing 25/30', stopping: 'Stopping import', settled: 'View import report' };
      expect(button.textContent?.trim()).toBe(labels[phase]);
      expect(button.getAttribute('aria-label')).toBe(`${labels[phase]} for Group a. Opens the import ${phase === 'settled' ? 'report' : 'progress'}.`);
      expect(button.textContent).not.toContain('paused');
      expect(button.parentElement?.firstElementChild?.textContent).toBe('1,200');
      button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      button.click();
      expect(openRun).toHaveBeenCalledExactlyOnceWith('a');
      expect(navigate).not.toHaveBeenCalled();
      for (const state of ['pending', 'error', 'denied'] as const) {
        access.set(new Map([['a', state]]));
        await fixture.whenStable();
        expect(fixture.nativeElement.querySelector('[data-testid="groups-table-import-status"]')).toBeNull();
      }
    }
  );

  it('drops the My Role column and shows the role badge with the last word and the description on a project page', async () => {
    const fixture = await render(
      [group('a', { name: 'Docs Working Group', description: '  Writes the docs ' }), group('b', { my_role: undefined, description: ' ' })],
      true
    );
    const headers = Array.from(fixture.nativeElement.querySelectorAll('th')).map((cell) => (cell as HTMLElement).textContent?.trim());
    const [first, second] = rows(fixture);

    expect(headers).not.toContain('My Role');
    expect(first.querySelector('lfx-group-scope-link')).toBeNull();
    expect(first.querySelector('[data-testid="groups-table-role"]')?.parentElement?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Group Chair');
    expect(first.querySelector('[data-testid="groups-table-description"]')?.textContent).toBe('Writes the docs');
    expect(second.querySelector('[data-testid="groups-table-role"]')).toBeNull();
    expect(second.querySelector('[data-testid="groups-table-description"]')).toBeNull();
  });
});
