// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { provideLocationMocks } from '@angular/common/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, InjectionToken, signal } from '@angular/core';
import { provideRouter, Router, RouterOutlet, withDisabledInitialNavigation } from '@angular/router';
import type {
  MarketingOsCampaignIntake,
  MarketingOsCampaignRun,
  MarketingOsCampaignSummary,
  MarketingOsDayEvent,
  MarketingOsPlaybook,
  MarketingOsPlaybookOverview,
  MarketingOsPlaybookSource,
} from '@lfx-one/shared/interfaces';
import { MarketingOsCampaignSetupComponent } from '@modules/marketing-os/components/marketing-os-campaign-setup/marketing-os-campaign-setup.component';
import { MarketingOsCampaignWorkspaceComponent } from '@modules/marketing-os/components/marketing-os-campaign-workspace/marketing-os-campaign-workspace.component';
import { MarketingOsSpacesComponent } from '@modules/marketing-os/components/marketing-os-spaces/marketing-os-spaces.component';
import { MarketingOsPlaybooksService } from '@services/marketing-os-playbooks.service';
import { MarketingOsService } from '@services/marketing-os.service';
import { applicationConfig, type Meta, type StoryObj } from '@storybook/angular';
import { NEVER, of, throwError } from 'rxjs';
import { expect, fireEvent, userEvent, waitFor, within } from 'storybook/test';

import type {} from '../../src/types/window';

type Scenario = 'ready' | 'events' | 'empty' | 'loading' | 'retry' | 'paste' | 'uncertain';
type Request = Extract<MarketingOsCampaignIntake, { valid: true }>['request'];
const startPath = new InjectionToken<string>('Spaces story path');
const savedId = '00000000-0000-4000-8000-000000000001';
const eventPath = '/playbooks/start/event-launch-campaign';

// Use the product components and their real relative links. The router and all run data belong to one canvas.
@Component({ selector: 'lfx-spaces-story', imports: [RouterOutlet], template: '<router-outlet />' })
class SpacesStoryComponent {
  public constructor() {
    void inject(Router).navigateByUrl('/project/marketing-os/spaces' + inject(startPath) + '?project=sample');
  }
}

function sampleRun(id: string, template: MarketingOsPlaybook, inputs: Record<string, string>): MarketingOsCampaignRun {
  const title = inputs['event_name'] || inputs['campaign_name'] || inputs['offer_title'] || template.title;
  const milestone = { title: 'Publish the registration page and check the contributor invitation', date: '2027-02-16' };
  const saved = id === savedId;
  const deliverables = template.deliverables.map(({ id, title, stage, summary }) => {
    const drafted = saved && id === 'calendar_plan';
    return { id, title, stage, summary, status: drafted ? 'draft' : 'empty', content: drafted ? milestone.date + ' · ' + milestone.title : '' };
  });
  return {
    id,
    title,
    templateSlug: template.slug,
    templateTitle: template.title,
    createdAt: '2027-01-26T12:00:00Z',
    template,
    inputs,
    deliverables,
    deliverableCounts: { ready: saved ? 1 : 0, total: deliverables.length },
    nextMilestone: saved ? milestone : null,
    milestones: saved ? [milestone] : [],
  };
}

function events(): MarketingOsDayEvent[] {
  const base = {
    threshold: null,
    readings: [{ actual: 90, target: 100 }],
    pace: { gap: 10, alert: false },
    conflicts: [],
    method: { tagLink: false, checkAudience: false },
    done: [],
  };
  // Intentionally reversed so the priority check is meaningful even when the send date is later.
  return [
    { ...base, id: 'meetup', title: 'Maintainer meetup', send: '2027-02-01' },
    { ...base, id: 'workshop', title: 'Documentation workshop', send: '2027-02-04', conflicts: ['Community call'] },
    { ...base, id: 'forum', title: 'Contributor forum', send: '2027-02-10', threshold: 5, pace: { gap: 10, alert: true } },
  ];
}

