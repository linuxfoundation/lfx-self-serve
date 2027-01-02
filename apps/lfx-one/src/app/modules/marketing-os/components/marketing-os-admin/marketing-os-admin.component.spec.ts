// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { MarketingOsService } from '@services/marketing-os.service';
import { of, Subject, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { MarketingOsAdminEmailComponent } from './marketing-os-admin-controls.component';
import { MarketingOsAdminHubComponent } from './marketing-os-admin-hub.component';
import { MarketingOsAdminPeopleComponent } from './marketing-os-admin-people.component';
import { MarketingOsAdminShellComponent } from './marketing-os-admin-shell.component';
import { MarketingOsAuditLogComponent } from './marketing-os-audit-log.component';
import { MarketingOsConnectionsComponent } from './marketing-os-connections.component';
import { MarketingOsModelUsageComponent } from './marketing-os-model-usage.component';

function mockMarketingOs(overrides: Record<string, unknown> = {}) {
  const session = signal({
    project: { uid: 'p-1', name: 'The Linux Foundation' },
    role: 'admin',
    features: { modelSettings: true, usage: true, approvals: true, brand: true },
  });
  return {
    session: session.asReadonly(),
    pendingCount: signal(2).asReadonly(),
    ended$: new Subject<void>().asObservable(),
    failure: (_error: unknown, fallback: string) => ({ code: 'ERROR', message: fallback, status: 500 }),
    get: vi.fn((path: string) => {
      if (path === '/admin/org/roles') {
        return of({
          roles: [
            {
              id: 'org_super_admin',
              name: 'Org Super Admin',
              scopeType: 'org',
              technical: true,
              badge: 'Technical',
              description: 'Full technical and marketing control.',
              permissions: ['models.manage'],
              assignable: { allowed: true, reason: null },
            },
            {
              id: 'marketing_admin',
              name: 'Marketing Admin',
              scopeType: 'org',
              technical: false,
              badge: null,
              description: 'Full marketing ownership.',
              permissions: ['brand.manage'],
              assignable: { allowed: true, reason: null },
            },
            {
              id: 'website_manager',
              name: 'Website Manager',
              scopeType: 'site',
              technical: false,
              badge: 'Per site',
              description: 'Full site admin on assigned sites.',
              permissions: ['sites.edit'],
              assignable: { allowed: true, reason: null },
            },
          ],
          sites: [{ id: 'site-example-main', name: 'Example Foundation', url: 'https://example.org' }],
        });
      }
      if (path === '/admin/org/people') {
        return of({
          people: [
            {
              id: 'jane-example',
              displayName: 'Jane Example',
              email: 'jane.example@example.org',
              status: 'active',
              assignments: [{ roleId: 'org_super_admin', scope: { type: 'org' } }],
              lastActiveAt: '2026-12-30T18:00:00Z',
              isSelf: true,
              lockLastOrgSuperAdmin: true,
              actions: { editRoles: { allowed: true, reason: null }, remove: { allowed: false, reason: 'last-org-super-admin' } },
            },
          ],
        });
      }
      if (path === '/connections') {
        return of({
          connections: [
            {
              key: 'lfx-mcp',
              name: 'LFX Data (MCP)',
              description: 'Read-only LFX membership data.',
              authKind: 'user-oidc',
              enabled: true,
              connected: true,
              accountLabel: 'jane-example (LFX One sign-in)',
              tools: ['lfx_member_counts'],
              grantedBots: ['general-assistant'],
            },
          ],
        });
      }
      return of({});
    }),
    post: vi.fn(() => of({})),
    put: vi.fn(() => of({})),
    patch: vi.fn(() => of({})),
    getBotAdminSummary: vi.fn(() =>
      of({
        from: '2026-12-01T00:00:00Z',
        to: '2026-12-30T00:00:00Z',
        days: 30,
        totals: { bots: 2, activeBots: 1, conversations: 14, previousConversations: 9 },
        bots: [{ botId: 'general-assistant', conversations: 14, previousConversations: 9, status: 'active' }],
      })
    ),
    getModelUsage: vi.fn(() =>
      of({
        from: '2026-12-01',
        to: '2026-12-30',
        total: { calls: 42, inputTokens: 12000, outputTokens: 4500, cost: 0.18, unreported: 0, failed: 1, cachedTokens: null },
        gaps: { tokens: 0, cached: 0, outcome: 0 },
        models: [{ key: 'google/gemini-4-neon', calls: 42, inputTokens: 12000, outputTokens: 4500, cost: 0.18, unreported: 0, failed: 1, cachedTokens: null }],
        bots: [
          {
            key: 'general-assistant',
            name: 'CMO Agent',
            calls: 42,
            inputTokens: 12000,
            outputTokens: 4500,
            cost: 0.18,
            unreported: 0,
            failed: 1,
            cachedTokens: null,
          },
        ],
        people: [{ key: 'jane-example', calls: 42, inputTokens: 12000, outputTokens: 4500, cost: 0.18, unreported: 0, failed: 1, cachedTokens: null }],
        days: [{ key: '2026-12-30', calls: 42, inputTokens: 12000, outputTokens: 4500, cost: 0.18, unreported: 0, failed: 1, cachedTokens: null }],
        activity: [],
        paidCalls: 'available',
        spending: { limit: 0.5, used: 0.18, held: 0, left: 0.32, next: 'sent', close: false, shared: false, holds: { least: 0.01, long: 0.05 } },
      })
    ),
    getAuditEvents: vi.fn(() =>
      of({
        scope: 'personal',
        auditEvents: [
          {
            id: 'evt_1234567890abcdef',
            actorUserId: null,
            initiatorKind: 'unknown',
            initiatorId: null,
            eventType: 'model.settings.saved',
            targetType: 'model',
            targetId: null,
            payload: {},
            createdAt: '2026-12-30T18:00:00Z',
          },
        ],
        nextCursor: null,
      })
    ),
    exportAuditCsv: vi.fn(() => of({ csv: 'id,event\n1,model.settings.saved\n', filename: 'audit-events-2026-12-30.csv', truncatedCount: null })),
    ...overrides,
  };
}

describe('Packet 02 Full Admin & Connections components', () => {
  it('renders v2 Admin Hub sections without Brand, Events, Playground, or Websites', () => {
    const service = mockMarketingOs();
    TestBed.configureTestingModule({
      imports: [MarketingOsAdminHubComponent],
      providers: [provideRouter([]), { provide: MarketingOsService, useValue: service }],
    });
    const fixture = TestBed.createComponent(MarketingOsAdminHubComponent);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('[data-testid="marketing-os-admin-card-credentials"]')).toBeTruthy();
    expect(el.querySelector('[data-testid="marketing-os-admin-card-boundaries"]')).toBeTruthy();
    expect(el.querySelector('[data-testid="marketing-os-admin-card-plugins"]')).toBeTruthy();
    expect(el.querySelector('[data-testid="marketing-os-admin-card-people"]')).toBeTruthy();
    expect(el.querySelector('[data-testid="marketing-os-admin-card-brand"]')).toBeNull();
    expect(el.querySelector('[data-testid="marketing-os-admin-card-events"]')).toBeNull();
    expect(el.querySelector('[data-testid="marketing-os-admin-card-playground"]')).toBeNull();
    expect(el.textContent).toContain('CMO Agent');
  });

  it('opens the Edit roles drawer and preserves the last Org Super Admin lock', async () => {
    const service = mockMarketingOs();
    TestBed.configureTestingModule({
      imports: [MarketingOsAdminPeopleComponent],
      providers: [provideRouter([]), { provide: MarketingOsService, useValue: service }],
    });
    const fixture = TestBed.createComponent(MarketingOsAdminPeopleComponent);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('Jane Example');
    expect(el.textContent).toContain('last Org Super Admin');
    (el.querySelector('[data-testid="marketing-os-people-edit-jane-example"] button') as HTMLButtonElement).click();
    await fixture.whenStable();
    const drawer = document.querySelector('[data-testid="marketing-os-edit-roles-drawer"]');
    expect(drawer?.textContent).toContain('Org-wide roles');
    expect(drawer?.textContent).toContain('Site-scoped roles');
    expect(drawer?.textContent).toContain('Website Manager');
    expect(drawer?.textContent).toContain('Locked');
    const [locked, marketing] = drawer!.querySelectorAll<HTMLInputElement>('lfx-ui-choicebox input');
    const [all, site] = drawer!.querySelectorAll<HTMLInputElement>('lfx-ui-checkbox input');
    expect(locked.checked).toBe(true);
    expect(locked.disabled).toBe(true);
    all.click();
    await fixture.whenStable();
    expect(site.disabled).toBe(true);
    expect(site.checked).toBe(true);
    all.click();
    await fixture.whenStable();
    expect(site.disabled).toBe(false);
    expect(site.checked).toBe(false);
    site.click();
    await fixture.whenStable();
    marketing.click();
    await fixture.whenStable();
    expect(service.put).not.toHaveBeenCalled();
    drawer!.querySelector<HTMLButtonElement>('[data-testid="marketing-os-edit-roles-save"] button')!.click();
    expect(service.put).toHaveBeenCalledExactlyOnceWith('/admin/org/people/jane-example/assignments', {
      assignments: expect.arrayContaining([
        { roleId: 'org_super_admin', scope: { type: 'org' } },
        { roleId: 'marketing_admin', scope: { type: 'org' } },
        { roleId: 'website_manager', scope: { type: 'site', id: 'site-example-main' } },
      ]),
    });
  });

  it.each([
    ['marketing-os-people-edit-jane-example', 'marketing-os-edit-roles-drawer', 'Marketing OS edit roles'],
    ['marketing-os-people-invite', 'marketing-os-invite-drawer', 'Marketing OS invite person'],
  ])('traps focus in %s, masks private content and returns focus on Escape', async (trigger, panel, action) => {
    TestBed.configureTestingModule({
      imports: [MarketingOsAdminPeopleComponent],
      providers: [provideRouter([]), { provide: MarketingOsService, useValue: mockMarketingOs() }],
    });
    const fixture = TestBed.createComponent(MarketingOsAdminPeopleComponent);
    fixture.detectChanges();
    const opener = fixture.nativeElement.querySelector(`[data-testid="${trigger}"] button`) as HTMLButtonElement;
    opener.focus();
    opener.click();
    await fixture.whenStable();
    const drawer = document.querySelector(`lfx-ui-drawer[data-testid="${panel}"]`);
    const dialog = drawer?.closest('[role="dialog"]');
    expect(dialog?.contains(document.activeElement)).toBe(true);
    expect(document.querySelectorAll('.cdk-focus-trap-anchor')).toHaveLength(2);
    expect(drawer?.getAttribute('data-dd-privacy')).toBe('mask');
    expect(drawer?.getAttribute('data-dd-action-name')).toBe(action);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(drawer?.isConnected).toBe(false));
    expect(document.activeElement).toBe(opener);
  });

  it('removes the portalled invitation immediately when access ends', async () => {
    const ended$ = new Subject<void>();
    TestBed.configureTestingModule({
      imports: [MarketingOsAdminPeopleComponent],
      providers: [provideRouter([]), { provide: MarketingOsService, useValue: mockMarketingOs({ ended$ }) }],
    });
    const fixture = TestBed.createComponent(MarketingOsAdminPeopleComponent);
    fixture.detectChanges();
    fixture.nativeElement.querySelector('[data-testid="marketing-os-people-invite"] button').click();
    await fixture.whenStable();
    const field = document.querySelector('[data-testid="marketing-os-invite-lfid"] input');
    expect(document.activeElement).toBe(field);
    ended$.next();
    expect(field?.isConnected).toBe(false);
  });

  it('renders Model Usage KPIs and preserves data on refresh error', () => {
    const service = mockMarketingOs();
    TestBed.configureTestingModule({
      imports: [MarketingOsModelUsageComponent],
      providers: [provideRouter([]), { provide: MarketingOsService, useValue: service }],
    });
    const fixture = TestBed.createComponent(MarketingOsModelUsageComponent);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('google/gemini-4-neon');
    service.getModelUsage.mockReturnValueOnce(throwError(() => new Error('down')));
    (el.querySelector('[data-testid="marketing-os-usage-preset-7"] button') as HTMLButtonElement)?.click();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="marketing-os-usage-error"]')?.textContent).toContain('Out of date');
  });

  it('renders Audit Log and Connections screens cleanly', () => {
    const service = mockMarketingOs();
    TestBed.configureTestingModule({
      imports: [MarketingOsAuditLogComponent, MarketingOsConnectionsComponent],
      providers: [provideRouter([]), { provide: MarketingOsService, useValue: service }],
    });
    const auditFix = TestBed.createComponent(MarketingOsAuditLogComponent);
    auditFix.detectChanges();
    expect(auditFix.nativeElement.textContent).toContain('model.settings.saved');

    const connFix = TestBed.createComponent(MarketingOsConnectionsComponent);
    connFix.detectChanges();
    expect(connFix.nativeElement.textContent).toContain('LFX Data (MCP)');
    expect(connFix.nativeElement.textContent).toContain('Uses your LFX permissions');
  });

  it('keeps the compute grouping when the person looks at Model usage and comes back', () => {
    const rows = [{ day: '2026-12-31', personId: 'ana', botId: 'brand', computer: 'person', seconds: 3600, cost: 0.1 }];
    const service = mockMarketingOs({ getComputeUsage: () => of({ from: '2026-12-01', to: '2026-12-31', timeZone: 'UTC', currency: 'USD', rows }) });
    TestBed.configureTestingModule({
      imports: [MarketingOsModelUsageComponent],
      providers: [provideRouter([]), { provide: MarketingOsService, useValue: service }],
    });
    const fixture = TestBed.createComponent(MarketingOsModelUsageComponent);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    const press = (selector: string, name: string) => {
      [...el.querySelectorAll<HTMLElement>(selector)].find((item) => item.textContent?.trim() === name)?.click();
      fixture.detectChanges();
    };
    press('[role="tab"]', 'Compute');
    press('[data-testid="ui-switch-option-label"]', 'Agent');
    expect(el.querySelector('[data-testid="marketing-os-compute-table"]')?.textContent).toContain('Brand Manager');
    press('[role="tab"]', 'Model usage');
    press('[role="tab"]', 'Compute');
    expect(el.querySelector('[data-testid="marketing-os-compute-table"]')?.textContent).toContain('Brand Manager');
  });

  it('opens the narrow-screen Admin menu in a drawer, and closes it on arrival and when access ends', async () => {
    const ended$ = new Subject<void>();
    const service = mockMarketingOs({ ended$ });
    TestBed.configureTestingModule({
      imports: [MarketingOsAdminShellComponent],
      providers: [provideRouter([{ path: '**', component: MarketingOsAdminHubComponent }]), { provide: MarketingOsService, useValue: service }],
    });
    const fixture = TestBed.createComponent(MarketingOsAdminShellComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    const button = fixture.nativeElement.querySelector('[data-testid="marketing-os-admin-open-drawer"] button') as HTMLButtonElement;
    const drawer = () => document.querySelector('[data-testid="marketing-os-admin-drawer"]');
    expect(drawer()).toBeNull();
    expect(button.getAttribute('aria-expanded')).toBe('false');
    button.click();
    fixture.detectChanges();
    expect(drawer()?.querySelector('[data-testid="marketing-os-admin-nav-computers"]')).toBeTruthy();
    expect(button.getAttribute('aria-expanded')).toBe('true');
    await TestBed.inject(Router).navigateByUrl('/elsewhere');
    await vi.waitFor(() => expect(drawer()).toBeNull());
    fixture.detectChanges();
    expect(button.getAttribute('aria-expanded')).toBe('false');
    button.click();
    fixture.detectChanges();
    // The page that is already open.
    await TestBed.inject(Router).navigateByUrl('/elsewhere');
    await vi.waitFor(() => expect(drawer()).toBeNull());
    button.click();
    fixture.detectChanges();
    expect(drawer()).toBeTruthy();
    ended$.next();
    expect(drawer()).toBeNull();
  });

  it('hides Models and Model usage in Admin shell & hub when those feature flags are disabled', () => {
    const service = mockMarketingOs({
      session: signal({
        role: 'admin',
        features: { brand: true, approvals: true, modelSettings: false, usage: false },
      }),
    });
    TestBed.configureTestingModule({
      imports: [MarketingOsAdminShellComponent, MarketingOsAdminHubComponent],
      providers: [provideRouter([]), { provide: MarketingOsService, useValue: service }],
    });
    const shellFix = TestBed.createComponent(MarketingOsAdminShellComponent);
    shellFix.detectChanges();
    expect(shellFix.nativeElement.querySelector('[data-testid="marketing-os-admin-nav-models"]')).toBeNull();
    expect(shellFix.nativeElement.querySelector('[data-testid="marketing-os-admin-nav-model-usage"]')).toBeNull();
    expect(shellFix.nativeElement.querySelector('[data-testid="marketing-os-admin-nav-credentials"]')).toBeTruthy();

    const hubFix = TestBed.createComponent(MarketingOsAdminHubComponent);
    hubFix.detectChanges();
    expect(hubFix.nativeElement.querySelector('[data-testid="marketing-os-admin-card-models"]')).toBeNull();
    expect(hubFix.nativeElement.querySelector('[data-testid="marketing-os-admin-card-model-usage"]')).toBeNull();
  });

  it('rejects invalid SMTP ports and saves both shared email checkbox settings after correction', () => {
    const putSpy = vi.fn(() => of({}));
    const service = mockMarketingOs({
      get: vi.fn((path: string) =>
        path.includes('/email')
          ? of({
              email: {
                enabled: false,
                smtpHost: 'smtp.example.com',
                smtpPort: 587,
                fromAddress: 'bot@example.com',
                credentialKeyId: null,
                notifyApprovals: true,
                notifyDigest: false,
              },
            })
          : of({ credentials: [] })
      ),
      put: putSpy,
    });
    TestBed.configureTestingModule({
      imports: [MarketingOsAdminEmailComponent],
      providers: [provideRouter([]), { provide: MarketingOsService, useValue: service }],
    });
    const fixture = TestBed.createComponent(MarketingOsAdminEmailComponent);
    fixture.detectChanges();
    const status = fixture.nativeElement.querySelector('[role="status"]') as HTMLElement;
    expect(status.textContent?.trim()).toBe('');
    expect(status.classList.contains('sr-only')).toBe(true);
    (fixture.componentInstance as unknown as { smtpPort: { set: (v: string) => void }; save: () => void }).smtpPort.set('99999');
    (fixture.componentInstance as unknown as { save: () => void }).save();
    fixture.detectChanges();
    expect(putSpy).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('1 and 65535');
    const form = fixture.nativeElement.querySelector('form') as HTMLFormElement;
    const checkboxes = form.querySelectorAll<HTMLInputElement>('lfx-ui-checkbox input[type="checkbox"]');
    expect(checkboxes).toHaveLength(2);
    expect(checkboxes[0].checked).toBe(false);
    expect(checkboxes[1].checked).toBe(true);
    checkboxes[0].click();
    checkboxes[1].click();
    (fixture.componentInstance as unknown as { smtpPort: { set: (v: string) => void } }).smtpPort.set('587');
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(putSpy).toHaveBeenCalledWith('/admin/controls/email', expect.objectContaining({ enabled: true, notifyApprovals: false }));
    fixture.detectChanges();
    expect(status.textContent?.trim()).toBe('Email settings saved.');
    expect(status.classList.contains('sr-only')).toBe(false);

    (fixture.componentInstance as unknown as { smtpPort: { set: (v: string) => void } }).smtpPort.set('');
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="status"]')).toBe(status);
    expect(status.textContent?.trim()).toBe('');
    expect(status.classList.contains('sr-only')).toBe(true);
  });

  it('surfaces role catalog errors on People screen and disables Edit roles until loaded', () => {
    const service = mockMarketingOs({
      get: vi.fn((path: string) => {
        if (path === '/admin/org/roles') return throwError(() => new Error('catalog failed'));
        return of({
          people: [
            {
              id: 'jane-example',
              displayName: 'Jane Example',
              email: 'jane.example@example.org',
              status: 'active',
              lastActiveAt: '2026-12-30T10:00:00Z',
              isSelf: true,
              lockLastOrgSuperAdmin: false,
              assignments: [{ roleId: 'org_super_admin', scope: { type: 'org' } }],
              actions: { editRoles: { allowed: true }, remove: { allowed: false }, reactivate: { allowed: false } },
            },
          ],
        });
      }),
    });
    TestBed.configureTestingModule({
      imports: [MarketingOsAdminPeopleComponent],
      providers: [provideRouter([]), { provide: MarketingOsService, useValue: service }],
    });
    const fixture = TestBed.createComponent(MarketingOsAdminPeopleComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="marketing-os-people-roles-error"]')).toBeTruthy();
    const editBtn = fixture.nativeElement.querySelector('[data-testid="marketing-os-people-edit-jane-example"] button') as HTMLButtonElement;
    expect(editBtn.disabled).toBe(true);
  });

  it('pins audit window across loadMore and ignores stale loadMore responses after a filter change', () => {
    const loadMoreSubject = new Subject<{
      auditEvents: { id: string; createdAt: string; eventType: string; targetType: string; targetId: string | null }[];
      nextCursor: string | null;
    }>();
    const getAuditEvents = vi
      .fn()
      .mockReturnValueOnce(
        of({
          auditEvents: [{ id: 'e1', createdAt: '2026-12-30T12:00:00Z', eventType: 'a1', targetType: 'model', targetId: 'm' }],
          nextCursor: 'c1',
        })
      )
      .mockReturnValueOnce(loadMoreSubject.asObservable())
      .mockReturnValueOnce(
        of({
          auditEvents: [{ id: 'e2', createdAt: '2026-12-30T13:00:00Z', eventType: 'a2', targetType: 'audit', targetId: 'a' }],
          nextCursor: null,
        })
      );
    const service = mockMarketingOs({ getAuditEvents });
    TestBed.configureTestingModule({
      imports: [MarketingOsAuditLogComponent],
      providers: [provideRouter([]), { provide: MarketingOsService, useValue: service }],
    });
    const fixture = TestBed.createComponent(MarketingOsAuditLogComponent);
    fixture.detectChanges();
    const cmp = fixture.componentInstance as unknown as {
      loadMore: () => void;
      onWindowChange: (w: string) => void;
    };
    cmp.loadMore();
    expect(getAuditEvents.mock.calls[1][0].from).toBe(getAuditEvents.mock.calls[0][0].from);
    cmp.onWindowChange('7d');
    loadMoreSubject.next({
      auditEvents: [{ id: 'stale', createdAt: '2026-12-29T00:00:00Z', eventType: 'stale.evt', targetType: 'model', targetId: 'x' }],
      nextCursor: null,
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('a2');
    expect(fixture.nativeElement.textContent).not.toContain('stale.evt');
  });

  it('sends site-scoped roles from the Invite person drawer and uses selected filters on CSV export after a failed initial audit load', async () => {
    const postSpy = vi.fn(() => of({}));
    const exportAuditCsv = vi.fn(() => of({ csv: 'id\n1\n', filename: 'audit.csv', truncatedCount: null }));
    const service = mockMarketingOs({
      post: postSpy,
      getAuditEvents: vi.fn(() => throwError(() => new Error('unavailable'))),
      exportAuditCsv,
    });
    TestBed.configureTestingModule({
      imports: [MarketingOsAdminPeopleComponent, MarketingOsAuditLogComponent],
      providers: [provideRouter([]), { provide: MarketingOsService, useValue: service }],
    });

    const peopleFix = TestBed.createComponent(MarketingOsAdminPeopleComponent);
    peopleFix.detectChanges();
    const peopleCmp = peopleFix.componentInstance as unknown as {
      openInvite: () => void;
      inviteLfid: { set: (v: string) => void };
      inviteName: { set: (v: string) => void };
      inviteEmail: { set: (v: string) => void };
      submitInvite: () => void;
    };
    peopleCmp.openInvite();
    await peopleFix.whenStable();
    expect(document.querySelector('[data-testid="marketing-os-invite-drawer"]')?.textContent).toContain('Site-scoped roles');
    peopleCmp.inviteLfid.set('alex-example');
    peopleCmp.inviteName.set('Alex Example');
    peopleCmp.inviteEmail.set('alex@example.org');
    const invite = document.querySelector('[data-testid="marketing-os-invite-drawer"]')!;
    invite.querySelectorAll<HTMLInputElement>('lfx-ui-checkbox input')[1].click();
    await peopleFix.whenStable();
    invite.querySelector<HTMLInputElement>('lfx-ui-choicebox input[value="marketing_admin"]')!.click();
    await peopleFix.whenStable();
    peopleCmp.submitInvite();
    await vi.waitFor(() => expect(document.querySelector('[data-testid="marketing-os-invite-drawer"]')).toBeNull());
    expect(postSpy).toHaveBeenCalledWith(
      '/admin/org/invites',
      expect.objectContaining({
        lfid: 'alex-example',
        assignments: expect.arrayContaining([
          { roleId: 'viewer', scope: { type: 'org' } },
          { roleId: 'marketing_admin', scope: { type: 'org' } },
          { roleId: 'website_manager', scope: { type: 'site', id: 'site-example-main' } },
        ]),
      })
    );

    const auditFix = TestBed.createComponent(MarketingOsAuditLogComponent);
    auditFix.detectChanges();
    (auditFix.componentInstance as unknown as { exportCsv: () => void }).exportCsv();
    expect(exportAuditCsv).toHaveBeenCalledWith(expect.objectContaining({ from: expect.any(String) }));
  });
});
