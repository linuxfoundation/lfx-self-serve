// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import type { OrgLensFoundationRow } from '@lfx-one/shared/interfaces';
import { OrgLensNavigationService } from '@services/org-lens-navigation.service';
import { Tooltip } from 'primeng/tooltip';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FoundationRowComponent } from './foundation-row.component';

const row = (rowKind: OrgLensFoundationRow['rowKind'] = 'member'): OrgLensFoundationRow => ({
  foundationId: 'f-1',
  foundationSlug: 'cncf',
  foundationName: 'Example Foundation',
  foundationLogoUrl: null,
  rowKind,
  membershipTierClass: null,
  membershipTierDisplayName: null,
  projectCount: 2,
  badges: { orgRole: 'Member', votingStatus: 'Voting', governanceParticipation: 'Active', governanceAttendancePct: 0.5 },
  governanceSeats: { boardMember: true, committeeMember: false, tacTocMember: false },
  projects: [],
});

describe('FoundationRowComponent navigation', () => {
  let fixture: ComponentFixture<FoundationRowComponent>;
  let navigate: ReturnType<typeof vi.spyOn>;

  const render = async (navigable: boolean, kind: OrgLensFoundationRow['rowKind'] = 'member'): Promise<HTMLElement> => {
    fixture = TestBed.createComponent(FoundationRowComponent);
    fixture.componentRef.setInput('row', row(kind));
    fixture.componentRef.setInput('navigable', navigable);
    fixture.detectChanges();
    await fixture.whenStable();
    return (fixture.nativeElement as HTMLElement).querySelector('tr') as HTMLElement;
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [FoundationRowComponent],
      providers: [provideRouter([]), { provide: OrgLensNavigationService, useValue: { orgLensLink: (...segments: string[]) => ['/company', ...segments] } }],
    });
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });

  it('opens the Memberships page from the row, by click and by keyboard, as before', async () => {
    const tr = await render(true);

    expect(tr.getAttribute('role')).toBe('button');
    tr.click();
    tr.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    expect(navigate).toHaveBeenCalledTimes(2);
    expect(navigate).toHaveBeenCalledWith(['/company', 'memberships']);
  });

  it("opens the row's own company Memberships page when the section names one, by click and by keyboard", async () => {
    fixture = TestBed.createComponent(FoundationRowComponent);
    fixture.componentRef.setInput('row', row('member'));
    fixture.componentRef.setInput('membershipsLink', ['/company', '001000000000003AAA', 'memberships']);
    fixture.detectChanges();
    await fixture.whenStable();
    const tr = (fixture.nativeElement as HTMLElement).querySelector('tr') as HTMLElement;

    tr.click();
    tr.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    expect(navigate).toHaveBeenCalledTimes(2);
    expect(navigate).toHaveBeenCalledWith(['/company', '001000000000003AAA', 'memberships']);
  });

  it('is not a link in the all employee view: no button role, no tab stop, no navigation by click or keyboard', async () => {
    const tr = await render(false);

    expect(tr.getAttribute('role')).toBeNull();
    expect(tr.getAttribute('tabindex')).toBeNull();
    expect(tr.className).toContain('cursor-default');
    tr.click();
    tr.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    expect(navigate).not.toHaveBeenCalled();
  });

  it('keeps the project expansion control working when the row is not navigable', async () => {
    const tr = await render(false);
    const toggled = vi.fn();
    fixture.componentInstance.toggle.subscribe(toggled);

    (tr.querySelector('[data-testid$="-caret"]') as HTMLButtonElement).click();

    expect(toggled).toHaveBeenCalledTimes(1);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('shows the attendance hover on the governance label only, not on the whole cell', async () => {
    await render(true);

    const hosts = fixture.debugElement.queryAll(By.directive(Tooltip)).map((el) => el.nativeElement as HTMLElement);
    const label = (fixture.nativeElement as HTMLElement).querySelector('[data-testid$="-badge-governanceParticipation"]') as HTMLElement;

    expect(hosts).toContain(label);
    expect(hosts).not.toContain(label.parentElement);
  });

  it('never navigates from an outside-LF row', async () => {
    const tr = await render(true, 'outside_lf');

    tr.click();

    expect(navigate).not.toHaveBeenCalled();
  });
});