function fixtures(scene: Scenario) {
  const templates = scene === 'empty' ? [] : catalog;
  const runs: MarketingOsCampaignRun[] = [];
  if (templates.length) {
    runs.push(
      sampleRun(savedId, templates[0], {
        event_name: 'Open Infrastructure and Community Maintainers Forum 2027',
        event_date: '2027-04-28',
        description: 'A workshop for first-time contributors.',
      })
    );
  }
  let retry = scene === 'retry';
  return {
    overview: () => {
      if (scene === 'loading') return NEVER;
      if (retry) {
        retry = false;
        return throwError(() => new HttpErrorResponse({ status: 503 }));
      }
      const summaries: MarketingOsCampaignSummary[] = runs.map(
        ({ id, title, createdAt, templateSlug, templateTitle, deliverableCounts, nextMilestone, milestones }) => ({
          id,
          title,
          createdAt,
          templateSlug,
          templateTitle,
          deliverableCounts,
          nextMilestone,
          milestones,
        })
      );
      return of({ templates, runs: summaries, events: scene === 'events' ? events() : [] } satisfies MarketingOsPlaybookOverview);
    },
    ingest: (url: string) => {
      if (scene === 'paste') return throwError(() => new HttpErrorResponse({ status: 422 }));
      return of({
        url,
        finalUrl: url,
        title: 'Community Forum',
        description: 'Bring new contributors to the hands-on workshop.',
        headings: ['Registration'],
        detectedDates: [],
        registrationLinks: ['https://example.org/register'],
        excerpt: 'Meet maintainers and work together on your first contribution.',
        fetchedAt: '2027-01-26T12:00:00Z',
      } satisfies MarketingOsPlaybookSource);
    },
    create: ({ templateIdOrSlug, inputs }: Request) => {
      const template = templates.find((item) => item.slug === templateIdOrSlug);
      if (!template) return throwError(() => new HttpErrorResponse({ status: 404 }));
      const id = '00000000-0000-4000-8000-' + String(runs.length + 1).padStart(12, '0');
      runs.unshift(sampleRun(id, template, inputs));
      // The save may have succeeded even if the response never arrived. Reopen from Active Playbook Runs.
      if (scene === 'uncertain') return throwError(() => new HttpErrorResponse({ status: 0 }));
      return of({ id });
    },
    run: (id: string) => {
      const run = runs.find((item) => item.id === id);
      return run ? of(run) : throwError(() => new HttpErrorResponse({ status: 404 }));
    },
  };
}

const meta: Meta<SpacesStoryComponent> = {
  title: 'Marketing OS/Spaces',
  component: SpacesStoryComponent,
  parameters: {
    layout: 'fullscreen',
    docs: {
      story: { inline: false, height: '760px' },
      description: {
        component:
          'Explore My Day, browse a playbook and open a campaign. The four template definitions come from the reference catalog. Campaigns and extraction results are local samples. Reload the story to reset.',
      },
    },
  },
};
export default meta;
type Story = StoryObj<SpacesStoryComponent>;

function spaces(path = '', scenario: Scenario = 'ready'): Story {
  return {
    decorators: [
      applicationConfig({
        providers: [
          provideRouter(
            [
              {
                path: 'project/marketing-os',
                children: [
                  // The separate chat stories cover this destination. Keep the canvas inside Spaces.
                  { path: 'chat', component: SpacesStoryComponent, canActivate: [() => false] },
                  { path: 'spaces', pathMatch: 'full', component: MarketingOsSpacesComponent },
                  { path: 'spaces/playbooks', component: MarketingOsSpacesComponent, data: { playbooks: true } },
                  { path: 'spaces/playbooks/start/:slug', component: MarketingOsCampaignSetupComponent },
                  { path: 'spaces/campaigns/:runId', component: MarketingOsCampaignWorkspaceComponent },
                ],
              },
            ],
            withDisabledInitialNavigation()
          ),
          provideLocationMocks(),
          { provide: startPath, useValue: path },
          {
            provide: MarketingOsService,
            useFactory: () => ({ session: signal({ foundation: { name: 'The Linux Foundation' }, role: 'marketing_admin', features: { playbooks: true } }) }),
          },
          { provide: MarketingOsPlaybooksService, useFactory: () => fixtures(scenario) },
        ],
      }),
    ],
  };
}

export const MyDay: Story = {
  ...spaces(),
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await expect(await page.findByTestId('marketing-os-spaces-run')).toHaveTextContent(/1\/6 deliverables.*Next Feb 16, 2027/);
    await expect(page.getByText('Campaign milestones')).toBeVisible();
    await expect(page.getByTestId('marketing-os-spaces-no-events')).toBeVisible();
  },
};

export const EventPriority: Story = {
  ...spaces('', 'events'),
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    const rows = await page.findAllByTestId('marketing-os-spaces-event');
    await expect(rows[0]).toHaveTextContent('Contributor forum');
    await expect(rows[1]).toHaveTextContent('Documentation workshop');
    await expect(page.getAllByTestId('marketing-os-spaces-invitation')[0]).toHaveTextContent('Maintainer meetup');
  },
};

