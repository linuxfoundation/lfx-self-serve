// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import '@angular/compiler';

import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ORG_CLA_MANAGER_REFUSAL_COPY, ORG_CLA_MANAGER_REMOVE_COPY, ORG_CLA_MANAGERS_COPY } from '@lfx-one/shared/constants';
import type { OrgClaGroup, OrgClaManager } from '@lfx-one/shared/interfaces';
import { OrgEditAccessService } from '@services/org-edit-access.service';
import { OrgLensClaService } from '@services/org-lens-cla.service';
import { OrgClaSelfRemovalsService } from '@shared/services/org-cla-self-removals.service';
import { Confirmation, ConfirmationService, MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { Tooltip } from 'primeng/tooltip';
import { of, Subject, throwError } from 'rxjs';
import type { MockInstance } from 'vitest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { OrgEasyclaManagersComponent } from './org-easycla-managers.component';

describe('OrgEasyclaManagersComponent', () => {
  const ORG_UID = '0014100000Te2ovAAB';
  const SIGNATURE_ID = 'signature-uuid-1';
  const PROJECT = 'a09410000182dD2AAI';
  const PAIR_PROJECT = 'a09410000182dD3AAI';

  const getManagers = vi.fn();
  const addManager = vi.fn();
  const addInitialManager = vi.fn();
  const canEditSelected = signal(false);
  const removeManager = vi.fn();
  const checkPermission = vi.fn();
  const addMessage = vi.fn();
  const openDialog = vi.fn();

  // The real service, spied on rather than stubbed: `p-confirmdialog` in the template subscribes
  // to its `requireConfirmation$`, which a bare object does not have.
  let confirmationService: ConfirmationService;
  let confirm: MockInstance<(confirmation: Confirmation) => ConfirmationService>;

  function manager(overrides: Partial<OrgClaManager> = {}): OrgClaManager {
    return { lfUsername: 'kmensah', name: 'Kwame Mensah', email: 'kwame.mensah@example.org', addedOn: '2024-05-02T11:00:00Z', ...overrides };
  }

  function group(overrides: Partial<OrgClaGroup> = {}): OrgClaGroup {
    return {
      id: SIGNATURE_ID,
      claGroupName: 'Nimbus Foundation CLA',
      foundationSfid: PROJECT,
      pairProjectSfid: PAIR_PROJECT,
      projects: [{ projectName: 'Cascade', projectSfid: PAIR_PROJECT }],
      signed: true,
      status: 'signed',
      needsClaManager: false,
      claManagersCount: 2,
      viewerIsClaManager: true,
      ...overrides,
    };
  }

  let fixture: ComponentFixture<OrgEasyclaManagersComponent>;
  let component: OrgEasyclaManagersComponent;

  async function render(signed = true, row: OrgClaGroup = group({ signed })): Promise<void> {
    fixture = TestBed.createComponent(OrgEasyclaManagersComponent);
    fixture.componentRef.setInput('orgUid', ORG_UID);
    fixture.componentRef.setInput('signatureId', SIGNATURE_ID);
    fixture.componentRef.setInput('signed', signed);
    fixture.componentRef.setInput('claGroup', row);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function addButton(): HTMLButtonElement | null {
    return fixture.nativeElement.querySelector('[data-testid="org-easycla-managers-add"] button');
  }

  function addAriaLabel(): string | null | undefined {
    return fixture.nativeElement.querySelector('[data-testid="org-easycla-managers-add"] [aria-label]')?.getAttribute('aria-label');
  }

  function addTooltip(): string | undefined {
    const host = fixture.debugElement.query(By.css('[data-testid="org-easycla-managers-add"] p-button'));
    return host?.injector.get(Tooltip, null)?.content as string | undefined;
  }

  function acceptConfirmation(): void {
    confirm.mock.calls.at(-1)?.[0]?.accept?.();
  }

  beforeEach(async () => {
    vi.clearAllMocks();
    confirmationService = new ConfirmationService();
    confirm = vi.spyOn(confirmationService, 'confirm');
    getManagers.mockReturnValue(
      of({ signatureId: SIGNATURE_ID, managers: [manager(), manager({ lfUsername: 'aporter', name: 'Ada Porter', isViewer: true })] })
    );
    addManager.mockReturnValue(of(manager()));
    addInitialManager.mockReturnValue(of(manager()));
    canEditSelected.set(false);
    removeManager.mockReturnValue(of(undefined));
    checkPermission.mockReturnValue(of(true));

    await TestBed.configureTestingModule({
      imports: [OrgEasyclaManagersComponent],
      providers: [
        provideNoopAnimations(),
        { provide: MessageService, useValue: { add: addMessage } },
        { provide: OrgEditAccessService, useValue: { canEditSelected } },
      ],
    })
      .overrideComponent(OrgEasyclaManagersComponent, {
        set: {
          providers: [
            { provide: OrgLensClaService, useValue: { getManagers, addManager, addInitialManager, removeManager, checkPermission } },
            { provide: DialogService, useValue: { open: openDialog } },
            { provide: ConfirmationService, useValue: confirmationService },
          ],
        },
      })
      .compileComponents();
  });

  it('fetches once constructed, because the parent only creates this panel while the tab is selected', async () => {
    await render();

    expect(getManagers).toHaveBeenCalledTimes(1);
  });

  it('does not fetch again when asked to load a second time', async () => {
    await render();

    component.loadIfNeeded();
    component.loadIfNeeded();
    await fixture.whenStable();

    expect(getManagers).toHaveBeenCalledTimes(1);
  });

  it('fetches nothing for an unsigned agreement, which has no managers and no add control', async () => {
    await render(false);

    component.loadIfNeeded();

    expect(getManagers).not.toHaveBeenCalled();
  });

  it('reports the roster length so the tab badge follows the list', async () => {
    const counts: number[] = [];
    fixture = TestBed.createComponent(OrgEasyclaManagersComponent);
    fixture.componentRef.setInput('orgUid', ORG_UID);
    fixture.componentRef.setInput('signatureId', SIGNATURE_ID);
    fixture.componentRef.setInput('signed', true);
    fixture.componentRef.setInput('claGroup', group());
    component = fixture.componentInstance;
    component.managerCountChanged.subscribe((count) => counts.push(count));
    fixture.detectChanges();
    await fixture.whenStable();

    expect(counts).toEqual([2]);
  });

  it('links a conservative manager email through buildMeetingOrganizerMailto', async () => {
    await render();

    component.loadIfNeeded();
    await fixture.whenStable();
    fixture.detectChanges();

    const link = fixture.nativeElement.querySelector('[data-testid="org-easycla-managers-email"]') as HTMLAnchorElement;
    expect(link.tagName).toBe('A');
    expect(link.getAttribute('href')).toBe('mailto:kwame.mensah@example.org');
  });

  it('renders a suspicious manager email as plain text with no mailto link', async () => {
    getManagers.mockReturnValue(of({ signatureId: SIGNATURE_ID, managers: [manager({ email: 'victim@example.com%0D%0ABcc:attacker@example.com' })] }));
    await render();

    component.loadIfNeeded();
    await fixture.whenStable();
    fixture.detectChanges();

    const email = fixture.nativeElement.querySelector('[data-testid="org-easycla-managers-email"]');
    expect(email.tagName).toBe('SPAN');
    expect(fixture.nativeElement.querySelector('a[data-testid="org-easycla-managers-email"]')).toBeFalsy();
  });

  it('renders a load failure as a failure, never as an empty roster', async () => {
    getManagers.mockReturnValue(throwError(() => new Error('upstream down')));
    await render();

    component.loadIfNeeded();
    await fixture.whenStable();
    fixture.detectChanges();

    const html = fixture.nativeElement.textContent as string;
    expect(fixture.nativeElement.querySelector('[data-testid="org-easycla-managers-error"]')).toBeTruthy();
    expect(html).not.toContain('no CLA Managers yet');
    expect(addButton()?.disabled).toBe(true);
    expect(component['canAdd']()).toBe(false);
  });

  it('retries a failed load', async () => {
    getManagers.mockReturnValueOnce(throwError(() => new Error('upstream down')));
    await render();
    component.loadIfNeeded();
    await fixture.whenStable();
    fixture.detectChanges();

    fixture.nativeElement.querySelector('[data-testid="org-easycla-managers-retry"] button').click();
    await fixture.whenStable();

    expect(getManagers).toHaveBeenCalledTimes(2);
  });

  it('drops a response that arrives after the viewer has moved to another agreement', async () => {
    const late = new Subject<{ signatureId: string; managers: OrgClaManager[] }>();
    const pending = new Subject<{ signatureId: string; managers: OrgClaManager[] }>();
    getManagers.mockReturnValueOnce(late).mockReturnValueOnce(pending);
    await render();
    component.loadIfNeeded();

    fixture.componentRef.setInput('signatureId', 'signature-a-different-agreement');
    fixture.detectChanges();
    await fixture.whenStable();

    late.next({ signatureId: SIGNATURE_ID, managers: [manager()] });
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-testid="org-easycla-managers-table"]')).toBeFalsy();
  });

  it('re-fetches when the agreement changes with the tab already open', async () => {
    await render();
    component.loadIfNeeded();
    await fixture.whenStable();

    fixture.componentRef.setInput('signatureId', 'signature-uuid-2');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(getManagers).toHaveBeenCalledTimes(2);
    expect(getManagers).toHaveBeenLastCalledWith(ORG_UID, 'signature-uuid-2');
  });

  it('starts a replacement fetch when context changes during a pending roster GET', async () => {
    const first = new Subject<{ signatureId: string; managers: OrgClaManager[] }>();
    getManagers.mockReturnValueOnce(first).mockReturnValueOnce(of({ signatureId: 'signature-uuid-2', managers: [manager()] }));
    await render();
    component.loadIfNeeded();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-testid="org-easycla-managers-loading"]')).toBeTruthy();

    fixture.componentRef.setInput('signatureId', 'signature-uuid-2');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(getManagers).toHaveBeenCalledTimes(2);
    expect(fixture.nativeElement.querySelector('[data-testid="org-easycla-managers-table"]')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('[data-testid="org-easycla-managers-loading"]')).toBeFalsy();
  });

  it('re-fetches when the organization changes for a same-id agreement', async () => {
    await render();
    component.loadIfNeeded();
    await fixture.whenStable();

    fixture.componentRef.setInput('orgUid', '0014100000Te2owAAB');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(getManagers).toHaveBeenCalledTimes(2);
    expect(getManagers).toHaveBeenLastCalledWith('0014100000Te2owAAB', SIGNATURE_ID);
  });

  it('fetches the roster when the agreement becomes signed while the tab is already open', async () => {
    await render(false);

    expect(getManagers).not.toHaveBeenCalled();

    fixture.componentRef.setInput('signed', true);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(getManagers).toHaveBeenCalledTimes(1);
  });

  it('drops a failed load for a previous agreement rather than masking the new roster', async () => {
    const late = new Subject<{ signatureId: string; managers: OrgClaManager[] }>();
    getManagers.mockReturnValueOnce(late).mockReturnValueOnce(of({ signatureId: 'signature-uuid-2', managers: [manager()] }));
    await render();
    component.loadIfNeeded();

    fixture.componentRef.setInput('signatureId', 'signature-uuid-2');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    late.error(new Error('upstream down'));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-testid="org-easycla-managers-error"]')).toBeFalsy();
    expect(fixture.nativeElement.querySelector('[data-testid="org-easycla-managers-table"]')).toBeTruthy();
  });

  it('closes an open confirm when the panel is destroyed', async () => {
    const close = vi.spyOn(confirmationService, 'close');
    await render();
    component.loadIfNeeded();
    await fixture.whenStable();

    component['confirmRemove'](manager());
    fixture.destroy();

    expect(close).toHaveBeenCalled();
  });

  describe('removal', () => {
    it('uses second-person copy when the viewer is removing themselves', async () => {
      await render();
      component.loadIfNeeded();
      await fixture.whenStable();

      component['confirmRemove'](manager({ lfUsername: 'aporter', name: 'Ada Porter', isViewer: true }));

      expect(confirm.mock.calls.at(-1)?.[0].message).toBe(ORG_CLA_MANAGER_REMOVE_COPY.self);
    });

    it('names the other person when the viewer is removing somebody else', async () => {
      await render();
      component.loadIfNeeded();
      await fixture.whenStable();

      component['confirmRemove'](manager());

      expect(confirm.mock.calls.at(-1)?.[0].message).toBe(ORG_CLA_MANAGER_REMOVE_COPY.other('Kwame Mensah'));
    });

    it('makes the sole manager inoperable and says why, rather than hiding the control', async () => {
      getManagers.mockReturnValue(of({ signatureId: SIGNATURE_ID, managers: [manager()] }));
      await render();
      component.loadIfNeeded();
      await fixture.whenStable();
      fixture.detectChanges();

      const blocked = fixture.nativeElement.querySelector('[data-testid="org-easycla-managers-remove-blocked"]');
      expect(blocked).toBeTruthy();
      expect(fixture.nativeElement.querySelector('[data-testid="org-easycla-managers-remove"]')).toBeFalsy();
      expect(fixture.nativeElement.querySelector('[data-testid="org-easycla-managers-last-manager-hint"]')?.textContent).toContain(
        ORG_CLA_MANAGERS_COPY.lastManagerHint
      );
    });

    it('re-reads the roster after a removal rather than splicing the row out', async () => {
      await render();
      component.loadIfNeeded();
      await fixture.whenStable();

      component['confirmRemove'](manager());
      acceptConfirmation();
      await fixture.whenStable();

      expect(removeManager).toHaveBeenCalledWith(ORG_UID, SIGNATURE_ID, 'kmensah');
      expect(getManagers).toHaveBeenCalledTimes(2);
    });

    it('clears cached write grants after the viewer removes themselves', async () => {
      await render();
      component.loadIfNeeded();
      await fixture.whenStable();

      expect(component['canAdd']()).toBe(true);
      expect(component['canRemove']()).toBe(true);

      component['confirmRemove'](manager({ lfUsername: 'aporter', name: 'Ada Porter', isViewer: true }));
      acceptConfirmation();
      await fixture.whenStable();

      expect(component['canAdd']()).toBe(false);
      expect(component['canRemove']()).toBe(false);
    });

    it('records the removal for the page when the viewer removes themselves, and only then', async () => {
      await render();
      component.loadIfNeeded();
      await fixture.whenStable();
      const selfRemovals = TestBed.inject(OrgClaSelfRemovalsService);

      component['confirmRemove'](manager());
      acceptConfirmation();
      await fixture.whenStable();
      expect(selfRemovals.removed(ORG_UID, SIGNATURE_ID)).toBe(false);

      component['confirmRemove'](manager({ lfUsername: 'aporter', name: 'Ada Porter', isViewer: true }));
      acceptConfirmation();
      await fixture.whenStable();
      expect(selfRemovals.removed(ORG_UID, SIGNATURE_ID)).toBe(true);
    });

    it('treats only the row the server flags as the viewer’s own', async () => {
      await render();
      component.loadIfNeeded();
      await fixture.whenStable();
      const selfRemovals = TestBed.inject(OrgClaSelfRemovalsService);

      component['confirmRemove'](manager({ lfUsername: 'aporter', name: 'Ada Porter' }));
      acceptConfirmation();
      await fixture.whenStable();
      expect(selfRemovals.removed(ORG_UID, SIGNATURE_ID)).toBe(false);

      component['confirmRemove'](manager({ lfUsername: 'ada-lf', name: 'Ada Porter', isViewer: true }));
      acceptConfirmation();
      await fixture.whenStable();
      expect(selfRemovals.removed(ORG_UID, SIGNATURE_ID)).toBe(true);
    });

    it('tells the page the roster changed after a successful add or self-removal, and not after removing someone else or a refused add', async () => {
      await render();
      component.loadIfNeeded();
      await fixture.whenStable();
      let changes = 0;
      component.rosterChanged.subscribe(() => changes++);
      const target = { orgUid: ORG_UID, signatureId: SIGNATURE_ID };

      component['addManager']({ firstName: 'Ada', lastName: 'Porter', email: 'ada.porter@example.org' }, target);
      await fixture.whenStable();
      expect(changes).toBe(1);

      component['confirmRemove'](manager());
      acceptConfirmation();
      await fixture.whenStable();
      expect(removeManager).toHaveBeenCalledWith(ORG_UID, SIGNATURE_ID, 'kmensah');
      expect(changes).toBe(1);

      component['confirmRemove'](manager({ lfUsername: 'aporter', name: 'Ada Porter', isViewer: true }));
      acceptConfirmation();
      await fixture.whenStable();
      expect(changes).toBe(2);

      addManager.mockReturnValue(throwError(() => ({ error: { upstreamCode: 'something-new' } })));
      component['addManager']({ firstName: 'Ada', lastName: 'Porter', email: 'ada.porter@example.org' }, target);
      await fixture.whenStable();
      expect(changes).toBe(2);
    });

    it('records the self-removal even when the panel is gone before the removal lands', async () => {
      const answer = new Subject<void>();
      removeManager.mockReturnValue(answer);
      await render();
      component.loadIfNeeded();
      await fixture.whenStable();

      component['confirmRemove'](manager({ lfUsername: 'aporter', name: 'Ada Porter', isViewer: true }));
      acceptConfirmation();
      fixture.destroy();
      answer.next();
      answer.complete();

      expect(TestBed.inject(OrgClaSelfRemovalsService).removed(ORG_UID, SIGNATURE_ID)).toBe(true);
    });

    it('drops an open confirm when the agreement changes', async () => {
      const close = vi.spyOn(confirmationService, 'close');
      await render();
      component.loadIfNeeded();
      await fixture.whenStable();

      component['confirmRemove'](manager());
      fixture.componentRef.setInput('signatureId', 'signature-uuid-2');
      fixture.detectChanges();
      await fixture.whenStable();

      expect(close).toHaveBeenCalled();
    });
  });

  describe('refusals', () => {
    it.each([['no-lf-login'], ['lf-username-required'], ['not-authorized'], ['last-manager'], ['already-manager']] as const)(
      "renders this application's own copy for %s",
      async (refusal) => {
        addManager.mockReturnValue(throwError(() => ({ error: { upstreamCode: refusal } })));
        await render();
        component.loadIfNeeded();
        await fixture.whenStable();

        component['addManager']({ firstName: 'Ada', lastName: 'Porter', email: 'ada.porter@example.org' }, { orgUid: ORG_UID, signatureId: SIGNATURE_ID });
        await fixture.whenStable();

        expect(addMessage).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: ORG_CLA_MANAGER_REFUSAL_COPY[refusal] }));
      }
    );

    it('falls back to the generic outcome for a classification it does not recognise', async () => {
      addManager.mockReturnValue(throwError(() => ({ error: { upstreamCode: 'something-new' } })));
      await render();

      component['addManager']({ firstName: 'Ada', lastName: 'Porter', email: 'ada.porter@example.org' }, { orgUid: ORG_UID, signatureId: SIGNATURE_ID });
      await fixture.whenStable();

      expect(addMessage).toHaveBeenCalledWith(expect.objectContaining({ detail: ORG_CLA_MANAGER_REFUSAL_COPY.unknown }));
    });

    it('uses the read-only copy when impersonation blocked the write', async () => {
      addManager.mockReturnValue(throwError(() => ({ status: 403, error: { code: 'IMPERSONATION_READ_ONLY' } })));
      await render();

      component['addManager']({ firstName: 'Ada', lastName: 'Porter', email: 'ada.porter@example.org' }, { orgUid: ORG_UID, signatureId: SIGNATURE_ID });
      await fixture.whenStable();

      expect(addMessage).toHaveBeenCalledWith(expect.objectContaining({ detail: 'This change is not available while impersonating a user.' }));
    });

    it('leaves the roster untouched when a write is refused', async () => {
      await render();
      component.loadIfNeeded();
      await fixture.whenStable();
      getManagers.mockClear();

      removeManager.mockReturnValue(throwError(() => ({ error: { upstreamCode: 'last-manager' } })));
      component['confirmRemove'](manager());
      acceptConfirmation();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(getManagers).not.toHaveBeenCalled();
      expect(fixture.nativeElement.querySelectorAll('[data-testid="org-easycla-managers-row"]')).toHaveLength(2);
    });
  });

  describe('ACS write grants', () => {
    it('asks ACS for Add and Remove as two strings, not one, and carries the foundation pair alongside the project pair', async () => {
      await render();

      expect(checkPermission).toHaveBeenCalledWith(ORG_UID, 'approval-list-update', PAIR_PROJECT, PROJECT);
      expect(checkPermission).toHaveBeenCalledWith(ORG_UID, 'cla-manager-delete', PAIR_PROJECT, PROJECT);
    });

    it('does not ask ACS for an unsigned agreement', async () => {
      await render(false);

      expect(checkPermission).not.toHaveBeenCalled();
    });

    it('disables Add without a reason and hides Remove when ACS denies both for a viewer on the roster', async () => {
      checkPermission.mockReturnValue(of(false));
      await render();
      component.loadIfNeeded();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(addButton()?.disabled).toBe(true);
      expect(addTooltip()).toBeUndefined();
      expect(addAriaLabel()).toBe(ORG_CLA_MANAGERS_COPY.addAction);
      expect(fixture.nativeElement.querySelector('[data-testid="org-easycla-managers-remove"]')).toBeFalsy();
      expect(fixture.nativeElement.querySelector('[data-testid="org-easycla-managers-table"]')).toBeTruthy();
    });

    it('enables Add only when approval-list-update is allowed', async () => {
      checkPermission.mockImplementation((_org: string, action: string) => of(action === 'approval-list-update'));
      await render();
      component.loadIfNeeded();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(addButton()?.disabled).toBe(false);
      expect(fixture.nativeElement.querySelector('[data-testid="org-easycla-managers-remove"]')).toBeFalsy();
    });

    it('shows Remove only when cla-manager-delete is allowed', async () => {
      checkPermission.mockImplementation((_org: string, action: string) => of(action === 'cla-manager-delete'));
      await render();
      component.loadIfNeeded();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(addButton()?.disabled).toBe(true);
      expect(fixture.nativeElement.querySelector('[data-testid="org-easycla-managers-remove"]')).toBeTruthy();
    });

    it('fails closed when the pair cannot be resolved rather than guessing a project', async () => {
      await render(
        true,
        group({
          pairProjectSfid: undefined,
          foundationSfid: undefined,
          projects: [{ projectName: 'Cascade' }, { projectName: 'Driftwood' }],
        })
      );
      component.loadIfNeeded();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(checkPermission).not.toHaveBeenCalled();
      expect(addButton()?.disabled).toBe(true);
      expect(fixture.nativeElement.querySelector('[data-testid="org-easycla-managers-remove"]')).toBeFalsy();
    });

    it('does not open Add when ACS has denied it', async () => {
      checkPermission.mockReturnValue(of(false));
      await render();

      component['openAdd']();

      expect(openDialog).not.toHaveBeenCalled();
    });

    it('does not open Add while the roster is still loading', async () => {
      const pending = new Subject<{ signatureId: string; managers: OrgClaManager[] }>();
      getManagers.mockReturnValue(pending);
      await render();

      component['openAdd']();

      expect(openDialog).not.toHaveBeenCalled();
    });

    it('does not open Add after the roster load fails', async () => {
      getManagers.mockReturnValue(throwError(() => new Error('upstream down')));
      await render();
      component.loadIfNeeded();
      await fixture.whenStable();

      component['openAdd']();

      expect(openDialog).not.toHaveBeenCalled();
    });

    it('does not open Remove while the roster is still loading', async () => {
      const pending = new Subject<{ signatureId: string; managers: OrgClaManager[] }>();
      getManagers.mockReturnValue(pending);
      await render();

      component['confirmRemove'](manager());

      expect(confirm).not.toHaveBeenCalled();
    });
  });

  describe('viewer off the CCLA roster', () => {
    it('disables Add and says who can use it, even though ACS allows the write', async () => {
      await render(true, group({ viewerIsClaManager: false }));
      component.loadIfNeeded();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(addButton()?.disabled).toBe(true);
      expect(addTooltip()).toBe(ORG_CLA_MANAGERS_COPY.offRosterReason);
      expect(addAriaLabel()).toContain(ORG_CLA_MANAGERS_COPY.offRosterReason);
    });

    it('offers no Remove, blocked Remove, or last-manager hint on any row', async () => {
      await render(true, group({ viewerIsClaManager: false }));
      component.loadIfNeeded();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelectorAll('[data-testid="org-easycla-managers-row"]')).toHaveLength(2);
      expect(fixture.nativeElement.querySelector('[data-testid="org-easycla-managers-remove"]')).toBeFalsy();
      expect(fixture.nativeElement.querySelector('[data-testid="org-easycla-managers-remove-blocked"]')).toBeFalsy();
      expect(fixture.nativeElement.querySelector('[data-testid="org-easycla-managers-last-manager-hint"]')).toBeFalsy();
    });

    it('offers no blocked Remove on a sole manager either', async () => {
      getManagers.mockReturnValue(of({ signatureId: SIGNATURE_ID, managers: [manager()] }));
      await render(true, group({ viewerIsClaManager: false }));
      component.loadIfNeeded();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('[data-testid="org-easycla-managers-remove-blocked"]')).toBeFalsy();
      expect(fixture.nativeElement.querySelector('[data-testid="org-easycla-managers-last-manager-hint"]')).toBeFalsy();
    });

    it('opens neither the add dialog nor a remove confirmation when reached another way', async () => {
      await render(true, group({ viewerIsClaManager: false }));
      component.loadIfNeeded();
      await fixture.whenStable();

      component['openAdd']();
      component['confirmRemove'](manager());

      expect(openDialog).not.toHaveBeenCalled();
      expect(confirm).not.toHaveBeenCalled();
    });

    it('enables Add, with no reason attached, once the page re-reads the viewer onto the roster', async () => {
      await render(true, group({ viewerIsClaManager: false }));
      component.loadIfNeeded();
      await fixture.whenStable();

      fixture.componentRef.setInput('claGroup', group());
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(addButton()?.disabled).toBe(false);
      expect(addTooltip()).toBeUndefined();
      expect(addAriaLabel()).toBe(ORG_CLA_MANAGERS_COPY.addAction);
    });
  });

  describe('first CLA Manager on a CCLA with none', () => {
    const request = { firstName: 'Ada', lastName: 'Porter', email: 'ada.porter@example.org' };
    const managerless = (): OrgClaGroup => group({ viewerIsClaManager: false, claManagersCount: 0 });

    async function renderEmpty(canEdit: boolean): Promise<void> {
      canEditSelected.set(canEdit);
      getManagers.mockReturnValue(of({ signatureId: SIGNATURE_ID, managers: [] }));
      checkPermission.mockReturnValue(of(false));
      await render(true, managerless());
      component.loadIfNeeded();
      await fixture.whenStable();
      fixture.detectChanges();
    }

    function openWith(answer: typeof request | undefined): void {
      const onClose = new Subject<typeof request | undefined>();
      openDialog.mockReturnValue({ onClose, close: vi.fn() });
      component['openAdd']();
      onClose.next(answer);
    }

    it('enables Add for someone who can edit the company, with no reason attached, though ACS grants nothing', async () => {
      await renderEmpty(true);

      expect(addButton()?.disabled).toBe(false);
      expect(addTooltip()).toBeUndefined();
      expect(addAriaLabel()).toBe(ORG_CLA_MANAGERS_COPY.addAction);
      expect(fixture.nativeElement.querySelector('[data-testid="org-easycla-managers-empty"]')?.textContent).toContain(ORG_CLA_MANAGERS_COPY.emptyCanAdd);
    });

    it('sends the dialog answer to the first-manager write, not the manager-only one', async () => {
      await renderEmpty(true);

      openWith(request);
      await fixture.whenStable();

      expect(addInitialManager).toHaveBeenCalledWith(ORG_UID, SIGNATURE_ID, request);
      expect(addManager).not.toHaveBeenCalled();
      expect(addMessage).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success', summary: ORG_CLA_MANAGERS_COPY.addedTitle }));
    });

    it('keeps Add disabled, and says who can use it, for someone who cannot edit the company', async () => {
      await renderEmpty(false);

      expect(addButton()?.disabled).toBe(true);
      expect(addTooltip()).toBe(ORG_CLA_MANAGERS_COPY.firstManagerReason);
      expect(fixture.nativeElement.querySelector('[data-testid="org-easycla-managers-empty"]')?.textContent).not.toContain(ORG_CLA_MANAGERS_COPY.emptyCanAdd);
      component['openAdd']();
      expect(openDialog).not.toHaveBeenCalled();
    });

    it('does not offer the first-manager write once the CCLA has a manager', async () => {
      canEditSelected.set(true);
      checkPermission.mockReturnValue(of(false));
      await render(true, group({ viewerIsClaManager: false }));
      component.loadIfNeeded();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(addButton()?.disabled).toBe(true);
      expect(addTooltip()).toBe(ORG_CLA_MANAGERS_COPY.offRosterReason);
    });

    it('does not offer it after the roster failed to load, since an empty list is then unknown', async () => {
      canEditSelected.set(true);
      getManagers.mockReturnValue(throwError(() => new Error('down')));
      await render(true, managerless());
      component.loadIfNeeded();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(addButton()?.disabled).toBe(true);
    });

    it('asks ACS again once the viewer is on the roster, so Add works after adding themselves', async () => {
      await renderEmpty(true);
      expect(checkPermission).toHaveBeenCalledTimes(2);

      checkPermission.mockReturnValue(of(true));
      getManagers.mockReturnValue(of({ signatureId: SIGNATURE_ID, managers: [manager({ isViewer: true })] }));
      openWith(request);
      fixture.componentRef.setInput('claGroup', group({ viewerIsClaManager: true, claManagersCount: 1 }));
      await fixture.whenStable();
      fixture.detectChanges();

      expect(checkPermission).toHaveBeenCalledTimes(4);
      expect(component['canAdd']()).toBe(true);
      expect(addButton()?.disabled).toBe(false);
    });

    it('explains a has-managers refusal and re-reads the roster', async () => {
      await renderEmpty(true);
      getManagers.mockClear();
      addInitialManager.mockReturnValue(throwError(() => ({ status: 409, error: { upstreamCode: 'has-managers' } })));

      openWith(request);
      await fixture.whenStable();

      expect(addMessage).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: ORG_CLA_MANAGER_REFUSAL_COPY['has-managers'] }));
      expect(getManagers).toHaveBeenCalledTimes(1);
    });
  });
});
