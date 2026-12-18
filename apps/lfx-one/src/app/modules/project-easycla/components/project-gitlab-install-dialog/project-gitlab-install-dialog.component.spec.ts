// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Clipboard } from '@angular/cdk/clipboard';
import { TestBed } from '@angular/core/testing';
import { PROJECT_GITLAB_GROUP_COPY } from '@lfx-one/shared/constants';
import type { ProjectGitlabInstallInstructionsInput } from '@lfx-one/shared/interfaces';
import { MessageService } from 'primeng/api';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ProjectGitlabInstallDialogComponent, projectGitlabInstallDialogConfig } from './project-gitlab-install-dialog.component';

const DATA: ProjectGitlabInstallInstructionsInput = {
  fullPath: 'synthetic-group/sub',
  projectName: 'Synthetic Project',
  installUrl: 'https://gitlab.com/oauth/authorize?client_id=synthetic&state=synthetic-state',
};

describe('projectGitlabInstallDialogConfig (#6712)', () => {
  it('titles the dialog and keeps it within a narrow viewport', () => {
    const config = projectGitlabInstallDialogConfig(DATA);

    expect(config.header).toBe(PROJECT_GITLAB_GROUP_COPY.dialogTitle);
    expect(config.style).toEqual({ maxWidth: '90vw' });
    expect(config.data).toEqual(DATA);
  });
});

describe('ProjectGitlabInstallDialogComponent (#6712)', () => {
  let close: ReturnType<typeof vi.fn>;
  let copy: ReturnType<typeof vi.fn>;
  let add: ReturnType<typeof vi.fn>;

  const setUp = (data: ProjectGitlabInstallInstructionsInput = DATA) => {
    TestBed.configureTestingModule({
      providers: [
        { provide: DynamicDialogConfig, useValue: { data } },
        { provide: DynamicDialogRef, useValue: { close } },
        { provide: Clipboard, useValue: { copy } },
        { provide: MessageService, useValue: { add } },
      ],
    });
    const fixture = TestBed.createComponent(ProjectGitlabInstallDialogComponent);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const query = (id: string): HTMLElement | null => host.querySelector(`[data-testid="${id}"]`);
    const click = (id: string): void => (query(id)?.querySelector('button') as HTMLButtonElement).click();
    return { query, click };
  };

  beforeEach(() => {
    close = vi.fn();
    copy = vi.fn(() => true);
    add = vi.fn();
  });

  it('opens the group’s authorization link in a new tab, for the group it names', () => {
    const { query } = setUp();

    const link = query('project-gitlab-install-app')?.querySelector('a');
    expect(query('project-gitlab-install-group')?.textContent?.trim()).toBe('gitlab.com/synthetic-group/sub');
    expect(link?.getAttribute('href')).toBe(DATA.installUrl);
    expect(link?.getAttribute('target')).toBe('_blank');
    expect(link?.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('keeps the authorization link out of Session Replay', () => {
    const { query } = setUp();

    expect(query('project-gitlab-install-app')?.getAttribute('data-dd-privacy')).toBe('mask');
  });

  it('ends the steps with the sentence EasyCLA’s success page leads into', () => {
    const { query } = setUp();

    const steps = Array.from(query('project-gitlab-install-steps')?.querySelectorAll('li') ?? []).map((item) => item.textContent?.trim());
    expect(steps.at(-1)).toBe("When GitLab shows the success page, close that window, return here and click I'm Done Installing.");
  });

  it.each(['project-gitlab-install-done', 'project-gitlab-install-cancel'])('closes on %s', (id) => {
    const { click } = setUp();

    click(id);

    expect(close).toHaveBeenCalledTimes(1);
  });

  it('copies steps naming the project, the group and the authorization link', () => {
    const { click } = setUp();

    click('project-gitlab-install-copy');

    const text = copy.mock.calls[0][0] as string;
    expect(text).toContain('GitLab group "synthetic-group/sub" so Synthetic Project can check');
    expect(text).toContain(`2. Go to ${DATA.installUrl}`);
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success', detail: PROJECT_GITLAB_GROUP_COPY.copied }));
    expect(close).not.toHaveBeenCalled();
  });

  it('says so when the clipboard refuses', () => {
    copy.mockReturnValue(false);
    const { click } = setUp();

    click('project-gitlab-install-copy');

    expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: PROJECT_GITLAB_GROUP_COPY.copyFailed }));
  });

  it('offers no install or copy without an authorization link, and says why', () => {
    const { query } = setUp({ ...DATA, installUrl: null });

    expect(query('project-gitlab-install-app')).toBeNull();
    expect(query('project-gitlab-install-copy')).toBeNull();
    expect(query('project-gitlab-install-no-link')?.textContent?.trim()).toBe(PROJECT_GITLAB_GROUP_COPY.noInstallUrl);
    expect(query('project-gitlab-install-done')).not.toBeNull();
  });
});