export const Playbooks: Story = {
  ...spaces('/playbooks'),
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    const cards = await page.findAllByTestId('marketing-os-spaces-template');
    await expect(cards).toHaveLength(4);
    for (const [index, card] of cards.entries()) {
      await expect(within(card).getByRole('link')).toHaveAttribute(
        'href',
        '/project/marketing-os/spaces/playbooks/start/' + catalog[index].slug + '?project=sample'
      );
    }
  },
};

export const Loading: Story = { ...spaces('', 'loading') };
export const Retry: Story = { ...spaces('/playbooks', 'retry') };
export const EmptyCatalog: Story = { ...spaces('/playbooks', 'empty') };
export const NoTemplates: Story = { ...spaces(eventPath, 'empty') };

export const EventLaunch: Story = {
  ...spaces(eventPath),
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    const picker = within(await page.findByTestId('campaign-template')).getByRole('combobox');
    await expect(picker).toHaveTextContent('Event Launch Campaign (Events)');
    await expect(page.getAllByTestId(/^campaign-field-/)).toHaveLength(9);
    await expect(page.getByTestId('campaign-summary')).toHaveTextContent('Deliverables (6)');
    await expect(page.getByTestId('campaign-summary')).toHaveTextContent('Optional routines (2)');
    await expect(page.getByTestId('campaign-summary')).toHaveTextContent('Connector actions (2)');
    await expect(within(page.getByTestId('campaign-fetch')).getByRole('button')).toBeDisabled();
  },
};

async function fetchPage(canvasElement: HTMLElement) {
  const page = within(canvasElement);
  await userEvent.type(await page.findByRole('textbox', { name: 'Event name' }), 'Forum');
  await userEvent.type(page.getByLabelText(/Past or upcoming landing page URL/), 'https://example.org/forum');
  const fetchButton = within(page.getByTestId('campaign-fetch')).getByRole('button');
  await waitFor(() => expect(fetchButton).toBeEnabled());
  await userEvent.click(fetchButton);
  return page;
}

export const Extraction: Story = {
  ...spaces(eventPath),
  play: async ({ canvasElement }) => {
    const page = await fetchPage(canvasElement);
    await expect(within(await page.findByTestId('campaign-extract-title')).getByRole('textbox')).toHaveValue('Community Forum');
    await expect(page.getByRole('textbox', { name: 'Event name' })).toHaveValue('Forum');
    await expect(page.getByLabelText('Registration URL (optional)')).toHaveValue('https://example.org/register');
  },
};

export const PasteFallback: Story = {
  ...spaces(eventPath, 'paste'),
  play: async ({ canvasElement }) => {
    const page = await fetchPage(canvasElement);
    await expect(await page.findByTestId('campaign-paste')).toBeVisible();
    await expect(page.getByRole('alert')).toHaveTextContent(/paste the page text/i);
    await expect(page.getByRole('textbox', { name: 'Event name' })).toHaveValue('Forum');
  },
};

export const SwitchPlaybook: Story = {
  ...spaces(eventPath),
  play: async ({ canvasElement }) => {
    const page = await fetchPage(canvasElement);
    await page.findByTestId('campaign-extract');
    await userEvent.click(within(page.getByTestId('campaign-clear')).getByRole('button'));
    await waitFor(() => expect(page.queryByTestId('campaign-extract')).toBeNull());
    await expect(page.getByLabelText('Registration URL (optional)')).toHaveValue('https://example.org/register');
    await userEvent.click(within(page.getByTestId('campaign-paste-toggle')).getByRole('button'));
    await userEvent.type(within(await page.findByTestId('campaign-paste')).getByRole('textbox'), 'Old page');
    await userEvent.click(within(page.getByTestId('campaign-template')).getByRole('combobox'));
    const overlay = within(canvasElement.ownerDocument.body);
    await userEvent.click(await overlay.findByRole('option', { name: /Early-Bird Registration Recovery/ }));
    await page.findByLabelText(/^Early-bird cutoff\s*\*?$/);
    await expect(page.getByRole('textbox', { name: 'Event name' })).toHaveValue('');
    await expect(page.queryByTestId('campaign-paste')).toBeNull();
  },
};

