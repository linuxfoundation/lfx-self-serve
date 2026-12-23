// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { PLATFORM_ID, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router } from '@angular/router';
import { ACCOUNT_IDENTITIES_PATH, ACCOUNT_WORK_HISTORY_COPY } from '@lfx-one/shared/constants';
import { AffiliationTimelineResult, CdpProjectAffiliation, CdpProjectAffiliationEntry } from '@lfx-one/shared/interfaces';
import { ProjectService } from '@services/project.service';
import { UserService } from '@services/user.service';
import { UiModalService } from '@shared/uikit/modal/modal.service';
import { MessageService } from 'primeng/api';
import { DynamicDialogConfig } from 'primeng/dynamicdialog';
import { of, Subject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { AccountProjectInvolvementComponent } from './account-project-involvement.component';
import { AccountAffiliationDialogComponent } from './affiliation-dialog/account-affiliation-dialog.component';
import { AccountVerifyRoleDialogComponent } from './verify-role-dialog/account-verify-role-dialog.component';

const entry = (overrides: Partial<CdpProjectAffiliationEntry> = {}): CdpProjectAffiliationEntry => ({
  id: 'a1',
  organizationLogo: '',
  organizationId: 'org-1',
  organizationName: 'Acme Motors',
  verified: false,
  verifiedBy: 'ada',
  source: 'ui',
  startDate: '2021-03-01',
  endDate: null,
  type: 'project',
  ...overrides,
});

const project = (id: string, name: string, role: 'Maintainer' | 'Contributor', overrides: Partial<CdpProjectAffiliation> = {}): CdpProjectAffiliation => ({
  id,
  projectSlug: id,
  projectLogo: '',
  projectName: name,
  contributionCount: 1,
  roles: [{ id: `${id}-r`, role, startDate: '', endDate: '', repoUrl: '', repoFileUrl: '' }],
  affiliations: [entry({ id: `${id}-a` })],
  ...overrides,
});

const PROJECTS = [
  project('zeta', 'Zeta', 'Contributor'),
  project('envoy', 'Envoy', 'Maintainer'),
  project('kube', 'Kubernetes', 'Maintainer', {
    roles: [{ id: 'kube-r', role: 'Maintainer', startDate: '', endDate: '', repoUrl: '', repoFileUrl: 'https://github.example/kube/OWNERS' }],
  }),
  project('alpha', 'Alpha', 'Contributor', { affiliations: [] }),
  project('vlan', 'Vlan', 'Maintainer', {
    roles: [{ id: 'vlan-r', role: 'Maintainer', startDate: '', endDate: '', repoUrl: '', repoFileUrl: 'javascript:alert(1)' }],
  }),
];

describe('AccountProjectInvolvementComponent', () => {
  function setup(affiliations: CdpProjectAffiliation[] = PROJECTS, impersonating = false) {
    const closed = new Subject<unknown>();
    const open = vi.fn(() => ({ closed, close: vi.fn() }));
    const navigateByUrl = vi.fn(() => Promise.resolve(true));
    const patchProjectAffiliation = vi.fn(() => of({ success: true }));
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        { provide: PLATFORM_ID, useValue: 'browser' },
        {
          provide: UserService,
          useValue: {
            user: signal({ username: 'ada' }),
            impersonating: signal(impersonating),
            getCdpProjectAffiliations: () => of(affiliations),
            getWorkExperiences: () => of([]),
            getIdentities: () => of([]),
            patchProjectAffiliation,
          },
        },
        { provide: ProjectService, useValue: { getProjectSlugs: () => of(null) } },
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: Router, useValue: { navigate: vi.fn(), navigateByUrl } },
        { provide: UiModalService, useValue: { open } },
      ],
    });
    return { open, closed, navigateByUrl, patchProjectAffiliation };
  }

  async function render() {
    const fixture = TestBed.createComponent(AccountProjectInvolvementComponent);
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    return { fixture, host, query: (testId: string) => host.querySelector(`[data-testid="${testId}"]`) as HTMLElement | null };
  }

  it('lists the projects A–Z, each with its companies or a prompt to add one', async () => {
    setup();
    const { host, query } = await render();

    const names = Array.from(host.querySelectorAll('[data-testid^="account-project-card-"]')).map((card) =>
      card.querySelector('.font-semibold')?.textContent?.trim()
    );
    expect(names).toEqual(['Alpha', 'Envoy', 'Kubernetes', 'Vlan', 'Zeta']);
    expect(query('account-project-segment-zeta-a')?.textContent).toContain('Acme Motors');
    expect(query('account-project-segment-zeta-a')?.textContent).toContain('Mar 2021 – Present');
    expect(query('account-project-add-affiliation-alpha')?.textContent).toContain(ACCOUNT_WORK_HISTORY_COPY.addAffiliation);
    // The role lives on each company period, so a project with none offers to add one instead of a role.
    expect(query('account-project-role-alpha')).toBeNull();
  });

  it('asks to confirm a detected maintainer role, offers Contributor on a maintainer role, and plainly shows a contributor', async () => {
    setup();
    const { query } = await render();

    expect(query('account-project-confirm-role-envoy')?.getAttribute('role')).toBe('button');
    expect(query('account-project-role-menu-kube')?.textContent).toContain('Maintainer');
    expect(query('account-project-role-zeta')?.textContent?.trim()).toBe('Contributor');
  });

  it('links the Source of a maintainer role read from a repository file', async () => {
    setup();
    const { query } = await render();

    expect(query('account-project-source-kube')?.getAttribute('href')).toBe('https://github.example/kube/OWNERS');
    expect(query('account-project-source-envoy')).toBeNull();
    // Anything but an http(s) address never becomes a link.
    expect(query('account-project-source-vlan')).toBeNull();
  });

  it('switches a maintainer role to Contributor from its badge menu', async () => {
    setup();
    const { fixture, query } = await render();
    document.body.appendChild(fixture.nativeElement);

    query('account-project-role-menu-kube')?.click();
    fixture.detectChanges();
    (document.querySelector('[data-testid="account-project-role-contributor-kube"]') as HTMLElement).click();
    fixture.detectChanges();

    expect(query('account-project-role-menu-kube')).toBeNull();
    expect(query('account-project-role-kube')?.textContent?.trim()).toBe('Contributor');
    expect(query('account-project-source-kube')).toBeNull();
    (fixture.nativeElement as HTMLElement).remove();
  });

  it('edits an affiliation in its own dialog and keeps the project role on save', async () => {
    const { open, closed, patchProjectAffiliation } = setup();
    const { fixture, query } = await render();
    document.body.appendChild(fixture.nativeElement);

    query('account-project-menu-kube')?.querySelector('button')?.click();
    fixture.detectChanges();
    (document.querySelector('[data-testid="account-project-edit-kube"]') as HTMLElement).click();

    const [component, , options] = open.mock.calls[0] as unknown as [
      unknown,
      unknown,
      { providers: (ref: unknown) => { provide: unknown; useValue: unknown }[] },
    ];
    expect(component).toBe(AccountAffiliationDialogComponent);
    const config = options.providers({}).find((provider) => provider.provide === DynamicDialogConfig)?.useValue as DynamicDialogConfig;
    expect(config.data.projects[0].projectName).toBe('Kubernetes');

    // The dialog closes with Contributor on every period; the card keeps the maintainer role and its Source.
    const saved: AffiliationTimelineResult = {
      projects: [
        {
          projectName: 'Kubernetes',
          segments: [
            {
              id: 'period-1',
              role: 'Contributor',
              roleSource: 'user-confirmed',
              organization: 'Acme Motors',
              startDate: 'Jan 2022',
              sourceLabel: 'Confirmed by user',
              sourceType: 'user-confirmed',
              needsConfirmation: false,
            },
          ],
        },
      ],
    };
    closed.next(saved);
    fixture.detectChanges();

    expect(query('account-project-role-menu-kube')?.textContent).toContain('Maintainer');
    expect(query('account-project-source-kube')?.getAttribute('href')).toBe('https://github.example/kube/OWNERS');
    expect(query('account-project-segment-period-1')?.textContent).toContain('Jan 2022 – Present');
    expect(patchProjectAffiliation).toHaveBeenCalledWith('kube', expect.objectContaining({ projectSlug: 'kube' }));
    (fixture.nativeElement as HTMLElement).remove();
  });

  it('keeps a role switched to Contributor over the one CDP reports when saving', async () => {
    const { closed } = setup();
    const { fixture, query } = await render();
    document.body.appendChild(fixture.nativeElement);

    query('account-project-role-menu-kube')?.click();
    fixture.detectChanges();
    (document.querySelector('[data-testid="account-project-role-contributor-kube"]') as HTMLElement).click();
    fixture.detectChanges();
    query('account-project-menu-kube')?.querySelector('button')?.click();
    fixture.detectChanges();
    (document.querySelector('[data-testid="account-project-edit-kube"]') as HTMLElement).click();
    closed.next({
      projects: [
        {
          projectName: 'Kubernetes',
          segments: [
            {
              id: 'period-3',
              role: 'Contributor',
              roleSource: 'user-confirmed',
              organization: 'Acme Motors',
              startDate: 'Jan 2022',
              sourceLabel: 'Confirmed by user',
              sourceType: 'user-confirmed',
              needsConfirmation: false,
            },
          ],
        },
      ],
    } satisfies AffiliationTimelineResult);
    fixture.detectChanges();

    expect(query('account-project-role-menu-kube')).toBeNull();
    expect(query('account-project-role-kube')?.textContent?.trim()).toBe('Contributor');
    expect(query('account-project-source-kube')).toBeNull();
    (fixture.nativeElement as HTMLElement).remove();
  });

  it('gives a project with no affiliation the role CDP reports once one is added', async () => {
    const { open, closed } = setup([project('alpha', 'Alpha', 'Maintainer', { affiliations: [] })]);
    const { fixture, query } = await render();

    query('account-project-add-affiliation-alpha')?.querySelector('button')?.click();
    expect(open).toHaveBeenCalledWith(AccountAffiliationDialogComponent, expect.anything(), expect.anything());
    closed.next({
      projects: [
        {
          projectName: 'Alpha',
          segments: [
            {
              id: 'period-2',
              role: 'Contributor',
              roleSource: 'user-confirmed',
              organization: 'Acme Motors',
              startDate: 'Jan 2022',
              sourceLabel: 'Confirmed by user',
              sourceType: 'user-confirmed',
              needsConfirmation: false,
            },
          ],
        },
      ],
    } satisfies AffiliationTimelineResult);
    fixture.detectChanges();

    // Saving confirms the role, so it shows as a maintainer role rather than one to confirm.
    expect(query('account-project-confirm-role-alpha')).toBeNull();
    expect(query('account-project-role-menu-alpha')?.textContent).toContain('Maintainer');
  });

  it('does nothing when the affiliation dialog is cancelled', async () => {
    const { closed, patchProjectAffiliation } = setup();
    const { fixture, query } = await render();

    query('account-project-add-affiliation-alpha')?.querySelector('button')?.click();
    closed.next(undefined);
    fixture.detectChanges();

    expect(patchProjectAffiliation).not.toHaveBeenCalled();
    expect(query('account-project-add-affiliation-alpha')).not.toBeNull();
  });

  it('confirms a detected role in its own dialog and shows the answer', async () => {
    const { open, closed } = setup();
    const { fixture, query } = await render();

    query('account-project-confirm-role-envoy')?.click();
    expect(open).toHaveBeenCalledWith(AccountVerifyRoleDialogComponent, expect.objectContaining({ data: 'Envoy' }));
    closed.next('contributor');
    fixture.detectChanges();

    expect(query('account-project-confirm-role-envoy')).toBeNull();
    expect(query('account-project-role-envoy')?.textContent?.trim()).toBe('Contributor');
  });

  it('shows each role read-only and holds the actions while impersonating', async () => {
    setup(PROJECTS, true);
    const { query } = await render();

    expect(query('account-project-confirm-role-envoy')).toBeNull();
    expect(query('account-project-role-envoy')?.textContent?.trim()).toBe('Maintainer');
    expect(query('account-project-menu-envoy')?.querySelector('button')?.disabled).toBe(true);
    expect(query('account-project-add-affiliation-alpha')?.querySelector('button')?.disabled).toBe(true);
  });

  it('says what is missing when there is nothing to show, and sends Verify identities to the Identities page', async () => {
    const { navigateByUrl } = setup([]);
    const { query } = await render();

    expect(query('account-project-involvement-empty')?.textContent).toContain(ACCOUNT_WORK_HISTORY_COPY.noSetupTitle);
    query('account-project-involvement-verify-identities')?.querySelector('button')?.click();
    expect(navigateByUrl).toHaveBeenCalledWith(ACCOUNT_IDENTITIES_PATH);
  });
});

describe('AccountVerifyRoleDialogComponent', () => {
  it('names the project and closes with the answer', async () => {
    const close = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        { provide: DialogRef, useValue: { close, id: 'verify-role' } },
        { provide: DIALOG_DATA, useValue: 'Envoy' },
      ],
    });
    const fixture = TestBed.createComponent(AccountVerifyRoleDialogComponent);
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;

    expect(host.querySelector('[data-testid="account-verify-role-text"] strong')?.textContent).toBe('Envoy');
    (host.querySelector('[data-testid="account-verify-role-yes"] button') as HTMLButtonElement).click();
    expect(close).toHaveBeenCalledWith('maintainer');
    (host.querySelector('[data-testid="account-verify-role-no"] button') as HTMLButtonElement).click();
    expect(close).toHaveBeenCalledWith('contributor');
  });
});
