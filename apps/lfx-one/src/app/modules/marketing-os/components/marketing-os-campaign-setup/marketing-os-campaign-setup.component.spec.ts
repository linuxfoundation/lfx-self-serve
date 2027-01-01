// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { MarketingOsPlaybook, MarketingOsPlaybookSource } from '@lfx-one/shared/interfaces';
import { MarketingOsPlaybooksService } from '@services/marketing-os-playbooks.service';
import { MarketingOsService } from '@services/marketing-os.service';
import { of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MARKETING_OS_ROUTES } from '../../marketing-os.routes';
import { MarketingOsCampaignWorkspaceComponent } from '../marketing-os-campaign-workspace/marketing-os-campaign-workspace.component';
import { MarketingOsCampaignSetupComponent } from './marketing-os-campaign-setup.component';

describe('MarketingOsCampaignSetupComponent', () => {
  const event: MarketingOsPlaybook = {
    slug: 'event-launch-campaign',
    title: 'Event Launch Campaign',
    category: 'Events',
    summary: 'Launch an event.',
    anchorDateField: 'event_date',
    inputs: [
      { id: 'event_name', label: 'Event name', type: 'text', required: true },
      { id: 'event_date', label: 'Event date', type: 'date', required: true },
      { id: 'early_bird_cutoff', label: 'Early-bird cutoff (optional)', type: 'date' },
      { id: 'description', label: 'Event description & goals', type: 'textarea', required: true },
      { id: 'source_url', label: 'Source', type: 'url' },
      {
        id: 'source_url_mode',
        label: 'Status',
        type: 'select',
        defaultValue: 'none',
        options: [
          { value: 'none', label: 'None' },
          { value: 'past', label: 'Past' },
        ],
      },
      { id: 'registration_url', label: 'Register', type: 'url' },
      { id: 'registration_goal', label: 'Goal', type: 'number' },
      { id: 'budget_usd', label: 'Budget', type: 'number' },
    ],
    deliverables: [{ id: 'personas', stage: 1, summary: 'Segments', blockType: 'personas', title: 'Target Personas' }],
    routines: [{ id: 'pace', title: 'Pace', cron: '0 */6 * * *' }],
    actions: [{ id: 'draft', title: 'Landing page', connector: 'wordpress' }],
  };
  const templates: MarketingOsPlaybook[] = [
    event,
    { ...event, slug: 'keywords-ad-campaign', title: 'Paid search', inputs: [{ id: 'campaign_name', label: 'Campaign', type: 'text' }] },
    { ...event, slug: 'inbound-campaign', title: 'Inbound', inputs: [{ id: 'offer_title', label: 'Offer', type: 'text' }] },
    { ...event, slug: 'early-bird-recovery', title: 'Recovery', inputs: [{ id: 'early_bird_cutoff', label: 'Cutoff', type: 'date', required: true }] },
  ];
  const source: MarketingOsPlaybookSource = {
    title: 'Fetched',
    description: 'Agenda',
    excerpt: 'Excerpt',
    url: 'https://example.org/',
    finalUrl: 'https://example.org/event',
    registrationLinks: ['https://example.org/r'],
    headings: [],
    detectedDates: [],
    fetchedAt: '2026-12-30',
  };
  const base = '/foundation/marketing-os/spaces';
  const runId = '00000000-0000-4000-8000-000000000001';
  const api = { overview: vi.fn(), ingest: vi.fn(), create: vi.fn(), run: vi.fn() };
  let harness: RouterTestingHarness;
  const root = () => harness.routeNativeElement as HTMLElement;
  const input = (id: string) =>
    root().querySelector<HTMLInputElement>(`:is([data-field="${id}"], [data-testid="${id}"]) :is(input, textarea)`) as HTMLInputElement;
  const picker = () => root().querySelector<HTMLElement>('[data-testid="campaign-template"] [role="combobox"]')!;
  const button = (id: string) => root().querySelector<HTMLButtonElement>(`[data-testid="campaign-${id}"] button`) as HTMLButtonElement;
  const show = async (slug = event.slug) => {
    harness = await RouterTestingHarness.create(`${base}/playbooks/start/${slug}?project=example`);
    await harness.fixture.whenStable();
  };
  const edit = (id: string, value: string) => {
    const control = input(id);
    control.value = value;
    control.dispatchEvent(new Event('input', { bubbles: true }));
    harness.detectChanges();
  };
  const chooseTemplate = async (slug: string) => {
    picker().click();
    await harness.fixture.whenStable();
    const options = document.querySelectorAll<HTMLElement>('[role="listbox"] [role="option"]');
    options[templates.findIndex((choice) => choice.slug === slug)].click();
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe(`${base}/playbooks/start/${slug}?project=example`);
  };
  const click = (id: string) => {
    button(id).click();
    harness.detectChanges();
  };
  const fill = () => {
    edit('event_name', ' Forum ');
    edit('event_date', '2027-01-23');
    edit('description', 'Goals');
  };

  beforeEach(() => {
    vi.resetAllMocks();
    api.overview.mockReturnValue(of({ templates, runs: [], events: [] }));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          {
            path: 'foundation/marketing-os',
            children: [
              {
                path: 'spaces/playbooks/start/:slug',
                component: MarketingOsCampaignSetupComponent,
                canDeactivate: MARKETING_OS_ROUTES[0].children?.find((route) => route.path === 'spaces/playbooks/start/:slug')?.canDeactivate,
              },
              { path: 'spaces/campaigns/:runId', component: MarketingOsCampaignWorkspaceComponent },
            ],
          },
        ]),
        { provide: MarketingOsService, useValue: { session: () => null } },
        { provide: MarketingOsPlaybooksService, useValue: api },
      ],
    });
  });

  it('falls back to the first playbook with ordered fields, defaults and a scoped cancel link', async () => {
    await show('missing');
    expect(picker().textContent).toContain(event.title);
    expect([...root().querySelectorAll('[data-field]')].map((el) => el.getAttribute('data-field'))).toEqual(event.inputs.map((field) => field.id));
    expect(input('early_bird_cutoff').required).toBe(false);
    expect(root().querySelector('[data-field="source_url_mode"] [role="combobox"]')?.textContent).toContain('None');
    expect(button('fetch').disabled).toBe(true);
    expect(root().querySelectorAll('[data-testid="campaign-fetch"]')).toHaveLength(1);
    expect(root().textContent).toContain('Stage 1 · Target Personas');
    expect(root().textContent).toContain('Optional routines (1)');
    expect(root().textContent).toContain('Connector actions (1)');
    expect(root().querySelector('[data-testid="campaign-cancel"] a')?.getAttribute('href')).toBe(base + '/playbooks?project=example');
  });

  it('distinguishes a catalog failure from an empty catalog on retry', async () => {
    api.overview.mockReturnValueOnce(throwError(() => new Error())).mockReturnValueOnce(of({ templates: [] }));
    await show();
    expect(root().querySelector('[role="alert"]')).toBeTruthy();
    click('retry');
    expect(root().textContent).toContain('No playbook templates are available yet.');
    expect(root().querySelector('form')).toBeNull();
  });

  it('preserves typing during extraction, supports editing, and leaves prefilled fields on Clear', async () => {
    const pending = new Subject<MarketingOsPlaybookSource>();
    api.ingest.mockReturnValue(pending);
    await show();
    edit('source_url', source.url);
    click('fetch');
    expect(button('start').disabled).toBe(true);
    edit('event_name', 'My forum');
    pending.next(source);
    harness.detectChanges();
    expect(input('event_name').value).toBe('My forum');
    expect(input('description').value).toBe('Agenda');
    expect(input('registration_url').value).toBe(source.registrationLinks[0]);
    expect(input('campaign-extract-title').maxLength).toBe(300);
    expect(input('campaign-extract-excerpt').maxLength).toBe(4000);
    edit('campaign-extract-title', 'Revised');
    edit('campaign-extract-excerpt', 'Reviewed');
    edit('event_date', '2027-01-23');
    api.create.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 400 })));
    click('start');
    expect(api.create).toHaveBeenCalledWith(expect.objectContaining({ sourceExtract: { ...source, title: 'Revised', excerpt: 'Reviewed' } }));
    expect(input('campaign-extract-title').value).toBe('Revised');
    click('clear');
    expect(input('campaign-extract-title')).toBeNull();
    expect(input('description').value).toBe('Agenda');
  });

  it('cancels a replacement fetch on Clear and ignores a late response', async () => {
    const pending = new Subject<MarketingOsPlaybookSource>();
    api.ingest.mockReturnValueOnce(of(source)).mockReturnValueOnce(pending);
    await show();
    edit('source_url', source.url);
    click('fetch');
    click('fetch');
    expect(pending.observed).toBe(true);
    click('clear');
    expect(pending.observed).toBe(false);
    pending.next(source);
    harness.detectChanges();
    expect(input('campaign-extract-title')).toBeNull();
    expect(input('event_name').value).toBe(source.title);
    expect(button('fetch').disabled).toBe(false);
  });

  it('blocks navigation and warns on unload only until creation is confirmed', async () => {
    const save = new Subject<{ id: string }>();
    api.create.mockReturnValue(save);
    api.run.mockReturnValue(of({ title: 'Forum', template: event, inputs: {}, deliverables: [] }));
    await show();
    fill();
    click('start');
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false);
    expect(await TestBed.inject(Router).navigateByUrl(base + '/campaigns/another?project=example')).toBe(false);
    expect(await TestBed.inject(Router).navigateByUrl(base + '/playbooks/start/inbound-campaign?project=example')).toBe(false);
    expect(api.run).not.toHaveBeenCalled();
    save.next({ id: runId });
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe(base + '/campaigns/' + runId + '?project=example');
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true);
    expect(api.create).toHaveBeenCalledOnce();
  });

  it('focuses a required shared control and connects its error to the field', async () => {
    await show();
    click('start');
    const name = input('event_name');
    expect(document.activeElement).toBe(name);
    expect(name.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(name.getAttribute('aria-describedby')!)?.textContent).toContain('Event name');
    expect(api.create).not.toHaveBeenCalled();
  });

  it('resets paste, failure, answers and in-flight requests on template changes', async () => {
    const pending = new Subject<MarketingOsPlaybookSource>();
    api.ingest.mockReturnValueOnce(throwError(() => new Error())).mockReturnValueOnce(pending);
    await show();
    edit('source_url', source.url);
    click('fetch');
    edit('campaign-paste', 'Private copy');
    click('fetch');
    await chooseTemplate('keywords-ad-campaign');
    pending.next(source);
    harness.detectChanges();
    expect(input('campaign_name').value).toBe('');
    expect(input('campaign-extract-title')).toBeNull();
    expect(input('campaign-paste')).toBeNull();
    expect(root().querySelector('[role="alert"]')).toBeNull();
    await chooseTemplate('inbound-campaign');
    expect(input('offer_title').value).toBe('');
    await chooseTemplate('early-bird-recovery');
    expect(input('early_bird_cutoff').required).toBe(true);
    await chooseTemplate(event.slug);
    expect(input('source_url').value).toBe('');
    click('paste-toggle');
    expect(input('campaign-paste').value).toBe('');
  });

  it('focuses invalid fields and keeps a rejected brief and hidden pasted text without repeating a pending save', async () => {
    const save = new Subject<{ id: string }>();
    api.create.mockReturnValue(save);
    await show();
    fill();
    edit('budget_usd', '-1');
    click('start');
    expect(input('budget_usd').getAttribute('aria-invalid')).toBe('true');
    expect(api.create).not.toHaveBeenCalled();
    edit('budget_usd', '0');
    click('paste-toggle');
    edit('campaign-paste', ' Agenda ');
    click('paste-toggle');
    click('start');
    expect(button('start').disabled).toBe(true);
    click('start');
    expect(api.create).toHaveBeenCalledTimes(1);
    expect(api.create).toHaveBeenCalledWith({
      templateIdOrSlug: event.slug,
      sourceExtract: null,
      inputs: { event_name: 'Forum', event_date: '2027-01-23', description: 'Goals', source_url_mode: 'none', budget_usd: '0', pasted_source_text: 'Agenda' },
    });
    save.error(new HttpErrorResponse({ status: 400 }));
    harness.detectChanges();
    expect(root().querySelector('[role="alert"]')).toBeTruthy();
    expect(input('event_name').value).toBe(' Forum ');
    expect(button('start').disabled).toBe(false);
  });

  it('requires reconciliation after a lost response', async () => {
    api.create.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
    await show();
    fill();
    click('start');
    expect(root().textContent).toContain('Check Active Playbook Runs');
    expect(button('start')).toBeNull();
    expect(api.create).toHaveBeenCalledTimes(1);
  });

  it.each([{ id: 'saved' }, { id: [runId] }, { id: '00000000-0000-4000-0000-000000000001' }])(
    'keeps the brief when the returned run ID cannot be opened (%j)',
    async (result) => {
      api.create.mockReturnValue(of(result));
      api.run.mockReturnValue(throwError(() => new Error('Invalid campaign address')));
      await show();
      fill();
      const setupUrl = TestBed.inject(Router).url;
      click('start');
      await harness.fixture.whenStable();
      expect(TestBed.inject(Router).url).toBe(setupUrl);
      expect(api.run).not.toHaveBeenCalled();
      expect(input('description').value).toBe('Goals');
      expect(root().textContent).toContain('Check Active Playbook Runs');
      expect(button('start')).toBeNull();
      expect(api.create).toHaveBeenCalledOnce();
    }
  );

  it('opens the returned run in the current lens and refreshes the overview', async () => {
    api.create.mockReturnValue(of({ id: runId }));
    api.run.mockReturnValue(of({ title: 'Forum', template: event, inputs: { event_date: '2027-01-23' }, deliverables: [] }));
    await show();
    fill();
    click('start');
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe(base + '/campaigns/' + runId + '?project=example');
    expect(api.run).toHaveBeenCalledWith(runId);
    expect(api.overview).toHaveBeenCalledTimes(2);
    expect(root().textContent).toContain('Scheduled Routines');
  });
});