async function startCampaign(canvasElement: HTMLElement) {
  const page = within(canvasElement);
  await userEvent.type(await page.findByRole('textbox', { name: 'Event name' }), 'Developer Day');
  await fireEvent.input(page.getByLabelText(/^Event date\s*\*?$/), { target: { value: '2027-05-12' } });
  await userEvent.type(page.getByRole('textbox', { name: 'Event description & goals' }), 'Welcome first-time contributors.');
  await userEvent.click(within(page.getByTestId('campaign-start')).getByRole('button'));
  return page;
}

export const CreateCampaign: Story = {
  ...spaces(eventPath),
  play: async ({ canvasElement }) => {
    const page = await startCampaign(canvasElement);
    await expect(await page.findByTestId('campaign-workspace')).toHaveTextContent('Developer Day');
    await expect(page.getByTestId('campaign-panel')).toHaveTextContent('Target Personas');
    await expect(page.getByTestId('campaign-panel')).toHaveTextContent('No draft yet.');
    await expect(page.getByRole('link', { name: 'All playbooks' })).toHaveAttribute('href', '/project/marketing-os/spaces/playbooks?project=sample');
  },
};

export const UnconfirmedSave: Story = {
  ...spaces(eventPath, 'uncertain'),
  play: async ({ canvasElement }) => {
    const page = await startCampaign(canvasElement);
    await expect(await page.findByRole('link', { name: 'Check active runs' })).toBeVisible();
    await expect(page.queryByTestId('campaign-start')).toBeNull();
    await expect(page.getByRole('textbox', { name: 'Event name' })).toHaveValue('Developer Day');
  },
};

export const Workspace: Story = { ...spaces('/campaigns/' + savedId) };
export const UnavailableRun: Story = { ...spaces('/campaigns/00000000-0000-4000-8000-000000000099') };

