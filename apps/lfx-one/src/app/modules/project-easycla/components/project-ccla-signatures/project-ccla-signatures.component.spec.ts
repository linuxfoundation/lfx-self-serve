// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, PLATFORM_ID } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PROJECT_CCLA_SIGNATURES_COPY, PROJECT_CLA_PERMISSION_CHECKS, PROJECT_ICLA_SEARCH_DEBOUNCE_MS } from '@lfx-one/shared/constants';
import type {
  ProjectCclaContributor,
  ProjectCclaContributorList,
  ProjectCclaPanel,
  ProjectCclaSignature,
  ProjectCclaSignaturePage,
  ProjectClaAccess,
  ProjectClaPermissions,
} from '@lfx-one/shared/interfaces';
import { ProjectEasyclaService } from '@services/project-easycla.service';
import { MessageService } from 'primeng/api';
import { of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ProjectCclaSignaturesComponent } from './project-ccla-signatures.component';

const PROJECT_UID = '00000000-0000-4000-8000-000000000001';
const GROUP_ID = '00000000-0000-4000-8000-0000000000c1';

@Component({ selector: 'lfx-project-ccla-signatures-state-only', template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class StateOnlyCclaSignaturesComponent extends ProjectCclaSignaturesComponent {
  public get view() {
    return {
      status: this.status(),
      rows: this.rows().map((row) => row.signature.signatureId),
      nextKey: this.nextKey(),
      loadMoreFailed: this.loadMoreFailed(),
      expanded: this.expanded(),
      searching: this.searching(),
    };
  }
  public contributorsOf(companyId: string) {
    return this.contributors().get(companyId);
  }
  public search(value: string): void {
    this.searchForm.controls.search.setValue(value);
  }
  public more(): void {
    this.loadMore();
  }
  public open(signature: ProjectCclaSignature, panel: ProjectCclaPanel): void {
    this.toggle(signature, panel);
  }
  public retryList(companyId: string): void {
    this.retryContributors(companyId);
  }
  public downloadPdfs(): void {
    this.downloadSignedPdfs();
  }
  public downloadOne(signature: ProjectCclaSignature): void {
    this.downloadSignaturePdf(signature);
  }
}

function signature(id: string, overrides: Partial<ProjectCclaSignature> = {}): ProjectCclaSignature {
  return {
    signatureId: `sig-${id}`,
    companyId: `company-${id}`,
    companyName: `Company ${id}`,
    signedOn: '2026-05-02T09:10:00Z',
    managers: [{ name: `Manager ${id}`, lfUsername: `manager-${id}`, email: `manager-${id}@example.org` }],
    approvalCriteria: [
      { kind: 'domain', value: `${id}.example.org` },
      { kind: 'github-org', value: `org-${id}` },
    ],
    ...overrides,
  };
}

function contributor(id: string): ProjectCclaContributor {
  return {
    signatureId: `ecla-${id}`,
    name: `Contributor ${id}`,
    lfUsername: `lf-${id}`,
    githubUsername: `gh-${id}`,
    gitlabUsername: '',
    email: `contributor-${id}@example.org`,
    signedOn: '2026-05-04',
  };
}

function page(signatures: ProjectCclaSignature[], nextKey: string | null = null): ProjectCclaSignaturePage {
  return { projectUid: PROJECT_UID, claGroupId: GROUP_ID, signatures, nextKey };
}

function contributorList(contributors: ProjectCclaContributor[], truncated = false): ProjectCclaContributorList {
  return { projectUid: PROJECT_UID, claGroupId: GROUP_ID, companyId: 'company-a', contributors, truncated };
}

function access(projectSignaturesView: boolean): ProjectClaAccess {
  const permissions = Object.fromEntries(Object.keys(PROJECT_CLA_PERMISSION_CHECKS).map((key) => [key, false])) as ProjectClaPermissions;
  return { projectUid: PROJECT_UID, permissions: { ...permissions, claGroupView: true, projectSignaturesView }, isLfStaff: false };
}

describe('ProjectCclaSignaturesComponent (#6714)', () => {
  let getAccess: ReturnType<typeof vi.fn>;
  let listCclaSignatures: ReturnType<typeof vi.fn>;
  let listCclaContributors: ReturnType<typeof vi.fn>;
  let getCclaSignedPdfs: ReturnType<typeof vi.fn>;
  let getCclaSignedDocument: ReturnType<typeof vi.fn>;
  let addMessage: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    getAccess = vi.fn(() => of(access(true)));
    listCclaSignatures = vi.fn(() => of(page([signature('a'), signature('b')], 'key-b')));
    listCclaContributors = vi.fn(() => of(contributorList([contributor('a')])));
    getCclaSignedPdfs = vi.fn(() => of({ url: 'https://files.example.org/ccla.zip' }));
    getCclaSignedDocument = vi.fn(() => of({ url: 'https://files.example.org/ccla-signed.pdf' }));
    addMessage = vi.fn();

    TestBed.configureTestingModule({
      providers: [
        {
          provide: ProjectEasyclaService,
          useValue: {
            getAccess,
            listCclaSignatures,
            listCclaContributors,
            getCclaSignedPdfs,
            getCclaSignedDocument,
            cclaCsvUrl: () => '/ccla-csv',
            cclaContributorsCsvUrl: (_projectUid: string, _claGroupId: string, companyId: string) => `/contributors-csv/${companyId}`,
          },
        },
        { provide: MessageService, useValue: { add: addMessage } },
        { provide: PLATFORM_ID, useValue: 'browser' },
      ],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function setInputs<T>(fixture: ComponentFixture<T>, overrides: { cclaEnabled?: boolean; isLfStaff?: boolean } = {}): void {
    fixture.componentRef.setInput('projectUid', PROJECT_UID);
    fixture.componentRef.setInput('claGroupId', GROUP_ID);
    fixture.componentRef.setInput('cclaEnabled', overrides.cclaEnabled ?? true);
    fixture.componentRef.setInput('isLfStaff', overrides.isLfStaff ?? false);
    fixture.detectChanges();
  }

  describe('state', () => {
    const createFixture = (overrides: { cclaEnabled?: boolean; isLfStaff?: boolean } = {}): ComponentFixture<StateOnlyCclaSignaturesComponent> => {
      const fixture = TestBed.createComponent(StateOnlyCclaSignaturesComponent);
      setInputs(fixture, overrides);
      return fixture;
    };
    const create = (overrides: { cclaEnabled?: boolean; isLfStaff?: boolean } = {}): StateOnlyCclaSignaturesComponent =>
      createFixture(overrides).componentInstance;

    it('loads the first page with no search term', () => {
      const list = create();

      expect(listCclaSignatures).toHaveBeenCalledWith(PROJECT_UID, GROUP_ID, { searchTerm: undefined });
      expect(list.view).toMatchObject({ status: 'ready', rows: ['sig-a', 'sig-b'], nextKey: 'key-b' });
    });

    it('reads as no access, without listing, when ACS does not allow viewing signatures', () => {
      getAccess.mockReturnValue(of(access(false)));

      expect(create().view.status).toBe('no-access');
      expect(listCclaSignatures).not.toHaveBeenCalled();
    });

    it('reads a 403 from the list as no access', () => {
      listCclaSignatures.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 403 })));

      expect(create().view.status).toBe('no-access');
    });

    it('reads a failed list as unavailable, never as an empty list, and logs the status only', () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      listCclaSignatures.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 502, url: '/api/ccla/signatures?searchTerm=Example' })));

      expect(create().view).toMatchObject({ status: 'unavailable', rows: [] });
      expect(consoleError).toHaveBeenCalledWith('Failed to load CCLA signatures:', 502);
    });

    it('does not ask EasyCLA when the CLA Group has no Corporate CLA', () => {
      create({ cclaEnabled: false });

      expect(listCclaSignatures).not.toHaveBeenCalled();
    });

    it('appends the next page with the base64 key and keeps the rows already loaded', () => {
      const list = create();
      listCclaSignatures.mockReturnValue(of(page([signature('b'), signature('c')], null)));

      list.more();

      expect(listCclaSignatures).toHaveBeenLastCalledWith(PROJECT_UID, GROUP_ID, { searchTerm: undefined, nextKey: 'key-b' });
      expect(list.view).toMatchObject({ rows: ['sig-a', 'sig-b', 'sig-c'], nextKey: null });
    });

    it('keeps the loaded rows and offers Load more again when the next page fails', () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const list = create();
      listCclaSignatures.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 502 })));

      list.more();

      expect(list.view).toMatchObject({ status: 'ready', rows: ['sig-a', 'sig-b'], nextKey: 'key-b', loadMoreFailed: true });
      expect(consoleError).toHaveBeenCalledWith('Failed to load more CCLA signatures:', 502);
    });

    it('drops a pending Load more when the component is destroyed', () => {
      const fixture = createFixture();
      const nextPage = new Subject<ProjectCclaSignaturePage>();
      listCclaSignatures.mockReturnValue(nextPage);

      fixture.componentInstance.more();
      fixture.destroy();

      expect(nextPage.observed).toBe(false);
    });

    it('starts a search from its first page after the typing pause, closing any open row', () => {
      vi.useFakeTimers();
      const list = create();
      list.open(signature('a'), 'managers');
      listCclaSignatures.mockReturnValue(of(page([signature('z')], null)));

      list.search('  Example Corp ');
      vi.advanceTimersByTime(PROJECT_ICLA_SEARCH_DEBOUNCE_MS);

      expect(listCclaSignatures).toHaveBeenLastCalledWith(PROJECT_UID, GROUP_ID, { searchTerm: 'Example Corp' });
      expect(list.view).toMatchObject({ rows: ['sig-z'], nextKey: null, expanded: null });
    });

    it('marks a search from an empty list as running until its first page arrives', () => {
      vi.useFakeTimers();
      listCclaSignatures.mockReturnValue(of(page([])));
      const list = create();
      const results = new Subject<ProjectCclaSignaturePage>();
      listCclaSignatures.mockReturnValue(results);

      list.search('Example Corp');
      vi.advanceTimersByTime(PROJECT_ICLA_SEARCH_DEBOUNCE_MS);

      expect(list.view).toMatchObject({ status: 'ready', rows: [], searching: true });

      results.next(page([signature('z')]));

      expect(list.view).toMatchObject({ status: 'ready', rows: ['sig-z'], searching: false });
    });

    it('opens one row panel at a time and closes it on a second click', () => {
      const list = create();

      list.open(signature('a'), 'managers');
      expect(list.view.expanded).toEqual({ signatureId: 'sig-a', companyId: 'company-a', panel: 'managers' });

      list.open(signature('b'), 'criteria');
      expect(list.view.expanded).toEqual({ signatureId: 'sig-b', companyId: 'company-b', panel: 'criteria' });

      list.open(signature('b'), 'criteria');
      expect(list.view.expanded).toBeNull();
      expect(listCclaContributors).not.toHaveBeenCalled();
    });

    it("reads a company's contributors when its list is first opened, and not again", () => {
      const list = create();

      list.open(signature('a'), 'contributors');
      list.open(signature('a'), 'contributors');
      list.open(signature('a'), 'contributors');

      expect(listCclaContributors).toHaveBeenCalledTimes(1);
      expect(listCclaContributors).toHaveBeenCalledWith(PROJECT_UID, GROUP_ID, 'company-a');
      expect(list.contributorsOf('company-a')).toMatchObject({ status: 'ready', truncated: false, contributors: [{ handle: 'gh-a' }] });
    });

    it('reads a 403 as no access and a failure as unavailable, and retries on request', () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const list = create();
      listCclaContributors.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 403 })));
      list.open(signature('a'), 'contributors');
      expect(list.contributorsOf('company-a')).toEqual({ status: 'no-access' });

      listCclaContributors.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 502 })));
      list.retryList('company-a');
      expect(list.contributorsOf('company-a')).toEqual({ status: 'unavailable' });
      expect(consoleError).toHaveBeenCalledWith('Failed to load CCLA contributors:', 502);

      list.retryList('company-a');
      expect(list.contributorsOf('company-a')).toMatchObject({ status: 'ready' });
    });

    it('does not read contributors for a row with no company id', () => {
      const list = create();

      list.open(signature('a', { companyId: '' }), 'contributors');

      expect(listCclaContributors).not.toHaveBeenCalled();
    });

    it('drops a contributors read still running when the search changes', () => {
      vi.useFakeTimers();
      const pending = new Subject<ProjectCclaContributorList>();
      listCclaContributors.mockReturnValue(pending.asObservable());
      const list = create();
      list.open(signature('a'), 'contributors');

      list.search('Example');
      vi.advanceTimersByTime(PROJECT_ICLA_SEARCH_DEBOUNCE_MS);
      pending.next(contributorList([contributor('a')]));

      expect(list.contributorsOf('company-a')).toBeUndefined();
    });

    it('opens the signed CCLA PDFs zip and one signed CCLA in a new tab for LF staff', () => {
      const tab = { opener: {}, closed: false, location: { href: '' }, close: vi.fn() };
      vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
      const list = create({ isLfStaff: true });

      list.downloadPdfs();
      expect(tab.opener).toBeNull();
      expect(tab.location.href).toBe('https://files.example.org/ccla.zip');

      list.downloadOne(signature('a'));
      expect(getCclaSignedDocument).toHaveBeenCalledWith(PROJECT_UID, GROUP_ID, 'sig-a');
      expect(tab.location.href).toBe('https://files.example.org/ccla-signed.pdf');
    });

    it('does not fetch a download for someone who is not LF staff', () => {
      const open = vi.spyOn(window, 'open');
      const list = create({ isLfStaff: false });

      list.downloadPdfs();
      list.downloadOne(signature('a'));

      expect(open).not.toHaveBeenCalled();
      expect(getCclaSignedPdfs).not.toHaveBeenCalled();
      expect(getCclaSignedDocument).not.toHaveBeenCalled();
    });

    it('closes the tab and says so when the download link is not https', () => {
      const tab = { opener: {}, closed: false, location: { href: '' }, close: vi.fn() };
      vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
      getCclaSignedPdfs.mockReturnValue(of({ url: 'http://files.example.org/ccla.zip' }));
      const list = create({ isLfStaff: true });

      list.downloadPdfs();

      expect(tab.close).toHaveBeenCalled();
      expect(tab.location.href).toBe('');
      expect(addMessage).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: PROJECT_CCLA_SIGNATURES_COPY.downloadFailed }));
    });
  });

  describe('render', () => {
    const renderFixture = async (overrides: { cclaEnabled?: boolean; isLfStaff?: boolean } = {}): Promise<ComponentFixture<ProjectCclaSignaturesComponent>> => {
      const fixture = TestBed.createComponent(ProjectCclaSignaturesComponent);
      setInputs(fixture, overrides);
      await fixture.whenStable();
      fixture.detectChanges();
      return fixture;
    };
    const render = async (overrides: { cclaEnabled?: boolean; isLfStaff?: boolean } = {}): Promise<HTMLElement> =>
      (await renderFixture(overrides)).nativeElement as HTMLElement;
    const byTestId = (element: HTMLElement, id: string): HTMLElement | null => element.querySelector(`[data-testid="${id}"]`);
    const click = async (fixture: ComponentFixture<ProjectCclaSignaturesComponent>, id: string): Promise<HTMLElement> => {
      const element = fixture.nativeElement as HTMLElement;
      const target = byTestId(element, id);
      (target?.querySelector('button') ?? target)?.click();
      fixture.detectChanges();
      await fixture.whenStable();
      return element;
    };

    it('lists each company with its manager count, date signed and the read-only notice', async () => {
      const element = await render();
      const rowText = byTestId(element, 'project-ccla-signature-sig-a')?.textContent?.replace(/\s+/g, ' ');

      expect(rowText).toContain('Company a');
      expect(rowText).toContain('1');
      expect(rowText).toContain('May 2, 2026');
      expect(byTestId(element, 'project-ccla-signatures-read-only')?.textContent).toContain(PROJECT_CCLA_SIGNATURES_COPY.readOnlyNotice);
    });

    it('shows the CLA Managers with an Email link that opens a blank e-mail to each one', async () => {
      const fixture = await renderFixture();

      const element = await click(fixture, 'project-ccla-managers-toggle-sig-a');
      const panel = byTestId(element, 'project-ccla-panel-sig-a');
      const email = byTestId(element, 'project-ccla-manager-email');

      expect(panel?.textContent).toContain('Manager a');
      expect(panel?.textContent).toContain('manager-a@example.org');
      expect(email?.getAttribute('href')).toBe('mailto:manager-a@example.org');
      expect(byTestId(element, 'project-ccla-managers-toggle-sig-a')?.querySelector('button')?.getAttribute('aria-expanded')).toBe('true');
    });

    it("names each row's panel toggles after its company", async () => {
      const element = await render();
      const ariaLabel = (id: string): string | null | undefined => byTestId(element, id)?.querySelector('button')?.getAttribute('aria-label');

      expect(ariaLabel('project-ccla-managers-toggle-sig-a')).toBe('View all: CLA Managers of Company a');
      expect(ariaLabel('project-ccla-managers-toggle-sig-b')).toBe('View all: CLA Managers of Company b');
      expect(ariaLabel('project-ccla-criteria-toggle-sig-a')).toBe('View criteria: Approval criteria of Company a');
      expect(ariaLabel('project-ccla-contributors-toggle-sig-a')).toBe('View list: Approved contributors of Company a');
    });

    it('offers no Email link for a manager whose address is missing or unsafe', async () => {
      listCclaSignatures.mockReturnValue(
        of(
          page([
            signature('a', {
              managers: [
                { name: 'No Address', lfUsername: 'none', email: '' },
                { name: 'Unsafe', lfUsername: 'unsafe', email: 'manager@example.org,other@example.org' },
              ],
            }),
          ])
        )
      );
      const fixture = await renderFixture();

      const element = await click(fixture, 'project-ccla-managers-toggle-sig-a');

      expect(byTestId(element, 'project-ccla-panel-sig-a')?.textContent).toContain('No Address');
      expect(byTestId(element, 'project-ccla-manager-email')).toBeNull();
    });

    it('shows the approval criteria by type and value, with nothing to edit', async () => {
      const fixture = await renderFixture();

      const element = await click(fixture, 'project-ccla-criteria-toggle-sig-a');
      const panel = byTestId(element, 'project-ccla-panel-sig-a');

      expect(panel?.textContent).toContain('a.example.org');
      expect(panel?.textContent).toContain('org-a');
      expect(panel?.querySelector('input, textarea, select')).toBeNull();
    });

    it('says when a company has no approval criteria', async () => {
      listCclaSignatures.mockReturnValue(of(page([signature('a', { approvalCriteria: [] })])));
      const fixture = await renderFixture();

      const element = await click(fixture, 'project-ccla-criteria-toggle-sig-a');

      expect(byTestId(element, 'project-ccla-panel-sig-a')?.textContent).toContain(PROJECT_CCLA_SIGNATURES_COPY.noCriteria);
    });

    it('shows the approved contributors, and says when the list is truncated', async () => {
      listCclaContributors.mockReturnValue(of(contributorList([contributor('a')], true)));
      const fixture = await renderFixture();

      const element = await click(fixture, 'project-ccla-contributors-toggle-sig-a');

      expect(byTestId(element, 'project-ccla-contributors-table')?.textContent).toContain('contributor-a@example.org');
      expect(byTestId(element, 'project-ccla-contributors-truncated')?.textContent).toContain(PROJECT_CCLA_SIGNATURES_COPY.contributorsTruncated);
      expect(byTestId(element, 'project-ccla-contributors-truncated')?.textContent).not.toContain(PROJECT_CCLA_SIGNATURES_COPY.contributorsTruncatedExport);
      expect(byTestId(element, 'project-ccla-contributors-csv')).toBeNull();
    });

    it('points LF staff at the contributors CSV when the list is truncated', async () => {
      listCclaContributors.mockReturnValue(of(contributorList([contributor('a')], true)));
      const fixture = await renderFixture({ isLfStaff: true });

      const element = await click(fixture, 'project-ccla-contributors-toggle-sig-a');

      expect(byTestId(element, 'project-ccla-contributors-truncated')?.textContent?.trim()).toBe(
        `${PROJECT_CCLA_SIGNATURES_COPY.contributorsTruncated} ${PROJECT_CCLA_SIGNATURES_COPY.contributorsTruncatedExport}`
      );
      expect(byTestId(element, 'project-ccla-contributors-csv')).not.toBeNull();
    });

    it('says the list is incomplete, not empty, when a truncated read kept no approved contributors', async () => {
      listCclaContributors.mockReturnValue(of(contributorList([], true)));
      const fixture = await renderFixture();

      const element = await click(fixture, 'project-ccla-contributors-toggle-sig-a');

      expect(byTestId(element, 'project-ccla-contributors-empty')).toBeNull();
      expect(byTestId(element, 'project-ccla-contributors-truncated')?.textContent?.trim()).toBe(PROJECT_CCLA_SIGNATURES_COPY.contributorsTruncated);
    });

    it('says when a company has no approved contributors', async () => {
      listCclaContributors.mockReturnValue(of(contributorList([])));
      const fixture = await renderFixture();

      const element = await click(fixture, 'project-ccla-contributors-toggle-sig-a');

      expect(byTestId(element, 'project-ccla-contributors-empty')).not.toBeNull();
    });

    it('hides every download from someone who is not LF staff', async () => {
      const element = await render({ isLfStaff: false });

      expect(byTestId(element, 'project-ccla-signatures-downloads')).toBeNull();
      expect(byTestId(element, 'project-ccla-signature-download-sig-a')).toBeNull();
    });

    it('shows the downloads to LF staff, with the CSVs as same-origin links', async () => {
      const fixture = await renderFixture({ isLfStaff: true });
      let element = fixture.nativeElement as HTMLElement;

      expect(byTestId(element, 'project-ccla-signatures-download-pdfs')).not.toBeNull();
      expect(byTestId(element, 'project-ccla-signatures-export-csv')?.getAttribute('href')).toBe('/ccla-csv');
      expect(byTestId(element, 'project-ccla-signature-download-sig-a')).not.toBeNull();

      element = await click(fixture, 'project-ccla-contributors-toggle-sig-a');
      expect(byTestId(element, 'project-ccla-contributors-csv')?.getAttribute('href')).toBe('/contributors-csv/company-a');
    });

    it('says when there are no signed CCLAs', async () => {
      listCclaSignatures.mockReturnValue(of(page([])));

      const element = await render();

      expect(byTestId(element, 'project-ccla-signatures-empty')?.textContent).toContain(PROJECT_CCLA_SIGNATURES_COPY.empty);
    });

    it('offers Load more, not the empty state, when a page is empty but EasyCLA has more', async () => {
      listCclaSignatures.mockReturnValue(of(page([], 'key-z')));

      const element = await render();

      expect(byTestId(element, 'project-ccla-signatures-load-more')).not.toBeNull();
      expect(byTestId(element, 'project-ccla-signatures-empty')).toBeNull();
    });

    it('keeps the list out of Session Replay', async () => {
      const element = await render();

      expect(byTestId(element, 'project-ccla-signatures')?.getAttribute('data-dd-privacy')).toBe('mask');
    });
  });
});
