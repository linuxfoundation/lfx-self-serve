// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Injecting Router pulls in @angular/common's partially-compiled PlatformLocation, which needs
// the JIT compiler under vitest. Same reason as clas.route.spec.ts.
import '@angular/compiler';

import { DOCUMENT } from '@angular/common';
import { PLATFORM_ID, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, Router, RouterLink } from '@angular/router';
import { GITLAB_UNSUPPORTED_HEADER } from '@lfx-one/shared/constants';
import type {
  ClaGroupOption,
  ClaGroupOrg,
  ClaGroupSearchResponse,
  ClaGroupSelectDialogData,
  ClaManagerList,
  GithubAccountOptions,
  MyClaAgreement,
  MyClasResponse,
  PrepareSignResponse,
  SignIdentityDialogData,
  SignIdentitySelectResult,
  SignContractTypeDialogData,
  SignContractTypeSelectResult,
} from '@lfx-one/shared/interfaces';
import { BadgeComponent } from '@components/badge/badge.component';
import { ButtonComponent } from '@components/button/button.component';
import { MenuComponent } from '@components/menu/menu.component';
import { TagComponent } from '@components/tag/tag.component';
import { environment } from '@environments/environment';
import { MyClasService } from '@services/my-clas.service';
import { UserService } from '@services/user.service';
import { MenuItem, MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { EMPTY, NEVER, Observable, of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ClaGroupSelectComponent } from './cla-group-select.component';
import { GitlabUnsupportedComponent } from './gitlab-unsupported.component';
import { ProfileClasComponent } from './profile-clas.component';
import { SignContractTypeSelectComponent } from './sign-contract-type-select.component';
import { SignIdentitySelectComponent } from './sign-identity-select.component';

describe('ProfileClasComponent', () => {
  const agreement = (overrides: Partial<MyClaAgreement> = {}): MyClaAgreement => ({
    id: 's1',
    kind: 'ICLA',
    claGroupName: 'Project One',
    signedOn: '2022-01-01T18:40:42Z',
    status: 'valid',
    pdfAvailable: true,
    ...overrides,
  });

  let fixture: ComponentFixture<ProfileClasComponent>;
  /** The list's own manager flags come from the row, so this stays uncalled unless the dialog opens. */
  let getClaManagersSpy: ReturnType<typeof vi.fn>;

  async function render(
    agreements: MyClaAgreement[],
    options: { impersonating?: boolean; githubLinked?: boolean; myClas$?: Observable<MyClasResponse> } = {}
  ): Promise<void> {
    const response: MyClasResponse = {
      agreements,
      identity: { matchedUserIds: agreements.length > 0 ? 1 : 0, unmatched: agreements.length === 0, githubLinked: options.githubLinked ?? true },
    };
    const myClas$ = options.myClas$ ?? of(response);
    const getClaManagers = vi.fn((id: string) => of<ClaManagerList>({ signatureId: id, managers: [], resultCount: 0 }));
    getClaManagersSpy = getClaManagers;

    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [ProfileClasComponent],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: MyClasService, useValue: { getMyClas: () => myClas$, getPdfUrl: vi.fn(), getClaManagers } },
        // Stubbed rather than real: the Sign CLA action reads impersonating(), and the real
        // service would drag HttpClient into a TestBed that has no reason to make requests.
        { provide: UserService, useValue: { impersonating: signal(options.impersonating ?? false) } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ProfileClasComponent);
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function statusTag(id: string): TagComponent {
    const el = fixture.debugElement.query(By.css(`[data-testid="agreement-status-${id}"]`));
    if (!el) throw new Error(`no status tag rendered for ${id}`);
    return el.componentInstance as TagComponent;
  }

  /** Null when the row deliberately renders no menu at all (nothing to offer). */
  function rowMenu(id: string): MenuComponent | null {
    const row = fixture.debugElement.query(By.css(`[data-testid="agreement-row-${id}"]`));
    if (!row) throw new Error(`no row rendered for ${id}`);
    const menu = row.query(By.directive(MenuComponent));
    return menu ? (menu.componentInstance as MenuComponent) : null;
  }

  function menuItems(id: string): MenuItem[] {
    const menu = rowMenu(id);
    if (!menu) throw new Error(`no row menu rendered for ${id}`);
    return menu.model() ?? [];
  }

  const eclaDownloadLabel = 'Download PDF<br><span class="mt-0.5 block text-xs font-normal">Covered by Corporate CLA (CCLA)</span>';

  function actionsTrigger(id: string): HTMLElement | null {
    return fixture.nativeElement.querySelector(`[data-testid="agreement-row-actions-${id}"]`);
  }

  function headers(): string[] {
    return Array.from(fixture.nativeElement.querySelectorAll('th') as NodeListOf<HTMLElement>).map((th) => th.textContent?.trim() ?? '');
  }

  it('renders Valid / Needs attention / Revoked / Invalidated with the matching severities', async () => {
    await render([
      agreement({ id: 's-valid', status: 'valid' }),
      agreement({ id: 's-attn', kind: 'ECLA', status: 'needs_attention', pdfAvailable: false, companyName: 'Acme' }),
      agreement({ id: 's-rev', kind: 'ECLA', status: 'revoked', pdfAvailable: false, companyName: 'Acme' }),
      agreement({ id: 's-inv', status: 'invalidated', pdfAvailable: false }),
    ]);

    expect(statusTag('s-valid').value()).toBe('Valid');
    expect(statusTag('s-valid').severity()).toBe('success');
    expect(statusTag('s-attn').value()).toBe('Needs attention');
    expect(statusTag('s-attn').severity()).toBe('warn');
    expect(statusTag('s-rev').value()).toBe('Revoked');
    expect(statusTag('s-rev').severity()).toBe('secondary');
    expect(statusTag('s-inv').value()).toBe('Invalidated');
    expect(statusTag('s-inv').severity()).toBe('danger');
  });

  it('renders an invalidated row instead of the empty state', async () => {
    await render([agreement({ id: 's-inv', status: 'invalidated', pdfAvailable: false })]);

    expect(fixture.nativeElement.querySelector('[data-testid="my-clas-empty-state"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="agreement-row-s-inv"]')).toBeTruthy();
  });

  it('empty state CTA routes to the CLAs docs article, not the pre-rename slug', async () => {
    await render([]);

    const emptyState = fixture.debugElement.query(By.css('[data-testid="my-clas-empty-state"]'));
    expect(emptyState).toBeTruthy();
    // Scoped to the `lfx-button` host rather than `By.directive(RouterLink)`: the wrapped `<p-button>`
    // also matches `[routerLink]`, so an unscoped query is ambiguous about which of the two instances
    // it means, even though preorder traversal happens to resolve the host one today. Querying the
    // host directly says which instance we mean and survives a change in nesting.
    const ctaButton = emptyState.query(By.directive(ButtonComponent));
    if (!ctaButton) throw new Error('empty state rendered no lfx-button CTA');
    const urlTree = ctaButton.injector.get(RouterLink).urlTree;
    if (!urlTree) throw new Error('empty state CTA resolved no urlTree');
    expect(TestBed.inject(Router).serializeUrl(urlTree)).toBe('/docs/account/my-clas');
  });

  describe('account-linking banner (#4191)', () => {
    const LINK_TEXT = 'Link your Email or GitHub accounts →';
    const originalProduction = environment.production;

    // The banner's GitLab copy follows the build-time gate; these cases pin the staging/production copy.
    beforeEach(() => {
      environment.production = true;
    });

    afterEach(() => {
      environment.production = originalProduction;
    });

    /** The banner's Identities link, or null when no banner rendered. */
    function bannerLink(): { text: string; url: string } | null {
      const banner = fixture.debugElement.query(By.css('[data-testid="my-clas-info-banner"]'));
      if (!banner) return null;
      const link = banner.query(By.directive(RouterLink));
      if (!link) throw new Error('banner rendered no router link');
      const urlTree = link.injector.get(RouterLink).urlTree;
      if (!urlTree) throw new Error('banner link resolved no urlTree');
      return { text: (link.nativeElement as HTMLElement).textContent?.trim() ?? '', url: TestBed.inject(Router).serializeUrl(urlTree) };
    }

    it('limits linking to Email and GitHub while explaining already-connected GitLab matching', async () => {
      await render([agreement()]);

      expect(bannerLink()).toEqual({ text: LINK_TEXT, url: '/profile/identities' });
      const banner = fixture.nativeElement.querySelector('[data-testid="my-clas-info-banner"]') as HTMLElement;
      expect(banner.textContent?.replace(/\s+/g, ' ')).toContain('Already-connected GitLab accounts are matched too; new GitLab linking is coming soon.');
    });

    it('offers GitLab linking without the coming-soon note in dev builds (#4042)', async () => {
      environment.production = false;
      await render([agreement()]);

      expect(bannerLink()).toEqual({ text: 'Link your Email, GitHub or GitLab accounts →', url: '/profile/identities' });
      const banner = fixture.nativeElement.querySelector('[data-testid="my-clas-info-banner"]') as HTMLElement;
      expect(banner.textContent).not.toContain('coming soon');
    });

    it('stays visible for a caller without a linked GitHub account, alongside GitLab-signed agreements', async () => {
      await render([agreement({ id: 's-gl', signedVia: 'gitlab', signedAs: 'tanuki-dev' })], { githubLinked: false });

      expect(bannerLink()).toEqual({ text: LINK_TEXT, url: '/profile/identities' });
      expect(fixture.nativeElement.querySelector('[data-testid="agreement-row-s-gl"]')).toBeTruthy();
      expect(fixture.nativeElement.querySelector('[data-testid="agreement-signed-as-s-gl"]')?.textContent?.trim()).toBe('Signed as tanuki-dev (GitLab)');
    });

    it('shows above the empty state and while the list is still loading', async () => {
      await render([], { githubLinked: false });
      expect(bannerLink()?.text).toBe(LINK_TEXT);
      expect(fixture.nativeElement.querySelector('[data-testid="my-clas-empty-state"]')).toBeTruthy();

      await render([], { myClas$: NEVER });
      expect(bannerLink()?.text).toBe(LINK_TEXT);
    });

    it('gives way to the error state when the list fails to load', async () => {
      await render([], { myClas$: throwError(() => new Error('boom')) });

      expect(fixture.nativeElement.querySelector('[data-testid="my-clas-error"]')).toBeTruthy();
      expect(bannerLink()).toBeNull();
    });
  });

  it('shows the mockup sentence only for a completed Approved List miss', async () => {
    await render([
      agreement({ id: 's-attn', kind: 'ECLA', status: 'needs_attention', statusReason: 'not_on_approval_list', pdfAvailable: false, companyName: 'Acme' }),
      agreement({ id: 's-valid', status: 'valid' }),
      agreement({ id: 's-inv', status: 'invalidated', pdfAvailable: false }),
      agreement({ id: 's-icla', kind: 'ICLA', status: 'valid', statusReason: 'not_on_approval_list' }),
    ]);

    const note = fixture.nativeElement.querySelector('[data-testid="agreement-status-note-s-attn"]') as HTMLElement | null;
    expect(note?.textContent?.trim()).toBe("No longer matches Acme's approval criteria.");
    expect(fixture.nativeElement.querySelector('[data-testid="agreement-status-note-s-valid"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="agreement-status-note-s-inv"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="agreement-status-note-s-icla"]')).toBeNull();
  });

  it('omits the possessive when a list-miss row has no company name', async () => {
    await render([agreement({ id: 's-attn', kind: 'ECLA', status: 'needs_attention', statusReason: 'not_on_approval_list', pdfAvailable: false })]);

    const note = fixture.nativeElement.querySelector('[data-testid="agreement-status-note-s-attn"]') as HTMLElement | null;
    expect(note?.textContent?.trim()).toBe('No longer matches the approval criteria.');
  });

  it('shows Invalidated · date and Revoked · date under the pill when recorded', async () => {
    await render([
      agreement({ id: 's-inv', kind: 'ICLA', status: 'invalidated', pdfAvailable: false, invalidatedAt: '2026-06-03' }),
      agreement({ id: 's-rev', kind: 'ECLA', status: 'revoked', pdfAvailable: false, companyName: 'Acme', flaggedAt: '2026-08-01' }),
    ]);

    expect(statusTag('s-inv').value()).toBe('Invalidated');
    expect(fixture.nativeElement.querySelector('[data-testid="agreement-status-note-s-inv"]')?.textContent?.trim()).toBe('Invalidated · Jun 3, 2026');
    expect(statusTag('s-rev').value()).toBe('Revoked');
    expect(fixture.nativeElement.querySelector('[data-testid="agreement-status-note-s-rev"]')?.textContent?.trim()).toBe('Revoked · Aug 1, 2026');
  });

  it('leaves Invalidated and Revoked undated when the producer sent no date', async () => {
    await render([
      agreement({ id: 's-inv', status: 'invalidated', pdfAvailable: false }),
      agreement({ id: 's-rev', kind: 'ECLA', status: 'revoked', pdfAvailable: false, companyName: 'Acme' }),
    ]);

    expect(fixture.nativeElement.querySelector('[data-testid="agreement-status-note-s-inv"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="agreement-status-note-s-rev"]')).toBeNull();
  });

  it('does not invent an Invalidated date from signedOn', async () => {
    await render([agreement({ id: 's-inv', status: 'invalidated', pdfAvailable: false, signedOn: '2022-01-01T18:40:42Z', invalidatedAt: 'not-a-date' })]);

    expect(statusTag('s-inv').value()).toBe('Invalidated');
    expect(fixture.nativeElement.querySelector('[data-testid="agreement-status-note-s-inv"]')).toBeNull();
  });

  it('renders unknown as plain-text em dash, not a tag and not the list-miss sentence', async () => {
    await render([
      agreement({ id: 's-unknown', kind: 'ECLA', status: 'unknown', statusReason: 'unknown', pdfAvailable: false, companyName: 'Acme' }),
      agreement({ id: 's-attn', kind: 'ECLA', status: 'needs_attention', statusReason: 'not_on_approval_list', pdfAvailable: false, companyName: 'Acme' }),
    ]);

    const unknown = fixture.nativeElement.querySelector('[data-testid="agreement-status-s-unknown"]') as HTMLElement | null;
    expect(unknown?.textContent?.trim()).toBe('—');
    expect(unknown?.tagName.toLowerCase()).not.toBe('lfx-tag');
    expect(fixture.debugElement.query(By.css('[data-testid="agreement-status-s-unknown"]'))?.componentInstance).not.toBeInstanceOf(TagComponent);
    expect(fixture.nativeElement.querySelector('[data-testid="agreement-status-note-s-unknown"]')).toBeNull();

    expect(statusTag('s-attn').value()).toBe('Needs attention');
    expect(fixture.nativeElement.querySelector('[data-testid="agreement-status-note-s-attn"]')?.textContent?.trim()).toBe(
      "No longer matches Acme's approval criteria."
    );
  });

  it('never renders Needs attention or an em dash on an ICLA', async () => {
    await render([
      agreement({ id: 's-icla', kind: 'ICLA', status: 'valid', pdfAvailable: true }),
      agreement({ id: 's-inv', kind: 'ICLA', status: 'invalidated', pdfAvailable: true }),
    ]);

    expect(statusTag('s-icla').value()).toBe('Valid');
    expect(statusTag('s-inv').value()).toBe('Invalidated');
    expect(fixture.nativeElement.querySelector('[data-testid="agreement-status-s-icla"]')?.textContent).not.toContain('Needs attention');
    expect(fixture.nativeElement.querySelector('[data-testid="agreement-status-s-icla"]')?.textContent?.trim()).not.toBe('—');
    expect(fixture.nativeElement.querySelector('[data-testid="agreement-status-note-s-icla"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="agreement-status-note-s-inv"]')).toBeNull();
  });

  it('lists Project, Type, Status, Signed, then a screen-reader Actions header, with no Document column', async () => {
    await render([agreement()]);

    expect(headers()).toEqual(['Project', 'Type', 'Status', 'Signed', 'Actions']);
    expect(fixture.nativeElement.textContent).not.toContain('Document');
  });

  it('lets a long ECLA company name wrap inside a height-auto type pill', async () => {
    const longCompanyName = 'Example Employer With A Very Long Legal Name Corp.';
    await render([agreement({ id: 's-long', kind: 'ECLA', companyName: longCompanyName, pdfAvailable: false })]);

    const badge = fixture.debugElement.query(By.css('[data-testid="agreement-type-s-long"]'));
    expect(badge).toBeTruthy();
    expect(badge.componentInstance).toBeInstanceOf(BadgeComponent);
    expect(badge.componentInstance.value()).toBe(`CCLA · ${longCompanyName}`);
    expect(badge.componentInstance.styleClass()).toContain('!h-auto');
    expect(badge.componentInstance.styleClass()).toContain('!whitespace-normal');
  });

  it('offers an enabled Download PDF item on an ICLA row with a document', async () => {
    await render([agreement({ id: 's-icla', kind: 'ICLA', pdfAvailable: true })]);

    const items = menuItems('s-icla');
    expect(items).toHaveLength(1);
    expect(items[0].label).toBe('Download PDF');
    expect(items[0].disabled).toBeFalsy();
  });

  it('shows a disabled Download PDF item with a Covered by Corporate CLA line on an ECLA row', async () => {
    await render([agreement({ id: 's-ecla', kind: 'ECLA', pdfAvailable: false, companyName: 'Acme' })]);

    expect(menuItems('s-ecla').map((item) => item.label)).toEqual([eclaDownloadLabel, 'Request Removal', 'Contact CLA Manager']);
    expect(menuItems('s-ecla')[0]).toMatchObject({ disabled: true, escape: false });
  });

  it('offers Request approval, Request Removal, and Contact on a Needs-attention ECLA off the Approved List', async () => {
    await render([
      agreement({
        id: 's-attn',
        kind: 'ECLA',
        pdfAvailable: false,
        status: 'needs_attention',
        statusReason: 'not_on_approval_list',
        companyName: 'Acme',
      }),
    ]);

    expect(menuItems('s-attn').map((item) => item.label)).toEqual([eclaDownloadLabel, 'Request approval', 'Request Removal', 'Contact CLA Manager']);
  });

  it('offers Manage in Company Lens last on a manager-flagged row, opening the CLA group under the employer', async () => {
    await render([
      agreement({
        id: 's-ecla',
        kind: 'ECLA',
        pdfAvailable: false,
        companyName: 'Acme',
        companySfid: '0014100000Te1EXAAA',
        claGroupId: 'g-anuket-005',
        claManager: true,
        foundationSfid: 'a09P000000DsCE5IAN',
      }),
    ]);

    const items = menuItems('s-ecla');
    expect(items.map((item) => item.label)).toEqual([eclaDownloadLabel, 'Request Removal', 'Contact CLA Manager', 'Manage in Company Lens']);

    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    items.at(-1)?.command?.({} as never);
    expect(navigate).toHaveBeenCalledWith(['/company', '0014100000Te1EXAAA', 'easycla', 'g-anuket-005'], { queryParams: undefined });
    expect(open).not.toHaveBeenCalled();
    navigate.mockRestore();
    open.mockRestore();
  });

  it('names the covering CCLA when opening the CLA group, so the lens opens that signing entity', async () => {
    await render([
      agreement({
        id: 's-ecla',
        kind: 'ECLA',
        pdfAvailable: false,
        companyName: 'Acme',
        companySfid: '0014100000Te1EXAAA',
        cclaSignatureId: '3f2b8c1e-7d4a-4b9e-9a61-0c5d2e8f1a7b',
        claGroupId: 'g-anuket-005',
        claManager: true,
      }),
    ]);

    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    menuItems('s-ecla')
      .at(-1)
      ?.command?.({} as never);
    expect(navigate).toHaveBeenCalledWith(['/company', '0014100000Te1EXAAA', 'easycla', 'g-anuket-005'], {
      queryParams: { sig: '3f2b8c1e-7d4a-4b9e-9a61-0c5d2e8f1a7b' },
    });
    navigate.mockRestore();
  });

  it('opens the lens EasyCLA home when the row carries no employer Salesforce id', async () => {
    await render([
      agreement({
        id: 's-ecla',
        kind: 'ECLA',
        pdfAvailable: false,
        companyName: 'Acme',
        cclaSignatureId: '3f2b8c1e-7d4a-4b9e-9a61-0c5d2e8f1a7b',
        claGroupId: 'g-anuket-005',
        claManager: true,
      }),
    ]);

    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    menuItems('s-ecla')
      .at(-1)
      ?.command?.({} as never);
    expect(navigate).toHaveBeenCalledWith(['/company/easycla'], { queryParams: undefined });
    navigate.mockRestore();
  });

  it('hides Manage in Company Lens on ICLA, on a missing CLA group id, and when the row is not manager-flagged', async () => {
    await render([agreement({ id: 's-icla', kind: 'ICLA', pdfAvailable: true, claGroupId: 'g-anuket-005', claManager: true })]);
    expect(menuItems('s-icla').map((item) => item.label)).toEqual(['Download PDF']);

    await render([agreement({ id: 's-ecla', kind: 'ECLA', pdfAvailable: false, companyName: 'Acme', claManager: true })]);
    expect(menuItems('s-ecla').map((item) => item.label)).toEqual([eclaDownloadLabel, 'Request Removal', 'Contact CLA Manager']);

    await render([agreement({ id: 's-ecla', kind: 'ECLA', pdfAvailable: false, companyName: 'Acme', claGroupId: 'g-anuket-005', claManager: false })]);
    expect(menuItems('s-ecla').map((item) => item.label)).toEqual([eclaDownloadLabel, 'Request Removal', 'Contact CLA Manager']);
  });

  it('disables every row action except Download PDF while impersonating (#1894)', async () => {
    const attnEcla = agreement({
      id: 's-attn',
      kind: 'ECLA',
      pdfAvailable: false,
      status: 'needs_attention',
      statusReason: 'not_on_approval_list',
      companyName: 'Acme',
      claGroupId: 'g-anuket-005',
      claManager: true,
      foundationSfid: 'a09P000000DsCE5IAN',
    });

    await render([attnEcla], { impersonating: true });

    // Nothing is withheld — the same items a normal session gets, greyed out, so the
    // administrator can see the action exists and that it is unavailable.
    expect(menuItems('s-attn').map((item) => item.label)).toEqual([
      eclaDownloadLabel,
      'Request approval',
      'Request Removal',
      'Contact CLA Manager',
      'Manage in Company Lens',
    ]);
    expect(menuItems('s-attn').every((item) => item.disabled)).toBe(true);
    expect(actionsTrigger('s-attn')).not.toBeNull();
  });

  it('keeps Download PDF enabled while impersonating — retrieving the document is a read (#1894)', async () => {
    await render([agreement({ id: 's-icla', kind: 'ICLA', pdfAvailable: true })], { impersonating: true });

    const items = menuItems('s-icla');
    expect(items.map((item) => item.label)).toEqual(['Download PDF']);
    expect(items[0].disabled).toBeFalsy();
  });

  it('reads manager status off the row rather than spending a managers GET per ECLA', async () => {
    await render([
      agreement({ id: 's-1', kind: 'ECLA', pdfAvailable: false, companyName: 'Acme', claGroupId: 'g-1', claManager: true, foundationSfid: 'found-1' }),
      agreement({ id: 's-2', kind: 'ECLA', pdfAvailable: false, companyName: 'Globex', claGroupId: 'g-2', claManager: true, foundationSfid: 'found-2' }),
    ]);

    // Both items are on the first paint — nothing is awaited, so no row can lag another.
    expect(menuItems('s-1').map((item) => item.label)).toContain('Manage in Company Lens');
    expect(menuItems('s-2').map((item) => item.label)).toContain('Manage in Company Lens');
    expect(getClaManagersSpy).not.toHaveBeenCalled();
  });

  it('keeps a stable menu model across change detection so the popup can open on the first click', async () => {
    await render([agreement({ id: 's-icla', kind: 'ICLA', pdfAvailable: true })]);

    const first = menuItems('s-icla');
    fixture.detectChanges();
    expect(menuItems('s-icla')).toBe(first);
  });

  it('closes other row menus when opening a kebab', async () => {
    await render([
      agreement({ id: 's-a', kind: 'ECLA', pdfAvailable: false, companyName: 'Acme' }),
      agreement({ id: 's-b', kind: 'ECLA', pdfAvailable: false, companyName: 'Acme' }),
    ]);

    const menuA = rowMenu('s-a');
    const menuB = rowMenu('s-b');
    if (!menuA || !menuB) {
      throw new Error('expected both row menus');
    }

    const hideA = vi.spyOn(menuA, 'hide');
    const hideB = vi.spyOn(menuB, 'hide');
    const component = fixture.componentInstance as unknown as {
      toggleRowMenu: (event: Event, menu: MenuComponent) => void;
    };
    component.toggleRowMenu(new MouseEvent('click'), menuB);

    expect(hideA).toHaveBeenCalled();
    expect(hideB).not.toHaveBeenCalled();
  });

  it('does not render a placeholder Invalidate item', async () => {
    await render([
      agreement({ id: 's-icla', kind: 'ICLA', pdfAvailable: true }),
      agreement({ id: 's-ecla', kind: 'ECLA', pdfAvailable: false, status: 'needs_attention' }),
      agreement({ id: 's-inv', status: 'invalidated', pdfAvailable: false }),
    ]);

    const labels = ['s-icla', 's-ecla', 's-inv'].flatMap((id) => (rowMenu(id)?.model() ?? []).map((item) => item.label ?? ''));
    expect(labels.some((label) => /invalidate/i.test(label))).toBe(false);
  });

  it('renders no actions trigger on an ICLA row with no retrievable document', async () => {
    await render([
      agreement({ id: 's-no-pdf', kind: 'ICLA', pdfAvailable: false }),
      agreement({ id: 's-pdf', kind: 'ICLA', pdfAvailable: true }),
      agreement({ id: 's-ecla', kind: 'ECLA', pdfAvailable: false, companyName: 'Acme' }),
    ]);

    // The row still lists; only its ⋮ is withheld. An always-rendered trigger is clickable and
    // opens an empty overlay, which reads as a broken menu rather than "nothing to offer here".
    expect(fixture.nativeElement.querySelector('[data-testid="agreement-row-s-no-pdf"]')).toBeTruthy();
    expect(actionsTrigger('s-no-pdf')).toBeNull();
    expect(rowMenu('s-no-pdf')).toBeNull();

    // Rows that do have an item keep the trigger — including the ECLA explanation item.
    expect(actionsTrigger('s-pdf')).not.toBeNull();
    expect(actionsTrigger('s-ecla')).not.toBeNull();
  });

  it('renders no actions trigger on a revoked row', async () => {
    await render([agreement({ id: 's-rev', kind: 'ECLA', status: 'revoked', pdfAvailable: false, companyName: 'Acme' })]);

    // A revoked row is read-only, and without this it would take the ECLA fallback and tell
    // someone whose employer failed sanctions screening that a Corporate CLA still covers them.
    expect(fixture.nativeElement.querySelector('[data-testid="agreement-row-s-rev"]')).toBeTruthy();
    expect(actionsTrigger('s-rev')).toBeNull();
    expect(rowMenu('s-rev')).toBeNull();
  });

  it('keeps Request Removal on an invalidated ECLA — that row is not in the prototype', async () => {
    await render([agreement({ id: 's-inv-ecla', kind: 'ECLA', status: 'invalidated', pdfAvailable: false, companyName: 'Acme' })]);

    expect(menuItems('s-inv-ecla').map((item) => item.label)).toEqual([eclaDownloadLabel, 'Request Removal']);
    expect(menuItems('s-inv-ecla')[0].disabled).toBe(true);
  });

  function signedAs(id: string): HTMLElement | null {
    return fixture.nativeElement.querySelector(`[data-testid="agreement-signed-as-${id}"]`);
  }

  function signedOn(id: string): HTMLElement | null {
    return fixture.nativeElement.querySelector(`[data-testid="agreement-signed-on-${id}"]`);
  }

  it('renders Signed as {identity} (GitHub) / (GitLab) / (Gerrit) under the date', async () => {
    await render([
      agreement({ id: 's-gh', signedVia: 'github', signedAs: 'jellis' }),
      agreement({ id: 's-gl', signedVia: 'gitlab', signedAs: 'jellis' }),
      agreement({ id: 's-email', signedVia: 'gerrit', signedAs: 'jellis@acme-motors.example' }),
    ]);

    expect(signedAs('s-gh')?.textContent?.trim()).toBe('Signed as jellis (GitHub)');
    expect(signedAs('s-gl')?.textContent?.trim()).toBe('Signed as jellis (GitLab)');
    expect(signedAs('s-email')?.textContent?.trim()).toBe('Signed as jellis@acme-motors.example (Gerrit)');
    expect(headers()).toEqual(['Project', 'Type', 'Status', 'Signed', 'Actions']);
  });

  it('still shows the identity line on Revoked and Invalidated rows', async () => {
    await render([
      agreement({ id: 's-rev', kind: 'ECLA', status: 'revoked', pdfAvailable: false, companyName: 'Acme', signedVia: 'github', signedAs: 'jellis' }),
      agreement({ id: 's-inv', kind: 'ICLA', status: 'invalidated', pdfAvailable: true, signedVia: 'github', signedAs: 'jellis' }),
    ]);

    expect(signedAs('s-rev')?.textContent?.trim()).toBe('Signed as jellis (GitHub)');
    expect(signedAs('s-inv')?.textContent?.trim()).toBe('Signed as jellis (GitHub)');
    expect(actionsTrigger('s-rev')).toBeNull();
    expect(actionsTrigger('s-inv')).toBeNull();
  });

  it('renders no actions trigger on an invalidated ICLA even when a document exists', async () => {
    await render([agreement({ id: 's-inv', kind: 'ICLA', status: 'invalidated', pdfAvailable: true })]);

    expect(fixture.nativeElement.querySelector('[data-testid="agreement-row-s-inv"]')).toBeTruthy();
    expect(actionsTrigger('s-inv')).toBeNull();
    expect(rowMenu('s-inv')).toBeNull();
  });

  it('omits the identity line when the producer sent no identity', async () => {
    await render([
      agreement({ id: 's-none' }),
      agreement({ id: 's-blank', signedVia: 'github', signedAs: '   ' }),
      agreement({ id: 's-via-only', signedVia: 'github' }),
      agreement({ id: 's-as-only', signedAs: 'jellis' }),
    ]);

    expect(signedAs('s-none')).toBeNull();
    expect(signedAs('s-blank')).toBeNull();
    expect(signedAs('s-via-only')).toBeNull();
    expect(signedAs('s-as-only')?.textContent?.trim()).toBe('Signed as jellis');
    expect(signedAs('s-as-only')?.tagName.toLowerCase()).not.toBe('a');
  });

  it('renders an em dash when signedOn is empty or unparseable', async () => {
    await render([agreement({ id: 's-empty', signedOn: '' }), agreement({ id: 's-bad', signedOn: 'not-a-date' })]);

    expect(signedOn('s-empty')?.textContent?.trim()).toBe('—');
    expect(signedOn('s-bad')?.textContent?.trim()).toBe('—');
  });
});

/**
 * Covers the Sign CLA hand-off entry point (#1251), the identity step that now sits inside it
 * (#1252), and the routing of both by the selected CLA group's source (#2002).
 *
 * Each picker is a dynamic dialog with its own spec; what matters here is the orchestration —
 * that the action is offered only when it can succeed, that every list reaches the step
 * whatever its length, that the step is reached for every source, that the address navigated to
 * is the one the CLA backend returned rather than one assembled here, and that a refusal ends
 * the flow rather than quietly picking another identity. The template is rendered rather than
 * overridden, because whether the action is offered at all is a template condition.
 */
describe('ProfileClasComponent — Sign CLA hand-off and identity selection (#1251, #1252, #2002)', () => {
  const CLA_GROUP: ClaGroupOption = { claGroupId: 'cg-1', projectName: 'Venus test', matchTypes: ['project'], organizations: [] };
  const SEARCH_RESULTS: ClaGroupSearchResponse = { searchTerm: 'venus', resultCount: 1, truncated: false, results: [CLA_GROUP] };
  const VIEWER_USERNAME = 'jdoe';
  const EMPTY_CLAS: MyClasResponse = { agreements: [], identity: { matchedUserIds: 1, unmatched: false, githubLinked: true } };
  const HOME = 'https://app.dev.lfx.dev/profile/clas';
  const ORIGIN = 'https://app.dev.lfx.dev';
  /** Composed by the CLA backend and returned on the prepare, never assembled in this app. */
  const SIGN_URL = 'https://easycla.dev.communitybridge.org/#/cla/project/cg-1/user/u-1?redirect=enc';
  /** The CLA backend's own 403 prose — the single string a refusal is explained with (FR-007). */
  const OWNERSHIP_REFUSAL = 'the provided identity does not belong to the authenticated user';

  const ONE_ACCOUNT: GithubAccountOptions = { accounts: [{ githubId: '12345', githubUsername: 'octocat' }] };
  const TWO_ACCOUNTS: GithubAccountOptions = {
    accounts: [
      { githubId: '12345', githubUsername: 'octocat' },
      { githubId: '67890', githubUsername: 'hubot' },
    ],
  };
  const PREPARED: PrepareSignResponse = { userId: 'u-1', signUrl: SIGN_URL, githubId: '12345', githubUsername: 'octocat', skippedIdentities: [] };

  let location: { href: string; origin: string };
  let messageAdd: ReturnType<typeof vi.fn>;
  let getGithubAccounts: ReturnType<typeof vi.fn>;
  let prepareSign: ReturnType<typeof vi.fn>;
  let buildSignUrlFor: ReturnType<typeof vi.fn>;
  let open: ReturnType<typeof vi.fn>;
  let navigate: ReturnType<typeof vi.fn>;

  /** Records dialog opens in order, so "which dialog, and was it opened at all" is assertable. */
  let opened: unknown[];
  /** Records what each dialog was opened with, so the identity step's inputs are assertable. */
  let openedWith: {
    component: unknown;
    config: { header?: string; data?: SignIdentityDialogData | ClaGroupSelectDialogData | SignContractTypeDialogData };
  }[];
  /**
   * Manual control of the identity step's teardown, under `stepIdentityTeardown`.
   *
   * `onClose` and `onDestroy` are one event apart in PrimeNG but a whole leave animation apart in
   * time, and the scroll lock is dropped at the end of it. Emitting both from `of()` collapses
   * that distance, so a step reopened from `onClose` — the bug — passes as readily as one that
   * waits. Separate subjects keep them tellable apart.
   */
  let identitySteps: { close: Subject<unknown>; destroy: Subject<unknown> };

  async function setup(
    options: {
      impersonating?: boolean;
      accounts?: () => Observable<GithubAccountOptions>;
      prepare?: () => Observable<PrepareSignResponse>;
      closesWith?: ClaGroupOption | null;
      accountClosesWith?: SignIdentitySelectResult | null;
      dismissGroup?: 'close' | 'destroy' | 'hold';
      dismissAccount?: 'close' | 'destroy' | 'hold';
      /**
       * Drives the identity step's `onClose` and `onDestroy` from `identitySteps` instead of
       * emitting both at once, so which of the two a follow-on step waits for is assertable.
       */
      stepIdentityTeardown?: boolean;
      /** Linked organizations on the selected group — the sole input to the routing decision. */
      organizations?: ClaGroupOrg[];
      iclaEnabled?: boolean;
      cclaEnabled?: boolean;
      viewerUsername?: string | null;
      contractTypeClosesWith?: SignContractTypeSelectResult | null;
      dismissContractType?: 'close' | 'destroy' | 'hold';
      /** Loaded My CLAs list handed to the group picker (#1914). */
      agreements?: MyClaAgreement[];
      /** Leaves the My CLAs request unresolved, so the loading state is assertable (#1914). */
      pending?: boolean;
      /** Fails the My CLAs request, so the load-failure state is assertable (#1914). */
      failed?: boolean;
    } = {}
  ): Promise<ComponentFixture<ProfileClasComponent>> {
    location = { href: HOME, origin: ORIGIN };
    messageAdd = vi.fn();
    opened = [];
    openedWith = [];
    identitySteps = { close: new Subject<unknown>(), destroy: new Subject<unknown>() };
    getGithubAccounts = vi.fn(options.accounts ?? (() => of(TWO_ACCOUNTS)));
    prepareSign = vi.fn(options.prepare ?? (() => of(PREPARED)));
    // Kept on the stub purely so a regression to client-side URL construction is assertable
    // rather than a bare TypeError. Production must never reach it (FR-004).
    buildSignUrlFor = vi.fn(() => SIGN_URL);

    const selectedGroup: ClaGroupOption = {
      ...CLA_GROUP,
      organizations: options.organizations ?? [],
      iclaEnabled: options.iclaEnabled ?? true,
      cclaEnabled: options.cclaEnabled ?? false,
    };

    open = vi.fn((component: unknown, config?: { header?: string; data?: SignIdentityDialogData | ClaGroupSelectDialogData | SignContractTypeDialogData }) => {
      opened.push(component);
      openedWith.push({ component, config: config ?? {} });
      if (component === SignIdentitySelectComponent) {
        if (options.stepIdentityTeardown) {
          return { onClose: identitySteps.close.asObservable(), onDestroy: identitySteps.destroy.asObservable() };
        }
        return dialogEvents(
          'accountClosesWith' in options ? options.accountClosesWith : { kind: 'github', githubId: '12345' },
          options.dismissAccount ?? 'close'
        );
      }
      if (component === SignContractTypeSelectComponent) {
        return dialogEvents(
          'contractTypeClosesWith' in options ? options.contractTypeClosesWith : { contractType: 'individual' },
          options.dismissContractType ?? 'close'
        );
      }
      if (component === GitlabUnsupportedComponent) {
        return dialogEvents(null, 'close');
      }
      return dialogEvents('closesWith' in options ? options.closesWith : selectedGroup, options.dismissGroup ?? 'close');
    });

    TestBed.configureTestingModule({
      imports: [ProfileClasComponent],
      providers: [
        provideRouter([]),
        // PrimeNG's message/dialog use synthetic animations; the app provides them at bootstrap.
        provideNoopAnimations(),
        { provide: PLATFORM_ID, useValue: 'browser' },
        // Only `location` is swapped. TestBed renders through DOCUMENT, so replacing it wholesale
        // breaks the fixture; jsdom also refuses a direct `document.location` assignment. Methods
        // are bound to the real document — called on the proxy they would fail on internal slots.
        {
          provide: DOCUMENT,
          useFactory: () =>
            new Proxy(globalThis.document, {
              get: (target, prop) => {
                if (prop === 'location') return location;
                const value = Reflect.get(target, prop);
                return typeof value === 'function' ? value.bind(target) : value;
              },
            }),
        },
        {
          provide: UserService,
          useValue: {
            impersonating: signal(options.impersonating ?? false),
            viewerUsername: signal('viewerUsername' in options ? options.viewerUsername : VIEWER_USERNAME),
          },
        },
        {
          provide: MyClasService,
          useValue: {
            getMyClas: vi.fn(() => {
              if (options.pending) return NEVER;
              if (options.failed) return throwError(() => new Error('my CLAs unavailable'));
              return of(options.agreements ? { ...EMPTY_CLAS, agreements: options.agreements } : EMPTY_CLAS);
            }),
            getPdfUrl: vi.fn(),
            getClaGroupOptions: vi.fn(() => of({ ...SEARCH_RESULTS, results: [selectedGroup] })),
            getGithubAccounts,
            prepareSign,
            buildSignUrlFor,
            getClaManagers: vi.fn((id: string) => of({ signatureId: id, managers: [], resultCount: 0 })),
          },
        },
      ],
    });
    TestBed.overrideProvider(MessageService, { useValue: { add: messageAdd, addAll: vi.fn(), clear: vi.fn(), messageObserver: of(), clearObserver: of() } });
    TestBed.overrideProvider(DialogService, { useValue: { open } });

    const fixture = TestBed.createComponent(ProfileClasComponent);
    navigate = vi.fn(() => Promise.resolve(true));
    TestBed.inject(Router).navigate = navigate as never;
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture;
  }

  function query(fixture: ComponentFixture<ProfileClasComponent>, testId: string): HTMLElement | null {
    return fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  }

  /** The real `<button>` inside `<lfx-button>` — where `disabled` and `aria-label` land. */
  function signButton(fixture: ComponentFixture<ProfileClasComponent>): HTMLButtonElement | null {
    return query(fixture, 'sign-cla-action')?.querySelector<HTMLButtonElement>('button') ?? null;
  }

  /** Runs the whole flow from the entry point, as a click would. */
  async function sign(fixture: ComponentFixture<ProfileClasComponent>): Promise<void> {
    (fixture.componentInstance as any).openSignDialog();
    await fixture.whenStable();
  }

  /** Rejects the prepare the way the BFF surfaces an upstream refusal: a status and a message. */
  function refusedWith(status: number, message: string): () => Observable<PrepareSignResponse> {
    return () => throwError(() => ({ status, error: { error: message, code: status === 403 ? 'FORBIDDEN' : 'UPSTREAM_ERROR' } }));
  }

  function dialogEvents(closeValue: unknown, dismiss: 'close' | 'destroy' | 'hold'): { onClose: Observable<unknown>; onDestroy: Observable<unknown> } {
    if (dismiss === 'hold') {
      return { onClose: EMPTY, onDestroy: EMPTY };
    }
    if (dismiss === 'destroy') {
      return { onClose: EMPTY, onDestroy: of(undefined) };
    }
    return { onClose: of(closeValue), onDestroy: of(undefined) };
  }

  function isStarting(fixture: ComponentFixture<ProfileClasComponent>): boolean {
    return (fixture.componentInstance as any).starting();
  }

  beforeEach(() => {
    TestBed.resetTestingModule();
  });

  it('offers the Sign CLA action in a normal session', async () => {
    const fixture = await setup();

    expect(query(fixture, 'sign-cla-action')).not.toBeNull();
    expect(signButton(fixture)?.disabled).toBe(false);
    expect(signButton(fixture)?.getAttribute('aria-label')).toBeNull();
  });

  it('renders Sign CLA disabled, not hidden, while impersonating (#1894)', async () => {
    const fixture = await setup({ impersonating: true });

    // Visible and greyed rather than absent, so the administrator can see the action exists and
    // read why it is unavailable — the same treatment as every other impersonation-blocked
    // control on the profile. The server is still the guard.
    expect(query(fixture, 'sign-cla-action')).not.toBeNull();
    expect(signButton(fixture)?.disabled).toBe(true);
    expect(signButton(fixture)?.getAttribute('aria-label')).toBe('Sign CLA — unavailable while impersonating another user');
  });

  it('opens no picker when Sign CLA is reached while impersonating', async () => {
    const fixture = await setup({ impersonating: true });

    signButton(fixture)?.click();
    await fixture.whenStable();
    expect(opened).toEqual([]);

    // Guarded in the method too, not only on the button: now that the button is rendered, a
    // keyboard or programmatic activation can reach `openSignDialog` directly.
    await sign(fixture);
    expect(opened).toEqual([]);
    expect(prepareSign).not.toHaveBeenCalled();
  });

  it('opens the picker through DialogService rather than a template dialog', async () => {
    const fixture = await setup();

    query(fixture, 'sign-cla-action')?.querySelector('button')?.click();
    await fixture.whenStable();

    // The frontend checklist forbids <p-dialog> in feature templates; a regression to one would
    // still open a dialog, so assert the mechanism rather than the visible result.
    expect(open).toHaveBeenCalled();
    expect(opened[0]).toBe(ClaGroupSelectComponent);
    expect(fixture.nativeElement.querySelector('p-dialog')).toBeNull();
  });

  it('hands the loaded agreements to the picker so it can tag already-signed groups', async () => {
    const alreadyHeld: MyClaAgreement = {
      id: 's1',
      kind: 'ICLA',
      claGroupName: 'Venus',
      claGroupId: 'cg-1',
      signedOn: '2022-01-01',
      status: 'valid',
      pdfAvailable: true,
    };
    const fixture = await setup({ agreements: [alreadyHeld], dismissGroup: 'hold' });

    await sign(fixture);

    const groupOpen = openedWith.find((entry) => entry.component === ClaGroupSelectComponent);
    expect(groupOpen?.config.data).toEqual({ agreements: [alreadyHeld] });
  });

  it('carries what they already hold for the chosen group into the identity step (#1914)', async () => {
    const alreadyHeld: MyClaAgreement = {
      id: 's1',
      kind: 'ICLA',
      claGroupName: 'Venus',
      claGroupId: CLA_GROUP.claGroupId,
      signedOn: '2022-01-01',
      status: 'valid',
      pdfAvailable: true,
      signedVia: 'github',
      signedAs: 'jellis',
    };
    const otherGroup: MyClaAgreement = { ...alreadyHeld, id: 's2', claGroupId: 'cg-other' };
    const fixture = await setup({ agreements: [alreadyHeld, otherGroup] });

    await sign(fixture);

    // The group they picked, not their whole list: the step grays out identities, and an
    // agreement on a different CLA group says nothing about this one.
    expect(identityStepData()?.claGroupAgreements).toEqual([alreadyHeld]);
    expect(identityStepData()?.iclaEnabled).toBe(true);
    expect(identityStepData()?.cclaEnabled).toBe(false);
  });

  it('forwards the chosen group enablement flags into the identity step', async () => {
    const fixture = await setup({ iclaEnabled: true, cclaEnabled: true });

    await sign(fixture);

    expect(identityStepData()?.iclaEnabled).toBe(true);
    expect(identityStepData()?.cclaEnabled).toBe(true);
  });

  it('leaves the identity step nothing to gray out when the group is new to them', async () => {
    const fixture = await setup({ agreements: [] });

    await sign(fixture);

    expect(identityStepData()?.claGroupAgreements).toBeUndefined();
  });

  it('does not open the picker until the CLA list has loaded', async () => {
    const fixture = await setup({ pending: true });

    await sign(fixture);

    expect(open).not.toHaveBeenCalled();
  });

  it('does not open the picker when the CLA list failed to load', async () => {
    // A failed load and having signed nothing both present as an empty list, so opening here
    // would tag no group and gray out no identity — the duplicate signing this change prevents.
    const fixture = await setup({ failed: true });

    await sign(fixture);

    expect(open).not.toHaveBeenCalled();
  });

  it('does nothing when the contributor backs out of the project picker', async () => {
    const fixture = await setup({ closesWith: null });

    await sign(fixture);

    expect(getGithubAccounts).not.toHaveBeenCalled();
    expect(prepareSign).not.toHaveBeenCalled();
    expect(location.href).toBe(HOME);
    expect(isStarting(fixture)).toBe(false);
  });

  it('releases Sign CLA when the project picker is destroyed without onClose (header X)', async () => {
    const fixture = await setup({ dismissGroup: 'destroy' });

    await sign(fixture);
    await Promise.resolve();

    expect(getGithubAccounts).not.toHaveBeenCalled();
    expect(prepareSign).not.toHaveBeenCalled();
    expect(isStarting(fixture)).toBe(false);

    await sign(fixture);
    await Promise.resolve();
    expect(opened.filter((component) => component === ClaGroupSelectComponent)).toHaveLength(2);
  });

  it('does not spin Sign CLA while the project picker is still open', async () => {
    const fixture = await setup({ dismissGroup: 'hold' });

    await sign(fixture);

    expect(isStarting(fixture)).toBe(false);
    expect(getGithubAccounts).not.toHaveBeenCalled();

    await sign(fixture);
    expect(opened.filter((component) => component === ClaGroupSelectComponent)).toHaveLength(1);
  });

  // --- Cardinality ----------------------------------------------------------

  it('asks which account to sign as when several are linked', async () => {
    const fixture = await setup({ accounts: () => of(TWO_ACCOUNTS) });

    await sign(fixture);

    expect(opened).toContain(SignIdentitySelectComponent);
    expect(open.mock.calls.at(-1)?.[1]).toMatchObject({ data: { accounts: TWO_ACCOUNTS.accounts } });
    // The account number and the confirmed group, and nothing else. The handle and the return
    // address are the server's to supply, so sending either from here could only contradict it.
    expect(prepareSign).toHaveBeenCalledWith({ githubId: '12345', claGroupId: 'cg-1' });
  });

  it('submits the account chosen, not the first one listed', async () => {
    const fixture = await setup({ accounts: () => of(TWO_ACCOUNTS), accountClosesWith: { kind: 'github', githubId: '67890' } });

    await sign(fixture);

    expect(prepareSign).toHaveBeenCalledWith({ githubId: '67890', claGroupId: 'cg-1' });
  });

  it('does not submit an account that is not in the served list', async () => {
    const fixture = await setup({ accounts: () => of(TWO_ACCOUNTS), accountClosesWith: { kind: 'github', githubId: '99999' } });

    await sign(fixture);

    // The served list is what this layer matched the pick against; an account from anywhere
    // else names something the contributor was never shown.
    expect(prepareSign).not.toHaveBeenCalled();
    expect(location.href).toBe(HOME);
  });

  it('asks which account to sign as when exactly one is linked', async () => {
    const fixture = await setup({ accounts: () => of(ONE_ACCOUNT) });

    await sign(fixture);

    // A list of one still names the identity the signature will be recorded against, which is
    // what the step is for — so it is served the account rather than the account being assumed.
    expect(opened).toContain(SignIdentitySelectComponent);
    expect(open.mock.calls.at(-1)?.[1]).toMatchObject({ data: { accounts: ONE_ACCOUNT.accounts } });
    expect(prepareSign).toHaveBeenCalledWith({ githubId: '12345', claGroupId: 'cg-1' });
    expect(location.href).toBe(SIGN_URL);
  });

  it('prepares nothing when the sole linked account is not confirmed', async () => {
    const fixture = await setup({ accounts: () => of(ONE_ACCOUNT), accountClosesWith: null });

    await sign(fixture);

    // Showing the step and ignoring its outcome would satisfy "a picker appears" while still
    // signing as an account nobody confirmed. The confirmation, not the render, is the gate.
    expect(prepareSign).not.toHaveBeenCalled();
    expect(location.href).toBe(HOME);
    expect(isStarting(fixture)).toBe(false);
  });

  it('opens the picker on its empty state when no account is linked (#1917)', async () => {
    const fixture = await setup({ accounts: () => of({ accounts: [] }), accountClosesWith: null });

    await sign(fixture);

    // The picker is opened and served the empty list rather than being skipped for a redirect.
    // Stopping the contributor where they are is what keeps the CLA group they already chose.
    expect(opened).toContain(SignIdentitySelectComponent);
    expect(open.mock.calls.at(-1)?.[1]).toMatchObject({ data: { accounts: [] } });
    expect(prepareSign).not.toHaveBeenCalled();
    expect(location.href).toBe(HOME);
    expect(isStarting(fixture)).toBe(false);
  });

  it('goes to Identities when the empty state asks for it', async () => {
    const fixture = await setup({ accounts: () => of({ accounts: [] }), accountClosesWith: { linkAccounts: true } });

    await sign(fixture);

    expect(navigate).toHaveBeenCalledWith(['/profile/identities']);
    expect(prepareSign).not.toHaveBeenCalled();
    // No toast on the way out: the empty state they acted on already said this, and repeating it
    // on arrival reads as an error report for something that went right.
    expect(messageAdd).not.toHaveBeenCalled();
  });

  it('stays put when the empty state is dismissed rather than acted on', async () => {
    const fixture = await setup({ accounts: () => of({ accounts: [] }), accountClosesWith: null });

    await sign(fixture);

    // Dismissing and asking to link both leave the picker with no account chosen. Navigating on
    // either would move a contributor who only wanted to close the dialog.
    expect(navigate).not.toHaveBeenCalled();
    expect(location.href).toBe(HOME);
  });

  it('treats an account-list failure as a failure, not as zero accounts', async () => {
    const fixture = await setup({ accounts: () => throwError(() => new Error('identity lookup failed')) });

    await sign(fixture);

    // Treating this as zero accounts would put the contributor in front of the empty state,
    // telling someone who does have a linked account to go connect one — asking them to fix
    // something that is not broken.
    expect(navigate).not.toHaveBeenCalled();
    expect(messageAdd).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error' }));
    expect(location.href).toBe(HOME);
  });

  it('does nothing when the contributor backs out of the account picker', async () => {
    const fixture = await setup({ accountClosesWith: null });

    await sign(fixture);

    expect(prepareSign).not.toHaveBeenCalled();
    expect(location.href).toBe(HOME);
    expect(isStarting(fixture)).toBe(false);
  });

  it('releases Sign CLA when the account picker is destroyed without onClose (header X)', async () => {
    const fixture = await setup({ dismissAccount: 'destroy' });

    await sign(fixture);
    await Promise.resolve();

    expect(prepareSign).not.toHaveBeenCalled();
    expect(isStarting(fixture)).toBe(false);
    expect(location.href).toBe(HOME);

    await sign(fixture);
    await Promise.resolve();
    expect(opened.filter((component) => component === ClaGroupSelectComponent)).toHaveLength(2);
  });

  it('does not spin Sign CLA while the account picker is still open', async () => {
    const fixture = await setup({ dismissAccount: 'hold' });

    await sign(fixture);

    expect(opened).toContain(SignIdentitySelectComponent);
    expect(isStarting(fixture)).toBe(false);
    expect(prepareSign).not.toHaveBeenCalled();

    await sign(fixture);
    expect(opened.filter((component) => component === ClaGroupSelectComponent)).toHaveLength(1);
  });

  // --- Where the hand-off address comes from (FR-004, FR-006) ---------------

  it('waits for the prepared session before leaving the page', async () => {
    const pending = new Subject<PrepareSignResponse>();
    const fixture = await setup({ prepare: () => pending.asObservable() });

    await sign(fixture);

    expect(location.href).toBe(HOME);

    pending.next(PREPARED);
    await fixture.whenStable();

    expect(location.href).toBe(SIGN_URL);
  });

  it('navigates to the address the CLA backend returned, never one assembled here', async () => {
    const fixture = await setup();

    await sign(fixture);

    // Assembling the Console path from a console base, the group id and the user id would ignore
    // the signing session the prepare just opened, and any later change upstream to that URL.
    expect(buildSignUrlFor).not.toHaveBeenCalled();
    // Same tab, not a new one: the Console returns the contributor here afterwards.
    expect(location.href).toBe(SIGN_URL);
  });

  it.each(['javascript:alert(1)', ' javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'http://evil.example', ''])(
    'never navigates to a prepared address of %p, and reports a failed prepare',
    async (signUrl) => {
      const fixture = await setup({ prepare: () => of({ ...PREPARED, signUrl }) });

      await sign(fixture);

      expect(location.href).toBe(HOME);
      expect(messageAdd).toHaveBeenCalledWith(
        expect.objectContaining({ severity: 'error', summary: 'Could not start signing', detail: 'We could not open the CLA signing page. Please try again.' })
      );
      expect(isStarting(fixture)).toBe(false);
    }
  );

  it('stops the hand-off when the verified account is not the chosen one', async () => {
    // The picker closes with 12345; the prepare answers with a different account. Upstream is
    // content — both accounts pass an ownership check when both belong to the contributor — so
    // nothing below this layer can notice. Only comparing what came back against what went in
    // catches a signature about to be attributed to an account nobody chose.
    const fixture = await setup({
      accountClosesWith: { kind: 'github', githubId: '12345' },
      prepare: () => of({ ...PREPARED, githubId: '67890', githubUsername: 'hubot' }),
    });

    await sign(fixture);

    expect(location.href).toBe(HOME);
    expect(messageAdd).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', summary: 'Could not start signing' }));
  });

  it('proceeds when the verified account matches, so the check is not merely blocking everything', async () => {
    const fixture = await setup({
      accountClosesWith: { kind: 'github', githubId: '67890' },
      prepare: () => of({ ...PREPARED, githubId: '67890', githubUsername: 'hubot' }),
    });

    await sign(fixture);

    expect(location.href).toBe(SIGN_URL);
  });

  it('does not hand off a success that skipped the chosen account', async () => {
    // A 200 that skipped the pick still opened a session — for whatever identity it did verify.
    // The server refuses this too; the second guard is here because this is the only layer that
    // saw the picker.
    const fixture = await setup({
      accountClosesWith: { kind: 'github', githubId: '12345' },
      prepare: () => of({ ...PREPARED, githubId: '67890', githubUsername: 'hubot', skippedIdentities: ['github-id:12345'] }),
    });

    await sign(fixture);

    expect(location.href).toBe(HOME);
    expect(messageAdd).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', summary: 'Could not start signing' }));
  });

  it('reports a mismatch as a mismatch, not as a failure to open the page', async () => {
    const fixture = await setup({ accountClosesWith: { kind: 'github', githubId: '12345' }, prepare: () => of({ ...PREPARED, githubId: '67890' }) });

    await sign(fixture);

    // Nothing upstream went wrong, so "we could not open the CLA signing page" would be a lie
    // and "try again" is the honest instruction.
    expect(messageAdd).toHaveBeenCalledWith(expect.objectContaining({ detail: expect.stringContaining('stopped before signing') }));
  });

  it('ignores a second hand-off while one is already in flight', async () => {
    const pending = new Subject<GithubAccountOptions>();
    const fixture = await setup({ accounts: () => pending.asObservable() });

    (fixture.componentInstance as any).openSignDialog();
    (fixture.componentInstance as any).openSignDialog();

    expect(getGithubAccounts).toHaveBeenCalledTimes(1);
  });

  // --- Refusals (FR-007) ----------------------------------------------------

  it('refuses without retrying with a different account', async () => {
    const fixture = await setup({ prepare: refusedWith(403, OWNERSHIP_REFUSAL) });

    await sign(fixture);

    // Substituting an account the contributor did not choose is the exact failure this
    // feature removes, so a second prepare must not happen.
    expect(prepareSign).toHaveBeenCalledTimes(1);
    expect(location.href).toBe(HOME);
    expect(messageAdd).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error' }));
  });

  it("explains an ownership refusal in the CLA backend's own words", async () => {
    const fixture = await setup({ prepare: refusedWith(403, OWNERSHIP_REFUSAL) });

    await sign(fixture);

    // The prepare endpoint ships no machine-readable reason, so per-reason copy could only be
    // guessed from this prose. One honest string beats a family of invented ones.
    expect(location.href).toBe(HOME);
    expect(messageAdd).toHaveBeenCalledWith(expect.objectContaining({ summary: 'Could not start signing', detail: OWNERSHIP_REFUSAL }));
  });

  it('shows one message for a refusal, not a reason-coded family', async () => {
    const fixture = await setup({ prepare: refusedWith(403, OWNERSHIP_REFUSAL) });

    await sign(fixture);

    expect(messageAdd).toHaveBeenCalledTimes(1);
  });

  it.each([
    [404, 'cla group not found'],
    [400, 'returnUrl must be an absolute https URL'],
    [502, 'Upstream prepared no usable signing session'],
  ])('does not dress a %i up as an ownership refusal', async (status, message) => {
    const fixture = await setup({ prepare: refusedWith(status, message) });

    await sign(fixture);

    // A missing group and a rejected return address are failures to prepare, not statements
    // about who the contributor is — telling them their identity was rejected would send them
    // to re-link an account that is fine.
    expect(location.href).toBe(HOME);
    const detail = messageAdd.mock.calls[0]?.[0]?.detail as string;
    expect(detail).not.toBe(OWNERSHIP_REFUSAL);
    expect(detail).toContain('We could not open the CLA signing page');
  });

  it('does not route a refusal into account linking', async () => {
    // Account linking is reached only when the contributor asks for it from the picker's empty
    // state, which is a fact about this session rather than an upstream answer. Routing a
    // refusal there would send someone who does have a linked account to fix something that is
    // not broken.
    const fixture = await setup({ prepare: refusedWith(403, OWNERSHIP_REFUSAL) });

    await sign(fixture);

    expect(navigate).not.toHaveBeenCalled();
  });

  it('stays on the page when the prepare fails outright', async () => {
    const fixture = await setup({ prepare: () => throwError(() => new Error('network down')) });

    await sign(fixture);

    // Navigating on a failed prepare would land the contributor on the Console's "invalid user
    // ID" screen, which reads as a broken product rather than a failed call.
    expect(location.href).toBe(HOME);
    expect(messageAdd).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error' }));
  });

  // --- Routing by CLA group source (#2002) ----------------------------------

  function org(source: ClaGroupOrg['source'], name = 'an-org'): ClaGroupOrg {
    return { name, source };
  }

  /** What the identity step was actually served on the last open. */
  function identityStepData(): SignIdentityDialogData | undefined {
    const data = openedWith.filter((entry) => entry.component === SignIdentitySelectComponent).at(-1)?.config.data;
    return data && 'variant' in data ? data : undefined;
  }

  /** What the contract-type step was actually served on the last open. */
  function contractTypeStepData(): SignContractTypeDialogData | undefined {
    const data = openedWith.filter((entry) => entry.component === SignContractTypeSelectComponent).at(-1)?.config.data;
    return data && 'heldKinds' in data ? data : undefined;
  }

  it('keeps a group with no linked organization on the GitHub path', async () => {
    // The regression this whole change is at risk of. An empty organization list means nothing
    // is linked or nothing resolved, not "not GitHub" — and these groups are signable today, so
    // anything inferred from that emptiness breaks something that currently works.
    const fixture = await setup({ organizations: [] });

    await sign(fixture);

    expect(identityStepData()?.variant).toBe('github');
    expect(prepareSign).toHaveBeenCalledWith({ githubId: '12345', claGroupId: 'cg-1' });
    expect(location.href).toBe(SIGN_URL);
  });

  it('leaves a GitHub-linked group exactly as it was', async () => {
    const fixture = await setup({ organizations: [org('github', 'cncf')] });

    await sign(fixture);

    expect(identityStepData()?.variant).toBe('github');
    expect(identityStepData()?.gerritUsername).toBeUndefined();
    expect(prepareSign).toHaveBeenCalledWith({ githubId: '12345', claGroupId: 'cg-1' });
  });

  it('still shows the identity step for a Gerrit-only group', async () => {
    const fixture = await setup({ organizations: [org('gerrit')], accountClosesWith: { kind: 'gerrit' } });

    await sign(fixture);

    // The step is never skipped. A contributor signing under their LF identity is entitled to
    // see that is what is happening before it happens, which a silent redirect would not show.
    expect(opened).toContain(SignIdentitySelectComponent);
    expect(identityStepData()).toMatchObject({ variant: 'gerrit', gerritUsername: VIEWER_USERNAME });
  });

  it('offers the Gerrit identity without asking the server for GitHub accounts', async () => {
    const fixture = await setup({ organizations: [org('gerrit')], accountClosesWith: { kind: 'gerrit' } });

    await sign(fixture);

    // Nothing on this path consults a GitHub account, so fetching them would let a failure to
    // read them block a signature that never needed one.
    expect(getGithubAccounts).not.toHaveBeenCalled();
    expect(identityStepData()?.accounts).toEqual([]);
  });

  it('hands a Gerrit choice to the Console without preparing a signing session', async () => {
    const fixture = await setup({ organizations: [org('gerrit')], accountClosesWith: { kind: 'gerrit' } });

    await sign(fixture);

    // No prepare: that endpoint opens a session keyed on a GitHub account, and the Console's
    // Gerrit route reads neither — it resolves the signer from the LF SSO token instead.
    expect(prepareSign).not.toHaveBeenCalled();
    expect(location.href).toContain('/#/cla/gerrit/project/cg-1/individual');
  });

  it('releases Sign CLA before leaving for the Console', async () => {
    const fixture = await setup({ organizations: [org('gerrit')], accountClosesWith: { kind: 'gerrit' } });

    await sign(fixture);

    // Invisible on the return trip, which is a fresh navigation — but a Back out of the Console
    // can restore this page from bfcache, and a button left spinning ignores clicks until reload.
    expect(location.href).toContain('/#/cla/gerrit/project/cg-1/individual');
    expect(isStarting(fixture)).toBe(false);
  });

  it('gives the Console a return address back to this page', async () => {
    const fixture = await setup({ organizations: [org('gerrit')], accountClosesWith: { kind: 'gerrit' } });

    await sign(fixture);

    // Composed from our own origin rather than taken from a header, and encoded so its own
    // query string cannot merge into the Console's.
    expect(location.href).toContain(`redirect=${encodeURIComponent(HOME)}`);
  });

  it('shows the contract-type step when both ICLA and CCLA are enabled', async () => {
    const fixture = await setup({
      organizations: [org('gerrit')],
      iclaEnabled: true,
      cclaEnabled: true,
      accountClosesWith: { kind: 'gerrit' },
    });

    await sign(fixture);

    expect(opened).toContain(SignContractTypeSelectComponent);
    expect(location.href).toContain('/#/cla/gerrit/project/cg-1/individual');
  });

  it('tells the contract-type step which type the Gerrit identity already holds', async () => {
    // The step is only reached because one type is still unsigned. Without this it offers the
    // type they hold as freely as the one they need, which is the re-sign the gate prevents —
    // and dropping the wiring would otherwise leave every test on both sides of it green.
    const gerritIcla: MyClaAgreement = {
      id: 's1',
      kind: 'ICLA',
      claGroupName: 'Venus',
      claGroupId: CLA_GROUP.claGroupId,
      signedOn: '2022-01-01',
      status: 'valid',
      pdfAvailable: true,
      signedVia: 'gerrit',
      signedAs: 'jellis-lf',
    };
    // A different group, and a GitHub agreement on this one: neither says anything about what
    // this Gerrit identity holds here, so a matcher pointed at the wrong thing fails here.
    const otherGroup: MyClaAgreement = { ...gerritIcla, id: 's2', kind: 'ECLA', claGroupId: 'cg-other', pdfAvailable: false };
    const viaGithub: MyClaAgreement = { ...gerritIcla, id: 's3', kind: 'ECLA', signedVia: 'github', signedAs: 'jellis', pdfAvailable: false };

    const fixture = await setup({
      organizations: [org('gerrit')],
      iclaEnabled: true,
      cclaEnabled: true,
      accountClosesWith: { kind: 'gerrit' },
      contractTypeClosesWith: { contractType: 'corporate' },
      agreements: [gerritIcla, otherGroup, viaGithub],
    });

    await sign(fixture);

    expect(contractTypeStepData()?.heldKinds).toEqual(['ICLA']);
    expect(location.href).toContain('/#/cla/gerrit/project/cg-1/corporate');
  });

  it('leaves the contract-type step nothing to disable when the identity holds nothing', async () => {
    const fixture = await setup({
      organizations: [org('gerrit')],
      iclaEnabled: true,
      cclaEnabled: true,
      accountClosesWith: { kind: 'gerrit' },
      agreements: [],
    });

    await sign(fixture);

    expect(contractTypeStepData()?.heldKinds).toEqual([]);
  });

  it('hands off at corporate when only CCLA is enabled', async () => {
    const fixture = await setup({
      organizations: [org('gerrit')],
      iclaEnabled: false,
      cclaEnabled: true,
      accountClosesWith: { kind: 'gerrit' },
    });

    await sign(fixture);

    expect(opened).not.toContain(SignContractTypeSelectComponent);
    expect(location.href).toContain('/#/cla/gerrit/project/cg-1/corporate');
  });

  it('navigates at corporate when the contributor picks Corporate Contributor', async () => {
    const fixture = await setup({
      organizations: [org('gerrit')],
      iclaEnabled: true,
      cclaEnabled: true,
      accountClosesWith: { kind: 'gerrit' },
      contractTypeClosesWith: { contractType: 'corporate' },
    });

    await sign(fixture);

    expect(location.href).toContain('/#/cla/gerrit/project/cg-1/corporate');
  });

  it('navigates nowhere and releases Sign CLA when the contract-type step is dismissed', async () => {
    const fixture = await setup({
      organizations: [org('gerrit')],
      iclaEnabled: true,
      cclaEnabled: true,
      accountClosesWith: { kind: 'gerrit' },
      contractTypeClosesWith: null,
    });

    await sign(fixture);

    // The identity was confirmed but the agreement type was not. Falling through to `individual`
    // here would sign an agreement the contributor withdrew from choosing, which is #2066 again.
    expect(location.href).toBe(HOME);
    expect(isStarting(fixture)).toBe(false);
  });

  it('releases Sign CLA when the contract-type step is destroyed without onClose (header X)', async () => {
    const fixture = await setup({
      organizations: [org('gerrit')],
      iclaEnabled: true,
      cclaEnabled: true,
      accountClosesWith: { kind: 'gerrit' },
      dismissContractType: 'destroy',
    });

    await sign(fixture);
    await Promise.resolve();

    expect(location.href).toBe(HOME);
    expect(isStarting(fixture)).toBe(false);
  });

  it('waits for the identity step to be torn down before opening the contract-type step', async () => {
    const fixture = await setup({
      organizations: [org('gerrit')],
      iclaEnabled: true,
      cclaEnabled: true,
      stepIdentityTeardown: true,
    });

    await sign(fixture);
    identitySteps.close.next({ kind: 'gerrit' });
    await fixture.whenStable();

    // Closed is not gone. PrimeNG starts the leave animation from this same emission, and its end
    // is what drops `p-overflow-hidden` — so a step opened here has its own scroll lock stripped a
    // moment after it appears, and the page scrolls behind it.
    expect(opened).not.toContain(SignContractTypeSelectComponent);

    // Re-entry stays refused across that gap, asserted through the action rather than the signal
    // behind it: a second Sign CLA here is what would start a parallel hand-off.
    const openedBefore = opened.length;
    (fixture.componentInstance as any).openSignDialog();
    await fixture.whenStable();

    expect(opened).toHaveLength(openedBefore);

    identitySteps.destroy.next(undefined);
    await fixture.whenStable();

    expect(opened).toContain(SignContractTypeSelectComponent);
  });

  it('stops rather than navigating when neither contract type is enabled', async () => {
    const fixture = await setup({
      organizations: [org('gerrit')],
      iclaEnabled: false,
      cclaEnabled: false,
      accountClosesWith: { kind: 'gerrit' },
    });

    await sign(fixture);

    expect(opened).not.toContain(SignContractTypeSelectComponent);
    expect(location.href).toBe(HOME);
    // Asserted word for word. The contributor is being turned away at the last step before a
    // signature, so the message has to say the group is misconfigured and who can fix it —
    // a generic failure would read as a transient glitch worth retrying forever.
    expect(messageAdd).toHaveBeenCalledWith({
      severity: 'error',
      summary: 'Could not start signing',
      detail: 'This CLA group is not configured for individual or corporate signing from here. Contact the project CLA manager.',
    });
  });

  // Blank and absent are one case, not two: the dialog trims before it builds the card, so a
  // username this step accepted but the dialog discards would render a Gerrit header over the
  // GitHub-worded empty state — the wrong-platform copy this flow exists to prevent.
  it.each([
    ['absent', null],
    ['whitespace-only', '   '],
  ])('stops rather than navigating when the Gerrit identity is %s', async (_label, viewerUsername) => {
    const fixture = await setup({ organizations: [org('gerrit')], viewerUsername });

    await sign(fixture);

    // A card with no name on it would be a confirmation of nothing. Only reachable if the
    // session lost the identity it was resolved from, so it is reported rather than rendered.
    expect(opened).not.toContain(SignIdentitySelectComponent);
    expect(location.href).toBe(HOME);
    expect(messageAdd).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error' }));
    expect(isStarting(fixture)).toBe(false);
  });

  it('offers both identities in one step for a group linked to GitHub and Gerrit', async () => {
    const fixture = await setup({ organizations: [org('github', 'cncf'), org('gerrit')] });

    await sign(fixture);

    // One step, not two: a source picker followed by an account picker would ask the
    // contributor to make the same decision twice.
    expect(opened.filter((component) => component === SignIdentitySelectComponent)).toHaveLength(1);
    expect(identityStepData()).toMatchObject({
      variant: 'github-or-gerrit',
      accounts: TWO_ACCOUNTS.accounts,
      gerritUsername: VIEWER_USERNAME,
    });
  });

  it('takes the GitHub route when the GitHub card is chosen on a mixed group', async () => {
    const fixture = await setup({ organizations: [org('github'), org('gerrit')] });

    await sign(fixture);

    // The card decides, not the group. Both routes are open here, so anything that read the
    // group instead would send half the contributors somewhere they did not choose.
    expect(prepareSign).toHaveBeenCalledWith({ githubId: '12345', claGroupId: 'cg-1' });
    expect(location.href).toBe(SIGN_URL);
  });

  it('takes the Gerrit route when the Gerrit card is chosen on the same group', async () => {
    const fixture = await setup({ organizations: [org('github'), org('gerrit')], accountClosesWith: { kind: 'gerrit' } });

    await sign(fixture);

    expect(prepareSign).not.toHaveBeenCalled();
    expect(location.href).toContain('/#/cla/gerrit/project/cg-1/individual');
  });

  it('offers Gerrit rather than the block when a mixed group has no linked GitHub account', async () => {
    const fixture = await setup({
      organizations: [org('github'), org('gerrit')],
      accounts: () => of({ accounts: [] }),
      accountClosesWith: { kind: 'gerrit' },
    });

    await sign(fixture);

    // The sharpest regression in this change. The empty-account block was written when a GitHub
    // account was the only identity there was; left unscoped it would stop a contributor who
    // has a perfectly usable identity for the group they picked.
    expect(identityStepData()).toMatchObject({ variant: 'github-or-gerrit', accounts: [], gerritUsername: VIEWER_USERNAME });
    expect(location.href).toContain('/#/cla/gerrit/project/cg-1/individual');
  });

  it.each([
    ['absent', null],
    ['whitespace-only', '   '],
  ])("falls back to the GitHub step when a mixed group's Gerrit identity is %s", async (_label, viewerUsername) => {
    const fixture = await setup({ organizations: [org('github'), org('gerrit')], viewerUsername });

    await sign(fixture);

    // Still signable through GitHub, so it degrades to that step — copy included — rather than
    // offering a blank card or failing a flow that has a working path through it.
    expect(identityStepData()?.variant).toBe('github');
    expect(identityStepData()?.gerritUsername).toBeUndefined();
    expect(prepareSign).toHaveBeenCalledWith({ githubId: '12345', claGroupId: 'cg-1' });
  });

  it('does not offer GitLab as an identity on a group that also has Gerrit', async () => {
    const fixture = await setup({ organizations: [org('gitlab'), org('gerrit')], accountClosesWith: { kind: 'gerrit' } });

    await sign(fixture);

    expect(opened).not.toContain(GitlabUnsupportedComponent);
    expect(identityStepData()?.variant).toBe('gerrit');
  });

  it('blocks a GitLab-only group with a reason instead of a step it cannot complete', async () => {
    const fixture = await setup({ organizations: [org('gitlab')] });

    await sign(fixture);

    // Not hidden from search and not silently failed: the contributor is stopped at the point
    // they tried, so the group they chose is still chosen and the reason is on screen.
    expect(opened).toContain(GitlabUnsupportedComponent);
    expect(opened).not.toContain(SignIdentitySelectComponent);
    expect(getGithubAccounts).not.toHaveBeenCalled();
    expect(prepareSign).not.toHaveBeenCalled();
    expect(location.href).toBe(HOME);
  });

  it('names GitLab in the block\u2019s header, not just its body', async () => {
    const fixture = await setup({ organizations: [org('gitlab')] });

    await sign(fixture);

    // Asked for in review: every dialog in this flow is titled for what it is about, and this
    // is the one that is entirely about a source. A generic title would leave the platform to
    // the body alone.
    expect(openedWith.filter((entry) => entry.component === GitlabUnsupportedComponent).at(-1)?.config.header).toBe(GITLAB_UNSUPPORTED_HEADER);
    expect(GITLAB_UNSUPPORTED_HEADER).toContain('GitLab');
  });

  it('releases Sign CLA after the GitLab block is dismissed', async () => {
    const fixture = await setup({ organizations: [org('gitlab')] });

    await sign(fixture);

    // Nothing here can succeed, but the contributor can still pick another group — so the
    // action has to come back rather than stay spinning on a dead end.
    expect(isStarting(fixture)).toBe(false);
  });

  it('fails a Gerrit hand-off visibly when the Console address is unusable', async () => {
    const fixture = await setup({ organizations: [org('gerrit')], accountClosesWith: { kind: 'gerrit' } });
    const configured = environment.urls.contributorConsole;
    environment.urls.contributorConsole = '';

    try {
      await sign(fixture);
    } finally {
      environment.urls.contributorConsole = configured;
    }

    // A malformed address resolves against our own origin, taking the contributor to a page
    // that can neither sign anything nor bring them back.
    expect(location.href).toBe(HOME);
    expect(messageAdd).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error' }));
    expect(isStarting(fixture)).toBe(false);
  });
});