// Built-in templates from the v2 playbook seed (2891d9ac3). Keep the field order, copy and stage definitions intact.
const catalog: MarketingOsPlaybook[] = [
  {
    slug: 'event-launch-campaign',
    title: 'Event Launch Campaign',
    summary:
      'End-to-end event marketing kit from an event brief or existing/past landing page: target personas, registration landing page, persona-segmented email cadence, social topics, paid ad plan, calendar project plan, registration-pace routines, and WordPress / HubSpot draft actions.',
    category: 'Events',
    anchorDateField: 'event_date',
    inputs: [
      { id: 'event_name', label: 'Event name', type: 'text', required: true, placeholder: 'KubeCon + CloudNativeCon Europe 2027' },
      { id: 'event_date', label: 'Event date', type: 'date', required: true },
      { id: 'early_bird_cutoff', label: 'Early-bird cutoff (optional)', type: 'date' },
      {
        id: 'description',
        label: 'Event description & goals',
        type: 'textarea',
        required: true,
        placeholder: 'Key themes, target audience, registration target, and why attendees should come.',
      },
      {
        id: 'source_url',
        label: 'Past or upcoming landing page URL (optional)',
        type: 'url',
        placeholder: 'https://events.linuxfoundation.org/...',
        helpText: 'Fetch page copy to reuse themes or audit an existing registration page.',
      },
      {
        id: 'source_url_mode',
        label: 'Landing page status',
        type: 'select',
        defaultValue: 'none',
        options: [
          { value: 'none', label: 'No landing page yet — draft a new registration page' },
          { value: 'past', label: 'Past event page — adapt and refresh for this event' },
          { value: 'upcoming', label: 'Upcoming live page — keep existing page and suggest improvements' },
        ],
      },
      { id: 'registration_url', label: 'Registration URL (optional)', type: 'url', placeholder: 'https://cvent.me/...' },
      { id: 'registration_goal', label: 'Registration goal (optional)', type: 'number', placeholder: '2000' },
      { id: 'budget_usd', label: 'Paid media budget in USD (optional)', type: 'number', placeholder: '15000' },
    ],
    deliverables: [
      {
        id: 'personas',
        title: 'Target Personas',
        stage: 1,
        summary: 'Define the 3–4 core attendee segments, their pain points, motivations, and primary channels.',
        blockType: 'personas',
      },
      {
        id: 'calendar_plan',
        title: 'Calendar & Project Plan',
        stage: 1,
        summary: 'Relative launch milestones from landing page go-live through event day, synced to the Spaces Calendar.',
        blockType: 'calendar_plan',
      },
      {
        id: 'landing_page',
        title: 'Registration Landing Page',
        stage: 2,
        summary: 'Editable registration landing page copy, live Brand-styled preview, and WordPress draft handoff.',
        blockType: 'landing_page',
      },
      {
        id: 'email_cadence',
        title: 'User-Journey Email Cadence',
        stage: 2,
        summary: 'Persona-segmented email journey from announcement through early-bird and last call.',
        blockType: 'email_cadence',
      },
      {
        id: 'social_plan',
        title: 'Social Media Topics & Posts',
        stage: 2,
        summary: 'Channel-specific social topics and ready-to-edit posts designed to drive registrations.',
        blockType: 'social_plan',
      },
      {
        id: 'ad_plan',
        title: 'Paid Ad & Keyword Plan',
        stage: 2,
        summary: 'Channel budget split, target keywords, negative keywords, and ad copy variants.',
        blockType: 'ad_plan',
      },
    ],
    routines: [
      { id: 'reg-pace-6h', title: 'Refresh event registrations every 6 hours', cron: '0 */6 * * *' },
      { id: 'monday-campaign-check', title: 'Monday 9:00 AM campaign status brief', cron: '0 9 * * 1' },
    ],
    actions: [
      { id: 'create-wp-landing-page', title: 'Create draft landing page in Websites', connector: 'wordpress' },
      { id: 'create-hubspot-email-sequence', title: 'Create email sequence drafts in HubSpot', connector: 'hubspot' },
    ],
  },
  {
    slug: 'keywords-ad-campaign',
    title: 'Keywords & Paid Search Campaign',
    summary:
      'Launch a structured paid search campaign from an offer or URL: target personas, keyword clusters & search intent brief, ad groups with keywords/negatives/copy, matched PPC landing page, calendar milestones, and spend/CPA monitoring routine.',
    category: 'Paid Acquisition',
    anchorDateField: 'launch_date',
    inputs: [
      { id: 'campaign_name', label: 'Campaign / offer name', type: 'text', required: true, placeholder: 'LFX Insights Enterprise Trial Q2' },
      { id: 'launch_date', label: 'Target launch date', type: 'date', required: true },
      {
        id: 'description',
        label: 'Offer, value proposition & competitors',
        type: 'textarea',
        required: true,
        placeholder: 'What you are promoting, differentiation, and main search competitors.',
      },
      { id: 'source_url', label: 'Target landing page URL (optional)', type: 'url', placeholder: 'https://...' },
      { id: 'budget_usd', label: 'Campaign budget in USD (optional)', type: 'number', placeholder: '10000' },
    ],
    deliverables: [
      {
        id: 'personas',
        title: 'Search Buyer Personas',
        stage: 1,
        summary: 'High-intent buyer and practitioner personas with search triggers and objections.',
        blockType: 'personas',
      },
      {
        id: 'keyword_brief',
        title: 'Keyword Clusters & Search Intent Brief',
        stage: 1,
        summary: 'Grouped keyword themes (high-intent, comparison, problem-aware) and negative keyword guardrails.',
        blockType: 'brief',
      },
      {
        id: 'calendar_plan',
        title: 'Launch & Optimization Calendar',
        stage: 1,
        summary: 'Milestones from keyword sign-off and landing page QA through launch and 14-day optimization.',
        blockType: 'calendar_plan',
      },
      {
        id: 'ad_plan',
        title: 'Search Ad Groups, Keywords & Copy',
        stage: 2,
        summary: 'Structured ad groups with exact/phrase keywords, negative keywords, responsive headlines, descriptions, and budget split.',
        blockType: 'ad_plan',
      },
      {
        id: 'landing_page',
        title: 'PPC Destination Landing Page',
        stage: 2,
        summary: 'Message-matched destination page draft (or conversion audit of the supplied URL) with WordPress draft handoff.',
        blockType: 'landing_page',
      },
    ],
    routines: [{ id: 'search-pace-daily', title: 'Daily search spend & conversion check', cron: '0 9 * * 1-5' }],
    actions: [
      { id: 'create-wp-ppc-page', title: 'Create PPC landing page draft in Websites', connector: 'wordpress' },
      { id: 'create-google-ads-draft', title: 'Prepare Google Ads campaign draft', connector: 'google-ads' },
    ],
  },
  {
    slug: 'inbound-campaign',
    title: 'Inbound Content & Lead Nurture Campaign',
    summary:
      'Full inbound campaign from a guide, report, or whitepaper topic: target personas, content pillar outline, gated landing page, multi-step HubSpot nurture cadence, organic distribution posts, and publishing calendar.',
    category: 'Inbound',
    anchorDateField: 'launch_date',
    inputs: [
      { id: 'offer_title', label: 'Content offer / topic title', type: 'text', required: true, placeholder: '2027 State of Open Source Security Report' },
      { id: 'launch_date', label: 'Publication date', type: 'date', required: true },
      {
        id: 'description',
        label: 'Key insights, thesis & conversion goal',
        type: 'textarea',
        required: true,
        placeholder: 'Core takeaways, target leads, and what readers should do after downloading.',
      },
      { id: 'source_url', label: 'Existing report or hub URL (optional)', type: 'url', placeholder: 'https://...' },
    ],
    deliverables: [
      {
        id: 'personas',
        title: 'Target Reader Personas',
        stage: 1,
        summary: 'Audience segments downloading the asset and their next-step buying or adoption intent.',
        blockType: 'personas',
      },
      {
        id: 'content_outline',
        title: 'Pillar Content & Lead-Magnet Outline',
        stage: 1,
        summary: 'Structured outline for the anchor report/guide plus supporting blog posts and CTAs.',
        blockType: 'brief',
      },
      {
        id: 'calendar_plan',
        title: 'Publishing & Nurture Calendar',
        stage: 1,
        summary: 'Milestones from outline approval and landing page build to launch and 21-day nurture review.',
        blockType: 'calendar_plan',
      },
      {
        id: 'landing_page',
        title: 'Gated Asset Landing Page',
        stage: 2,
        summary: 'Conversion-focused download page copy, live preview, and WordPress draft creation.',
        blockType: 'landing_page',
      },
      {
        id: 'email_cadence',
        title: 'Post-Download Nurture Cadence',
        stage: 2,
        summary: 'Persona-tailored nurture sequence from instant delivery through value follow-ups and CTA.',
        blockType: 'email_cadence',
      },
      {
        id: 'social_plan',
        title: 'Organic Social & Community Distribution',
        stage: 2,
        summary: 'Multi-week social threads and community posts highlighting takeaways from the asset.',
        blockType: 'social_plan',
      },
    ],
    routines: [{ id: 'inbound-leads-daily', title: 'Weekly inbound lead & conversion check', cron: '0 9 * * 1' }],
    actions: [
      { id: 'create-wp-inbound-page', title: 'Create download page draft in Websites', connector: 'wordpress' },
      { id: 'create-hubspot-nurture', title: 'Create nurture email drafts in HubSpot', connector: 'hubspot' },
    ],
  },
  {
    slug: 'early-bird-recovery',
    title: 'Early-Bird Registration Recovery',
    summary:
      'Fast-turnaround registration recovery playbook when an event falls behind early-bird pacing: audience check, recovery invitation cadence, urgency social posts, and Monday 9:00 AM pace tracking.',
    category: 'Events',
    anchorDateField: 'event_date',
    inputs: [
      { id: 'event_name', label: 'Event name', type: 'text', required: true, placeholder: 'Cloud Native Forum 2027' },
      { id: 'event_date', label: 'Event date', type: 'date', required: true },
      { id: 'early_bird_cutoff', label: 'Early-bird cutoff', type: 'date', required: true },
      {
        id: 'description',
        label: 'Current registration gap & audience context',
        type: 'textarea',
        required: true,
        placeholder: 'Current registrations vs target, segments underperforming, and key hook.',
      },
      { id: 'source_url', label: 'Event landing page URL (optional)', type: 'url' },
    ],
    deliverables: [
      {
        id: 'personas',
        title: 'Priority Recovery Segments',
        stage: 1,
        summary: 'Highest-leverage segments to close the early-bird registration gap fast.',
        blockType: 'personas',
      },
      {
        id: 'calendar_plan',
        title: '21-Day Recovery Schedule',
        stage: 1,
        summary: 'Tight checkpoint schedule counting back from early-bird cutoff.',
        blockType: 'calendar_plan',
      },
      {
        id: 'email_cadence',
        title: 'Recovery Invitation Emails',
        stage: 2,
        summary: 'Concise 2-wave recovery email sequence highlighting early-bird savings and program hooks.',
        blockType: 'email_cadence',
      },
      {
        id: 'social_plan',
        title: 'Early-Bird Countdown Social Posts',
        stage: 2,
        summary: 'High-urgency countdown posts for LinkedIn, X, Bluesky, and community channels.',
        blockType: 'social_plan',
      },
    ],
    routines: [{ id: 'reg-pace-6h', title: 'Refresh event registrations every 6 hours', cron: '0 */6 * * *' }],
    actions: [{ id: 'create-hubspot-recovery', title: 'Create recovery email drafts in HubSpot', connector: 'hubspot' }],
  },
];