describe('FoundationRowComponent all employee view columns', () => {
  const render = async (employeeView: boolean, seats: OrgLensFoundationRow['governanceSeats']): Promise<HTMLElement> => {
    TestBed.configureTestingModule({
      imports: [FoundationRowComponent],
      providers: [provideRouter([]), { provide: OrgLensNavigationService, useValue: { orgLensLink: (...segments: string[]) => ['/company', ...segments] } }],
    });
    const fixture = TestBed.createComponent(FoundationRowComponent);
    fixture.componentRef.setInput('row', { ...row('member'), governanceSeats: seats });
    fixture.componentRef.setInput('employeeView', employeeView);
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  };
  const text = (host: HTMLElement, suffix: string): string | undefined => host.querySelector(`[data-testid$="-${suffix}"]`)?.textContent?.trim();

  it('shows Board member and Committee member as Yes or No, and no role, voting or governance badges', async () => {
    const host = await render(true, { boardMember: true, committeeMember: false, tacTocMember: true });

    expect(text(host, 'board-member')).toBe('Yes');
    expect(text(host, 'committee-member')).toBe('No');
    expect(host.querySelector('[data-testid$="-governance"]')).toBeNull();
    expect(host.querySelector('[data-testid$="-badge-votingStatus"]')).toBeNull();
    expect(host.querySelector('[data-testid$="-badge-governanceParticipation"]')).toBeNull();
  });

  it('keeps the governance, voting and participation badges outside the all employee view', async () => {
    const host = await render(false, { boardMember: true, committeeMember: true, tacTocMember: false });

    expect(host.querySelector('[data-testid$="-governance"]')).not.toBeNull();
    expect(host.querySelector('[data-testid$="-board-member"]')).toBeNull();
  });

  it.each([
    [true, false, 'Board member'],
    [false, true, 'TAC/TOC member'],
    [true, true, 'Board member|TAC/TOC member'],
    [false, false, '—'],
  ])('Governance column with board %s and TAC/TOC %s shows %s', async (boardMember, tacTocMember, expected) => {
    // A committee seat alone is not a TAC or TOC seat, so it never adds a tag.
    const host = await render(false, { boardMember, committeeMember: true, tacTocMember });
    const cell = host.querySelector('[data-testid$="-governance"]') as HTMLElement;
    const tags = Array.from(cell.querySelectorAll('span')).map((span) => span.textContent?.trim());

    expect(tags.join('|')).toBe(expected);
  });
});

describe('FoundationRowComponent membership not known (a company with no linked account)', () => {
  const render = async (rowKind: OrgLensFoundationRow['rowKind'], overrides: Partial<OrgLensFoundationRow['badges']> = {}): Promise<HTMLElement> => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [FoundationRowComponent],
      providers: [provideRouter([]), { provide: OrgLensNavigationService, useValue: { orgLensLink: (...segments: string[]) => ['/company', ...segments] } }],
    });
    const fixture = TestBed.createComponent(FoundationRowComponent);
    fixture.componentRef.setInput('row', { ...row(rowKind), badges: { ...row(rowKind).badges, ...overrides } });
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  };
  const unknown = { orgRole: null, votingStatus: null, governanceParticipation: 'Partial', governanceAttendancePct: 0.5 } as const;

  it('never says "Non-member": the subtitle is the "Not available" tag, and Voting Status shows the default dash', async () => {
    const el = await render('lf_membership_unknown', unknown);

    expect(el.textContent).not.toMatch(/non-member/i);
    expect(el.querySelector('[data-testid$="-membership-not-available"]')?.textContent?.trim()).toBe('Not available');
    expect(el.querySelector('[data-testid$="-tier-ribbon"]')).toBeNull();
    expect(el.querySelector('[data-testid$="-badge-votingStatus"]')?.textContent?.trim()).toBe('—');
    expect(el.querySelector('[data-testid$="-badge-governanceParticipation"]')?.textContent?.trim()).toBe('Partial');
  });

  it('leaves an account row exactly as it was: its tier ribbon and its own badges', async () => {
    const el = await render('non_member', { votingStatus: '—' });

    expect(el.querySelector('[data-testid$="-membership-not-available"]')).toBeNull();
    expect(el.querySelector('[data-testid$="-tier-ribbon"]')?.textContent).toContain('Non-member');
    expect(el.querySelector('[data-testid$="-badge-boardMember"]')?.textContent?.trim()).toBe('Board member');
  });
});
