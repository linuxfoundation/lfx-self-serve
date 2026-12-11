// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import '@angular/compiler';

import { HttpErrorResponse } from '@angular/common/http';
import { ApplicationRef, computed, signal, TransferState, untracked } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { DEFAULT_RUNTIME_CONFIG, RUNTIME_CONFIG_KEY } from '@app/shared/providers/runtime-config.provider';
import type { Account, OrgClaGroup, OrgItem } from '@lfx-one/shared/interfaces';
import { AccountContextService } from '@services/account-context.service';
import { IntercomService } from '@services/intercom.service';
import { OrgLensClaService } from '@services/org-lens-cla.service';
import { OrgLensEmptyStateService } from '@services/org-lens-empty-state.service';
import { OrgEditAccessService } from '@services/org-edit-access.service';
import { OrgRoleGrantsService } from '@services/org-role-grants.service';
import { PersonaService } from '@services/persona.service';
import { OrgClaSelfRemovalsService } from '@shared/services/org-cla-self-removals.service';
import { OrgNavigationService } from '@shared/services/org-navigation.service';
// The no-access branch renders a `lfxOpenIntercom` support button, which injects MessageService.
import { MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { NEVER, of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { OrgEasyclaCoverageDialogComponent } from './org-easycla-coverage-dialog/org-easycla-coverage-dialog.component';
import { OrgEasyclaComponent } from './org-easycla.component';

function roleMissingError(): HttpErrorResponse {
  return new HttpErrorResponse({
    status: 403,
    error: { error: "You don't have an EasyCLA role at this company.", code: 'EASYCLA_ROLE_MISSING' },
  });
}

describe('OrgEasyclaComponent', () => {
  const SELECTED_ACCOUNT = { uid: '0014100000Te2ovAAB', accountName: 'Vertex Robotics' };

  const selectedAccount = signal<{ uid?: string | null; accountName: string } | null>(null);
  // Mirrors AccountContextService.selectedUrlSegment: the SFID, since these accounts carry no slug.
  const selectedUrlSegment = computed(() => selectedAccount()?.uid ?? null);
  const hasOrgSelectorAccess = signal(true);
  const grantsLoaded = signal(true);
  const personaLoaded = signal(true);
  const navLoaded = signal(true);
  const correlationId = signal<string | null>(null);
  // The page-level classifier, reduced to the one branch these scenarios drive: settled and holding nothing.
  const pageState = computed(() => (grantsLoaded() && personaLoaded() && !hasOrgSelectorAccess() ? 'no-organization' : null));
  const emptyStateService = {
    pageState,
    hasPageState: computed(() => pageState() !== null),
    employerName: signal(null),
    settled: computed(() => grantsLoaded() && personaLoaded()),
    // Mirrors OrgLensEmptyStateService.pageReady: settled, plus the org list when the caller has one.
    pageReady: computed(() => grantsLoaded() && personaLoaded() && (!hasOrgSelectorAccess() || navLoaded())),
    retrying: signal(false),
    retry: vi.fn(),
  };

  const getClaGroups = vi.fn();
  const checkPermission = vi.fn();
  const openDialog = vi.fn();

  function claGroup(overrides: Partial<OrgClaGroup> = {}): OrgClaGroup {
    return {
      id: 'signature-uuid-1',
      claGroupName: 'Nimbus Foundation CLA',
      claGroupId: 'cla-group-uuid-1',
      foundationName: 'Nimbus Foundation',
      projects: [{ projectName: 'Cascade' }, { projectName: 'Driftwood' }],
      signed: true,
      status: 'signed',
      needsClaManager: false,
      claManagersCount: 2,
      viewerIsClaManager: false,
      ...overrides,
    };
  }

  /** Eight fills exactly one page; anything past that is on page two. */
  function manyClaGroups(count: number): OrgClaGroup[] {
    return Array.from({ length: count }, (_, index) =>
      claGroup({ id: `signature-${index}`, claGroupName: `Foundation ${index} CLA`, projects: [{ projectName: `Project ${index}` }] })
    );
  }

  async function render(): Promise<ComponentFixture<OrgEasyclaComponent>> {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [OrgEasyclaComponent],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: AccountContextService, useValue: { selectedAccount, hasOrgSelectorAccess, selectedUrlSegment } },
        {
          provide: OrgRoleGrantsService,
          useValue: { loaded: grantsLoaded, correlationId, noteEmployeeViewAddressed: vi.fn(), noteFullAccessAddressed: vi.fn() },
        },
        { provide: OrgEditAccessService, useValue: { canEditSelected: signal(false) } },
        { provide: PersonaService, useValue: { personaLoaded } },
        { provide: OrgNavigationService, useValue: { loaded: navLoaded, resetAndReload: vi.fn() } },
        { provide: OrgLensEmptyStateService, useValue: emptyStateService },
        { provide: OrgLensClaService, useValue: { getClaGroups, checkPermission } },
        MessageService,
      ],
    }).compileComponents();

    // Component-level `providers` win over TestBed's, so the dialog is stubbed the same way the
    // detail spec stubs it — by overriding the component's own provider.
    TestBed.overrideComponent(OrgEasyclaComponent, {
      set: { providers: [{ provide: DialogService, useValue: { open: openDialog } }] },
    });

    const fixture = TestBed.createComponent(OrgEasyclaComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  function byTestId(fixture: ComponentFixture<OrgEasyclaComponent>, id: string): HTMLElement | null {
    return fixture.nativeElement.querySelector(`[data-testid="${id}"]`);
  }

  function allByTestId(fixture: ComponentFixture<OrgEasyclaComponent>, id: string): HTMLElement[] {
    return Array.from(fixture.nativeElement.querySelectorAll(`[data-testid="${id}"]`));
  }

  async function search(fixture: ComponentFixture<OrgEasyclaComponent>, term: string): Promise<void> {
    fixture.componentInstance['filterForm'].controls.search.setValue(term);
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(() => {
    selectedAccount.set(SELECTED_ACCOUNT);
    hasOrgSelectorAccess.set(true);
    grantsLoaded.set(true);
    personaLoaded.set(true);
    navLoaded.set(true);
    getClaGroups.mockReset();
    openDialog.mockReset();
    checkPermission.mockReset();
    getClaGroups.mockReturnValue(of({ orgUid: SELECTED_ACCOUNT.uid, claGroups: [] }));
    checkPermission.mockReturnValue(of(true));
  });

  describe('page chrome', () => {
    // Matches the sibling org-lens pages (memberships, projects) and the approved M3 design,
    // which titles the page "EasyCLA — {Company}".
    it('titles the page with the selected company', async () => {
      const fixture = await render();

      expect(byTestId(fixture, 'org-easycla-title')?.textContent).toContain('EasyCLA');
      expect(byTestId(fixture, 'org-easycla-title')?.textContent).toContain('Vertex Robotics');
    });

    it('links the page to the EasyCLA documentation', async () => {
      const fixture = await render();

      const link = byTestId(fixture, 'org-easycla-docs-link') as HTMLAnchorElement;
      expect(link.getAttribute('href')).toBe('/docs/company/easycla');
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.textContent?.trim()).toBe('Learn more about EasyCLA →');
    });

    it('falls back to the bare title before an account resolves', async () => {
      selectedAccount.set(null);

      const fixture = await render();

      expect(byTestId(fixture, 'org-easycla-title')?.textContent).toContain('EasyCLA');
      expect(byTestId(fixture, 'org-easycla-title')?.textContent).not.toContain('—');
    });

    // #2961: the title names the company only once the content renders.
    it('keeps the bare title while the page waits for the org list', async () => {
      navLoaded.set(false);

      const fixture = await render();

      expect(byTestId(fixture, 'org-easycla-title')?.textContent).not.toContain('Vertex Robotics');
    });

    it('keeps the bare title beside a page-level state', async () => {
      hasOrgSelectorAccess.set(false);

      const fixture = await render();

      expect(fixture.nativeElement.querySelector('[data-state="no-organization"]')).not.toBeNull();
      expect(byTestId(fixture, 'org-easycla-title')?.textContent).not.toContain('Vertex Robotics');
    });

    it('offers the Sign CLA control once an organization is selected', async () => {
      const fixture = await render();
      const signCla = byTestId(fixture, 'org-easycla-sign-cla');

      expect(signCla).toBeTruthy();
      expect(signCla?.querySelector('button')?.disabled).toBe(false);
    });

    it('cannot be used before an organization resolves, because there is nothing to sign for', async () => {
      selectedAccount.set(null);

      const fixture = await render();

      const button = byTestId(fixture, 'org-easycla-sign-cla')?.querySelector('button');
      expect(button?.disabled).toBe(true);
      // A disabled control must say why, or a screen reader hears only "disabled".
      expect(button?.getAttribute('aria-label')).toContain('select a company first');
    });

    // `pageState()` reads null while the grants and persona are still resolving, so without
    // this gate a viewer holding no grant can start the flow inside the loading window and reach a
    // refusal the page would otherwise have prevented.
    it('cannot be used while the organization context is still resolving', async () => {
      grantsLoaded.set(false);

      const fixture = await render();

      const button = byTestId(fixture, 'org-easycla-sign-cla')?.querySelector('button');
      expect(button?.disabled).toBe(true);
      // Every reason the control is disabled needs its own wording, or the announcement is just
      // "disabled" with nothing behind it.
      expect(button?.getAttribute('aria-label')).toContain('checking your company access');
    });

    /**
     * The picker greys out the agreements the organization already holds, and it does that from
     * this page's list. Before the list lands that is `[]`, indistinguishable from holding nothing,
     * so a picker opened early offers a held agreement as choosable — and choosing it opens a
     * second DocuSign envelope against an agreement already signed.
     */
    it('cannot be used before the organization’s own agreements have loaded', async () => {
      getClaGroups.mockReturnValue(NEVER);

      const fixture = await render();

      const button = byTestId(fixture, 'org-easycla-sign-cla')?.querySelector('button');
      expect(button?.disabled).toBe(true);
      expect(button?.getAttribute('aria-label')).toContain('loading the agreements this company already holds');
    });

    // A failed load is the same case with no recovery: there is no list to check a choice against,
    // so the control says so rather than checking against nothing.
    it('cannot be used when the organization’s agreements failed to load', async () => {
      getClaGroups.mockReturnValue(throwError(() => new Error('boom')));

      const fixture = await render();

      const button = byTestId(fixture, 'org-easycla-sign-cla')?.querySelector('button');
      expect(button?.disabled).toBe(true);
      expect(button?.getAttribute('aria-label')).toContain('could not be loaded');
    });

    it('cannot be used when EasyCLA refused the list for a missing role, and says so', async () => {
      getClaGroups.mockReturnValue(throwError(() => roleMissingError()));
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

      const fixture = await render();

      const button = byTestId(fixture, 'org-easycla-sign-cla')?.querySelector('button');
      expect(button?.disabled).toBe(true);
      expect(button?.getAttribute('aria-label')).toBe("Sign a corporate CLA — you don't have an EasyCLA role at this company");
      consoleError.mockRestore();
    });

    // Pair grain lives on attestation Continue. A company-level inventory would hide Sign from
    // viewers who can see the page, which is the wrong gate.
    it('still offers Sign CLA when ACS would deny a company-level grant', async () => {
      checkPermission.mockReturnValue(of(false));

      const fixture = await render();

      expect(byTestId(fixture, 'org-easycla-sign-cla')).not.toBeNull();
      expect(byTestId(fixture, 'org-easycla-sign-cla')?.querySelector('button')?.disabled).toBe(false);
    });
  });

  // The component's own job in the signing flow is only to sequence three dialogs and carry each
  // one's result to the next. What is worth proving is that it carries rather than reconstructs:
  // the attestations reaching the hand-off must be the ones the attestation dialog closed with.
  /**
   * The picker, and the hand-over to the preview page.
   *
   * This page's part of the signing flow ends at the choice. The attestation and the hand-off belong
   * to the preview the choice is carried to — that is the arrangement the M3 prototype draws, and it
   * puts the two legally operative steps on a page that names the agreement they apply to.
   */
  describe('corporate signing flow', () => {
    const chosen = { claGroupId: 'cla-group-uuid-1', projectSfid: 'a09410000182dD2AAI', projectName: 'Cascade', claGroupName: 'Cascade CLA' };

    /** Only the four the flow actually sets. The rest of DynamicDialogConfig is PrimeNG's default. */
    interface DialogHarnessConfig {
      data?: unknown;
      closable?: boolean;
      closeOnEscape?: boolean;
      dismissableMask?: boolean;
    }

    /** Each `open` closes with the next queued result, so a whole flow can be driven in order. */
    function dialogHarness(closeResults: unknown[]) {
      const opened: { component: unknown; config: DialogHarnessConfig }[] = [];
      const open = vi.fn((component: unknown, config: DialogHarnessConfig = {}) => {
        opened.push({ component, config });
        const result = closeResults[opened.length - 1];
        // `onDestroy` as well as `onClose`: the navigation waits for teardown, so a stub that only
        // closes would never reach it.
        return { onClose: of(result), onDestroy: of(undefined), close: vi.fn() };
      });
      return { opened, open };
    }

    async function renderWithDialogs(closeResults: unknown[]) {
      const harness = dialogHarness(closeResults);
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [OrgEasyclaComponent],
        providers: [
          provideRouter([]),
          provideNoopAnimations(),
          { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({}), pathFromRoot: [] } } },
          { provide: AccountContextService, useValue: { selectedAccount, hasOrgSelectorAccess, selectedUrlSegment } },
          {
            provide: OrgRoleGrantsService,
            useValue: { loaded: grantsLoaded, correlationId, noteEmployeeViewAddressed: vi.fn(), noteFullAccessAddressed: vi.fn() },
          },
          { provide: OrgEditAccessService, useValue: { canEditSelected: signal(false) } },
          { provide: PersonaService, useValue: { personaLoaded } },
          { provide: OrgNavigationService, useValue: { loaded: navLoaded, resetAndReload: vi.fn() } },
          { provide: OrgLensEmptyStateService, useValue: emptyStateService },
          { provide: OrgLensClaService, useValue: { getClaGroups, checkPermission } },
          MessageService,
        ],
      })
        // The component provides DialogService itself, so the component-level provider is the one
        // that has to be replaced; a module-level override would not be seen.
        .overrideComponent(OrgEasyclaComponent, { set: { providers: [{ provide: DialogService, useValue: { open: harness.open } }] } })
        .compileComponents();

      // The test module declares no routes, so a real navigation would resolve to nothing and the
      // assertion would be about the router's failure rather than about where the page tried to go.
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

      const fixture = TestBed.createComponent(OrgEasyclaComponent);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      return { fixture, harness, navigate };
    }

    it('asks which CLA group to sign for, scoped to the selected organization', async () => {
      const { fixture, harness } = await renderWithDialogs([null]);

      byTestId(fixture, 'org-easycla-sign-cla')?.querySelector('button')?.click();

      expect(harness.opened).toHaveLength(1);
      expect(harness.opened[0].config.data).toEqual({ orgUid: SELECTED_ACCOUNT.uid, claGroups: [] });
    });

    /**
     * The picker refuses a CLA Group the organization already holds an agreement for, and this is
     * where it learns which those are.
     *
     * Handed down rather than fetched: this page has the list on screen, and a second request would
     * be a second answer to the same question. Nothing else here can supply it, so an omission is
     * silent — the picker simply refuses nothing and the preview goes on to tell the signatory their
     * organization has not signed an agreement it has.
     */
    it('hands the picker the agreements the organization already holds', async () => {
      const groups = [claGroup()];
      getClaGroups.mockReturnValue(of({ orgUid: SELECTED_ACCOUNT.uid, claGroups: groups }));
      const { fixture, harness } = await renderWithDialogs([null]);

      byTestId(fixture, 'org-easycla-sign-cla')?.querySelector('button')?.click();

      expect(harness.opened[0].config.data).toEqual({ orgUid: SELECTED_ACCOUNT.uid, claGroups: groups });
    });

    /**
     * Keyed on the `orgUid` the server echoed, not on a response merely being in hand.
     *
     * The previous organization's list stays loaded for a cycle after a switch. Opening the picker
     * against it would either refuse rows this organization never signed, or — passing the empty
     * list instead — offer one it already holds, which starts a second envelope against a signed
     * agreement. Neither is discoverable by the viewer, so the control waits for the real list.
     */
    it('does not offer the control while the list in hand belongs to a different organization', async () => {
      getClaGroups.mockReturnValue(of({ orgUid: '0014100000Zq8xbAAB', claGroups: [claGroup()] }));
      const { fixture, harness } = await renderWithDialogs([null]);

      const button = byTestId(fixture, 'org-easycla-sign-cla')?.querySelector('button');
      expect(button?.disabled).toBe(true);

      button?.click();
      expect(harness.opened).toHaveLength(0);
    });

    /**
     * The hand-over, and the load-bearing one on this page.
     *
     * The choice travels in the navigation's state rather than the address, because an address holds
     * nothing that could be resolved: there is no fetch-a-CLA-group-by-id endpoint, so the preview
     * would have to render its heading from text taken out of the URL. Everything the preview needs
     * has to be in this object, including the display name — a selection missing one of these fields
     * is one the preview refuses and redirects away from.
     */
    it('carries the choice to the preview page in the navigation state', async () => {
      const { fixture, navigate } = await renderWithDialogs([chosen]);

      byTestId(fixture, 'org-easycla-sign-cla')?.querySelector('button')?.click();

      // The chosen group's own address since #2364, not a reserved word segment: the preview is the
      // same page a card opens, and the group id is the only identifier that exists before a
      // signature does — which is what makes this address returnable after signing.
      //
      // The state key is spelled out rather than taken from the constant, deliberately. It is
      // written into a history entry that outlives the deployment that wrote it, so renaming it
      // silently breaks in-app back and forward into a preview opened before the deploy.
      expect(navigate).toHaveBeenCalledWith(['/company', SELECTED_ACCOUNT.uid, 'easycla', chosen.claGroupId], { state: { orgClaSignSelection: chosen } });
    });

    it('goes nowhere when no CLA group was chosen', async () => {
      const { fixture, harness, navigate } = await renderWithDialogs([null]);

      byTestId(fixture, 'org-easycla-sign-cla')?.querySelector('button')?.click();

      expect(harness.opened).toHaveLength(1);
      expect(navigate).not.toHaveBeenCalled();
    });

    // Only the picker. The attestation and the hand-off are the preview page's, so a second dialog
    // opened here would be this page running a flow it no longer owns.
    it('opens no dialog of its own beyond the picker', async () => {
      const { fixture, harness } = await renderWithDialogs([chosen]);

      byTestId(fixture, 'org-easycla-sign-cla')?.querySelector('button')?.click();

      expect(harness.opened).toHaveLength(1);
    });

    // Freely dismissable: nothing has been created yet, and trapping someone in a legal
    // confirmation they want to back out of would be its own problem.
    it('leaves the CLA group picker dismissable, because nothing exists yet to lose', async () => {
      const { fixture, harness } = await renderWithDialogs([chosen]);

      byTestId(fixture, 'org-easycla-sign-cla')?.querySelector('button')?.click();

      expect(harness.opened[0].config.closable).toBe(true);
    });

    // A dismissed flow must release the control, or the page needs a reload to try again.
    it('offers the control again after a dismissed flow', async () => {
      const { fixture } = await renderWithDialogs([null]);

      byTestId(fixture, 'org-easycla-sign-cla')?.querySelector('button')?.click();
      fixture.detectChanges();

      expect(byTestId(fixture, 'org-easycla-sign-cla')?.querySelector('button')?.disabled).toBe(false);
    });

    /**
     * The lock spans the navigation, not just the dialog.
     *
     * Between the picker tearing down and the preview being reached the control is on screen and
     * live, so releasing at the close would let a second click start a parallel flow in that gap.
     * Releasing at the navigation instead also covers the case where it never lands — refused by a
     * guard, or superseded — which would otherwise leave Sign CLA disabled until a reload.
     */
    it('holds the control through the navigation and releases it when that settles', async () => {
      const { fixture, navigate } = await renderWithDialogs([chosen]);
      let arrive: (landed: boolean) => void = () => undefined;
      navigate.mockReturnValue(new Promise<boolean>((resolve) => (arrive = resolve)));

      byTestId(fixture, 'org-easycla-sign-cla')?.querySelector('button')?.click();
      fixture.detectChanges();
      const control = (): HTMLButtonElement | null | undefined => byTestId(fixture, 'org-easycla-sign-cla')?.querySelector('button');
      expect(control()?.disabled).toBe(true);

      // Refused, which is the case the release has to cover: on a landing navigation this page is
      // already gone and nothing here would be observable either way.
      arrive(false);
      await fixture.whenStable();
      fixture.detectChanges();

      expect(control()?.disabled).toBe(false);
    });

    /**
     * Switching organizations with the picker part-way open.
     *
     * These need a dialog that stays open, so they use a harness whose `onClose` is a Subject the
     * test controls. The one above emits synchronously, which closes the dialog the instant it opens
     * — fine for asserting what gets passed along, useless for asserting what happens while it is
     * still standing.
     */
    describe('when the organization changes part-way through', () => {
      interface OpenDialog {
        component: unknown;
        config: DialogHarnessConfig;
        close: ReturnType<typeof vi.fn>;
        /** Emit to drive this dialog's own close, which is how the flow advances a step. */
        onClose: Subject<unknown>;
        /** Emit after `onClose` to finish the leave animation. The next step waits on this. */
        onDestroy: Subject<void>;
      }

      function openDialogHarness() {
        const opened: OpenDialog[] = [];
        const open = vi.fn((component: unknown, config: DialogHarnessConfig = {}) => {
          const dialog: OpenDialog = { component, config, close: vi.fn(), onClose: new Subject<unknown>(), onDestroy: new Subject<void>() };
          opened.push(dialog);
          return { onClose: dialog.onClose, onDestroy: dialog.onDestroy, close: dialog.close };
        });
        return { opened, open };
      }

      async function renderWithOpenDialogs() {
        const harness = openDialogHarness();
        TestBed.resetTestingModule();
        await TestBed.configureTestingModule({
          imports: [OrgEasyclaComponent],
          providers: [
            provideRouter([]),
            provideNoopAnimations(),
            { provide: AccountContextService, useValue: { selectedAccount, hasOrgSelectorAccess, selectedUrlSegment } },
            {
              provide: OrgRoleGrantsService,
              useValue: { loaded: grantsLoaded, correlationId, noteEmployeeViewAddressed: vi.fn(), noteFullAccessAddressed: vi.fn() },
            },
            { provide: OrgEditAccessService, useValue: { canEditSelected: signal(false) } },
            { provide: PersonaService, useValue: { personaLoaded } },
            { provide: OrgNavigationService, useValue: { loaded: navLoaded, resetAndReload: vi.fn() } },
            { provide: OrgLensEmptyStateService, useValue: emptyStateService },
            { provide: OrgLensClaService, useValue: { getClaGroups, checkPermission } },
            MessageService,
          ],
        })
          .overrideComponent(OrgEasyclaComponent, { set: { providers: [{ provide: DialogService, useValue: { open: harness.open } }] } })
          .compileComponents();

        const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

        const fixture = TestBed.createComponent(OrgEasyclaComponent);
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
        return { fixture, harness, navigate };
      }

      /**
       * The load-bearing one, and the reason the close exists at all.
       *
       * `orgUid` is read once when the flow starts and handed to the picker as dialog data, and
       * switching organizations does not destroy this component. So a picker left standing lists
       * the previous organization's CLA groups, and choosing one would carry that company into a
       * signing session for the one the viewer is now looking at — the detail page's stale-download
       * failure, arriving at a corporate legal agreement instead of a PDF.
       */
      it('closes the CLA group picker rather than letting it sign for the organization just left', async () => {
        const { fixture, harness } = await renderWithOpenDialogs();

        byTestId(fixture, 'org-easycla-sign-cla')?.querySelector('button')?.click();
        expect(harness.opened).toHaveLength(1);

        selectedAccount.set({ uid: '0014100000BetaAAAA', accountName: 'Meridian Systems' });
        fixture.detectChanges();
        await fixture.whenStable();

        expect(harness.opened[0].close).toHaveBeenCalled();
      });

      /**
       * Clearing the organization, not just switching to another one.
       *
       * This is the half the detail page's download stream originally missed: the cancellation
       * derived from the non-empty selection, so clearing emitted nothing and the stale request
       * survived. The same filter sits in this component's `orgUid$`, which is why the signing
       * close listens on the unfiltered stream instead. Without that, this case leaves a picker
       * open over a page showing no organization at all.
       */
      it('closes the picker when the organization is cleared, not only when it is switched', async () => {
        const { fixture, harness } = await renderWithOpenDialogs();

        byTestId(fixture, 'org-easycla-sign-cla')?.querySelector('button')?.click();
        expect(harness.opened).toHaveLength(1);

        selectedAccount.set(null);
        fixture.detectChanges();
        await fixture.whenStable();

        expect(harness.opened[0].close).toHaveBeenCalled();
      });

      /**
       * The navigation waits for the picker to be torn down, not merely closed.
       *
       * `close()` emits `onClose` synchronously and starts the leave animation from that same
       * emission, and the end of that animation drops `p-overflow-hidden` from the body. Leaving
       * from inside `onClose` therefore races that teardown against a page change, and the Me-lens
       * hand-off found the dialog half of this first (#2066).
       */
      it('does not leave for the preview until the picker has torn down', async () => {
        const { fixture, harness, navigate } = await renderWithOpenDialogs();

        byTestId(fixture, 'org-easycla-sign-cla')?.querySelector('button')?.click();

        harness.opened[0].onClose.next(chosen);
        expect(navigate).not.toHaveBeenCalled();

        harness.opened[0].onDestroy.next();
        expect(navigate).toHaveBeenCalledTimes(1);
      });

      /**
       * PrimeNG's header X and Escape go through `p-dialog` `onHide` → `destroy()`, never `close()`.
       * `onClose` therefore never fires. The lock has to drop on that teardown, or Sign CLA stays
       * disabled until reload.
       */
      it('offers the control again after the header close tears the dialog down without onClose', async () => {
        const { fixture, harness } = await renderWithOpenDialogs();

        byTestId(fixture, 'org-easycla-sign-cla')?.querySelector('button')?.click();
        fixture.detectChanges();
        expect(byTestId(fixture, 'org-easycla-sign-cla')?.querySelector('button')?.disabled).toBe(true);

        harness.opened[0].onDestroy.next();
        fixture.detectChanges();

        expect(byTestId(fixture, 'org-easycla-sign-cla')?.querySelector('button')?.disabled).toBe(false);
      });

      // The gap between the picker tearing down and the preview being reached is a window in which
      // the control is live. It stays disabled across it, or a second click opens a second picker.
      it('starts no second flow in the gap between the teardown and the navigation', async () => {
        const { fixture, harness } = await renderWithOpenDialogs();

        byTestId(fixture, 'org-easycla-sign-cla')?.querySelector('button')?.click();
        harness.opened[0].onClose.next(chosen);

        byTestId(fixture, 'org-easycla-sign-cla')?.querySelector('button')?.click();
        harness.opened[0].onDestroy.next();

        expect(harness.opened).toHaveLength(1);
      });
    });
  });

  describe('access and org-selection states', () => {
    // The component owns the access answer.
    // Telling an unauthorized caller "No CLAs signed yet" would describe their CLAs rather than
    // their access, and imply the org has none.
    it('says the lens is unavailable, not that no CLAs exist, when the caller holds no org access', async () => {
      hasOrgSelectorAccess.set(false);

      const fixture = await render();

      expect(byTestId(fixture, 'org-easycla-no-access-state')).toBeTruthy();
      expect(byTestId(fixture, 'org-easycla-empty-state')).toBeNull();
    });

    /**
     * The organization stays selected here on purpose.
     *
     * That combination is what the page actually renders for a caller whose account carries a
     * company but no Org Lens grant, and it is the one the other no-access cases miss by clearing
     * `selectedAccount` — which disables the control for the unrelated reason that there is
     * nothing to sign for. With the company left in place, only an access term can disable it.
     * Without one, the page offered the no-organization state and a live Sign CLA
     * button together, and every request the flow made would be refused by the server.
     */
    it('does not offer Sign CLA to a caller with a company but no org access', async () => {
      hasOrgSelectorAccess.set(false);

      const fixture = await render();

      const button = byTestId(fixture, 'org-easycla-sign-cla')?.querySelector('button');
      expect(button?.disabled).toBe(true);
      expect(button?.getAttribute('aria-label')).toContain('No company linked to your account');
    });

    it('withholds both answers until the grant and persona fetches have returned', async () => {
      hasOrgSelectorAccess.set(false);
      grantsLoaded.set(false);

      const fixture = await render();

      expect(byTestId(fixture, 'org-easycla-loading')).toBeTruthy();
      expect(byTestId(fixture, 'org-easycla-no-access-state')).toBeNull();
      expect(byTestId(fixture, 'org-easycla-empty-state')).toBeNull();
    });

    // Grants and personas can settle while the org list is still being fetched and default-selected,
    // so an authorized user would otherwise be told they have no CLAs before a company existed.
    it('keeps waiting while the org list is still resolving, even with grants and personas settled', async () => {
      navLoaded.set(false);
      selectedAccount.set(null);

      const fixture = await render();

      expect(byTestId(fixture, 'org-easycla-loading')).toBeTruthy();
      expect(byTestId(fixture, 'org-easycla-empty-state')).toBeNull();
    });

    // LF staff satisfy hasOrgSelectorAccess with an empty account list, so "no CLAs signed yet" would
    // be a claim about an organization they have not picked.
    it('asks for an organization rather than reporting no CLAs when none is selected', async () => {
      selectedAccount.set(null);

      const fixture = await render();

      expect(byTestId(fixture, 'org-easycla-no-company-empty-state')).toBeTruthy();
      expect(byTestId(fixture, 'org-easycla-empty-state')).toBeNull();
      expect(getClaGroups).not.toHaveBeenCalled();
    });
  });

  describe('the list', () => {
    it('renders one card per agreement', async () => {
      getClaGroups.mockReturnValue(of({ orgUid: SELECTED_ACCOUNT.uid, claGroups: [claGroup({ id: 'a' }), claGroup({ id: 'b' }), claGroup({ id: 'c' })] }));

      const fixture = await render();

      expect(allByTestId(fixture, 'org-easycla-card')).toHaveLength(3);
      expect(byTestId(fixture, 'org-easycla-empty-state')).toBeNull();
      const link = byTestId(fixture, 'org-easycla-card-link') as HTMLAnchorElement | null;
      // Addressed by CLA Group, with this row's signature narrowing it (#2364).
      expect(link?.getAttribute('href')).toContain(`/company/${SELECTED_ACCOUNT.uid}/easycla/cla-group-uuid-1?sig=a`);
    });

    /**
     * The case the signature parameter exists for: two signing entities on one organization hold
     * two agreements at one CLA Group id, so the group id alone cannot say which card was clicked.
     * Both links must be distinct, or one card opens the other entity's agreement.
     */
    it('distinguishes two cards that share a CLA Group by their signature', async () => {
      getClaGroups.mockReturnValue(
        of({
          orgUid: SELECTED_ACCOUNT.uid,
          claGroups: [claGroup({ id: 'sig-a', signingEntityName: 'Acme Motors GmbH' }), claGroup({ id: 'sig-b', signingEntityName: 'Acme Robotics Ltd' })],
        })
      );

      const fixture = await render();
      const hrefs = allByTestId(fixture, 'org-easycla-card-link').map((link) => (link as HTMLAnchorElement).getAttribute('href'));

      expect(hrefs).toEqual([
        `/company/${SELECTED_ACCOUNT.uid}/easycla/cla-group-uuid-1?sig=sig-a`,
        `/company/${SELECTED_ACCOUNT.uid}/easycla/cla-group-uuid-1?sig=sig-b`,
      ]);
    });

    /**
     * The contract marks the CLA Group id optional, so a card must not link to an address built
     * from a missing one — `/company/easycla/undefined` resolves to nothing. It is card-only instead,
     * and deliberately does not fall back to the signature id, which would reintroduce a second
     * address shape for this page.
     */
    it('leaves a row without a CLA Group id unlinked rather than linking somewhere that cannot resolve', async () => {
      getClaGroups.mockReturnValue(of({ orgUid: SELECTED_ACCOUNT.uid, claGroups: [claGroup({ claGroupId: undefined })] }));

      const fixture = await render();

      expect(allByTestId(fixture, 'org-easycla-card')).toHaveLength(1);
      expect(byTestId(fixture, 'org-easycla-card-link')).toBeNull();
    });

    it('overlays the card link rather than wrapping the card in it', async () => {
      getClaGroups.mockReturnValue(of({ orgUid: SELECTED_ACCOUNT.uid, claGroups: [claGroup()] }));

      const fixture = await render();
      const link = byTestId(fixture, 'org-easycla-card-link') as HTMLAnchorElement;

      expect(link.querySelector('[data-testid="org-easycla-card"]')).toBeNull();
      expect(link.querySelector('button')).toBeNull();
      expect(link.getAttribute('aria-label')).toBe('Open Nimbus Foundation CLA');

      const card = byTestId(fixture, 'org-easycla-card') as HTMLElement;
      expect(card.closest('.pointer-events-none')).not.toBeNull();
      expect(byTestId(fixture, 'org-easycla-card-coverage-link')?.classList.contains('pointer-events-auto')).toBe(true);
    });

    // The card shows the signing entity as a visible subline precisely because the CLA Group name is
    // not unique — an organization signing under several entities gets one row per entity. A link
    // naming only the group reproduces on the accessibility tree the ambiguity the subline resolves
    // on screen, leaving two identical "Open …" links.
    it('distinguishes the links of two rows that share a CLA Group name', async () => {
      getClaGroups.mockReturnValue(
        of({
          orgUid: SELECTED_ACCOUNT.uid,
          claGroups: [claGroup({ id: 'a', signingEntityName: 'Acme Motors GmbH' }), claGroup({ id: 'b', signingEntityName: 'Acme Robotics Ltd' })],
        })
      );

      const fixture = await render();
      const labels = allByTestId(fixture, 'org-easycla-card-link').map((link) => link.getAttribute('aria-label'));

      expect(labels).toEqual(['Open Nimbus Foundation CLA, Acme Motors GmbH', 'Open Nimbus Foundation CLA, Acme Robotics Ltd']);
      expect(new Set(labels).size).toBe(2);
    });

    it('shows what a row covers without leaving the list', async () => {
      getClaGroups.mockReturnValue(of({ orgUid: SELECTED_ACCOUNT.uid, claGroups: [claGroup()] }));

      const fixture = await render();
      (byTestId(fixture, 'org-easycla-card-coverage-link') as HTMLButtonElement | null)?.click();
      fixture.detectChanges();

      expect(openDialog).toHaveBeenCalledWith(
        OrgEasyclaCoverageDialogComponent,
        expect.objectContaining({
          header: 'Projects covered by Nimbus Foundation CLA',
          data: {
            claGroupName: 'Nimbus Foundation CLA',
            foundationName: 'Nimbus Foundation',
            projects: [{ projectName: 'Cascade' }, { projectName: 'Driftwood' }],
          },
        })
      );
    });

    // The rows share a CLA Group name and differ only in coverage, which is exactly the case an
    // id lookup or a shared handler would get wrong: the dialog must describe the row clicked.
    it('opens the dialog for the row whose chip was activated, not the first one', async () => {
      getClaGroups.mockReturnValue(
        of({
          orgUid: SELECTED_ACCOUNT.uid,
          claGroups: [
            claGroup({ id: 'a', projects: [{ projectName: 'Cascade' }, { projectName: 'Driftwood' }] }),
            claGroup({ id: 'b', projects: [{ projectName: 'Fathom' }, { projectName: 'Gantry' }, { projectName: 'Halyard' }] }),
          ],
        })
      );

      const fixture = await render();
      const chips = allByTestId(fixture, 'org-easycla-card-coverage-link');
      expect(chips).toHaveLength(2);

      (chips[1] as HTMLButtonElement).click();
      fixture.detectChanges();

      expect(openDialog).toHaveBeenCalledOnce();
      expect(openDialog.mock.calls[0][1].data.projects).toEqual([{ projectName: 'Fathom' }, { projectName: 'Gantry' }, { projectName: 'Halyard' }]);
    });

    // A self-removal recorded on the detail page must reach the card too, because EasyCLA can go on
    // listing the viewer as a CLA Manager after the removal and the card would drop the marker the
    // detail header still shows.
    describe('after the viewer removed themselves as CLA Manager', () => {
      it('marks the row they left View only even while EasyCLA still lists them', async () => {
        getClaGroups.mockReturnValue(of({ orgUid: SELECTED_ACCOUNT.uid, claGroups: [claGroup({ id: 'left', viewerIsClaManager: true })] }));

        const fixture = await render();
        TestBed.inject(OrgClaSelfRemovalsService).record(SELECTED_ACCOUNT.uid, 'left');
        fixture.detectChanges();

        expect(byTestId(fixture, 'org-easycla-card-view-only')?.textContent?.trim()).toBe('View only');
      });

      it('leaves a row they still manage unmarked', async () => {
        getClaGroups.mockReturnValue(
          of({
            orgUid: SELECTED_ACCOUNT.uid,
            claGroups: [claGroup({ id: 'left', viewerIsClaManager: true }), claGroup({ id: 'kept', viewerIsClaManager: true })],
          })
        );

        const fixture = await render();
        TestBed.inject(OrgClaSelfRemovalsService).record(SELECTED_ACCOUNT.uid, 'left');
        fixture.detectChanges();

        const cards = allByTestId(fixture, 'org-easycla-card');
        expect(cards).toHaveLength(2);
        expect(cards[0].querySelector('[data-testid="org-easycla-card-view-only"]')).not.toBeNull();
        expect(cards[1].querySelector('[data-testid="org-easycla-card-view-only"]')).toBeNull();
      });

      it('does not carry a removal at one organization over to another', async () => {
        getClaGroups.mockReturnValue(of({ orgUid: SELECTED_ACCOUNT.uid, claGroups: [claGroup({ id: 'left', viewerIsClaManager: true })] }));

        const fixture = await render();
        TestBed.inject(OrgClaSelfRemovalsService).record('another-org-uid', 'left');
        fixture.detectChanges();

        expect(byTestId(fixture, 'org-easycla-card-view-only')).toBeNull();
      });
    });

    it('fetches once for the selected organization', async () => {
      getClaGroups.mockReturnValue(of({ orgUid: SELECTED_ACCOUNT.uid, claGroups: [claGroup()] }));

      await render();

      expect(getClaGroups).toHaveBeenCalledTimes(1);
      expect(getClaGroups).toHaveBeenCalledWith(SELECTED_ACCOUNT.uid);
    });
  });

  describe('empty states', () => {
    it('names the organization when it has signed nothing', async () => {
      const fixture = await render();
      const empty = byTestId(fixture, 'org-easycla-empty-state');

      expect(empty).toBeTruthy();
      expect(empty?.textContent).toContain("Vertex Robotics hasn't signed any CLAs yet");
      expect(empty?.textContent).toContain('Sign CLA');
    });

    it('says no matches — not "signed nothing" — when a search excludes everything', async () => {
      getClaGroups.mockReturnValue(of({ orgUid: SELECTED_ACCOUNT.uid, claGroups: [claGroup()] }));

      const fixture = await render();
      await search(fixture, 'zzzzz');

      expect(byTestId(fixture, 'org-easycla-no-matches-state')).toBeTruthy();
      expect(byTestId(fixture, 'org-easycla-empty-state')).toBeNull();
    });

    it('never shows both empty states at once', async () => {
      const fixture = await render();
      await search(fixture, 'zzzzz');

      // Nothing signed AND a search that matches nothing: only the "signed nothing" answer is true.
      expect(byTestId(fixture, 'org-easycla-empty-state')).toBeTruthy();
      expect(byTestId(fixture, 'org-easycla-no-matches-state')).toBeNull();
    });

    // The toolbar not collapsing with the list is what lets a viewer revise a failed search or
    // start a first agreement without reloading the page.
    it('keeps the search box and Sign CLA control visible in both empty states', async () => {
      const noneSigned = await render();

      expect(byTestId(noneSigned, 'org-easycla-toolbar')).toBeTruthy();
      expect(byTestId(noneSigned, 'org-easycla-sign-cla')).toBeTruthy();

      getClaGroups.mockReturnValue(of({ orgUid: SELECTED_ACCOUNT.uid, claGroups: [claGroup()] }));
      const noMatches = await render();
      await search(noMatches, 'zzzzz');

      expect(byTestId(noMatches, 'org-easycla-no-matches-state')).toBeTruthy();
      expect(byTestId(noMatches, 'org-easycla-toolbar')).toBeTruthy();
      expect(byTestId(noMatches, 'org-easycla-sign-cla')).toBeTruthy();
    });

    // Upstream returns an empty list both for an org with no agreements and for one it has no
    // record of, so a failure degraded to an empty list would be indistinguishable from "you have
    // signed nothing" — a false statement about the company's legal position.
    it('reports a failed load as a failure, not as an empty list', async () => {
      getClaGroups.mockReturnValue(throwError(() => new Error('upstream exploded')));
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

      const fixture = await render();

      expect(byTestId(fixture, 'org-easycla-error-state')).toBeTruthy();
      expect(byTestId(fixture, 'org-easycla-empty-state')).toBeNull();
      consoleError.mockRestore();
    });

    // On the failure state there is nothing loaded to filter, and the no-matches state cannot fire,
    // so the box would accept input and change nothing — a second, unexplained fault on a page that
    // has already told the viewer what went wrong.
    it('withholds the search box on the failure state, where it could filter nothing', async () => {
      getClaGroups.mockReturnValue(throwError(() => new Error('upstream exploded')));
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

      const fixture = await render();

      expect(byTestId(fixture, 'org-easycla-toolbar')).toBeNull();
      // Sign CLA is in the header rather than the toolbar, so the failure state does not take it.
      expect(byTestId(fixture, 'org-easycla-sign-cla')).toBeTruthy();
      consoleError.mockRestore();
    });

    it('shows the missing-role state, not the load failure, when EasyCLA refuses the list', async () => {
      getClaGroups.mockReturnValue(throwError(() => roleMissingError()));
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

      const fixture = await render();
      const state = byTestId(fixture, 'org-easycla-role-missing-state');

      expect(state).toBeTruthy();
      expect(byTestId(fixture, 'org-easycla-role-missing-state')?.querySelector('h3')?.textContent?.trim()).toBe("We couldn't load your CLAs");
      expect(byTestId(fixture, 'org-easycla-role-missing-description')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
        "You don't have an EasyCLA role at this company. Please contact support if you need EasyCLA assistance."
      );
      expect(state?.textContent).not.toContain('Refresh');
      expect(byTestId(fixture, 'org-easycla-error-state')).toBeNull();
      expect(byTestId(fixture, 'org-easycla-empty-state')).toBeNull();
      expect(byTestId(fixture, 'org-easycla-toolbar')).toBeNull();
      consoleError.mockRestore();
    });

    it('opens the Intercom messenger from the contact support link', async () => {
      getClaGroups.mockReturnValue(throwError(() => roleMissingError()));
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const fixture = await render();
      TestBed.inject(TransferState).set(RUNTIME_CONFIG_KEY, { ...DEFAULT_RUNTIME_CONFIG, intercomAppId: 'test-app-id' });
      const openMessenger = vi.spyOn(TestBed.inject(IntercomService), 'openMessenger').mockImplementation(() => undefined);
      const link = byTestId(fixture, 'org-easycla-role-missing-contact-support') as HTMLButtonElement | null;

      expect(link?.tagName).toBe('BUTTON');
      expect(link?.getAttribute('type')).toBe('button');
      expect(link?.textContent?.trim()).toBe('contact support');
      link?.click();

      expect(openMessenger).toHaveBeenCalledWith('test-app-id', expect.any(Function));
      consoleError.mockRestore();
    });

    describe('access refused', () => {
      const forbidden = (): HttpErrorResponse => new HttpErrorResponse({ status: 403, error: { error: 'Forbidden', code: 'FORBIDDEN' } });

      it('shows the refusal with a retry line for a 403 without the missing-role code', async () => {
        getClaGroups.mockReturnValue(throwError(() => forbidden()));
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

        const fixture = await render();
        const state = byTestId(fixture, 'org-easycla-access-refused-state');

        expect(state?.querySelector('h3')?.textContent?.trim()).toBe("You don't have access to this company's CLAs");
        expect(byTestId(fixture, 'org-easycla-access-refused-description')?.textContent?.trim()).toBe(
          'Just added as a CLA manager? Access can take up to a minute.'
        );
        expect(byTestId(fixture, 'org-easycla-access-refused-retry')?.textContent?.trim()).toBe('Try again');
        expect(byTestId(fixture, 'org-easycla-error-state')).toBeNull();
        expect(byTestId(fixture, 'org-easycla-role-missing-state')).toBeNull();
        expect(byTestId(fixture, 'org-easycla-toolbar')).toBeNull();
        consoleError.mockRestore();
      });

      it('asks again on Try again, and shows the list once access is granted', async () => {
        getClaGroups.mockReturnValueOnce(throwError(() => forbidden())).mockReturnValue(of({ orgUid: SELECTED_ACCOUNT.uid, claGroups: [claGroup()] }));
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const fixture = await render();

        byTestId(fixture, 'org-easycla-access-refused-retry')?.querySelector('button')?.click();
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        expect(getClaGroups).toHaveBeenCalledTimes(2);
        expect(getClaGroups).toHaveBeenLastCalledWith(SELECTED_ACCOUNT.uid);
        expect(byTestId(fixture, 'org-easycla-access-refused-state')).toBeNull();
        expect(byTestId(fixture, 'org-easycla-grid')).toBeTruthy();
        consoleError.mockRestore();
      });

      it('keeps the refusal when Try again is refused again', async () => {
        getClaGroups.mockReturnValue(throwError(() => forbidden()));
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const fixture = await render();

        byTestId(fixture, 'org-easycla-access-refused-retry')?.querySelector('button')?.click();
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        expect(getClaGroups).toHaveBeenCalledTimes(2);
        expect(byTestId(fixture, 'org-easycla-access-refused-state')).toBeTruthy();
        consoleError.mockRestore();
      });
    });
  });

  describe('search', () => {
    beforeEach(() => {
      getClaGroups.mockReturnValue(
        of({
          orgUid: SELECTED_ACCOUNT.uid,
          claGroups: [
            claGroup({ id: 'a', claGroupName: 'Nimbus Foundation CLA', foundationName: 'Nimbus Foundation', projects: [{ projectName: 'Cascade' }] }),
            claGroup({ id: 'b', claGroupName: 'Alder Project CLA', foundationName: 'Alder Foundation', projects: [{ projectName: 'Driftwood' }] }),
          ],
        })
      );
    });

    it('matches on the CLA Group name', async () => {
      const fixture = await render();
      await search(fixture, 'nimbus foundation cla');

      expect(allByTestId(fixture, 'org-easycla-card')).toHaveLength(1);
    });

    it('matches on the foundation name', async () => {
      const fixture = await render();
      await search(fixture, 'Alder Foundation');

      expect(allByTestId(fixture, 'org-easycla-card')).toHaveLength(1);
    });

    it('matches on a covered project name', async () => {
      const fixture = await render();
      await search(fixture, 'driftwood');

      expect(allByTestId(fixture, 'org-easycla-card')).toHaveLength(1);
    });

    it('ignores case and surrounding whitespace', async () => {
      const fixture = await render();
      await search(fixture, '   CASCADE   ');

      expect(allByTestId(fixture, 'org-easycla-card')).toHaveLength(1);
    });

    it('restores every card when the query is cleared', async () => {
      const fixture = await render();
      await search(fixture, 'cascade');
      await search(fixture, '');

      expect(allByTestId(fixture, 'org-easycla-card')).toHaveLength(2);
    });

    it('does not re-fetch while searching', async () => {
      const fixture = await render();
      await search(fixture, 'cascade');
      await search(fixture, 'driftwood');

      expect(getClaGroups).toHaveBeenCalledTimes(1);
    });
  });

  describe('paging', () => {
    it('hides the pager when everything fits on one page', async () => {
      getClaGroups.mockReturnValue(of({ orgUid: SELECTED_ACCOUNT.uid, claGroups: manyClaGroups(8) }));

      const fixture = await render();

      expect(allByTestId(fixture, 'org-easycla-card')).toHaveLength(8);
      expect(byTestId(fixture, 'org-easycla-pager')).toBeNull();
    });

    it('pages at eight and reports the range of the total', async () => {
      getClaGroups.mockReturnValue(of({ orgUid: SELECTED_ACCOUNT.uid, claGroups: manyClaGroups(11) }));

      const fixture = await render();

      expect(allByTestId(fixture, 'org-easycla-card')).toHaveLength(8);
      expect(byTestId(fixture, 'org-easycla-page-label')?.textContent).toContain('Showing 1–8 of 11');
    });

    it('moves to the next page without re-fetching', async () => {
      getClaGroups.mockReturnValue(of({ orgUid: SELECTED_ACCOUNT.uid, claGroups: manyClaGroups(11) }));

      const fixture = await render();
      fixture.componentInstance['changePage'](1);
      fixture.detectChanges();

      expect(allByTestId(fixture, 'org-easycla-card')).toHaveLength(3);
      expect(byTestId(fixture, 'org-easycla-page-label')?.textContent).toContain('Showing 9–11 of 11');
      expect(getClaGroups).toHaveBeenCalledTimes(1);
    });

    // Without this a viewer who narrows while on page two lands on an empty page of a non-empty
    // result set, which reads as "no matches" while matches exist.
    it('returns to the first page when the query changes', async () => {
      getClaGroups.mockReturnValue(of({ orgUid: SELECTED_ACCOUNT.uid, claGroups: manyClaGroups(11) }));

      const fixture = await render();
      fixture.componentInstance['changePage'](1);
      fixture.detectChanges();
      await search(fixture, 'Project');

      expect(byTestId(fixture, 'org-easycla-page-label')?.textContent).toContain('Showing 1–8 of 11');
    });
  });

  // The component survives an org switch, so every piece of state keyed to the previous company
  // has to be dropped by hand. What makes this more than a tidiness concern is the subject matter:
  // one company's agreements shown under another company's name is a false claim about who has
  // signed what.
  describe('switching organizations', () => {
    const OTHER_ACCOUNT = { uid: '0014100000Zq8xbAAB', accountName: 'Halcyon Systems' };

    async function switchOrg(fixture: ComponentFixture<OrgEasyclaComponent>): Promise<void> {
      selectedAccount.set(OTHER_ACCOUNT);
      await fixture.whenStable();
      fixture.detectChanges();
    }

    it("drops the previous organization's cards while the new request is in flight", async () => {
      getClaGroups.mockReturnValue(of({ orgUid: SELECTED_ACCOUNT.uid, claGroups: manyClaGroups(3) }));
      const fixture = await render();
      expect(allByTestId(fixture, 'org-easycla-card')).toHaveLength(3);

      getClaGroups.mockReturnValue(new Subject());
      await switchOrg(fixture);

      expect(allByTestId(fixture, 'org-easycla-card')).toHaveLength(0);
      expect(byTestId(fixture, 'org-easycla-list-loading')).not.toBeNull();
    });

    it('does not claim the new organization has signed nothing before its response lands', async () => {
      getClaGroups.mockReturnValue(of({ orgUid: SELECTED_ACCOUNT.uid, claGroups: [] }));
      const fixture = await render();
      expect(byTestId(fixture, 'org-easycla-empty-state')).not.toBeNull();

      getClaGroups.mockReturnValue(new Subject());
      await switchOrg(fixture);

      expect(byTestId(fixture, 'org-easycla-empty-state')).toBeNull();
    });

    it("shows the new organization's agreements once they arrive", async () => {
      getClaGroups.mockReturnValue(of({ orgUid: SELECTED_ACCOUNT.uid, claGroups: manyClaGroups(3) }));
      const fixture = await render();

      getClaGroups.mockReturnValue(of({ orgUid: OTHER_ACCOUNT.uid, claGroups: manyClaGroups(5) }));
      await switchOrg(fixture);

      expect(allByTestId(fixture, 'org-easycla-card')).toHaveLength(5);
      expect(getClaGroups).toHaveBeenLastCalledWith(OTHER_ACCOUNT.uid);
    });

    // A query aimed at the previous company would otherwise hide the new company's agreements
    // behind the no-matches state, which reads as "this company has none".
    it('clears a search carried over from the previous organization', async () => {
      getClaGroups.mockReturnValue(of({ orgUid: SELECTED_ACCOUNT.uid, claGroups: manyClaGroups(3) }));
      const fixture = await render();
      await search(fixture, 'Foundation 0');
      expect(allByTestId(fixture, 'org-easycla-card')).toHaveLength(1);

      getClaGroups.mockReturnValue(of({ orgUid: OTHER_ACCOUNT.uid, claGroups: manyClaGroups(3) }));
      await switchOrg(fixture);

      expect(fixture.componentInstance['filterForm'].controls.search.value).toBe('');
      expect(allByTestId(fixture, 'org-easycla-card')).toHaveLength(3);
    });

    // `companyName()` reacts to the account signal in the same pass, while the response in hand is
    // still the previous organization's, so timing alone does not hold the invariant. Rows are
    // gated on the orgUid the server echoed matching the organization the header names — and the
    // gate holds the loading state rather than emptying the list, because an empty list on a
    // settled page is not neutral, it is the "hasn't signed any CLAs yet" claim.
    it("withholds a response carrying another organization's uid", async () => {
      getClaGroups.mockReturnValue(of({ orgUid: OTHER_ACCOUNT.uid, claGroups: manyClaGroups(3) }));

      const fixture = await render();

      expect(allByTestId(fixture, 'org-easycla-card')).toHaveLength(0);
      expect(byTestId(fixture, 'org-easycla-empty-state')).toBeNull();
      expect(byTestId(fixture, 'org-easycla-list-loading')).toBeTruthy();
    });

    it("opens the new organization's list at the first page", async () => {
      getClaGroups.mockReturnValue(of({ orgUid: SELECTED_ACCOUNT.uid, claGroups: manyClaGroups(11) }));
      const fixture = await render();
      fixture.componentInstance['changePage'](1);
      fixture.detectChanges();

      getClaGroups.mockReturnValue(of({ orgUid: OTHER_ACCOUNT.uid, claGroups: manyClaGroups(11) }));
      await switchOrg(fixture);

      expect(byTestId(fixture, 'org-easycla-page-label')?.textContent).toContain('Showing 1–8 of 11');
    });
  });
  /**
   * Returning from DocuSign, where the organization is named on the address.
   *
   * The signatory comes back through a cross-site navigation carrying only a `SameSite=Lax`
   * cookie; when it does not come back, bootstrap selects the first organization in their list, so
   * signing for one company returns them looking at another.
   *
   * New trips land on the agreement's own detail page (#2352). This page is still reached by
   * envelopes minted before that — `return_url` is fixed when the signing session is created — and
   * those trips end here, on the list, showing the right organization. Nothing hops onward from it
   * any more, so the cases below are about adoption alone.
   */
  describe('when EasyCLA returns the signatory with an organization named on the address', () => {
    const ACME_MOTORS = { uid: '0014100000AcmeAAAA', accountName: 'Acme Motors, Inc.', accountId: 'acct-acme' };
    const BETA_COASTAL = { uid: '0014100000BetaAAAA', accountName: 'Beta Coastal, Inc.', accountId: 'acct-beta' };

    function toCatalogueItem(account: Partial<Account>): OrgItem {
      return {
        uid: account.uid ?? account.accountId ?? '',
        accountId: account.accountId ?? account.uid ?? null,
        name: account.accountName ?? '',
        logoUrl: null,
      };
    }

    async function renderReturnedFrom(
      namedOrg: string | null,
      catalogue: Partial<Account>[] = [BETA_COASTAL, ACME_MOTORS],
      opts: { holdPin?: boolean; orgSegment?: string } = {}
    ) {
      const setAccount = vi.fn();
      const refreshCanonicalRecord = vi.fn().mockResolvedValue(undefined);
      const items = signal(catalogue.map(toCatalogueItem));
      const navGeneration = signal(1);
      // A first page landing is what replaces the list, so the landed generation follows `items`.
      const firstPageLandedGeneration = computed(() => {
        items();
        return untracked(navGeneration);
      });
      const resetAndReload = vi.fn(() => navGeneration.update((g) => g + 1));
      const navigate = vi.fn();

      selectedAccount.set(BETA_COASTAL);
      getClaGroups.mockReturnValue(of({ orgUid: BETA_COASTAL.uid, claGroups: [] }));

      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [OrgEasyclaComponent],
        providers: [
          provideRouter([]),
          provideNoopAnimations(),
          {
            provide: AccountContextService,
            useValue: {
              selectedAccount,
              hasOrgSelectorAccess,
              selectedUrlSegment,
              availableAccounts: signal([]),
              setAccount,
              adoptFromAddress: setAccount,
              refreshCanonicalRecord,
            },
          },
          {
            provide: OrgRoleGrantsService,
            useValue: { loaded: grantsLoaded, correlationId, noteEmployeeViewAddressed: vi.fn(), noteFullAccessAddressed: vi.fn() },
          },
          { provide: OrgEditAccessService, useValue: { canEditSelected: signal(false) } },
          { provide: PersonaService, useValue: { personaLoaded } },
          {
            provide: OrgNavigationService,
            useValue: { items, loaded: navLoaded, claOnlyPending: signal(false), generation: navGeneration, firstPageLandedGeneration, resetAndReload },
          },
          { provide: OrgLensEmptyStateService, useValue: emptyStateService },
          { provide: OrgLensClaService, useValue: { getClaGroups, checkPermission } },
          {
            provide: ActivatedRoute,
            useValue: {
              snapshot: {
                queryParamMap: convertToParamMap(namedOrg ? { org: namedOrg } : {}),
                // Legacy mount by default (no `orgSegment` ancestor); the org-addressed mount when given.
                pathFromRoot: opts.orgSegment ? [{ paramMap: convertToParamMap({ orgSegment: opts.orgSegment }) }, { paramMap: convertToParamMap({}) }] : [],
              },
            },
          },
          MessageService,
        ],
      })
        .overrideComponent(OrgEasyclaComponent, { set: { providers: [{ provide: DialogService, useValue: { open: openDialog } }] } })
        .compileComponents();

      // Spied before the component exists: the addressed-mount strip runs from the constructor.
      vi.spyOn(TestBed.inject(Router), 'navigate').mockImplementation(navigate);
      const fixture = TestBed.createComponent(OrgEasyclaComponent);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      await fixture.whenStable();

      if (resetAndReload.mock.calls.length > 0 && !opts.holdPin) {
        items.update((current) => [...current]);
        await fixture.whenStable();
      }

      return { fixture, setAccount, refreshCanonicalRecord, resetAndReload, navigate, items };
    }

    it('selects the organization the signature was made for, not the first in the list', async () => {
      const { setAccount, refreshCanonicalRecord } = await renderReturnedFrom(ACME_MOTORS.uid);

      // `setAccount` also rewrites the cookie, so the selection that went missing is repaired.
      expect(setAccount).toHaveBeenCalledWith(expect.objectContaining({ uid: ACME_MOTORS.uid, accountName: ACME_MOTORS.accountName }));
      expect(refreshCanonicalRecord).toHaveBeenCalledWith(expect.objectContaining({ uid: ACME_MOTORS.uid, accountName: ACME_MOTORS.accountName }));
    });

    // Spec 050 phase 2: under `/company/{segment}/easycla` the path names the organization and the path
    // guard is its authority. A `?org=` there — carried over by a switch, or crafted — is not
    // adopted, but it is taken off the address so a reload or a copied link stops presenting it.
    it('ignores ?org= on the organization-addressed mount and strips it from the address', async () => {
      const { setAccount, refreshCanonicalRecord, navigate } = await renderReturnedFrom(ACME_MOTORS.uid, [BETA_COASTAL, ACME_MOTORS], {
        orgSegment: 'beta-coastal-inc',
      });

      expect(setAccount).not.toHaveBeenCalled();
      expect(refreshCanonicalRecord).not.toHaveBeenCalled();
      expect(navigate).toHaveBeenCalledWith(
        [],
        expect.objectContaining({ queryParams: { company: null, org: null, signed: null }, queryParamsHandling: 'merge', replaceUrl: true })
      );
    });

    it('selects from the catalogue when the persona-seeded account list is empty', async () => {
      const { setAccount, resetAndReload } = await renderReturnedFrom(ACME_MOTORS.uid, [ACME_MOTORS]);

      expect(setAccount).toHaveBeenCalledWith(expect.objectContaining({ uid: ACME_MOTORS.uid, accountName: ACME_MOTORS.accountName }));
      expect(resetAndReload).not.toHaveBeenCalled();
    });

    /**
     * The authorized list does not keep the shape it starts with. Persona seeds carry `uid`, and
     * each is then replaced by the Snowflake-enriched record for the same company, which carries
     * `accountId` and no `uid` — the two being the same Salesforce id for an organization account.
     * Recognising only the seed shape means the recognition expires partway through the page's own
     * bootstrap, and which side of that the return lands on is a race.
     *
     * The pinned `uid` is the other half: the enriched record has none, `setAccount` persists the
     * selection by it, and a selection saved without one clears the cookie the return exists to
     * repair.
     */
    it('selects the organization after its record has been enriched and no longer carries a uid', async () => {
      const enriched = { accountId: ACME_MOTORS.uid, accountName: ACME_MOTORS.accountName };

      const { setAccount, resetAndReload } = await renderReturnedFrom(ACME_MOTORS.uid, [BETA_COASTAL, enriched]);

      expect(setAccount).toHaveBeenCalledWith(expect.objectContaining({ accountName: ACME_MOTORS.accountName, uid: ACME_MOTORS.uid }));
      expect(resetAndReload).not.toHaveBeenCalled();
    });

    it('reloads the catalogue pinned to the named organization before selecting it', async () => {
      const { setAccount, resetAndReload, items } = await renderReturnedFrom(ACME_MOTORS.uid, [BETA_COASTAL], { holdPin: true });

      expect(resetAndReload).toHaveBeenCalledWith(ACME_MOTORS.uid);
      expect(setAccount).not.toHaveBeenCalled();

      items.set([toCatalogueItem(BETA_COASTAL), toCatalogueItem(ACME_MOTORS)]);
      await TestBed.inject(ApplicationRef).whenStable();

      expect(setAccount).toHaveBeenCalledWith(expect.objectContaining({ uid: ACME_MOTORS.uid, accountName: ACME_MOTORS.accountName }));
    });

    it('asks the catalogue for an organization it does not yet list, but does not select it when the page comes back without it', async () => {
      const { setAccount, resetAndReload } = await renderReturnedFrom('0014100000TeZZZAAA');

      expect(resetAndReload).toHaveBeenCalledWith('0014100000TeZZZAAA');
      expect(setAccount).not.toHaveBeenCalled();
    });

    /**
     * The parameter names an organization; it does not grant one.
     *
     * A crafted link must not select a company the viewer does not hold — and specifically must
     * not render its name, which is what building a stub from the value (the way the cookie path
     * hydrates an id it trusts) would do.
     */
    it('ignores an organization the viewer does not hold rather than selecting it', async () => {
      const { setAccount, refreshCanonicalRecord, fixture } = await renderReturnedFrom('0014100000TeZZZAAA');

      expect(setAccount).not.toHaveBeenCalled();
      expect(refreshCanonicalRecord).not.toHaveBeenCalled();
      expect(fixture.nativeElement.textContent).not.toContain('0014100000TeZZZAAA');
    });

    it('strips the parameter once adopted, so a reload or a copied link cannot pin a stale organization', async () => {
      const { navigate } = await renderReturnedFrom(ACME_MOTORS.uid);

      expect(navigate).toHaveBeenCalledWith([], expect.objectContaining({ queryParams: { company: null, org: null, signed: null }, replaceUrl: true }));
    });

    // Left in place it would keep re-asserting an organization the viewer cannot have, on a page
    // that has already settled without it.
    it('strips the parameter even when it named an organization it could not use', async () => {
      const { navigate } = await renderReturnedFrom('0014100000TeZZZAAA');

      expect(navigate).toHaveBeenCalled();
    });

    /**
     * The strip and the landing on the signed agreement race each other — this one waits on the
     * authorized accounts, the other on the CLA list — and this one navigates *relative to this
     * route*. Arriving second, it would take the signatory straight back off the agreement they
     * had just been landed on, which reads as the landing being broken rather than the strip.
     *
     * There is nothing left to strip in that case either: the agreement's address carries no
     * parameter.
     */
    // The list arrives after this page is constructed, so resolving against the empty list it starts
    // with would throw away a legitimate hand-off.
    it('waits for the authorized list rather than discarding the hand-off against an empty one', async () => {
      navLoaded.set(false);
      const { setAccount, items } = await renderReturnedFrom(ACME_MOTORS.uid, []);

      expect(setAccount).not.toHaveBeenCalled();

      items.set([toCatalogueItem(BETA_COASTAL), toCatalogueItem(ACME_MOTORS)]);
      navLoaded.set(true);
      await TestBed.inject(ApplicationRef).whenStable();

      expect(setAccount).toHaveBeenCalledWith(expect.objectContaining({ uid: ACME_MOTORS.uid, accountName: ACME_MOTORS.accountName }));
    });

    // The mirror of the wait above: once the organization list has genuinely settled without it,
    // there is nothing left to wait for and the page stops trying.
    it('gives up once the organization context has settled without that organization', async () => {
      const { setAccount, navigate } = await renderReturnedFrom(ACME_MOTORS.uid, []);

      expect(setAccount).not.toHaveBeenCalled();
      expect(navigate).toHaveBeenCalled();
    });

    it('strips the parameter when the viewer has no Org Lens access, without waiting for a catalogue that never loads', async () => {
      hasOrgSelectorAccess.set(false);
      navLoaded.set(false);
      const { setAccount, resetAndReload, navigate } = await renderReturnedFrom(ACME_MOTORS.uid, []);

      expect(setAccount).not.toHaveBeenCalled();
      expect(resetAndReload).not.toHaveBeenCalled();
      expect(navigate).toHaveBeenCalledWith([], expect.objectContaining({ queryParams: { company: null, org: null, signed: null }, replaceUrl: true }));
    });

    it('touches nothing on an ordinary visit that carries no organization', async () => {
      const { setAccount, navigate } = await renderReturnedFrom(null);

      expect(setAccount).not.toHaveBeenCalled();
      expect(navigate).not.toHaveBeenCalled();
    });
  });
});
