// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ORG_LENS_EMPTY_STATE_COPY } from '@lfx-one/shared/constants';
import { OrgLensEmptyStateActionKind, OrgLensEmptyStateName, OrgLensEmptyStateValues } from '@lfx-one/shared/interfaces';
import { IntercomService } from '@services/intercom.service';
import { MessageService } from 'primeng/api';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { OrgLensEmptyStateComponent } from './org-lens-empty-state.component';

const TEST_ID = 'probe';

function render(state: OrgLensEmptyStateName, values: OrgLensEmptyStateValues = {}): ComponentFixture<OrgLensEmptyStateComponent> {
  const fixture = TestBed.createComponent(OrgLensEmptyStateComponent);
  fixture.componentRef.setInput('state', state);
  fixture.componentRef.setInput('testId', TEST_ID);
  fixture.componentRef.setInput('values', values);
  fixture.detectChanges();
  return fixture;
}

function byTestId(fixture: ComponentFixture<unknown>, suffix: string): HTMLElement | null {
  return (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${TEST_ID}-${suffix}"]`);
}

/** The control each action kind renders — a registry entry naming a kind with no branch here is dead data. */
const CONTROL_BY_KIND: Record<OrgLensEmptyStateActionKind, string> = {
  retry: 'retry',
  'reset-filters': 'reset-filters',
  'org-list': 'org-list',
};

const ORG_LIST = [
  { uid: 'a', name: 'Alpha' },
  { uid: 'b', name: 'Beta' },
];

describe('OrgLensEmptyStateComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), MessageService, { provide: IntercomService, useValue: { show: vi.fn() } }],
    });
  });

  it('renders a control for every primary action in the registry', () => {
    for (const [state, copy] of Object.entries(ORG_LENS_EMPTY_STATE_COPY) as [
      OrgLensEmptyStateName,
      (typeof ORG_LENS_EMPTY_STATE_COPY)[OrgLensEmptyStateName],
    ][]) {
      if (!copy.primary) {
        continue;
      }
      const fixture = render(state, { orgList: ORG_LIST, filterActive: true });
      const suffix = copy.primary.action ? CONTROL_BY_KIND[copy.primary.action] : 'primary';
      expect(byTestId(fixture, suffix), `${state} renders its primary (${suffix})`).not.toBeNull();
      fixture.destroy();
    }
  });

  // #2533 Tokens row: the call to action is an accent text link, not a filled button. Pinned for every
  // registry state so a one-line edit dropping [text] cannot pass silently.
  it('renders every call to action as a text link', () => {
    for (const [state, copy] of Object.entries(ORG_LENS_EMPTY_STATE_COPY) as [
      OrgLensEmptyStateName,
      (typeof ORG_LENS_EMPTY_STATE_COPY)[OrgLensEmptyStateName],
    ][]) {
      if (!copy.primary || copy.primary.action === 'org-list') {
        continue;
      }
      const fixture = render(state, { filterActive: true });
      const suffix = copy.primary.action ? CONTROL_BY_KIND[copy.primary.action] : 'primary';
      const control = byTestId(fixture, suffix)?.querySelector('a, button');
      expect(control?.classList, `${state} renders its call to action as a text link`).toContain('p-button-text');
      fixture.destroy();
    }
  });

  it('renders the held-company list as the wrong-organization primary and emits the pick', () => {
    const fixture = render('wrong-organization', { orgList: ORG_LIST });
    const picked: string[] = [];
    fixture.componentInstance.orgSelected.subscribe((uid) => picked.push(uid));

    expect(byTestId(fixture, 'primary')?.textContent?.trim()).toBe('Your companies');
    expect(byTestId(fixture, 'org-list')?.querySelectorAll('li')).toHaveLength(2);
    // #2533 mockup: the rows come first and the label follows; the label is not a control.
    const list = byTestId(fixture, 'org-list') as HTMLElement;
    const label = byTestId(fixture, 'primary') as HTMLElement;
    expect(list.compareDocumentPosition(label) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(byTestId(fixture, 'primary')?.closest('a, button')).toBeNull();
    byTestId(fixture, 'org-b')?.dispatchEvent(new Event('click'));

    expect(picked).toEqual(['b']);
  });

  // #5447: the only links a Company Lens empty state may carry are the caller's own profile, the documentation,
  // and LFX Insights. A support action — or any control that opens the support messenger — fails here.
  it('offers no support action in any registry state', () => {
    const allowedKinds = new Set<string | undefined>([undefined, 'retry', 'reset-filters', 'org-list']);
    // Only the person's own profile, plus the staff dead end's way back to the Company Lens overview, the
    // roll-up state's way to Memberships (the page swaps in the roll-up's own address through `primaryRoute`), and
    // the CDP no-company state's way back to the Company Lens overview.
    const allowedRoutes: Partial<Record<OrgLensEmptyStateName, string[]>> = {
      'not-found-staff': ['/company/overview'],
      'roll-up-unavailable': ['/company/memberships'],
      'no-company': ['/company/overview'],
    };
    for (const [state, copy] of Object.entries(ORG_LENS_EMPTY_STATE_COPY)) {
      expect(copy.reason, `${state}: reason must not mention support (#5447)`).not.toMatch(/support/i);
      for (const action of [copy.primary, copy.secondary]) {
        if (!action) {
          continue;
        }
        expect(allowedKinds.has(action.action), `${state}: action kind "${action.action}" is not allowed (#5447)`).toBe(true);
        expect(action.label, `${state}: "${action.label}" must not point at support (#5447)`).not.toMatch(/support/i);
        if (action.route) {
          const allowed = allowedRoutes[state as OrgLensEmptyStateName] ?? ['/profile/attributions', '/profile/settings'];
          expect(allowed, `${state}: route ${action.route.join('/')} is not an allowed destination (#5447)`).toContain(action.route.join('/'));
        }
        if (action.href) {
          expect(action.href, `${state}: href must be docs or Insights (#5447)`).toMatch(
            /^(\/docs\/company\/[a-z-]+|https:\/\/insights\.linuxfoundation\.org(\/.*)?)$/
          );
        }
      }
    }
  });

  it('never mounts the support messenger directive', () => {
    for (const state of Object.keys(ORG_LENS_EMPTY_STATE_COPY) as OrgLensEmptyStateName[]) {
      const fixture = render(state, { orgList: ORG_LIST, filterActive: true });
      expect((fixture.nativeElement as HTMLElement).querySelector('[lfxopenintercom], [lfxOpenIntercom]'), `${state} renders no support control`).toBeNull();
      fixture.destroy();
    }
  });

  // A shared component must never render a state with no control: an `org-list` primary with nothing
  // to list promotes the secondary into the primary slot (and does not render it twice).
  it('promotes the secondary when the wrong-organization list is empty', () => {
    const fixture = render('wrong-organization', { orgList: [] });

    expect(byTestId(fixture, 'org-list')).toBeNull();
    const controls = (fixture.nativeElement as HTMLElement).querySelectorAll(`[data-testid="${TEST_ID}-primary"]`);
    expect(controls).toHaveLength(1);
    expect(controls[0].textContent).toContain('How to get access to a company');
    expect(controls[0].tagName).toBe('LFX-BUTTON');
    // The reason must not introduce a list that is not there.
    expect(byTestId(fixture, 'description')?.textContent?.trim()).toBe('This link points to a company that is not on your list.');
    expect(byTestId(render('wrong-organization', { orgList: ORG_LIST }), 'description')?.textContent).toContain('Here is what you do have access to:');
  });

  // #2535: an unrecognised state must never yield a blank page; the closed name set is compile-time only.
  it('falls closed to a generic could-not-load block for an unrecognised state name', () => {
    const fixture = render('not-a-real-state' as OrgLensEmptyStateName);

    expect(byTestId(fixture, 'title')?.textContent?.trim()).toBe('This section could not be loaded');
    expect(byTestId(fixture, 'retry')).not.toBeNull();
    expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('access');
  });

  it('disables the Retry control while the retry is in flight', () => {
    const fixture = TestBed.createComponent(OrgLensEmptyStateComponent);
    fixture.componentRef.setInput('state', 'could-not-load');
    fixture.componentRef.setInput('testId', TEST_ID);
    fixture.componentRef.setInput('retrying', true);
    fixture.detectChanges();

    expect(byTestId(fixture, 'retry')?.querySelector('button')?.disabled).toBe(true);
  });

  it("replaces a route primary's registry route with the caller's primaryRoute, and leaves other primaries alone", () => {
    const routed = TestBed.createComponent(OrgLensEmptyStateComponent);
    routed.componentRef.setInput('state', 'roll-up-unavailable');
    routed.componentRef.setInput('testId', TEST_ID);
    routed.componentRef.setInput('primaryRoute', ['/company', 'family-0014100000RootAAAA', 'memberships']);
    routed.detectChanges();

    expect(byTestId(routed, 'primary')?.querySelector('a')?.getAttribute('href')).toBe('/company/family-0014100000RootAAAA/memberships');

    const retry = TestBed.createComponent(OrgLensEmptyStateComponent);
    retry.componentRef.setInput('state', 'could-not-load');
    retry.componentRef.setInput('testId', TEST_ID);
    retry.componentRef.setInput('primaryRoute', ['/company', 'family-0014100000RootAAAA', 'memberships']);
    retry.detectChanges();

    expect(byTestId(retry, 'retry')).not.toBeNull();
    expect(byTestId(retry, 'primary')).toBeNull();
  });

  // Staff reach any company through switcher search, so their not-found state lists none.
  it('does not list the caller\u2019s companies on the staff not-found state', () => {
    const fixture = render('not-found-staff', { orgList: ORG_LIST });

    expect(byTestId(fixture, 'org-list')).toBeNull();
    expect(byTestId(fixture, 'primary')?.textContent).toContain('Go to Company Lens');
  });

  it('ignores a company list on states that do not render one', () => {
    const fixture = render('no-access', { orgList: ORG_LIST });

    expect(byTestId(fixture, 'org-list')).toBeNull();
  });

  // FR-017 / spec 050 DR-002: an unheld company is never named, whatever the caller passed.
  it('never interpolates the company name into an unheld state', () => {
    for (const state of ['no-access', 'wrong-organization', 'section-no-access', 'section-could-not-verify'] as OrgLensEmptyStateName[]) {
      const fixture = render(state, { orgName: 'Acme Corp' });
      expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('Acme Corp');
      fixture.destroy();
    }
  });

  // #4314 — the caller's own employer, which is not an addressed organization and so is named.
  it("interpolates the caller's employer into the non-member state and offers only the affiliation CTA", () => {
    const fixture = render('affiliated-non-member', { employerName: 'Delta Harbour' });

    expect(byTestId(fixture, 'title')?.textContent?.trim()).toBe('We could not find a Linux Foundation membership for your employer');
    expect(byTestId(fixture, 'description')?.textContent).toContain('You are affiliated with Delta Harbour');
    expect(byTestId(fixture, 'primary')?.textContent).toContain('Update employer affiliation');
    expect(byTestId(fixture, 'contact-support')).toBeNull();
  });

  it('falls back to a generic noun when the employer name is missing, rather than leaving the token visible', () => {
    const text = (render('affiliated-non-member', {}).nativeElement as HTMLElement).textContent ?? '';

    expect(text).toContain('You are affiliated with your employer');
    expect(text).not.toContain('{employerName}');
  });

  // `String.replace` reads `$&`, `` $` ``, `$'` and `$1` out of a replacement *string*, and these
  // values come from outside the component. A callback inserts them verbatim.
  it('inserts a value containing a dollar sequence literally', () => {
    const fixture = render('affiliated-non-member', { employerName: "Acme $& $' $1 Partners" });

    expect(byTestId(fixture, 'description')?.textContent).toContain("You are affiliated with Acme $& $' $1 Partners");
  });

  // One pass over the template: a token inside an inserted value is part of the value, not a token.
  it('does not reinterpret a brace token inside the employer name', () => {
    const fixture = render('affiliated-non-member', { employerName: 'Example {noun} Labs' });

    expect(byTestId(fixture, 'description')?.textContent).toContain('You are affiliated with Example {noun} Labs');
    expect(byTestId(fixture, 'description')?.textContent).not.toContain('Example records Labs');
  });

  it('interpolates the company name, noun and period for a held section', () => {
    const fixture = render('section-empty', { orgName: 'Acme Corp', noun: 'meetings', period: 'the last 30 days' });

    expect(byTestId(fixture, 'title')?.textContent?.trim()).toBe('No meetings in this period');
    expect(byTestId(fixture, 'description')?.textContent).toContain('Acme Corp has no meetings recorded for the last 30 days');
  });

  // FR-013: no selectable period ⇒ the "recorded" wording; no caller-set filter ⇒ no button.
  it('renders the no-period wording and drops the reset button when no filter narrows the section', () => {
    const fixture = render('section-empty', { orgName: 'Acme Corp', noun: 'ROI records', period: null, filterActive: false });

    expect(byTestId(fixture, 'title')?.textContent?.trim()).toBe('No ROI records recorded');
    expect(byTestId(fixture, 'reset-filters')).toBeNull();
  });

  it('renders the correlation reference on the staff-check state and a dash when none is known', () => {
    expect(byTestId(render('staff-check-failed', { correlationId: 'ref-123' }), 'description')?.textContent).toContain('Reference: ref-123');
    expect(byTestId(render('staff-check-failed'), 'description')?.textContent).toContain('Reference: —');
  });

  // FR-002: the reason opens with what Company Lens is on the states a first-time visitor
  // can reach — and nowhere else.
  // The states a caller can reach before ever seeing Company Lens open with what it is (FR-002); #2961 adds
  // the contractor who has no grant, #4225 the employee of a member org who was never granted access,
  // #4314 the employee of a company with no membership. The last two say it in the product's own words
  // ("the Company section of LFX Self-Serve"), so there are two approved openings, and a state that is not
  // first-visit must carry neither. The list of other states is derived, never counted: a count turns every
  // new state added elsewhere into a failure here.
  it('opens the reason with a first-visit sentence only on the first-visit states', () => {
    const firstVisit: OrgLensEmptyStateName[] = ['no-organization', 'no-access', 'contractor-no-grant', 'affiliated-no-grant', 'affiliated-non-member'];
    const openings = ['Company Lens shows', 'The "Company" section of LFX Self-Serve shows'];

    expect(byTestId(render('no-organization'), 'description')?.textContent).toContain('Company Lens shows how a company shows up in open source');
    expect(byTestId(render('no-access'), 'description')?.textContent).toContain("Company Lens shows a company's open source footprint");
    expect(byTestId(render('contractor-no-grant'), 'description')?.textContent).toContain("Company Lens shows a company's open source footprint");
    expect(byTestId(render('affiliated-no-grant'), 'description')?.textContent).toContain(
      'The "Company" section of LFX Self-Serve shows how your company is involved with LF projects'
    );
    expect(byTestId(render('affiliated-non-member', { employerName: 'Acme Corp' }), 'description')?.textContent).toContain(
      'The "Company" section of LFX Self-Serve shows how a company is involved with LF projects'
    );

    const others = (Object.keys(ORG_LENS_EMPTY_STATE_COPY) as OrgLensEmptyStateName[]).filter((name) => !firstVisit.includes(name));
    expect(others.length).toBeGreaterThan(0);
    for (const name of others) {
      const fixture = render(name, { orgList: ORG_LIST, filterActive: true });
      const description = byTestId(fixture, 'description')?.textContent ?? '';
      for (const opening of openings) {
        expect(description, `${name} / ${opening}`).not.toContain(opening);
      }
      fixture.destroy();
    }
  });

  it('emits retry and resetFilters from their controls', () => {
    const retried = vi.fn();
    const reset = vi.fn();
    const retryFixture = render('could-not-load');
    retryFixture.componentInstance.retry.subscribe(retried);
    byTestId(retryFixture, 'retry')?.querySelector('button')?.click();

    const resetFixture = render('section-empty', { filterActive: true });
    resetFixture.componentInstance.resetFilters.subscribe(reset);
    byTestId(resetFixture, 'reset-filters')?.querySelector('button')?.click();

    expect(retried).toHaveBeenCalledTimes(1);
    expect(reset).toHaveBeenCalledTimes(1);
  });
});
