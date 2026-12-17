// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Clipboard } from '@angular/cdk/clipboard';
import { TestBed } from '@angular/core/testing';
import { PROJECT_GITHUB_ORG_COPY } from '@lfx-one/shared/constants';
import { MessageService } from 'primeng/api';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ProjectGithubInstallDialogComponent, projectGithubInstallDialogConfig } from './project-github-install-dialog.component';

const DATA = { organizationName: 'pending-org', projectName: 'Synthetic Project', appUrl: 'https://github.com/apps/synthetic-easycla' };

describe('projectGithubInstallDialogConfig (#6711)', () => {
  it('titles the dialog and keeps it within a narrow viewport', () => {
    const config = projectGithubInstallDialogConfig(DATA);

    expect(config.header).toBe(PROJECT_GITHUB_ORG_COPY.dialogTitle);
    expect(config.style).toEqual({ maxWidth: '90vw' });
    expect(config.data).toEqual(DATA);
  });
});

describe('ProjectGithubInstallDialogComponent (#6711)', () => {
  let close: ReturnType<typeof vi.fn>;
  let copy: ReturnType<typeof vi.fn>;
  let add: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    close = vi.fn();
    copy = vi.fn(() => true);
    add = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        { provide: DynamicDialogConfig, useValue: { data: DATA } },
        { provide: DynamicDialogRef, useValue: { close } },
        { provide: Clipboard, useValue: { copy } },
        { provide: MessageService, useValue: { add } },
      ],
    });
  });

  const render = () => {
    const fixture = TestBed.createComponent(ProjectGithubInstallDialogComponent);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const query = (id: string): HTMLElement | null => host.querySelector(`[data-testid="${id}"]`);
    const click = (id: string): void => (query(id)?.querySelector('button') as HTMLButtonElement).click();
    return { query, click };
  };

  it('opens the app address it was given in a new tab, for the organization it names', () => {
    const { query } = render();

    const link = query('project-github-install-app')?.querySelector('a');
    expect(query('project-github-install-organization')?.textContent?.trim()).toBe('github.com/pending-org');
    expect(link?.getAttribute('href')).toBe(DATA.appUrl);
    expect(link?.getAttribute('target')).toBe('_blank');
    expect(link?.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it.each(['project-github-install-done', 'project-github-install-cancel'])('closes on %s', (id) => {
    const { click } = render();

    click(id);

    expect(close).toHaveBeenCalledTimes(1);
  });

  it('copies install steps naming the project, the organization and the app address', () => {
    const { click } = render();

    click('project-github-install-copy');

    const text = copy.mock.calls[0][0] as string;
    expect(text).toContain('GitHub organization "pending-org" so Synthetic Project can check');
    expect(text).toContain(`1. Go to ${DATA.appUrl}`);
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success', detail: PROJECT_GITHUB_ORG_COPY.copied }));
    expect(close).not.toHaveBeenCalled();
  });

  it('says so when the clipboard refuses', () => {
    copy.mockReturnValue(false);
    const { click } = render();

    click('project-github-install-copy');

    expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: PROJECT_GITHUB_ORG_COPY.copyFailed }));
  });
});
