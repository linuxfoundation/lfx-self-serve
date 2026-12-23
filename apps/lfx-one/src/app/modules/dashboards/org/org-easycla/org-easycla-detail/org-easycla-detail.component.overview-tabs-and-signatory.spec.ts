// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import '@angular/compiler';
import { Location } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { computed, signal, TransferState, untracked } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, Navigation, provideRouter, Router } from '@angular/router';
import {
  CCLA_SIGN_COPY,
  ORG_CLA_DOWNLOAD_COPY,
  ORG_CLA_LOCKED_TAB_COPY,
  ORG_CLA_MANAGERS_COPY,
  ORG_CLA_SIGN_SELECTION_STATE,
  ORG_EASYCLA_RETURN_ORG_PARAM,
  ORG_EASYCLA_RETURN_SIGNED_PARAM,
} from '@lfx-one/shared/constants';
import { DEFAULT_RUNTIME_CONFIG, RUNTIME_CONFIG_KEY } from '@app/shared/providers/runtime-config.provider';
import type { OrgClaGroup, OrgClaSignSelection, OrgItem } from '@lfx-one/shared/interfaces';
import { AccountContextService } from '@services/account-context.service';
import { IntercomService } from '@services/intercom.service';
import { OrgEditAccessService } from '@services/org-edit-access.service';
import { OrgLensClaService } from '@services/org-lens-cla.service';
import { OrgLensEmptyStateService } from '@services/org-lens-empty-state.service';
import { OrgRoleGrantsService } from '@services/org-role-grants.service';
import { PersonaService } from '@services/persona.service';
import { OrgNavigationService } from '@shared/services/org-navigation.service';
import { ConfirmationService, MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { Tooltip } from 'primeng/tooltip';
import { BehaviorSubject, of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, MockInstance, vi } from 'vitest';
import { OrgEasyclaCoverageDialogComponent } from '../org-easycla-coverage-dialog/org-easycla-coverage-dialog.component';
import { OrgEasyclaDetailComponent } from './org-easycla-detail.component';
import { GROUP_ID, ELSEWHERE_GROUP_ID } from './org-easycla-detail.spec-helper';

const UNHELD_GROUP_ID = '7c1a9000-0000-4000-8000-000000000003';

function roleMissingError(): HttpErrorResponse {
  return new HttpErrorResponse({
    status: 403,
    error: { error: "You don't have an EasyCLA role at this company.", code: 'EASYCLA_ROLE_MISSING' },
  });
}

describe('OrgEasyclaDetailComponent', () => {
  const SELECTED_ACCOUNT = { uid: '0014100000AcmeOrgAAA', accountName: 'Acme' };
  const OTHER_ORG = { uid: '0014100000OtherOrgAA', accountName: 'Other' };

  const selectedAccount = signal<{ uid?: string; accountName: string } | null>(null);
  /** Which mount the page is rendered under: the legacy `/company/easycla/…` (no `orgSegment` ancestor) or `/company/{segment}/easycla/…`. */
  let orgSegment: string | null = null;
  const mountPath = (): { paramMap: ReturnType<typeof convertToParamMap> }[] => [
    { paramMap: convertToParamMap(orgSegment ? { orgSegment } : {}) },
    { paramMap: paramMap.value },
  ];
  // Mirrors AccountContextService.selectedUrlSegment: the SFID, since these accounts carry no slug.
  const selectedUrlSegment = computed(() => selectedAccount()?.uid ?? null);
  const hasOrgSelectorAccess = signal(true);
  const grantsLoaded = signal(true);
  const canEditSelected = signal(false);
  const personaLoaded = signal(true);
  const navLoaded = signal(true);
  const correlationId = signal<string | null>(null);
  // The page-level classifier, reduced to the one branch these scenarios drive: settled and holding nothing.
  const pageState = computed(() => (grantsLoaded() && personaLoaded() && !hasOrgSelectorAccess() ? 'no-organization' : null));
  const emptyStateService = {
    pageState,
    hasPageState: computed(() => pageState() !== null),
    settled: computed(() => grantsLoaded() && personaLoaded()),
    // Mirrors OrgLensEmptyStateService.pageReady: settled, plus the org list when the caller has one.
    pageReady: computed(() => grantsLoaded() && personaLoaded() && (!hasOrgSelectorAccess() || navLoaded())),
    retry: vi.fn(),
  };
  // Both halves of the address (#2364): the CLA Group in the path, and the signature that narrows
  // it in the query. Separate subjects because they change independently — a card click sets both,
  // and moving between two signing entities' agreements changes only the query.
  const paramMap = new BehaviorSubject(convertToParamMap({ claGroupId: GROUP_ID }));
  const queryParamMap = new BehaviorSubject(convertToParamMap({ sig: 'signature-uuid-1' }));

  const getClaGroups = vi.fn();
  const getPdfUrl = vi.fn();
  const getCclaPreview = vi.fn();
  const getClaGroupCatalogue = vi.fn();
  const getApprovalList = vi.fn();
  const updateApprovalList = vi.fn();
  const checkPermission = vi.fn();
  const getContributorAcknowledgments = vi.fn();
  const getManagers = vi.fn();
  const addManager = vi.fn();
  const removeManager = vi.fn();
  const invalidateAcknowledgment = vi.fn();
  const getActivityLog = vi.fn();
  const setAutoCreateEcla = vi.fn();
  const addMessage = vi.fn();
  const openDialog = vi.fn();
  const setDialogPt = vi.fn();

  /** Where the page tried to go. Installed by `render` on the real router; see the spy there. */
  let navigate: MockInstance<Router['navigate']>;

  function claGroup(overrides: Partial<OrgClaGroup> = {}): OrgClaGroup {
    return {
      id: 'signature-uuid-1',
      claGroupName: 'Nimbus Foundation CLA',
      claGroupId: GROUP_ID,
      foundationName: 'Nimbus Foundation',
      projects: [{ projectName: 'Cascade' }, { projectName: 'Driftwood' }],
      signedOn: '2024-03-11',
      signed: true,
      status: 'signed',
      needsClaManager: false,
      claManagersCount: 2,
      viewerIsClaManager: true,
      approvalCriteriaCount: 7,
      ...overrides,
    };
  }

  /**
   * Renders the page, optionally as the preview the picker navigates to.
   *
   * The selection is installed on the navigation rather than passed to the component, because
   * reading it back out of the navigation is the part under test: the address holds nothing, so a
   * selection handed in directly would pass on a page that renders blank in the browser.
   */
  async function render(previewState?: Record<string, unknown>, restoredState?: Record<string, unknown>): Promise<ComponentFixture<OrgEasyclaDetailComponent>> {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [OrgEasyclaDetailComponent],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        {
          provide: ActivatedRoute,
          useValue: { paramMap, queryParamMap, snapshot: { paramMap: paramMap.value, queryParamMap: queryParamMap.value, pathFromRoot: mountPath() } },
        },
        { provide: AccountContextService, useValue: { selectedAccount, hasOrgSelectorAccess, selectedUrlSegment } },
        {
          provide: OrgRoleGrantsService,
          useValue: { loaded: grantsLoaded, correlationId, noteEmployeeViewAddressed: vi.fn(), noteFullAccessAddressed: vi.fn() },
        },
        { provide: OrgEditAccessService, useValue: { canEditSelected } },
        { provide: PersonaService, useValue: { personaLoaded } },
        { provide: OrgNavigationService, useValue: { loaded: navLoaded } },
        { provide: OrgLensEmptyStateService, useValue: emptyStateService },
        {
          provide: OrgLensClaService,
          useValue: {
            getClaGroups,
            getPdfUrl,
            getCclaPreview,
            getClaGroupCatalogue,
            getApprovalList,
            updateApprovalList,
            checkPermission,
            getContributorAcknowledgments,
            getManagers,
            addManager,
            removeManager,
            invalidateAcknowledgment,
            getActivityLog,
            setAutoCreateEcla,
          },
        },
        { provide: MessageService, useValue: { add: addMessage } },
        ConfirmationService,
      ],
    }).compileComponents();

    TestBed.overrideComponent(OrgEasyclaDetailComponent, {
      set: {
        providers: [
          {
            provide: DialogService,
            useValue: { open: openDialog, dialogComponentRefMap: { get: () => ({ setInput: setDialogPt, changeDetectorRef: { detectChanges: vi.fn() } }) } },
          },
        ],
      },
    });

    const router = TestBed.inject(Router);
    // The test module declares no routes, so a real navigation would resolve to nothing and the
    // assertion would be about the router's failure rather than about where the page tried to go.
    navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    // Read in a field initializer, so the answer has to be in place before the component exists.
    vi.spyOn(router, 'getCurrentNavigation').mockReturnValue(
      previewState === undefined ? null : ({ extras: { state: previewState } } as unknown as Navigation)
    );
    // The history entry, which outlives the navigation that wrote it. Empty by default, as it is on
    // an address nobody arrived at through the picker.
    vi.spyOn(TestBed.inject(Location), 'getState').mockReturnValue(restoredState ?? {});

    const fixture = TestBed.createComponent(OrgEasyclaDetailComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  function byTestId(fixture: ComponentFixture<OrgEasyclaDetailComponent>, id: string): HTMLElement | null {
    return fixture.nativeElement.querySelector(`[data-testid="${id}"]`);
  }

  /**
   * What the download's `[tooltip]` is actually bound to, read off the directive rather than the
   * DOM: PrimeNG only renders the tooltip element on hover, which jsdom cannot produce. Asserting
   * the rendered text would therefore be impossible, and asserting only the accessible name would
   * leave the binding free to be dropped with every test still green.
   */
  function downloadTooltipContent(fixture: ComponentFixture<OrgEasyclaDetailComponent>): string | undefined {
    const host = fixture.debugElement.query(By.css('[data-testid="org-easycla-detail-download"] p-button'));
    return host?.injector.get(Tooltip, null)?.content as string | undefined;
  }

  beforeEach(() => {
    orgSegment = null;
    selectedAccount.set(SELECTED_ACCOUNT);
    hasOrgSelectorAccess.set(true);
    grantsLoaded.set(true);
    canEditSelected.set(false);
    personaLoaded.set(true);
    navLoaded.set(true);
    paramMap.next(convertToParamMap({ claGroupId: GROUP_ID }));
    queryParamMap.next(convertToParamMap({ sig: 'signature-uuid-1' }));
    getClaGroups.mockReset();
    getPdfUrl.mockReset();
    getCclaPreview.mockReset();
    getClaGroupCatalogue.mockReset();
    getClaGroupCatalogue.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
    getManagers.mockReset();
    getManagers.mockReturnValue(of({ signatureId: 'signature-uuid-1', managers: [] }));
    getClaGroups.mockReturnValue(of({ orgUid: SELECTED_ACCOUNT.uid, claGroups: [claGroup()] }));
    getPdfUrl.mockReturnValue(of({ url: 'https://s3.example.org/ccla.pdf', expiresInSeconds: 0 }));
    getCclaPreview.mockReturnValue(of(new Blob(['%PDF-1.4'], { type: 'application/pdf' })));
    getApprovalList.mockReset();
    updateApprovalList.mockReset();
    getApprovalList.mockReturnValue(of({ signatureId: 'signature-uuid-1', entries: [], canEdit: true }));
    getContributorAcknowledgments.mockReset();
    getContributorAcknowledgments.mockReturnValue(
      of({ signatureId: 'signature-uuid-1', list: [], canEdit: true, resultCount: 0, totalCount: 4, nextKey: null })
    );
    updateApprovalList.mockReturnValue(of({ signatureId: 'signature-uuid-1', entries: [], canEdit: true }));
    checkPermission.mockReset();
    checkPermission.mockReturnValue(of(true));
    invalidateAcknowledgment.mockReset();
    getActivityLog.mockReset();
    getActivityLog.mockReturnValue(of({ signatureId: 'signature-uuid-1', list: [], resultCount: 0, nextKey: null }));
    setAutoCreateEcla.mockReset();
    setAutoCreateEcla.mockReturnValue(of({ autoCreateEcla: true }));
    addMessage.mockReset();
    openDialog.mockReset();
    setDialogPt.mockReset();
  });

  it('names the CLA Group and shows the list row status', async () => {
    const fixture = await render();

    expect(byTestId(fixture, 'org-easycla-detail-title')?.textContent).toContain('Nimbus Foundation CLA');
    expect(byTestId(fixture, 'org-easycla-detail-status')?.textContent).toContain('Signed');
  });

  it('shows no status pill in the header for a sanctioned agreement', async () => {
    getClaGroups.mockReturnValue(of({ orgUid: SELECTED_ACCOUNT.uid, claGroups: [claGroup({ status: 'sanctioned' })] }));

    const fixture = await render();

    expect(byTestId(fixture, 'org-easycla-detail-title')?.textContent).toContain('Nimbus Foundation CLA');
    expect(byTestId(fixture, 'org-easycla-detail-status')).toBeNull();
    expect(byTestId(fixture, 'org-easycla-detail-header')?.textContent).not.toContain('Sanctioned');
  });

  it('carries no needs-a-CLA-manager indicator in the header', async () => {
    getClaGroups.mockReturnValue(of({ orgUid: SELECTED_ACCOUNT.uid, claGroups: [claGroup({ needsClaManager: true, claManagersCount: 0 })] }));

    const fixture = await render();

    expect(byTestId(fixture, 'org-easycla-detail-header')?.textContent).not.toContain('Needs a CLA Manager');
  });

  it('states the signed date alone when the row names no signer', async () => {
    const fixture = await render();

    expect(byTestId(fixture, 'org-easycla-detail-signed-on')?.textContent?.trim()).toBe('Signed on Mar 11, 2024.');
    expect(byTestId(fixture, 'org-easycla-detail-signed-on')?.textContent).not.toContain('Signed by');
  });

  // Signed-ness is stated as a token everywhere else on this page — the status pill takes its
  // severity from ORG_CLA_STATUS_DISPLAY — so the affirmation must not restate it in hex. This
  // asserts the theme owns the colour, which is what an earlier hand-rolled tinted box did not:
  // it reached for a Tailwind default scale the theme never defines, and nothing failed.
  it('leaves the success colour to the theme rather than tinting the line itself', async () => {
    const fixture = await render();
    const line = byTestId(fixture, 'org-easycla-detail-signed-on');

    expect(line?.querySelector('p-message')).not.toBeNull();
    expect(line?.className ?? '').not.toMatch(/(bg|text|border)-(green|emerald)-/);
    expect(line?.querySelector('[class*="-green-"], [class*="-emerald-"]')).toBeNull();
  });

  it('names the signer and the time of day when the row carries both', async () => {
    getClaGroups.mockReturnValue(
      of({
        orgUid: SELECTED_ACCOUNT.uid,
        claGroups: [claGroup({ signedOn: '2024-03-11T09:20:00Z', signedBy: 'Alex Signer' })],
      })
    );

    const fixture = await render();
    const line = byTestId(fixture, 'org-easycla-detail-signed-on')?.textContent?.replace(/\s+/g, ' ').trim();

    // The zone is the viewer's, so the clock reading is asserted by shape rather than by value.
    expect(line).toMatch(/^Signed by Alex Signer on Mar 1[12], 2024, \d{1,2}:\d{2}:\d{2} (AM|PM)\.$/);
  });

  it('falls back to the date alone when the signature carries no signatory name', async () => {
    getClaGroups.mockReturnValue(of({ orgUid: SELECTED_ACCOUNT.uid, claGroups: [claGroup({ signedOn: '2024-03-11T09:20:00Z' })] }));

    const fixture = await render();
    const line = byTestId(fixture, 'org-easycla-detail-signed-on')?.textContent?.replace(/\s+/g, ' ').trim();

    expect(line).toMatch(/^Signed on Mar 1[12], 2024, \d{1,2}:\d{2}:\d{2} (AM|PM)\.$/);
  });

  it('omits the signed line when the row has no signed date', async () => {
    getClaGroups.mockReturnValue(of({ orgUid: SELECTED_ACCOUNT.uid, claGroups: [claGroup({ signedOn: undefined })] }));

    const fixture = await render();

    expect(byTestId(fixture, 'org-easycla-detail-signed-on')).toBeNull();
  });

  it.each([
    ['signed', 'Nimbus Foundation CLA — Signed'],
    ['not-started', 'Nimbus Foundation CLA — Not yet signed'],
    ['sanctioned', 'Nimbus Foundation CLA — Unavailable'],
  ] as const)('heads the Overview card with the %s state of the agreement', async (status, heading) => {
    getClaGroups.mockReturnValue(of({ orgUid: SELECTED_ACCOUNT.uid, claGroups: [claGroup({ status })] }));

    const fixture = await render();

    expect(byTestId(fixture, 'org-easycla-detail-ccla-title')?.textContent?.trim()).toBe(heading);
  });

  it('says who the agreement covers, naming the organization', async () => {
    const fixture = await render();

    expect(byTestId(fixture, 'org-easycla-detail-ccla-hint')?.textContent?.trim()).toBe("Covers 2 projects for Acme's employees.");
  });

  it('names the single covered project rather than counting it', async () => {
    getClaGroups.mockReturnValue(of({ orgUid: SELECTED_ACCOUNT.uid, claGroups: [claGroup({ projects: [{ projectName: 'Cascade' }] })] }));

    const fixture = await render();

    expect(byTestId(fixture, 'org-easycla-detail-ccla-hint')?.textContent?.trim()).toBe("Covers Cascade for Acme's employees.");
  });

  /**
   * Why the open tab holds nothing on an agreement nobody has signed, when signing is what fills it.
   */
  describe('the tabs signing is what fills', () => {
    const notStarted = { status: 'not-started' as const, signed: false, signedOn: undefined };

    it('explains that the managers tab is waiting on the signature', async () => {
      getClaGroups.mockReturnValue(of({ orgUid: SELECTED_ACCOUNT.uid, claGroups: [claGroup(notStarted)] }));

      const fixture = await render();
      byTestId(fixture, 'org-easycla-detail-tab-managers')?.click();
      fixture.detectChanges();

      expect(byTestId(fixture, 'org-easycla-managers-unsigned')?.textContent).toContain(ORG_CLA_MANAGERS_COPY.unsignedTitle);
      expect(byTestId(fixture, 'org-easycla-detail-tab-locked')).toBeNull();
    });

    it('explains that the approval tab is waiting on the signature', async () => {
      getClaGroups.mockReturnValue(of({ orgUid: SELECTED_ACCOUNT.uid, claGroups: [claGroup(notStarted)] }));

      const fixture = await render();
      byTestId(fixture, 'org-easycla-detail-tab-approval')?.click();
      fixture.detectChanges();

      expect(byTestId(fixture, 'org-easycla-detail-tab-locked')?.textContent).toContain(ORG_CLA_LOCKED_TAB_COPY.approval?.title);
    });

    it('explains that the acknowledgments tab is waiting on the signature', async () => {
      getClaGroups.mockReturnValue(of({ orgUid: SELECTED_ACCOUNT.uid, claGroups: [claGroup(notStarted)] }));

      const fixture = await render();
      byTestId(fixture, 'org-easycla-detail-tab-acknowledgments')?.click();
      fixture.detectChanges();

      expect(byTestId(fixture, 'org-easycla-detail-tab-locked')?.textContent).toContain(ORG_CLA_LOCKED_TAB_COPY.acknowledgments?.title);
    });

    it('explains that the activity tab is waiting on the signature', async () => {
      getClaGroups.mockReturnValue(of({ orgUid: SELECTED_ACCOUNT.uid, claGroups: [claGroup(notStarted)] }));

      const fixture = await render();
      byTestId(fixture, 'org-easycla-detail-tab-activity')?.click();
      fixture.detectChanges();

      expect(byTestId(fixture, 'org-easycla-detail-tab-locked')?.textContent).toContain(ORG_CLA_LOCKED_TAB_COPY.activity?.title);
    });

    /**
     * Read from `signed` rather than the status, as the download is and for the same reason:
     * sanctions occupy the single status slot, so a sanctioned agreement may be signed — and its CLA
     * Managers are real people who would be told they do not exist yet.
     */
    it('does not lock the managers tab on a signed agreement that is also sanctioned', async () => {
      getClaGroups.mockReturnValue(of({ orgUid: SELECTED_ACCOUNT.uid, claGroups: [claGroup({ status: 'sanctioned' })] }));

      const fixture = await render();
      byTestId(fixture, 'org-easycla-detail-tab-managers')?.click();
      fixture.detectChanges();

      expect(byTestId(fixture, 'org-easycla-detail-tab-locked')).toBeNull();
    });
  });

  it('withholds the download from an agreement that was never signed', async () => {
    getClaGroups.mockReturnValue(of({ orgUid: SELECTED_ACCOUNT.uid, claGroups: [claGroup({ status: 'not-started', signed: false, signedOn: undefined })] }));

    const fixture = await render();

    // The document does not exist for this row, so the control could do nothing but fail.
    expect(byTestId(fixture, 'org-easycla-detail-download')).toBeNull();
  });

  it('keeps the download on a signed agreement that is also sanctioned', async () => {
    getClaGroups.mockReturnValue(of({ orgUid: SELECTED_ACCOUNT.uid, claGroups: [claGroup({ status: 'sanctioned' })] }));

    const fixture = await render();

    expect(byTestId(fixture, 'org-easycla-detail-download')).not.toBeNull();
  });

  it('withholds the download from a sanctioned agreement that was never signed', async () => {
    getClaGroups.mockReturnValue(of({ orgUid: SELECTED_ACCOUNT.uid, claGroups: [claGroup({ status: 'sanctioned', signed: false, signedOn: undefined })] }));

    const fixture = await render();

    // Sanctions win the single status slot, so `sanctioned` says nothing about signedness. This
    // row has no document, and reading the status alone would offer one.
    expect(byTestId(fixture, 'org-easycla-detail-download')).toBeNull();
  });

  it.each([
    ['is not on the roster', false],
    ['has no roster answer', undefined],
  ])('offers the download disabled, carrying its reason, when the viewer %s', async (_case, viewerIsClaManager) => {
    getClaGroups.mockReturnValue(of({ orgUid: SELECTED_ACCOUNT.uid, claGroups: [claGroup({ viewerIsClaManager })] }));

    const fixture = await render();
    const control = byTestId(fixture, 'org-easycla-detail-download');

    // Disabled rather than absent, so a reader who cannot download still learns the document
    // exists and who to ask. The reason is in the accessible name as well as the tooltip, because
    // a disabled button is not focusable and so never receives the hover a sighted reader gets.
    expect(control?.querySelector('button')?.disabled).toBe(true);
    expect(control?.querySelector('[aria-label]')?.getAttribute('aria-label')).toContain(ORG_CLA_DOWNLOAD_COPY.offRosterTooltip);
    expect(downloadTooltipContent(fixture)).toBe(ORG_CLA_DOWNLOAD_COPY.offRosterTooltip);
  });

  it('offers the download enabled, with no reason attached, to a CLA manager on the roster', async () => {
    const fixture = await render();
    const control = byTestId(fixture, 'org-easycla-detail-download');

    expect(control?.querySelector('button')?.disabled).toBe(false);
    expect(control?.querySelector('[aria-label]')?.getAttribute('aria-label')).not.toContain(ORG_CLA_DOWNLOAD_COPY.offRosterTooltip);
    expect(downloadTooltipContent(fixture)).toBeUndefined();
  });

  it('refuses the download for an off-roster viewer reached another way', async () => {
    getClaGroups.mockReturnValue(of({ orgUid: SELECTED_ACCOUNT.uid, claGroups: [claGroup({ viewerIsClaManager: false })] }));

    const fixture = await render();
    fixture.componentInstance['onDownload']();

    expect(getPdfUrl).not.toHaveBeenCalled();
  });

  it('opens Overview by default and fills the Managers tab, leaving the rest empty', async () => {
    const fixture = await render();

    expect(byTestId(fixture, 'org-easycla-detail-overview')).toBeTruthy();

    byTestId(fixture, 'org-easycla-detail-tab-managers')?.click();
    fixture.detectChanges();

    expect(byTestId(fixture, 'org-easycla-detail-overview')).toBeNull();
    expect(byTestId(fixture, 'org-easycla-managers')).toBeTruthy();
    expect(getPdfUrl).not.toHaveBeenCalled();
  });

  it('fills the Contributor Acknowledgments tab', async () => {
    const fixture = await render();

    byTestId(fixture, 'org-easycla-detail-tab-acknowledgments')?.click();
    fixture.detectChanges();

    expect(byTestId(fixture, 'org-easycla-detail-acknowledgments')).toBeTruthy();
  });

  it('opens the Approval List tab from a Not Authorized acknowledgment', async () => {
    // The add-to-list remedy link renders only when the tab resolves the `approval-list-update`
    // grant, which needs a mapped project SFID to query ACS. The bare fixture carries none, so pin
    // one here; checkPermission already answers true in this block.
    getClaGroups.mockReturnValue(of({ orgUid: SELECTED_ACCOUNT.uid, claGroups: [claGroup({ pairProjectSfid: 'project-sfid-1' })] }));
    getContributorAcknowledgments.mockReturnValue(
      of({
        signatureId: 'signature-uuid-1',
        list: [{ signatureId: 'ecla-1', approved: false, removedFromApprovalList: true }],
        canEdit: true,
        resultCount: 1,
        totalCount: 1,
        nextKey: null,
      })
    );
    const fixture = await render();

    byTestId(fixture, 'org-easycla-detail-tab-acknowledgments')?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    byTestId(fixture, 'org-easycla-acknowledgment-add-to-approval-list')?.click();
    fixture.detectChanges();

    expect(byTestId(fixture, 'org-easycla-approval-list')).toBeTruthy();
    expect(byTestId(fixture, 'org-easycla-detail-acknowledgments')).toBeNull();
  });

  it('renders the Activity Log panel on a signed agreement when the Activity Log tab is selected', async () => {
    const fixture = await render();

    byTestId(fixture, 'org-easycla-detail-tab-activity')?.click();
    fixture.detectChanges();

    // The Activity Log tab body wires the OrgEasyclaActivityLogComponent (#1987), so the panel
    // renders instead of falling to the bare-tab empty state that used to occupy this branch.
    expect(byTestId(fixture, 'org-easycla-detail-activity')).toBeTruthy();
    expect(byTestId(fixture, 'org-easycla-detail-tab-empty')).toBeNull();
  });

  it('fetches no roster on first paint', async () => {
    await render();

    expect(getManagers).not.toHaveBeenCalled();
  });

  it('shows the manager, approval, and acknowledgment counts on the tab bar', async () => {
    const fixture = await render();

    expect(byTestId(fixture, 'org-easycla-detail-tab-badge-managers')?.textContent?.trim()).toBe('2');
    expect(byTestId(fixture, 'org-easycla-detail-tab-badge-approval')?.textContent?.trim()).toBe('7');
    expect(byTestId(fixture, 'org-easycla-detail-tab-badge-acknowledgments')?.textContent?.trim()).toBe('4');
  });

  it('counts acknowledgments with a one-row read of the displayed agreement', async () => {
    await render();

    expect(getContributorAcknowledgments).toHaveBeenCalledWith(SELECTED_ACCOUNT.uid, 'signature-uuid-1', { pageSize: 1 });
  });

  it('reads no acknowledgment count for an unsigned agreement, which holds none', async () => {
    getClaGroups.mockReturnValue(of({ orgUid: SELECTED_ACCOUNT.uid, claGroups: [claGroup({ signed: false, status: 'not-started', signedOn: undefined })] }));
    const fixture = await render();

    expect(getContributorAcknowledgments).not.toHaveBeenCalled();
    expect(byTestId(fixture, 'org-easycla-detail-tab-badge-acknowledgments')).toBeNull();
  });

  it('leaves the acknowledgment badge empty when the count read fails', async () => {
    getContributorAcknowledgments.mockReturnValue(throwError(() => new Error('boom')));
    const fixture = await render();

    expect(byTestId(fixture, 'org-easycla-detail-tab-badge-acknowledgments')).toBeNull();
    expect(byTestId(fixture, 'org-easycla-detail-overview')).toBeTruthy();
  });

  // The detail page is reused across agreement changes, so a panel count captured for one
  // agreement must not shadow a fresh page-load count when the same agreement is reopened.
  it('drops a stale panel count when the agreement changes, so the reopened badge reads fresh', async () => {
    getClaGroups.mockReturnValue(
      of({ orgUid: SELECTED_ACCOUNT.uid, claGroups: [claGroup(), claGroup({ id: 'signature-uuid-2', claGroupName: 'Other CLA' })] })
    );
    getContributorAcknowledgments.mockImplementation((_orgUid: string, signatureId: string) =>
      of({ signatureId, list: [], canEdit: true, resultCount: 0, totalCount: signatureId === 'signature-uuid-1' ? 5 : 3, nextKey: null })
    );

    const fixture = await render();
    expect(byTestId(fixture, 'org-easycla-detail-tab-badge-acknowledgments')?.textContent?.trim()).toBe('5');

    // The open panel reports a different count for the agreement on screen.
    (
      fixture.componentInstance as unknown as { onAcknowledgmentCountChanged(event: { signatureId: string; count: number }): void }
    ).onAcknowledgmentCountChanged({
      signatureId: 'signature-uuid-1',
      count: 9,
    });
    fixture.detectChanges();
    expect(byTestId(fixture, 'org-easycla-detail-tab-badge-acknowledgments')?.textContent?.trim()).toBe('9');

    // Leave for another agreement and come back to the same one.
    queryParamMap.next(convertToParamMap({ sig: 'signature-uuid-2' }));
    fixture.detectChanges();
    await fixture.whenStable();
    queryParamMap.next(convertToParamMap({ sig: 'signature-uuid-1' }));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    // The stale panel count is gone; the badge reflects the fresh one-row read.
    expect(byTestId(fixture, 'org-easycla-detail-tab-badge-acknowledgments')?.textContent?.trim()).toBe('5');
  });

  // The panel measures its approval count against a specific agreement; the parent must file it
  // under that agreement, not whichever one it has since switched to on a reused route.
  it('files a panel approval count under the agreement it was measured for, not the current one', async () => {
    getClaGroups.mockReturnValue(
      of({
        orgUid: SELECTED_ACCOUNT.uid,
        claGroups: [claGroup(), claGroup({ id: 'signature-uuid-2', claGroupName: 'Other CLA', approvalCriteriaCount: 2 })],
      })
    );
    const fixture = await render();

    // A count arrives for the first agreement after the page has moved to the second.
    queryParamMap.next(convertToParamMap({ sig: 'signature-uuid-2' }));
    fixture.detectChanges();
    await fixture.whenStable();
    (fixture.componentInstance as unknown as { onPanelApprovalCountChanged(event: { signatureId: string; count: number }): void }).onPanelApprovalCountChanged({
      signatureId: 'signature-uuid-1',
      count: 99,
    });
    fixture.detectChanges();

    // The second agreement keeps its own row count; the stale count does not leak in.
    expect(byTestId(fixture, 'org-easycla-detail-tab-badge-approval')?.textContent?.trim()).toBe('2');
  });

  // The badge keys on the displayed agreement, not the raw sig query param: when the param is
  // stale or absent the agreement still resolves by group, and a panel count for it must apply.
  it('applies a panel approval count for the displayed agreement even when the sig param is stale', async () => {
    getClaGroups.mockReturnValue(of({ orgUid: SELECTED_ACCOUNT.uid, claGroups: [claGroup({ id: 'other-signature' })] }));
    const fixture = await render();

    expect(byTestId(fixture, 'org-easycla-detail-tab-badge-approval')?.textContent?.trim()).toBe('7');

    (fixture.componentInstance as unknown as { onPanelApprovalCountChanged(event: { signatureId: string; count: number }): void }).onPanelApprovalCountChanged({
      signatureId: 'other-signature',
      count: 3,
    });
    fixture.detectChanges();

    expect(byTestId(fixture, 'org-easycla-detail-tab-badge-approval')?.textContent?.trim()).toBe('3');
  });

  /**
   * A copied link outlives the list it was copied from, so a signature it names can be gone — the
   * row superseded, or the link shared by someone whose list differs. The group id is the
   * authoritative half of the address, so the group's current agreement is the answer; an empty
   * page would be strictly less useful and would read as though the organization holds nothing.
   */
  it('falls back to the group when the named signature is no longer in the list', async () => {
    getClaGroups.mockReturnValue(of({ orgUid: SELECTED_ACCOUNT.uid, claGroups: [claGroup({ id: 'other-signature' })] }));

    const fixture = await render();

    expect(byTestId(fixture, 'org-easycla-detail-not-found-state')).toBeNull();
    expect(byTestId(fixture, 'org-easycla-detail-cannot-preview-state')).toBeNull();
    expect(byTestId(fixture, 'org-easycla-detail-overview')).toBeTruthy();
  });

  /**
   * An address naming a CLA Group the organization holds nothing for. This is what the list
   * loading without the row now means, and it is deliberately *not* "not found": the group may
   * well exist and be signable. What is absent is anything this page can say about it, since the
   * list read returns signed agreements only and there is no fetch-a-group-by-id read.
   */
  it('cannot preview a CLA Group the organization holds nothing for', async () => {
    paramMap.next(convertToParamMap({ claGroupId: UNHELD_GROUP_ID }));
    queryParamMap.next(convertToParamMap({}));

    const fixture = await render();

    expect(byTestId(fixture, 'org-easycla-detail-group-not-found-state')).toBeTruthy();
    expect(byTestId(fixture, 'org-easycla-detail-not-found-state')).toBeNull();
    expect(byTestId(fixture, 'org-easycla-detail-overview')).toBeNull();
    // Stays on the address. Redirecting to the list would contradict the named signing overview
    // that will claim this address.
    expect(navigate).not.toHaveBeenCalled();
  });

  it('surfaces a list failure instead of a missing agreement', async () => {
    getClaGroups.mockReturnValue(throwError(() => new Error('upstream')));

    const fixture = await render();

    expect(byTestId(fixture, 'org-easycla-detail-error-state')).toBeTruthy();
    expect(byTestId(fixture, 'org-easycla-detail-not-found-state')).toBeNull();
  });

  it('surfaces a missing EasyCLA role instead of a list failure or a missing agreement', async () => {
    getClaGroups.mockReturnValue(throwError(() => roleMissingError()));

    const fixture = await render();
    const state = byTestId(fixture, 'org-easycla-detail-role-missing-state');

    expect(state).toBeTruthy();
    expect(byTestId(fixture, 'org-easycla-detail-role-missing-state')?.querySelector('h3')?.textContent?.trim()).toBe("We couldn't load your CLAs");
    expect(byTestId(fixture, 'org-easycla-detail-role-missing-description')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      "You don't have an EasyCLA role at this company. Please contact support if you need EasyCLA assistance."
    );
    expect(state?.textContent).not.toContain('Refresh');
    expect(byTestId(fixture, 'org-easycla-detail-error-state')).toBeNull();
    expect(byTestId(fixture, 'org-easycla-detail-not-found-state')).toBeNull();
  });

  it('opens the Intercom messenger from the contact support link', async () => {
    getClaGroups.mockReturnValue(throwError(() => roleMissingError()));

    const fixture = await render();
    TestBed.inject(TransferState).set(RUNTIME_CONFIG_KEY, { ...DEFAULT_RUNTIME_CONFIG, intercomAppId: 'test-app-id' });
    const openMessenger = vi.spyOn(TestBed.inject(IntercomService), 'openMessenger').mockImplementation(() => undefined);
    const link = byTestId(fixture, 'org-easycla-detail-role-missing-contact-support') as HTMLButtonElement | null;

    expect(link?.tagName).toBe('BUTTON');
    expect(link?.getAttribute('type')).toBe('button');
    expect(link?.textContent?.trim()).toBe('contact support');
    link?.click();

    expect(openMessenger).toHaveBeenCalledWith('test-app-id', expect.any(Function));
  });

  it('keeps the list failure for a 403 without the missing-role code', async () => {
    getClaGroups.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 403, error: { error: 'Forbidden', code: 'FORBIDDEN' } })));

    const fixture = await render();

    expect(byTestId(fixture, 'org-easycla-detail-error-state')).toBeTruthy();
    expect(byTestId(fixture, 'org-easycla-detail-role-missing-state')).toBeNull();
  });

  it('downloads in-page after resolving the url, and does not resolve it on first paint', async () => {
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const openSpy = vi.spyOn(window, 'open');
    const fixture = await render();

    expect(getPdfUrl).not.toHaveBeenCalled();
    expect(byTestId(fixture, 'org-easycla-detail-review-copy')).toBeNull();

    (byTestId(fixture, 'org-easycla-detail-download')?.querySelector('button') ?? byTestId(fixture, 'org-easycla-detail-download'))?.click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(getPdfUrl).toHaveBeenCalledWith(SELECTED_ACCOUNT.uid, 'signature-uuid-1');
    expect(clickSpy).toHaveBeenCalled();
    expect(openSpy).not.toHaveBeenCalled();
    clickSpy.mockRestore();
    openSpy.mockRestore();
  });

  it('reports a failed download without opening a new context', async () => {
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const openSpy = vi.spyOn(window, 'open');
    getPdfUrl.mockReturnValue(throwError(() => ({ status: 403 })));

    const fixture = await render();
    (byTestId(fixture, 'org-easycla-detail-download')?.querySelector('button') ?? byTestId(fixture, 'org-easycla-detail-download'))?.click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(clickSpy).not.toHaveBeenCalled();
    expect(openSpy).not.toHaveBeenCalled();
    expect(addMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'error',
        summary: 'Download failed',
      })
    );
    clickSpy.mockRestore();
    openSpy.mockRestore();
  });

  it('abandons a download when the viewer switches organization mid-request', async () => {
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const pdf = new Subject<{ url: string; expiresInSeconds: number }>();
    getPdfUrl.mockReturnValue(pdf);

    const fixture = await render();
    (byTestId(fixture, 'org-easycla-detail-download')?.querySelector('button') ?? byTestId(fixture, 'org-easycla-detail-download'))?.click();
    fixture.detectChanges();
    await fixture.whenStable();

    // Without this, a button that failed to render would satisfy the assertion below for the
    // wrong reason: nothing subscribed, so nothing could have downloaded either way.
    expect(getPdfUrl).toHaveBeenCalledTimes(1);

    selectedAccount.set(OTHER_ORG);
    fixture.detectChanges();
    await fixture.whenStable();

    pdf.next({ url: 'https://s3.example.org/ccla.pdf', expiresInSeconds: 0 });
    fixture.detectChanges();
    await fixture.whenStable();

    // The response belongs to the organization the viewer has left, so it must not download.
    expect(clickSpy).not.toHaveBeenCalled();
    clickSpy.mockRestore();
  });

  it('abandons a download when the viewer clears the organization mid-request', async () => {
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const pdf = new Subject<{ url: string; expiresInSeconds?: number }>();
    getPdfUrl.mockReturnValue(pdf);

    const fixture = await render();
    (byTestId(fixture, 'org-easycla-detail-download')?.querySelector('button') ?? byTestId(fixture, 'org-easycla-detail-download'))?.click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(getPdfUrl).toHaveBeenCalledTimes(1);

    selectedAccount.set(null);
    fixture.detectChanges();
    await fixture.whenStable();

    pdf.next({ url: 'https://s3.example.org/ccla.pdf' });
    fixture.detectChanges();
    await fixture.whenStable();

    // Clearing empties the page exactly as switching does, so the response is just as stale. A
    // cancellation stream that filters out the empty selection would let this one through.
    expect(clickSpy).not.toHaveBeenCalled();
    clickSpy.mockRestore();
  });

  it('abandons a download when the viewer opens another agreement mid-request', async () => {
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const pdf = new Subject<{ url: string; expiresInSeconds?: number }>();
    getPdfUrl.mockReturnValue(pdf);
    getClaGroups.mockReturnValue(
      of({ orgUid: SELECTED_ACCOUNT.uid, claGroups: [claGroup(), claGroup({ id: 'signature-uuid-2', claGroupName: 'Other CLA' })] })
    );

    const fixture = await render();
    (byTestId(fixture, 'org-easycla-detail-download')?.querySelector('button') ?? byTestId(fixture, 'org-easycla-detail-download'))?.click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(getPdfUrl).toHaveBeenCalledTimes(1);

    // Angular reuses this component when only the route parameters change, so the organization
    // never changes and an org-only cancellation stream would not fire. The two rows share a CLA
    // Group — two signing entities — so only the query moves, which is why the cancellation stream
    // has to watch it and not just the path.
    queryParamMap.next(convertToParamMap({ sig: 'signature-uuid-2' }));
    fixture.detectChanges();
    await fixture.whenStable();

    pdf.next({ url: 'https://s3.example.org/ccla.pdf' });
    fixture.detectChanges();
    await fixture.whenStable();

    // The response is the first agreement's document, and the page is now showing the second.
    expect(clickSpy).not.toHaveBeenCalled();
    clickSpy.mockRestore();
  });

  it('switches agreement from the list already loaded, without refetching it', async () => {
    getClaGroups.mockReturnValue(
      of({ orgUid: SELECTED_ACCOUNT.uid, claGroups: [claGroup(), claGroup({ id: 'signature-uuid-2', claGroupName: 'Other CLA' })] })
    );

    const fixture = await render();
    expect(getClaGroups).toHaveBeenCalledTimes(1);

    queryParamMap.next(convertToParamMap({ sig: 'signature-uuid-2' }));
    fixture.detectChanges();
    await fixture.whenStable();

    // The response is the organization's whole list, so it already holds the second agreement.
    // Refetching it would raise the skeleton over the page to arrive at rows it is already showing.
    expect(getClaGroups).toHaveBeenCalledTimes(1);
    expect(byTestId(fixture, 'org-easycla-detail-ccla-title')?.textContent).toContain('Other CLA');
  });

  it('holds the skeleton while the loaded list still belongs to the previous organization', async () => {
    getClaGroups.mockReturnValue(of({ orgUid: '0014100000OtherOrgAA', claGroups: [claGroup()] }));

    const fixture = await render();

    // The response names a different organization than the one selected. Rendering it would show
    // that organization's agreement, signer and covered projects under this organization's name.
    expect(byTestId(fixture, 'org-easycla-detail-ccla-title')).toBeNull();
  });

  describe('the Overview Recent activity block', () => {
    const recentPage = {
      signatureId: 'signature-uuid-1',
      list: [{ id: 'event-1', when: '2026-01-15T09:20:00Z', actor: 'Alice Example', summary: 'Alice Example enabled Auto ECLA' }],
      resultCount: 1,
      nextKey: 'opaque-cursor',
    };

    async function settle(fixture: ComponentFixture<OrgEasyclaDetailComponent>): Promise<void> {
      await fixture.whenStable();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    }

    it('shows the first page of the log on a signed Overview, requested at the preview size', async () => {
      getActivityLog.mockReturnValue(of(recentPage));
      const fixture = await render();
      await settle(fixture);

      expect(getActivityLog).toHaveBeenCalledWith(SELECTED_ACCOUNT.uid, 'signature-uuid-1', { pageSize: 3 });
      const block = byTestId(fixture, 'org-easycla-recent-activity');
      expect(byTestId(fixture, 'org-easycla-detail-overview')?.contains(block)).toBe(true);
      expect(byTestId(fixture, 'org-easycla-detail-overview-card')?.contains(block)).toBe(false);
      expect(block?.textContent).toContain('Alice Example enabled Auto ECLA');
    });

    it('renders no block, and no empty table, when the log has no events', async () => {
      const fixture = await render();
      await settle(fixture);

      expect(getActivityLog).toHaveBeenCalledTimes(1);
      expect(byTestId(fixture, 'org-easycla-recent-activity')).toBeNull();
      expect(byTestId(fixture, 'org-easycla-recent-activity-loading')).toBeNull();
      expect(byTestId(fixture, 'org-easycla-detail-overview')?.querySelector('table')).toBeNull();
    });

    it('never mounts, or fetches, on an agreement the organization has not signed', async () => {
      getClaGroups.mockReturnValue(of({ orgUid: SELECTED_ACCOUNT.uid, claGroups: [claGroup({ status: 'not-started', signed: false, signedOn: undefined })] }));
      const fixture = await render();
      await settle(fixture);

      expect(fixture.nativeElement.querySelector('lfx-org-easycla-recent-activity')).toBeNull();
      expect(getActivityLog).not.toHaveBeenCalled();
    });

    it('opens the Activity Log tab from View full activity log, focusing its trigger, and the tab fetches its own first page', async () => {
      getActivityLog.mockReturnValue(of(recentPage));
      const fixture = await render();
      await settle(fixture);

      (byTestId(fixture, 'org-easycla-recent-activity-view-all') as HTMLButtonElement).click();
      fixture.detectChanges();
      await settle(fixture);

      expect(byTestId(fixture, 'org-easycla-detail-tab-activity')?.getAttribute('aria-selected')).toBe('true');
      expect(document.activeElement?.id).toBe('org-easycla-detail-tab-trigger-activity');
      expect(byTestId(fixture, 'org-easycla-detail-activity')).toBeTruthy();
      expect(byTestId(fixture, 'org-easycla-detail-overview')).toBeNull();
      expect(getActivityLog).toHaveBeenCalledTimes(2);
      expect(getActivityLog).toHaveBeenLastCalledWith(SELECTED_ACCOUNT.uid, 'signature-uuid-1');
    });
  });

  describe('tab bar keyboard navigation', () => {
    function pressOnTabs(fixture: ComponentFixture<OrgEasyclaDetailComponent>, key: string): KeyboardEvent {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      byTestId(fixture, 'org-easycla-detail-tabs')?.dispatchEvent(event);
      fixture.detectChanges();
      return event;
    }

    it('exposes the strip as a tablist with the selected tab as the only tab stop', async () => {
      const fixture = await render();

      expect(byTestId(fixture, 'org-easycla-detail-tabs')?.getAttribute('role')).toBe('tablist');
      expect(byTestId(fixture, 'org-easycla-detail-tab-overview')?.getAttribute('aria-selected')).toBe('true');
      expect(byTestId(fixture, 'org-easycla-detail-tab-overview')?.getAttribute('tabindex')).toBe('0');
      expect(byTestId(fixture, 'org-easycla-detail-tab-managers')?.getAttribute('tabindex')).toBe('-1');
    });

    it('points only the selected tab at a panel, since only its panel exists', async () => {
      const fixture = await render();

      const panelId = byTestId(fixture, 'org-easycla-detail-tab-overview')?.getAttribute('aria-controls');
      expect(panelId).toBe('org-easycla-detail-tab-panel-overview');
      expect(fixture.nativeElement.querySelector(`#${panelId}`)).not.toBeNull();

      // The unselected tabs carry no `aria-controls` at all. One panel is in the DOM at a time, so
      // an unselected tab advertising one names an id that does not exist — worse than an absent
      // attribute, because a screen reader following it lands nowhere.
      expect(fixture.nativeElement.querySelectorAll('[role="tab"][aria-selected="false"][aria-controls]')).toHaveLength(0);
    });

    it('moves to the next tab on ArrowRight and claims the keystroke', async () => {
      const fixture = await render();

      const event = pressOnTabs(fixture, 'ArrowRight');

      expect(byTestId(fixture, 'org-easycla-detail-tab-managers')?.getAttribute('aria-selected')).toBe('true');
      expect(byTestId(fixture, 'org-easycla-detail-tab-managers')?.getAttribute('tabindex')).toBe('0');
      expect(event.defaultPrevented).toBe(true);
    });

    it('wraps backwards from the first tab to the last on ArrowLeft', async () => {
      const fixture = await render();

      pressOnTabs(fixture, 'ArrowLeft');

      expect(byTestId(fixture, 'org-easycla-detail-tab-activity')?.getAttribute('aria-selected')).toBe('true');
    });

    it('jumps to the last tab on End and back to the first on Home', async () => {
      const fixture = await render();

      pressOnTabs(fixture, 'End');
      expect(byTestId(fixture, 'org-easycla-detail-tab-activity')?.getAttribute('aria-selected')).toBe('true');

      pressOnTabs(fixture, 'Home');
      expect(byTestId(fixture, 'org-easycla-detail-tab-overview')?.getAttribute('aria-selected')).toBe('true');
      expect(byTestId(fixture, 'org-easycla-detail-overview')).toBeTruthy();
    });

    it('leaves the selection alone for a key the strip does not handle', async () => {
      const fixture = await render();

      const event = pressOnTabs(fixture, 'ArrowDown');

      expect(byTestId(fixture, 'org-easycla-detail-tab-overview')?.getAttribute('aria-selected')).toBe('true');
      expect(event.defaultPrevented).toBe(false);
    });
  });

  // The fixture row carries a foundation AND two projects, so it renders both kinds of chip. Only
  // the projects one may be a control: an activatable foundation name promises a list of what the
  // foundation holds, and would open the list of what this one agreement covers instead.
  it('offers the foundation as a plain chip and the project count as the only control', async () => {
    const fixture = await render();
    const controls = fixture.nativeElement.querySelectorAll('[data-testid="org-easycla-detail-coverage"]');
    const statics = fixture.nativeElement.querySelectorAll('[data-testid="org-easycla-detail-coverage-static"]');

    expect(Array.from(controls).map((el) => (el as HTMLElement).textContent?.trim())).toEqual(['Covers 2 projects']);
    expect(Array.from(statics).map((el) => (el as HTMLElement).textContent?.trim())).toEqual(['Nimbus Foundation']);
    expect((statics[0] as HTMLElement).tagName).toBe('SPAN');
    expect((statics[0] as HTMLElement).querySelector('a, button')).toBeNull();
  });

  it('opens the coverage dialog from a header chip', async () => {
    const fixture = await render();

    byTestId(fixture, 'org-easycla-detail-coverage')?.click();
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

  /**
   * The signatory comes back from DocuSign to this agreement's own address (#2352).
   *
   * It can be named in `return_url` even though the signature cannot, because the page is addressed
   * by CLA Group and the group is chosen before the signing request is opened (#2364). What the
   * address cannot promise is that the row is listed yet — EasyCLA writes the signature when
   * DocuSign calls it back, and that callback races the return trip. So the address carries a flag,
   * and the flag buys a wait: while it is live and nothing resolves, the page keeps asking rather
   * than settling on "this organization has signed nothing here".
   *
   * These cases are the ones the list page used to own, re-expressed against the group address.
   */
  describe('when EasyCLA returns the signatory after a corporate signing', () => {
    const NAMED = { uid: '0014100000AcmeAAAA', accountId: '0014100000AcmeAAAA', accountName: 'Acme Motors, Inc.' };
    const ELSEWHERE = { uid: '0014100000BetaAAAA', accountId: '0014100000BetaAAAA', accountName: 'Beta Coastal, Inc.' };

    /** The shape the catalogue and the account context agree on, as far as these cases need it. */
    interface Held {
      uid: string;
      accountId?: string | null;
      accountName: string;
    }

    /**
     * Both parameters off, in place of the entry they were on.
     *
     * Asserted as a whole rather than by `objectContaining`, because `replaceUrl` is the half that
     * matters most: an entry left behind is one Back re-enters, spending the wait again.
     */
    const STRIPPED_ADDRESS = {
      relativeTo: expect.anything(),
      queryParams: { company: null, org: null, signed: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    };

    function catalogueItem(account: Held): OrgItem {
      return { uid: account.uid, accountId: account.accountId ?? account.uid, name: account.accountName, logoUrl: null };
    }

    async function renderReturn(
      options: {
        org?: string | null;
        flag?: string | null;
        claGroups?: OrgClaGroup[];
        listOrgUid?: string;
        held?: Held[];
        heldAfterReload?: Held[];
        previewState?: Record<string, unknown>;
        catalogueLoadsLater?: boolean;
        /**
         * A list per organization, for the cases where who is asking is the point.
         *
         * `'never'` is an organization whose request neither answers nor fails, which is how a case
         * holds the wait open long enough for something else to happen first.
         */
        claGroupsByOrg?: Record<string, OrgClaGroup[] | 'never'>;
        /**
         * Holds adoption open without holding the rest of the page open with it.
         *
         * `catalogueLoadsLater` stalls the catalogue, which also stalls the org context the whole
         * page waits on — so nothing downstream of adoption can be observed. This instead lets the
         * catalogue load *without* the named organization, so adoption reaches its second pass and
         * waits there while the page carries on. The case lands it by calling `landAdoption`.
         */
        adoptionLandsLater?: Held[];
        /** Render under `/company/{orgSegment}/easycla/…` instead of the legacy mount. */
        orgSegment?: string;
      } = {}
    ) {
      orgSegment = options.orgSegment ?? null;
      const {
        org = NAMED.uid,
        flag = '1',
        claGroups = [claGroup()],
        listOrgUid = NAMED.uid,
        held = [NAMED],
        heldAfterReload,
        previewState,
        catalogueLoadsLater = false,
        claGroupsByOrg,
        adoptionLandsLater,
      } = options;

      selectedAccount.set(SELECTED_ACCOUNT);
      // Adoption cannot resolve until the catalogue has loaded, which is how a case pushes it past
      // the first settled list instead of taking the two in whichever order the harness happens to
      // produce. Flipped back by the case itself.
      navLoaded.set(!catalogueLoadsLater);
      if (claGroupsByOrg) {
        getClaGroups.mockImplementation((uid: string) => {
          const listed = claGroupsByOrg[uid];
          if (listed === 'never') return new Subject();
          return of({ orgUid: uid, claGroups: listed ?? [] });
        });
      } else {
        getClaGroups.mockReturnValue(of({ orgUid: listOrgUid, claGroups }));
      }

      const query: Record<string, string> = {};
      if (org) query[ORG_EASYCLA_RETURN_ORG_PARAM] = org;
      if (flag) query[ORG_EASYCLA_RETURN_SIGNED_PARAM] = flag;
      paramMap.next(convertToParamMap({ claGroupId: GROUP_ID }));
      // No `sig` on a return address: the signature does not exist when `return_url` is fixed. The
      // group id plus the organization is the whole of what the trip carries.
      queryParamMap.next(convertToParamMap(query));

      const items = signal(held.map(catalogueItem));
      const navGeneration = signal(1);
      // A first page landing is what replaces the list, so the landed generation follows `items`.
      const firstPageLandedGeneration = computed(() => {
        items();
        return untracked(navGeneration);
      });
      // Left unanswered when the case wants to observe the page mid-adoption; `landAdoption` is
      // what answers it.
      const resetAndReload = vi.fn(() => {
        navGeneration.update((g) => g + 1);
        if (adoptionLandsLater) return;
        items.set((heldAfterReload ?? held).map(catalogueItem));
      });
      const landAdoption = () => items.set((adoptionLandsLater ?? held).map(catalogueItem));

      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [OrgEasyclaDetailComponent],
        providers: [
          provideRouter([]),
          provideNoopAnimations(),
          {
            provide: ActivatedRoute,
            useValue: { paramMap, queryParamMap, snapshot: { paramMap: paramMap.value, queryParamMap: queryParamMap.value, pathFromRoot: mountPath() } },
          },
          {
            provide: AccountContextService,
            // Adoption really moves the selection, as it does in the browser. A stub that records
            // the call and changes nothing leaves the page fetching for the organization being
            // left, and every ordering that depends on the selection catching up goes untested.
            useValue: {
              selectedAccount,
              selectedUrlSegment,
              hasOrgSelectorAccess,
              setAccount: (account: { uid?: string; accountName: string }) => selectedAccount.set(account),
              adoptFromAddress: (account: { uid?: string; accountName: string }) => selectedAccount.set(account),
              refreshCanonicalRecord: vi.fn().mockResolvedValue(undefined),
            },
          },
          {
            provide: OrgRoleGrantsService,
            useValue: { loaded: grantsLoaded, correlationId, noteEmployeeViewAddressed: vi.fn(), noteFullAccessAddressed: vi.fn() },
          },
          { provide: OrgEditAccessService, useValue: { canEditSelected } },
          { provide: PersonaService, useValue: { personaLoaded } },
          {
            provide: OrgNavigationService,
            useValue: { items, loaded: navLoaded, claOnlyPending: signal(false), generation: navGeneration, firstPageLandedGeneration, resetAndReload },
          },
          { provide: OrgLensEmptyStateService, useValue: emptyStateService },
          {
            provide: OrgLensClaService,
            useValue: {
              getClaGroups,
              getPdfUrl,
              getApprovalList,
              updateApprovalList,
              checkPermission,
              getContributorAcknowledgments,
              getActivityLog,
              getClaGroupCatalogue: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 404 }))),
            },
          },
          { provide: MessageService, useValue: { add: addMessage } },
          ConfirmationService,
        ],
      }).compileComponents();

      TestBed.overrideComponent(OrgEasyclaDetailComponent, {
        set: {
          providers: [
            {
              provide: DialogService,
              useValue: { open: openDialog, dialogComponentRefMap: { get: () => ({ setInput: setDialogPt, changeDetectorRef: { detectChanges: vi.fn() } }) } },
            },
          ],
        },
      });

      const router = TestBed.inject(Router);
      navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
      vi.spyOn(router, 'getCurrentNavigation').mockReturnValue(
        previewState === undefined ? null : ({ extras: { state: previewState } } as unknown as Navigation)
      );
      vi.spyOn(TestBed.inject(Location), 'getState').mockReturnValue({});

      const fixture = TestBed.createComponent(OrgEasyclaDetailComponent);
      await flush(fixture);
      await flush(fixture);

      return { fixture, resetAndReload, landAdoption };
    }

    async function flush(fixture: ComponentFixture<OrgEasyclaDetailComponent>): Promise<void> {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    }

    it('selects the organization the signature was made for, not whichever one the cookie lost', async () => {
      await renderReturn();

      expect(selectedAccount()?.uid).toBe(NAMED.uid);
    });

    // Spec 050 phase 2: under `/company/{segment}/easycla/…` the path names the organization and the
    // path guard is its authority (it adopted the selection before activation). A `?org=` there —
    // carried over by a switch off a legacy return, or crafted — must not override it: the selection
    // stays what the guard adopted, the wait runs against *that* organization's list and settles on
    // it, and both parameters come off the address.
    it('ignores ?org= on the organization-addressed mount and settles the wait on the addressed organization', async () => {
      const { fixture } = await renderReturn({ orgSegment: 'acme', listOrgUid: SELECTED_ACCOUNT.uid });

      expect(selectedAccount()?.uid).toBe(SELECTED_ACCOUNT.uid);
      expect(getClaGroups).not.toHaveBeenCalledWith(NAMED.uid);
      expect(byTestId(fixture, 'org-easycla-detail-title')?.textContent).toContain('Nimbus Foundation CLA');
      expect(byTestId(fixture, 'org-easycla-detail-confirming-signature')).toBeNull();
      expect(navigate).toHaveBeenCalledWith([], STRIPPED_ADDRESS);
    });

    // The address the BFF mints once the `ORG_EASYCLA_RETURN_IN_PATH` gate is on: the organization
    // in the path, the flag alone in the query. The wait is keyed to the addressed organization
    // and the flag is stripped once the row is in hand.
    it('follows a gated return — organization in the path, no ?org= — to the signed agreement', async () => {
      const { fixture } = await renderReturn({ orgSegment: 'acme', org: null, listOrgUid: SELECTED_ACCOUNT.uid });

      expect(selectedAccount()?.uid).toBe(SELECTED_ACCOUNT.uid);
      expect(byTestId(fixture, 'org-easycla-detail-title')?.textContent).toContain('Nimbus Foundation CLA');
      expect(navigate).toHaveBeenCalledWith([], STRIPPED_ADDRESS);
    });

    // A gated return whose row has not landed yet still waits — on the addressed organization's
    // list, not on whichever one answers — and a switch mid-wait ends the trip instead of taking
    // the new organization's list as the answer.
    it('ends a gated return’s wait when the viewer switches organization instead of resuming it under the new one', async () => {
      vi.useFakeTimers();
      try {
        const { fixture } = await renderReturn({
          orgSegment: 'acme',
          org: null,
          claGroupsByOrg: { [SELECTED_ACCOUNT.uid]: [], [ELSEWHERE.uid]: [claGroup()] },
        });
        expect(byTestId(fixture, 'org-easycla-detail-confirming-signature')?.textContent?.trim()).toBe(CCLA_SIGN_COPY.returnWait);

        selectedAccount.set(ELSEWHERE);
        await flush(fixture);
        await vi.advanceTimersByTimeAsync(2000);
        await flush(fixture);

        expect(byTestId(fixture, 'org-easycla-detail-confirming-signature')).toBeNull();
        expect(navigate).toHaveBeenCalledWith([], STRIPPED_ADDRESS);
      } finally {
        vi.useRealTimers();
      }
    });

    // A stale `?org=` on the addressed mount with no wait open is not adopted — but it is not left
    // on the address either, where a reload or a copied link would keep presenting it.
    it('strips a stale ?org= from the organization-addressed address even with no wait open', async () => {
      await renderReturn({ orgSegment: 'acme', flag: null, listOrgUid: SELECTED_ACCOUNT.uid });

      expect(selectedAccount()?.uid).toBe(SELECTED_ACCOUNT.uid);
      expect(navigate).toHaveBeenCalledWith([], STRIPPED_ADDRESS);
    });

    /**
     * A viewer who reaches an organization through a role grant rather than through a membership
     * can have it missing from the catalogue page in hand. Pinning the reload to the name and
     * looking again is what turns that into a selection instead of a miss.
     */
    it('asks the catalogue for an organization it does not yet list, then selects it', async () => {
      const { resetAndReload } = await renderReturn({ held: [ELSEWHERE], heldAfterReload: [ELSEWHERE, NAMED] });

      expect(resetAndReload).toHaveBeenCalledWith(NAMED.uid);
      expect(selectedAccount()?.uid).toBe(NAMED.uid);
    });

    /**
     * After the signed-row wait moved behind adoption, a pin reload that never answers left adopt()
     * pending, so settleReturn never ran and the return parameters stayed on the address. The reload
     * is bounded: a miss settles the same way a catalogue refusal does.
     */
    it('settles when the catalogue pin reload never answers', async () => {
      vi.useFakeTimers();
      try {
        const { fixture, resetAndReload } = await renderReturn({ held: [ELSEWHERE], adoptionLandsLater: [NAMED] });

        expect(resetAndReload).toHaveBeenCalledWith(NAMED.uid);
        expect(selectedAccount()?.uid).toBe(SELECTED_ACCOUNT.uid);

        await vi.advanceTimersByTimeAsync(10_000);
        await flush(fixture);

        expect(selectedAccount()?.uid).toBe(SELECTED_ACCOUNT.uid);
        expect(navigate).toHaveBeenCalledWith([], STRIPPED_ADDRESS);
      } finally {
        vi.useRealTimers();
      }
    });

    /**
     * `uid` and `accountId` are the same Salesforce id in principle, but `accountId` is nullable on
     * pre-spec-002 catalogue rows, so adoption matches on either — and the return address may
     * therefore name either. Everything downstream instead compares the address against the list's
     * own `orgUid`, which agrees only because adoption pins the named value onto the selection it
     * makes.
     *
     * Exercised with the two spellings apart, because while they are equal that comparison holds
     * whether the pinning is there or not: a selection keyed on the row's `uid` would leave the
     * named organization's own list looking like another company's for the rest of the trip.
     */
    it('resolves a return that names the organization by its account id rather than its uid', async () => {
      const BY_ACCOUNT_ID = { uid: '0014100000Te7RmAAB', accountId: '0014100000Te8SnAAC', accountName: 'Nimbus Holdings' };

      const { fixture } = await renderReturn({
        org: BY_ACCOUNT_ID.accountId,
        held: [BY_ACCOUNT_ID],
        claGroupsByOrg: { [BY_ACCOUNT_ID.accountId]: [claGroup()] },
      });

      // The agreement first, because it is the consequence: a selection keyed on the wrong spelling
      // reads as a bare uid mismatch, while what the signatory actually gets is the cannot-preview
      // state over an agreement they hold.
      expect(byTestId(fixture, 'org-easycla-detail-title')?.textContent).toContain('Nimbus Foundation CLA');
      expect(byTestId(fixture, 'org-easycla-detail-cannot-preview-state')).toBeNull();
      expect(selectedAccount()?.uid).toBe(BY_ACCOUNT_ID.accountId);
      expect(navigate).toHaveBeenCalledWith([], STRIPPED_ADDRESS);
    });

    /**
     * Naming is not granting. A hand-crafted address selects nothing, and the wait it opened ends
     * rather than hanging: no list is ever fetched for an organization the viewer does not hold, so
     * a wait on one would never see an answer.
     */
    it('neither selects nor renders an organization the viewer does not hold', async () => {
      const { fixture } = await renderReturn({ org: 'not-an-organization-they-hold', listOrgUid: SELECTED_ACCOUNT.uid, claGroups: [] });

      expect(selectedAccount()?.uid).toBe(SELECTED_ACCOUNT.uid);
      expect(byTestId(fixture, 'org-easycla-detail-title')).toBeNull();
      expect(navigate).toHaveBeenCalledWith([], STRIPPED_ADDRESS);
    });

    /**
     * A miss on the named organization closes the trip. The list that then arrives belongs to
     * whichever organization is still selected — so treating it as the wait's answer would spend a
     * budget on a company nobody asked about.
     *
     * Counted in fetches rather than in what is on screen, because such a wait is invisible: the
     * flag is already down, so the skeleton the confirming line lives in never renders.
     */
    it('does not reopen the wait on a list that settles after the trip is already over', async () => {
      vi.useFakeTimers();
      try {
        const { fixture } = await renderReturn({ org: 'not-an-organization-they-hold', listOrgUid: SELECTED_ACCOUNT.uid, claGroups: [] });
        const fetchesBeforeTheBudget = getClaGroups.mock.calls.length;

        await vi.advanceTimersByTimeAsync(30_000);
        await flush(fixture);

        expect(getClaGroups.mock.calls.length).toBe(fetchesBeforeTheBudget);
      } finally {
        vi.useRealTimers();
      }
    });

    /**
     * The ordinary case once EasyCLA has caught up: the row is already listed, so there is nothing
     * to wait for and the page renders it straight away.
     *
     * The address is still cleaned up. Left in place the flag would reopen the wait on every reload
     * of a copied link, and `?org=` would pin an organization that contradicts the viewer the
     * moment they switch.
     */
    it('renders the agreement when the first list already carries it, and clears the return address', async () => {
      const { fixture } = await renderReturn();

      expect(byTestId(fixture, 'org-easycla-detail-title')?.textContent).toContain('Nimbus Foundation CLA');
      expect(navigate).toHaveBeenCalledWith([], STRIPPED_ADDRESS);
    });

    /**
     * A signatory who has just finished a DocuSign ceremony and is shown nothing but grey bars
     * reaches for reload — which restarts the wait rather than shortening it. The line is what
     * makes the wait legible.
     */
    it('holds the skeleton and says what it is waiting for when the row is not listed yet', async () => {
      const { fixture } = await renderReturn({ claGroups: [] });

      expect(byTestId(fixture, 'org-easycla-detail-list-loading')).not.toBeNull();
      expect(byTestId(fixture, 'org-easycla-detail-confirming-signature')?.textContent?.trim()).toBe(CCLA_SIGN_COPY.returnWait);
      expect(byTestId(fixture, 'org-easycla-detail-cannot-preview-state')).toBeNull();
    });

    /**
     * Before the first settled list the wait is indistinguishable from an ordinary fetch, and
     * "confirming your signature" over a list that is merely still in flight explains the wrong
     * thing.
     */
    it('says nothing about confirming until the first list has settled', async () => {
      // Never fed, so the page's own fetch is still outstanding when the assertion runs. Queued as
      // a one-shot because the harness installs the default response after this line.
      getClaGroups.mockReturnValueOnce(new Subject());
      const { fixture } = await renderReturn({ claGroups: [] });

      expect(byTestId(fixture, 'org-easycla-detail-list-loading')).not.toBeNull();
      expect(byTestId(fixture, 'org-easycla-detail-confirming-signature')).toBeNull();
    });

    // The first answer without the row is "too early", not "no" — so the callback landing between
    // the first list and a retry is the case the whole flag exists for.
    it('renders the agreement when it arrives on a retry', async () => {
      vi.useFakeTimers();
      try {
        const { fixture } = await renderReturn({ claGroups: [] });
        expect(byTestId(fixture, 'org-easycla-detail-title')).toBeNull();

        getClaGroups.mockReturnValue(of({ orgUid: NAMED.uid, claGroups: [claGroup()] }));
        await vi.advanceTimersByTimeAsync(2000);
        await flush(fixture);

        expect(byTestId(fixture, 'org-easycla-detail-title')?.textContent).toContain('Nimbus Foundation CLA');
        expect(navigate).toHaveBeenCalledWith([], STRIPPED_ADDRESS);
      } finally {
        vi.useRealTimers();
      }
    });

    /**
     * A failed request answers nothing about the row, but it does answer whether to keep waiting.
     * The page fetches once per organization, so nothing is coming to replace the failure — and a
     * wait on the list it did not return would never end.
     */
    it('asks again rather than waiting for ever when the list request fails', async () => {
      vi.useFakeTimers();
      try {
        getClaGroups.mockReturnValueOnce(throwError(() => new Error('upstream')));
        const { fixture } = await renderReturn();

        await vi.advanceTimersByTimeAsync(2000);
        await flush(fixture);

        expect(byTestId(fixture, 'org-easycla-detail-title')?.textContent).toContain('Nimbus Foundation CLA');
      } finally {
        vi.useRealTimers();
      }
    });

    /**
     * The same failure, read on screen. Because a retry can still produce the row — and one that
     * does clears the error — the failure the signatory would be shown was never terminal, and
     * showing it anyway contradicts the retries running behind it.
     */
    it('holds the confirming skeleton over a failed list request rather than calling it an error', async () => {
      getClaGroups.mockReturnValueOnce(throwError(() => new Error('upstream')));
      const { fixture } = await renderReturn({ claGroups: [] });

      expect(byTestId(fixture, 'org-easycla-detail-error-state')).toBeNull();
      expect(byTestId(fixture, 'org-easycla-detail-list-loading')).not.toBeNull();
      expect(byTestId(fixture, 'org-easycla-detail-confirming-signature')?.textContent?.trim()).toBe(CCLA_SIGN_COPY.returnWait);
    });

    /**
     * Outranked, not suppressed. Once the wait is spent there is nothing left to contradict, and a
     * failure that outlived the whole budget is the honest answer — the signatory should be told
     * the page could not load rather than shown an empty state that reads as "nothing here".
     */
    it('shows the failure once the wait that outranked it has been spent', async () => {
      vi.useFakeTimers();
      try {
        getClaGroups.mockReturnValueOnce(throwError(() => new Error('upstream')));
        const { fixture } = await renderReturn({ claGroups: [] });
        // Every retry fails too, so nothing ever arrives to clear the error the first fetch set.
        getClaGroups.mockReturnValue(throwError(() => new Error('upstream')));
        expect(byTestId(fixture, 'org-easycla-detail-error-state')).toBeNull();

        await vi.advanceTimersByTimeAsync(30_000);
        await flush(fixture);

        expect(byTestId(fixture, 'org-easycla-detail-error-state')).not.toBeNull();
        expect(byTestId(fixture, 'org-easycla-detail-signature-pending-state')).toBeNull();
        expect(byTestId(fixture, 'org-easycla-detail-confirming-signature')).toBeNull();
      } finally {
        vi.useRealTimers();
      }
    });

    /**
     * A retry that succeeds without the row is still an answer about the list, and it is the one
     * the page will show once the budget is spent. Without keeping it, an initial failure followed
     * by a recovery leaves the error state up over a list now in hand — and the signatory is told
     * the page broke rather than that their agreement is not listed yet.
     */
    it('keeps a list a retry recovered when the row is still missing at the end', async () => {
      vi.useFakeTimers();
      try {
        getClaGroups.mockReturnValueOnce(throwError(() => new Error('upstream')));
        getClaGroups.mockReturnValue(of({ orgUid: NAMED.uid, claGroups: [] }));
        const { fixture } = await renderReturn({ claGroups: [] });

        await vi.advanceTimersByTimeAsync(30_000);
        await flush(fixture);

        expect(byTestId(fixture, 'org-easycla-detail-error-state')).toBeNull();
        expect(byTestId(fixture, 'org-easycla-detail-signature-pending-state')).not.toBeNull();
        expect(byTestId(fixture, 'org-easycla-detail-cannot-preview-state')).toBeNull();
      } finally {
        vi.useRealTimers();
      }
    });

    it('clears a missing-role refusal once a retry recovers the list', async () => {
      vi.useFakeTimers();
      try {
        getClaGroups.mockReturnValueOnce(throwError(() => roleMissingError()));
        getClaGroups.mockReturnValue(of({ orgUid: NAMED.uid, claGroups: [] }));
        const { fixture } = await renderReturn({ claGroups: [] });

        await vi.advanceTimersByTimeAsync(30_000);
        await flush(fixture);

        expect(byTestId(fixture, 'org-easycla-detail-role-missing-state')).toBeNull();
        expect(byTestId(fixture, 'org-easycla-detail-signature-pending-state')).not.toBeNull();
      } finally {
        vi.useRealTimers();
      }
    });

    /**
     * Bounded, because past about half a minute the likelier explanations are ones no amount of
     * waiting fixes. What the exhausted wait must not do is leave the address, or say the
     * organization has not signed: this is the address the agreement will have once EasyCLA
     * catches up, so a reload is all it takes — where the list would be a dead end wearing a
     * different URL. The still-confirming state is this visit only. A later load of the stripped
     * address, if the row is still absent, is the ordinary hasn't-signed state.
     */
    it('settles on this address, not the list, when the wait is spent', async () => {
      vi.useFakeTimers();
      try {
        const { fixture } = await renderReturn({ claGroups: [] });

        await vi.advanceTimersByTimeAsync(30_000);
        await flush(fixture);

        const pending = byTestId(fixture, 'org-easycla-detail-signature-pending-state');
        expect(pending).not.toBeNull();
        expect(pending?.textContent).toContain(CCLA_SIGN_COPY.returnPendingTitle);
        expect(pending?.textContent).toContain(CCLA_SIGN_COPY.returnPendingSubtitle);
        expect(pending?.textContent).toContain(CCLA_SIGN_COPY.returnPendingRefresh);
        expect(byTestId(fixture, 'org-easycla-detail-cannot-preview-state')).toBeNull();
        expect(byTestId(fixture, 'org-easycla-detail-confirming-signature')).toBeNull();
        expect(navigate).toHaveBeenCalledWith([], STRIPPED_ADDRESS);
        expect(navigate).not.toHaveBeenCalledWith(['/company', SELECTED_ACCOUNT.uid, 'easycla'], expect.anything());

        const reload = vi.fn();
        vi.stubGlobal('location', { reload });
        pending?.querySelector('button')?.click();
        expect(reload).toHaveBeenCalledOnce();
        expect(navigate).not.toHaveBeenCalledWith(['/company', SELECTED_ACCOUNT.uid, 'easycla'], expect.anything());
      } finally {
        vi.unstubAllGlobals();
        vi.useRealTimers();
      }
    });

    /**
     * The component is reused when the address moves to another CLA Group or the viewer picks
     * another organization, so the still-confirming state has to go with the visit it described.
     * Kept, the next unsigned group would claim a signature nobody made for it.
     */
    it.each([
      ['another CLA Group', () => paramMap.next(convertToParamMap({ claGroupId: ELSEWHERE_GROUP_ID }))],
      [
        'another company',
        () => {
          getClaGroups.mockReturnValue(of({ orgUid: ELSEWHERE.uid, claGroups: [] }));
          selectedAccount.set(ELSEWHERE);
        },
      ],
    ])('drops the still-confirming state when the page moves to %s', async (_label, move) => {
      vi.useFakeTimers();
      try {
        const { fixture } = await renderReturn({ claGroups: [] });

        await vi.advanceTimersByTimeAsync(30_000);
        await flush(fixture);
        expect(byTestId(fixture, 'org-easycla-detail-signature-pending-state')).not.toBeNull();

        move();
        await flush(fixture);

        expect(byTestId(fixture, 'org-easycla-detail-signature-pending-state')).toBeNull();
        expect(byTestId(fixture, 'org-easycla-detail-group-not-found-state')).not.toBeNull();
      } finally {
        vi.useRealTimers();
      }
    });

    /**
     * The wait is for the agreement the return names, so a mid-wait move to another CLA Group has
     * to tear it down — otherwise its completion handler sets the still-confirming state on a
     * visit nobody just signed for, and until it does, the new page stays stuck behind the
     * confirming skeleton that owns the live region.
     */
    it('ends the wait when the page moves to another CLA Group mid-wait', async () => {
      vi.useFakeTimers();
      try {
        const { fixture } = await renderReturn({ claGroups: [] });
        getClaGroups.mockClear();
        getClaGroups.mockReturnValue(new Subject());

        await vi.advanceTimersByTimeAsync(2000);
        await flush(fixture);
        expect(byTestId(fixture, 'org-easycla-detail-confirming-signature')).not.toBeNull();

        // Route change cancels the stalled retry; the new agreement is unlisted here, so the
        // page falls through to its ordinary unlisted-group handling rather than any pending
        // state owned by the return trip.
        paramMap.next(convertToParamMap({ claGroupId: ELSEWHERE_GROUP_ID }));
        await flush(fixture);

        // Nothing survives on the new agreement — the old wait is torn down, the trip is settled.
        expect(byTestId(fixture, 'org-easycla-detail-signature-pending-state')).toBeNull();
        expect(byTestId(fixture, 'org-easycla-detail-confirming-signature')).toBeNull();
        expect(navigate).toHaveBeenCalledWith([], STRIPPED_ADDRESS);

        // Even if the stalled list wakes up later, the completion handler must not stamp the new
        // page with a confirmation state for an agreement nobody just signed.
        await vi.advanceTimersByTimeAsync(30_000);
        await flush(fixture);
        expect(byTestId(fixture, 'org-easycla-detail-signature-pending-state')).toBeNull();
      } finally {
        vi.useRealTimers();
      }
    });

    /**
     * The still-confirming state replaces an already-announced polite status, so screen-reader
     * users have to hear the swap: without a live region on the new state, waiting ends silently
     * and the Refresh action goes unannounced.
     */
    it('announces the still-confirming empty state politely for screen readers', async () => {
      vi.useFakeTimers();
      try {
        const { fixture } = await renderReturn({ claGroups: [] });

        await vi.advanceTimersByTimeAsync(30_000);
        await flush(fixture);

        const pending = byTestId(fixture, 'org-easycla-detail-signature-pending-state');
        const liveRegion = pending?.closest('[role="status"]');
        expect(liveRegion).not.toBeNull();
        expect(liveRegion?.getAttribute('aria-live')).toBe('polite');
      } finally {
        vi.useRealTimers();
      }
    });

    /**
     * This page survives an organization switch, so a wait left running would answer for a company
     * the viewer has deliberately left — and render that company's agreement under the name of the
     * one now selected.
     */
    it('gives up when the viewer selects another organization while it is still waiting', async () => {
      vi.useFakeTimers();
      try {
        const { fixture } = await renderReturn({ claGroups: [] });

        selectedAccount.set(ELSEWHERE);
        await flush(fixture);

        // The callback lands, but for the organization no longer being looked at.
        getClaGroups.mockReturnValue(of({ orgUid: NAMED.uid, claGroups: [claGroup()] }));
        await vi.advanceTimersByTimeAsync(30_000);
        await flush(fixture);

        expect(byTestId(fixture, 'org-easycla-detail-title')).toBeNull();
        expect(byTestId(fixture, 'org-easycla-detail-signature-pending-state')).toBeNull();
        expect(navigate).toHaveBeenCalledWith([], STRIPPED_ADDRESS);
      } finally {
        vi.useRealTimers();
      }
    });

    /**
     * The budget is count-bounded, but each attempt talks to the BFF and the BFF's own gateway
     * timeout is 30 seconds. `concatMap` runs the attempts in series, so a stalled BFF would leave
     * twelve attempts waiting the full 30 seconds each — about six minutes. The per-attempt
     * `timeout()` bounds the wait in wall-clock time as well as in count.
     *
     * A request that neither errors nor completes is what the fixture models: a Subject that is
     * never fed. Without the timeout `concatMap` waits for it for ever, and even a 30-second
     * advance cannot spend the budget.
     *
     * The interval keeps ticking while an attempt hangs, so twelve near-timeout attempts queue up
     * and would run to about 38 seconds. The overall deadline ends the wait at 30.
     */
    it('bounds the wait in wall-clock time when each attempt hangs, not only in count', async () => {
      vi.useFakeTimers();
      try {
        const { fixture } = await renderReturn({ claGroups: [] });
        getClaGroups.mockReturnValue(new Subject());

        await vi.advanceTimersByTimeAsync(29_000);
        await flush(fixture);
        expect(byTestId(fixture, 'org-easycla-detail-confirming-signature')).not.toBeNull();

        await vi.advanceTimersByTimeAsync(1_000);
        await flush(fixture);

        expect(byTestId(fixture, 'org-easycla-detail-confirming-signature')).toBeNull();
        expect(byTestId(fixture, 'org-easycla-detail-signature-pending-state')).not.toBeNull();
        expect(byTestId(fixture, 'org-easycla-detail-cannot-preview-state')).toBeNull();
        expect(navigate).toHaveBeenCalledWith([], STRIPPED_ADDRESS);
      } finally {
        vi.useRealTimers();
      }
    });

    /**
     * The wait is about the named organization's list, and that list is not fetched until adoption
     * selects it — so the wait has to start from adoption, not alongside it.
     *
     * Started alongside, the restored organization's list settles first, the retries capture that
     * organization, and adoption arriving a moment later reads as the viewer switching company:
     * the retries are torn down and the trip is spent without the organization that was actually
     * signed for ever having been asked. Both halves of that are asserted — the address must still
     * carry its parameters when adoption lands, and the retries that follow must name the adopted
     * organization.
     */
    it('waits against the organization it adopted, not the one the cookie restored', async () => {
      vi.useFakeTimers();
      try {
        const { fixture } = await renderReturn({ catalogueLoadsLater: true, listOrgUid: SELECTED_ACCOUNT.uid, claGroups: [] });

        // Answers from here on belong to the organization about to be adopted.
        getClaGroups.mockReturnValue(of({ orgUid: NAMED.uid, claGroups: [] }));
        navLoaded.set(true);
        await flush(fixture);

        expect(selectedAccount()?.uid).toBe(NAMED.uid);
        expect(navigate).not.toHaveBeenCalledWith([], STRIPPED_ADDRESS);

        // Cleared so only the retries are counted, not the page's own fetch for the new selection.
        getClaGroups.mockClear();
        await vi.advanceTimersByTimeAsync(2000);
        await flush(fixture);

        expect(getClaGroups).toHaveBeenCalledWith(NAMED.uid);
        expect(getClaGroups).not.toHaveBeenCalledWith(SELECTED_ACCOUNT.uid);
      } finally {
        vi.useRealTimers();
      }
    });

    /**
     * The page resolves an address against whatever list it holds, and a list cannot say whose it
     * is at the point of matching. So while adoption is in flight the list in hand is still the
     * restored organization's — and one CLA Group carries a row per signing entity, which is the
     * grain #2364 documented with live examples. A restored organization that has itself signed
     * this group therefore resolves, and its signer, date and document go on screen in front of
     * someone who has just signed for a different company.
     *
     * Self-correcting once adoption lands, but the window is however long adoption takes, and what
     * it shows in the meantime is another company's executed agreement.
     */
    it('renders nothing from the restored organization, even when it holds a row at the same group', async () => {
      const { fixture, landAdoption } = await renderReturn({
        held: [ELSEWHERE],
        adoptionLandsLater: [ELSEWHERE, NAMED],
        claGroupsByOrg: {
          [SELECTED_ACCOUNT.uid]: [claGroup({ id: 'signature-uuid-restored', signingEntityName: 'Restored Holdings BV' })],
          [NAMED.uid]: [claGroup({ id: 'signature-uuid-named', signingEntityName: 'Named Holdings BV' })],
        },
      });

      expect(byTestId(fixture, 'org-easycla-detail-title')).toBeNull();
      expect(byTestId(fixture, 'org-easycla-detail-signing-entity')).toBeNull();
      expect(byTestId(fixture, 'org-easycla-detail-list-loading')).not.toBeNull();

      landAdoption();
      await flush(fixture);

      expect(byTestId(fixture, 'org-easycla-detail-signing-entity')?.textContent).toContain('Named Holdings BV');
    });

    /**
     * The other half of the same mistake, on the wait rather than on the render: "settled" meant
     * "a list matching the current selection", not "a list belonging to the organization this
     * return is about". Switch companies before the named one's list answers and the new one's
     * list satisfies the wait, which then spends its budget polling a company that has nothing to
     * do with the signature — and the guard that should have stopped it could not, because it was
     * built from the very selection that had just been captured.
     */
    it('does not take another organization’s list as the answer when the viewer switches mid-wait', async () => {
      vi.useFakeTimers();
      try {
        // The named organization's list never answers, so the switch lands while the wait is still
        // open with nothing of its own to go on.
        const { fixture } = await renderReturn({ claGroupsByOrg: { [NAMED.uid]: 'never', [ELSEWHERE.uid]: [] } });

        selectedAccount.set(ELSEWHERE);
        await flush(fixture);
        // Cleared so only what the wait asks for is counted, not the page's own fetch for the
        // organization the viewer has just moved to.
        getClaGroups.mockClear();

        await vi.advanceTimersByTimeAsync(30_000);
        await flush(fixture);

        expect(byTestId(fixture, 'org-easycla-detail-confirming-signature')).toBeNull();
        expect(getClaGroups).not.toHaveBeenCalledWith(ELSEWHERE.uid);
        expect(navigate).toHaveBeenCalledWith([], STRIPPED_ADDRESS);
      } finally {
        vi.useRealTimers();
      }
    });

    /**
     * Whichever organization was selected at boot settles first and cannot hold the new agreement,
     * so a decision taken against that list would spend the wait on a row that was never going to
     * be in it.
     */
    it('waits for the named organization’s own list rather than deciding on the one in hand', async () => {
      const { fixture } = await renderReturn({ listOrgUid: ELSEWHERE.uid });

      expect(byTestId(fixture, 'org-easycla-detail-title')).toBeNull();
      expect(byTestId(fixture, 'org-easycla-detail-list-loading')).not.toBeNull();
    });

    /**
     * An address without the flag resolves exactly as it did before — which is what keeps a group
     * address from reading as a signing return every time someone opens one. The still-confirming
     * state is only for a visit that arrived with the flag.
     */
    it('opens no wait on an ordinary visit that carries no flag', async () => {
      const { fixture } = await renderReturn({ org: null, flag: null, claGroups: [], listOrgUid: SELECTED_ACCOUNT.uid });

      expect(byTestId(fixture, 'org-easycla-detail-group-not-found-state')).not.toBeNull();
      expect(byTestId(fixture, 'org-easycla-detail-signature-pending-state')).toBeNull();
      expect(byTestId(fixture, 'org-easycla-detail-confirming-signature')).toBeNull();
      expect(navigate).not.toHaveBeenCalled();
    });

    // Pinned to the one value the BFF writes rather than treated as present-or-absent, so a
    // hand-edited parameter cannot open a wait on an address that has nothing to wait for.
    it('ignores a flag value it never writes', async () => {
      const { fixture } = await renderReturn({ org: null, flag: 'maybe', claGroups: [], listOrgUid: SELECTED_ACCOUNT.uid });

      expect(byTestId(fixture, 'org-easycla-detail-group-not-found-state')).not.toBeNull();
      expect(byTestId(fixture, 'org-easycla-detail-confirming-signature')).toBeNull();
    });

    /**
     * The wait outranks the picker preview too, and deliberately: telling someone who has just
     * signed that their organization has not signed yet is the worst thing this page could say.
     *
     * A real return cannot reach the preview anyway — DocuSign's return is a cross-document
     * navigation with no picker state to find — so this pins the rule rather than a live path.
     */
    it('holds the wait over a picker selection for the group just signed', async () => {
      const selection: OrgClaSignSelection = {
        claGroupId: GROUP_ID,
        claGroupName: 'Nimbus Foundation CLA',
        projectSfid: 'a09410000182dD2AAI',
        projectName: 'Nimbus Foundation',
        orgUid: NAMED.uid,
      };
      const { fixture } = await renderReturn({ claGroups: [], previewState: { [ORG_CLA_SIGN_SELECTION_STATE]: selection } });

      expect(byTestId(fixture, 'org-easycla-detail-list-loading')).not.toBeNull();
      expect(byTestId(fixture, 'org-easycla-detail-not-started')).toBeNull();
    });
  });
});
