// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { Signal, WritableSignal } from '@angular/core';
import { NEWSLETTER_BRIEF_UNCONFIRMED_CODE, NEWSLETTER_BRIEF_UNCONFIRMED_MESSAGE } from '@lfx-one/shared/constants';
import type {
  AudienceAttachExistingResult,
  AudienceContentImage,
  AudienceHeaderImage,
  AudienceLastSentEmail,
  AudienceListDescription,
  AudienceSelectionSummaryItem,
  AudienceSuppressionListsResult,
  CampaignAudience,
  CampaignBriefOutput,
  CampaignDeliveryType,
  CampaignNewsletterAudienceState,
  CampaignTab,
  EmailBriefCopy,
  NewsletterBodyImageChoice,
  NewsletterBodyImagePreview,
  NewsletterHeaderImageChoice,
  NewsletterProgressStep,
} from '@lfx-one/shared/interfaces';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { CampaignService } from '@services/campaign.service';
import { PersonaService } from '@services/persona.service';
import { ProjectContextService } from '@services/project-context.service';
import { MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { NEVER, of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CampaignsComponent } from './campaigns.component';
import { campaignsComponentUnderTest, seedSelectedFoundation, STATE_ONLY, trackStateOnlyTests } from './campaigns.spec-helper';
import { NewsletterBodyImageSlotComponent } from './components/newsletter-body-images/newsletter-body-image-slot.component';
import { NewsletterBodyImagesComponent } from './components/newsletter-body-images/newsletter-body-images.component';
import { NewsletterHeaderImageComponent } from './components/newsletter-header-image/newsletter-header-image.component';

seedSelectedFoundation({ uid: 'uid-tlf', slug: 'tlf', name: 'tlf' });
// Most of these assert on signals and service calls, so they mount the page with no template
// (STATE_ONLY). The ones that read the rendered hint, note or panel keep the full render.
trackStateOnlyTests();

/**
 * The newsletter surface's Implement step: one issue of a brand's newsletter, written from the
 * operator's notes and staged as a clone of the brand's previous issue.
 */
describe('CampaignsComponent — newsletter issue', () => {
  let fixture: ComponentFixture<CampaignsComponent>;

  interface Internals {
    selectedEmailTab: WritableSignal<Exclude<CampaignTab, 'optimization'>>;
    emailBriefOutput: WritableSignal<CampaignBriefOutput | null>;
    emailCopy: WritableSignal<EmailBriefCopy | null>;
    emailAudience: WritableSignal<CampaignAudience | null>;
    emailAudienceWriteInFlight: WritableSignal<boolean>;
    selectedEmailTemplateId: WritableSignal<string>;
    emailBodyHtmlPreview: Signal<string>;
    emailCtaDestination: Signal<string>;
    emailNoteLinks: Signal<string[] | null>;
    canStageEmail: Signal<boolean>;
    newsletterAudienceIncludes: Signal<AudienceSelectionSummaryItem[]>;
    newsletterAudienceExcludes: Signal<AudienceSelectionSummaryItem[]>;
    newsletterAudienceDescribeError: Signal<string | null>;
    newsletterAudienceState: WritableSignal<CampaignNewsletterAudienceState>;
    emailCopyState: WritableSignal<'idle' | 'generating' | 'error'>;
    emailStaging: WritableSignal<'idle' | 'staging' | 'done' | 'error'>;
    newsletterImplementProgress: Signal<NewsletterProgressStep[] | null>;
    emailStageBlockedReason: Signal<string>;
    newsletterAudiencePrecedent: Signal<string>;
    programTypeOptions: { id: string; label: string }[];
    newsletterPreviousHeader: WritableSignal<AudienceHeaderImage | null>;
    newsletterPreviousBodyImages: WritableSignal<AudienceContentImage[]>;
    newsletterBodyImageChoices: Signal<NewsletterBodyImageChoice[]>;
    newsletterBodyImagePreviews: Signal<NewsletterBodyImagePreview[]>;
    newsletterNoteImageLinks: Signal<string[]>;
    newsletterHeaderChoice: Signal<NewsletterHeaderImageChoice>;
    newsletterHeaderUploadAvailable: Signal<boolean | null>;
    emailChannelEnabled: WritableSignal<boolean | null>;
    emailBriefId: WritableSignal<string>;
    newsletterHeaderPreviewCaption: Signal<string>;
    abTestIsStageable: Signal<boolean>;
    abTestSubjectB: Signal<string>;
    onGenerateAbTestCopy(): Promise<void>;
    abTestForm: {
      controls: {
        enabled: { setValue(v: boolean): void };
        subjectB: { setValue(v: string): void };
        preheaderB: { setValue(v: string): void };
        bodyHtmlB: { value: string; setValue(v: string): void };
      };
    };
    onNewsletterHeaderChoice(choice: NewsletterHeaderImageChoice): void;
    onNewsletterBodyImageChoices(choices: NewsletterBodyImageChoice[]): void;
    onStageEmailSend(): Promise<void>;
    onEmailProceedFromPlanning(brief: CampaignBriefOutput): void;
    onRetryNewsletterAudience(): void;
    newsletterTemplateIsLatest: WritableSignal<boolean | null>;
    newsletterTemplateName: WritableSignal<string>;
    newsletterImagesLatestOnlyNote: Signal<string>;
    emailStagingMessage: Signal<string>;
    emailStagingUnresolved: Signal<boolean>;
    selectorForm: { controls: { deliveryType: { setValue(v: CampaignDeliveryType): void } } };
  }

  const internals = (): Internals => fixture.componentInstance as unknown as Internals;
  const host = (): HTMLElement => fixture.nativeElement as HTMLElement;

  const select = (surface: CampaignDeliveryType): void => {
    internals().selectorForm.controls.deliveryType.setValue(surface);
    fixture.detectChanges();
  };

  const NOTES = [
    'Guide is out: https://acme.example/blog/guide/.',
    'Read the whole issue: https://acme.example/newsletter/november',
    'New members joined',
  ].join('\n');

  const newsletterBrief = {
    eventDetails: {
      name: 'Acme Newsletter - November 2026',
      slug: 'acme-newsletter-november-2026',
      registrationUrl: '',
      sourceText: NOTES,
      newsletterBrand: 'Acme',
      newsletterIssue: 'November 2026',
      referenceEmailIds: ['900', '800'],
    },
  } as unknown as CampaignBriefOutput;

  const copy = (overrides: Partial<EmailBriefCopy> = {}): EmailBriefCopy => ({
    subject: 'Acme Newsletter: the guide is out',
    preheader: 'New members too',
    body:
      '<h1>Acme Newsletter</h1><p>Read <a href="https://acme.example/blog/guide/">the guide</a>, ' +
      '<a href="https://acme.example/blog/invented-post">a post</a>, <a href="https://acme.example/blog/guide">the guide again</a> ' +
      'and <a href="https://training.linuxfoundation.org/x">a course</a>.</p>',
    cta: '',
    ctaUrl: '',
    ...overrides,
  });

  const builtAudience: CampaignAudience = {
    id: 'aud-1',
    briefId: 'brief-nl',
    platform: 'hubspot',
    platformMasterListId: '3797',
    suppressionListIds: ['3732', '888'],
    inclusionSummary: 'Same lists as 26Q2 - Acme - Newsletter - October',
    status: 'built',
    version: 1,
  };

  /** The issue the new one is cloned from, with the lists it was sent to and kept off. */
  const previousIssue: AudienceLastSentEmail = {
    emailId: '900',
    emailName: '26Q2 - Acme - Newsletter - October',
    sentAt: '2026-11-02T15:00:00Z',
    hubspotUrl: '',
    includedLists: [{ listId: '3797', name: 'Acme Newsletter Subscriptions', missing: false }],
    suppressionLists: [
      { listId: '3732', name: 'Master Exclusion List', missing: false },
      { listId: '888', name: 'Unsubscribed', missing: false },
    ],
  };

  const description = (listId: string, name: string, size?: number): AudienceListDescription => ({
    listId,
    name,
    ...(size !== undefined ? { size } : {}),
    processingType: 'DYNAMIC',
    hubspotUrl: `https://app.hubspot.example/contacts/1/objectLists/${listId}`,
    status: 'described',
    summary: `Everyone in ${name}`,
    match: 'any',
    groups: [],
    complete: true,
  });

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CampaignsComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: DialogService, useValue: { open: vi.fn() } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(campaignsComponentUnderTest());
    TestBed.inject(PersonaService).currentPersona.set('executive-director');
    fixture.detectChanges();
  });

  describe('links', () => {
    /**
     * The defect: a newsletter has no registration page, so the host rule every other email is
     * judged by vouched for nothing, and every link the operator wrote into the notes reached the
     * preview, and then the draft, as dead text.
     */
    it("keeps the links the notes carry and drops every other link's href", STATE_ONLY, () => {
      select('newsletter');
      internals().emailBriefOutput.set(newsletterBrief);
      internals().emailCopy.set(copy());
      fixture.detectChanges();

      const body = internals().emailBodyHtmlPreview();
      expect(body).toContain('<a href="https://acme.example/blog/guide/">the guide</a>');
      // The notes give the guide WITH its trailing slash; the slashless address is not one they carry.
      expect(body).toContain('<a>the guide again</a>');
      // An invented path on the brand's own site is the link a model writes when it was given none.
      expect(body).toContain('<a>a post</a>');
      // No host is vouched for on a newsletter, an LF-owned one included.
      expect(body).toContain('<a>a course</a>');
      expect(internals().emailNoteLinks()).toEqual(['https://acme.example/blog/guide/', 'https://acme.example/newsletter/november']);
    });

    it('leaves every other surface on the host rule', STATE_ONLY, () => {
      select('email');
      internals().emailBriefOutput.set(newsletterBrief);
      internals().emailCopy.set(copy());
      fixture.detectChanges();

      expect(internals().emailNoteLinks()).toBeNull();
      // An event email with no registration URL vouches only for LF-owned event-page links, so the
      // notes do not unlock the brand's link here.
      expect(internals().emailBodyHtmlPreview()).toContain('<a>the guide</a>');
    });

    it('points the one button at an address from the notes, and nowhere else', STATE_ONLY, () => {
      select('newsletter');
      internals().emailBriefOutput.set(newsletterBrief);

      internals().emailCopy.set(copy({ cta: 'Read More', ctaUrl: 'https://acme.example/newsletter/november' }));
      fixture.detectChanges();
      expect(internals().emailCtaDestination()).toBe('https://acme.example/newsletter/november');

      // The address must match exactly: the notes give it without a trailing slash.
      internals().emailCopy.set(copy({ cta: 'Read More', ctaUrl: 'https://acme.example/newsletter/november/' }));
      fixture.detectChanges();
      expect(internals().emailCtaDestination()).toBe('');

      internals().emailCopy.set(copy({ cta: 'Read More', ctaUrl: 'https://acme.example/elsewhere' }));
      fixture.detectChanges();
      expect(internals().emailCtaDestination()).toBe('');
    });
  });

  describe('A/B test', () => {
    // A second plain draft from the same notes landed on the same subject A did (the brand and
    // the issue's date), so the test compared A against A. B asks for the alternate angle; and a
    // newsletter's B is subject and preheader only, so the body the generator wrote is dropped.
    it("asks for the alternate angle when writing a newsletter's variant B", STATE_ONLY, async () => {
      select('newsletter');
      internals().emailBriefOutput.set(newsletterBrief);
      internals().emailBriefId.set('brief-nl');
      internals().abTestForm.controls.enabled.setValue(true);
      fixture.detectChanges();

      const service = TestBed.inject(CampaignService);
      vi.spyOn(service, 'persistBrief').mockReturnValue(of({ status: 'saved', approved: true, briefId: 'brief-nl', etag: null }) as never);
      const gen = vi
        .spyOn(service, 'generateEmailCopy')
        .mockReturnValue(of({ enabled: true, copy: copy({ subject: 'PyTorch 2.11 is here', preheader: 'And the CFP opens next month' }) }) as never);

      await internals().onGenerateAbTestCopy();
      fixture.detectChanges();

      expect(gen).toHaveBeenCalledWith(expect.any(String), 'brief-nl', expect.anything(), 'alternate-angle', undefined);
      expect(internals().abTestSubjectB()).toBe('PyTorch 2.11 is here');
      expect(internals().abTestForm.controls.bodyHtmlB.value, 'a newsletter B carries no body of its own').toBe('');
    });
  });

  describe('program picker', () => {
    // Newsletter is a standing entry of the first selector, after Events and Education, with no
    // feature flag in front of it: no flag is served in this test, and it is still offered.
    it('offers Newsletter Campaigns after the program types', STATE_ONLY, () => {
      expect(internals().programTypeOptions.map((option) => option.label)).toEqual(['Events Campaigns', 'Education Campaigns', 'Newsletter Campaigns']);
    });
  });

  describe('tabs', () => {
    // A newsletter has no Audience tab. Switching to it from the Email surface's Audience tab left
    // the audience panel showing with no tab selected.
    it('moves off the Audience tab when the send becomes a newsletter', STATE_ONLY, () => {
      select('email');
      internals().selectedEmailTab.set('audience');

      select('newsletter');

      expect(internals().selectedEmailTab()).toBe('planning');
    });

    it('keeps the tab the operator was on when the newsletter has it', STATE_ONLY, () => {
      select('email');
      internals().selectedEmailTab.set('implementation');

      select('newsletter');

      expect(internals().selectedEmailTab()).toBe('implementation');
    });
  });

  describe('staging', () => {
    /**
     * A newsletter's template is the PREVIOUS ISSUE, so a draft staged without copy is last
     * issue's newsletter under this issue's name. The handler already refused it; the button
     * stayed enabled and did nothing when pressed.
     */
    it('cannot be staged until the issue is written, and says why', () => {
      select('newsletter');
      internals().emailBriefOutput.set(newsletterBrief);
      internals().selectedEmailTemplateId.set('900');
      internals().emailAudience.set(builtAudience);
      internals().selectedEmailTab.set('implementation');
      fixture.detectChanges();

      expect(internals().canStageEmail()).toBe(false);
      expect(host().querySelector('[data-testid="campaigns-email-stage-hint"]')?.textContent).toContain('Generate the newsletter content first');

      internals().emailCopy.set(copy());
      fixture.detectChanges();
      expect(internals().canStageEmail()).toBe(true);
    });

    it('never sends the operator to an Audience tab the surface does not have', () => {
      select('newsletter');
      internals().emailBriefOutput.set(newsletterBrief);
      internals().selectedEmailTemplateId.set('900');
      internals().emailCopy.set(copy());
      internals().selectedEmailTab.set('implementation');
      fixture.detectChanges();

      expect(host().querySelector('[data-testid="campaigns-email-audience-goto-btn"]')).toBeNull();
      expect(host().querySelector('[data-testid="campaigns-email-stage-hint"]')?.textContent).toContain('The recipients are not set yet');
    });

    /**
     * The page attaches the previous issue's lists itself, on arrival. While that ran, the hint
     * blamed "an audience write on the Audience tab, possibly for another email".
     */
    it('says the recipients are being attached while the page attaches them', () => {
      select('newsletter');
      internals().emailBriefOutput.set(newsletterBrief);
      internals().selectedEmailTemplateId.set('900');
      internals().emailCopy.set(copy());
      internals().emailAudienceWriteInFlight.set(true);
      internals().selectedEmailTab.set('implementation');
      fixture.detectChanges();

      const hint = host().querySelector('[data-testid="campaigns-email-stage-hint"]')?.textContent ?? '';
      expect(hint).toContain('Waiting for the recipients to attach');
      expect(hint).not.toContain('Audience tab');
      // Shown as text beside the button, never only as a hover tooltip a keyboard or screen-reader user cannot reach.
      expect(host().querySelector('[data-testid="campaigns-email-stage"] [ptooltip]'), 'no hover-only reason').toBeNull();
    });

    it('names the next move while the recipients are being read or need confirming', STATE_ONLY, () => {
      select('newsletter');
      internals().emailBriefOutput.set(newsletterBrief);
      internals().selectedEmailTemplateId.set('900');
      internals().emailCopy.set(copy());

      internals().newsletterAudienceState.set('loading');
      expect(internals().emailStageBlockedReason()).toBe('Waiting for the recipients to attach. Staging opens as soon as that finishes.');

      internals().newsletterAudienceState.set('suggested');
      expect(internals().emailStageBlockedReason()).toBe('Confirm the recipients with Use these recipients above.');

      internals().emailAudience.set(builtAudience);
      expect(internals().emailStageBlockedReason(), 'nothing blocks: the sentence is empty').toBe('');
    });

    it('says the previous issue’s header and footer are kept, not replaced', () => {
      select('newsletter');
      internals().emailBriefOutput.set(newsletterBrief);
      internals().emailCopy.set(copy());
      internals().selectedEmailTab.set('implementation');
      fixture.detectChanges();

      const note = host().querySelector('[data-testid="campaigns-email-preview-note"]')?.textContent ?? '';
      expect(note).toContain('header, footer, social links, fonts and colours are kept');
      expect(note).toContain('its header image unless you replace it');
      expect(note).toContain('content images are kept too');
      expect(note).not.toContain('footer are replaced');
    });
  });

  /**
   * The header image (product feedback, 2026-12-03): the previous issue's is kept unless the
   * operator uploads a file or pastes a link; campaign-service writes the replacement INTO the
   * previous issue's header module. The control itself is tested beside it; these pin what the
   * page does with its choice.
   */
  describe('header image', () => {
    const uploaded: NewsletterHeaderImageChoice = {
      mode: 'upload',
      assetId: 'asset-1',
      imageUrl: '',
      alt: 'Acme',
      link: 'https://acme.example/',
      ready: true,
      previewUrl: 'blob:november',
      previewName: 'november.png',
    };
    const header: AudienceHeaderImage = { src: 'https://f.hubspotusercontent10.net/hubfs/1/acme-header.png', alt: 'Acme', link: 'https://acme.example/' };

    const stageable = (): void => {
      select('newsletter');
      internals().emailBriefOutput.set(newsletterBrief);
      internals().selectedEmailTemplateId.set('900');
      internals().emailAudience.set(builtAudience);
      internals().emailCopy.set(copy());
      fixture.detectChanges();
    };
    const stage = async (): Promise<Record<string, unknown>> => {
      const service = TestBed.inject(CampaignService);
      vi.spyOn(service, 'persistBrief').mockReturnValue(of({ status: 'saved', approved: true, briefId: 'brief-nl', etag: null }) as never);
      const create = vi.spyOn(service, 'createCampaign').mockReturnValue(of({ jobId: 'j1' }) as never);
      await internals().onStageEmailSend();
      return (create.mock.calls[0][0].hubspotConfig ?? {}) as Record<string, unknown>;
    };

    it('stages the operator’s own header, with its alt text and link', STATE_ONLY, async () => {
      stageable();
      internals().onNewsletterHeaderChoice(uploaded);
      fixture.detectChanges();

      const cfg = await stage();
      expect(cfg['heroAssetId']).toBe('asset-1');
      expect(cfg['heroImageAlt']).toBe('Acme');
      expect(cfg['heroLinkUrl']).toBe('https://acme.example/');
      // An upload names the stored asset, never a URL as well: the service takes one or the other.
      expect(cfg['heroImageUrl']).toBeUndefined();
    });

    it('sends no header when the previous issue’s is kept', STATE_ONLY, async () => {
      stageable();

      const cfg = await stage();
      expect(cfg['heroAssetId']).toBeUndefined();
      expect(cfg['heroImageUrl']).toBeUndefined();
      expect(cfg['heroImageAlt']).toBeUndefined();
    });

    /**
     * A newsletter's header is the previous issue's unless the operator's choice replaces it, so
     * the brief's scraped hero and its registration link never stand in for it, in any mode.
     */
    describe('never stages the brief’s scraped hero on a newsletter', () => {
      const withHero = (): void => {
        stageable();
        internals().emailBriefOutput.set({
          ...newsletterBrief,
          eventDetails: {
            ...newsletterBrief.eventDetails,
            heroImageUrl: 'https://events.linuxfoundation.org/hero.png',
            registrationUrl: 'https://acme.example/register',
          },
        } as CampaignBriefOutput);
        fixture.detectChanges();
      };

      it('keep sends no header at all', STATE_ONLY, async () => {
        withHero();
        const cfg = await stage();
        expect(cfg['heroImageUrl']).toBeUndefined();
        expect(cfg['heroLinkUrl']).toBeUndefined();
        expect(cfg['heroAssetId']).toBeUndefined();
      });

      it('an upload sends only the stored asset, with the choice’s own link', STATE_ONLY, async () => {
        withHero();
        internals().onNewsletterHeaderChoice(uploaded);
        const cfg = await stage();
        expect(cfg['heroAssetId']).toBe('asset-1');
        expect(cfg['heroImageUrl']).toBeUndefined();
        expect(cfg['heroLinkUrl']).toBe('https://acme.example/');
      });

      it('a link sends the linked image, not the brief’s', STATE_ONLY, async () => {
        withHero();
        internals().onNewsletterHeaderChoice({ ...uploaded, mode: 'link', assetId: '', imageUrl: 'https://cdn.example.com/december.png', link: '' });
        const cfg = await stage();
        expect(cfg['heroImageUrl']).toBe('https://cdn.example.com/december.png');
        expect(cfg['heroAssetId']).toBeUndefined();
        expect(cfg['heroLinkUrl']).toBeUndefined();
      });
    });

    /** `canStageEmail` holds the button, but Stage is re-checked on its own, before and after its await. */
    describe('refuses an unfinished image choice when Stage runs', () => {
      it('when called with an upload still running', STATE_ONLY, async () => {
        stageable();
        internals().onNewsletterHeaderChoice({ ...uploaded, ready: false, assetId: '' });
        const create = vi.spyOn(TestBed.inject(CampaignService), 'createCampaign').mockReturnValue(of({ jobId: 'j1' }) as never);
        await internals().onStageEmailSend();
        expect(create).not.toHaveBeenCalled();
      });

      it('when a slot becomes unfinished while the brief id resolves', STATE_ONLY, async () => {
        stageable();
        internals().newsletterPreviousBodyImages.set([{ src: 'https://f.hubspotusercontent10.net/hubfs/1/team.png', position: 0.5 }]);
        const service = TestBed.inject(CampaignService);
        vi.spyOn(service, 'persistBrief').mockImplementation(() => {
          internals().onNewsletterBodyImageChoices([
            { slot: 1, mode: 'upload', assetId: '', imageUrl: '', alt: '', link: '', ready: false, previewUrl: '', previewName: 'x.png' },
          ]);
          return of({ status: 'saved', approved: true, briefId: 'brief-nl', etag: null }) as never;
        });
        const create = vi.spyOn(service, 'createCampaign').mockReturnValue(of({ jobId: 'j1' }) as never);
        await internals().onStageEmailSend();
        expect(create).not.toHaveBeenCalled();
        expect(internals().emailStaging()).toBe('error');
      });
    });

    // Full render, driven through the mounted control: the page's binding to it is the claim.
    // Setting the page's choice by hand would be overwritten by the control's own first emit.
    it('holds Stage while the choice is unfinished, and says why', async () => {
      stageable();
      internals().selectedEmailTab.set('implementation');
      fixture.detectChanges();
      const control = fixture.debugElement.query(By.directive(NewsletterHeaderImageComponent)).componentInstance as NewsletterHeaderImageComponent;

      // Upload chosen, nothing uploaded yet.
      control.form.controls.mode.setValue('upload');
      await fixture.whenStable();
      fixture.detectChanges();
      expect(internals().newsletterHeaderChoice()).toMatchObject({ mode: 'upload', ready: false });
      expect(internals().canStageEmail()).toBe(false);
      expect(host().querySelector('[data-testid="campaigns-email-stage-hint"]')?.textContent).toContain('Finish the header image above');

      control.form.controls.mode.setValue('keep');
      await fixture.whenStable();
      fixture.detectChanges();
      expect(internals().canStageEmail()).toBe(true);
    });

    /** The choice belongs to the newsletter surface: an event email's hero comes from its brief. */
    it('is ignored on any other surface', STATE_ONLY, async () => {
      select('email');
      internals().emailBriefOutput.set({ eventDetails: { name: 'KubeCon', slug: 'kubecon', registrationUrl: '' } } as unknown as CampaignBriefOutput);
      internals().selectedEmailTemplateId.set('hs-1');
      internals().emailAudience.set(builtAudience);
      internals().onNewsletterHeaderChoice({ ...uploaded, ready: false });
      fixture.detectChanges();

      expect(internals().canStageEmail()).toBe(true);
      internals().onNewsletterHeaderChoice(uploaded);
      fixture.detectChanges();
      const cfg = await stage();
      expect(cfg['heroAssetId']).toBeUndefined();
    });

    /**
     * The preview opens with the header the draft will (product feedback, 2026-12-04): pictured
     * when the control vouches a URL, named otherwise, with `Change image` leading to the control.
     */
    it('captions the header the preview opens with, per choice', STATE_ONLY, () => {
      select('newsletter');
      const caption = (): string => internals().newsletterHeaderPreviewCaption();
      expect(caption()).toBe('The previous issue’s header is kept');
      internals().onNewsletterHeaderChoice({ ...uploaded, mode: 'keep', previewUrl: header.src, previewName: 'Acme' });
      expect(caption()).toBe('The previous issue’s header is kept: Acme');
      internals().onNewsletterHeaderChoice({ ...uploaded, ready: false, assetId: '' });
      expect(caption()).toBe('Uploading november.png…');
      internals().onNewsletterHeaderChoice(uploaded);
      expect(caption()).toBe('november.png replaces the previous issue’s header');
      internals().onNewsletterHeaderChoice({ ...uploaded, previewUrl: '', previewName: '' });
      expect(caption()).toBe('Upload an image to replace the previous issue’s header');
      internals().onNewsletterHeaderChoice({ ...uploaded, mode: 'link', previewUrl: '', previewName: 'cdn.example.com' });
      expect(caption()).toBe('Image from cdn.example.com replaces the previous issue’s header; it is copied into HubSpot when the draft is staged');
    });

    // Full render, driven through the mounted control: its first emit is what the preview shows.
    it('pictures the chosen header above the preview body, names an untrusted one, and leads back to the control', async () => {
      stageable();
      internals().newsletterPreviousHeader.set(header);
      internals().selectedEmailTab.set('implementation');
      await fixture.whenStable();
      fixture.detectChanges();
      const slot = (): HTMLElement | null => host().querySelector('[data-testid="campaigns-email-preview-newsletter-header"]');
      const picture = (): HTMLImageElement | null => host().querySelector('[data-testid="campaigns-email-preview-newsletter-header-image"]');
      const caption = (): string => host().querySelector('[data-testid="campaigns-email-preview-newsletter-header-caption"]')?.textContent?.trim() ?? '';

      expect(picture()?.getAttribute('src'), 'the kept header, on a HubSpot host, is loaded').toBe(header.src);
      expect(picture()?.getAttribute('referrerpolicy')).toBe('no-referrer');
      expect(caption()).toBe('The previous issue’s header is kept: Acme');
      expect(host().querySelector('[data-testid="campaigns-email-preview-hero"]'), 'the event hero note is not a newsletter’s').toBeNull();

      const control = fixture.debugElement.query(By.directive(NewsletterHeaderImageComponent)).componentInstance as NewsletterHeaderImageComponent;
      control.form.controls.mode.setValue('link');
      control.form.controls.url.setValue('https://cdn.example.com/december.png');
      await fixture.whenStable();
      fixture.detectChanges();
      expect(picture(), 'a link on an arbitrary host is named, never fetched').toBeNull();
      expect(caption()).toContain('Image from cdn.example.com');

      const focus = vi.spyOn(control, 'focus');
      slot()?.querySelector<HTMLButtonElement>('[data-testid="campaigns-email-preview-newsletter-header-change"] button')?.click();
      expect(focus).toHaveBeenCalledTimes(1);
    });

    /** What "Keep" keeps is shown from the same read that names the issue being cloned. */
    it('shows the previous issue’s header from the brand-newsletters read', STATE_ONLY, async () => {
      const service = TestBed.inject(CampaignService);
      vi.spyOn(service, 'persistBrief').mockReturnValue(of({ enabled: true, briefId: 'brief-nl', etag: '"1"', created: true, approved: true }));
      vi.spyOn(service, 'generateEmailCopy').mockReturnValue(of({ enabled: true, copy: copy() }));
      vi.spyOn(service, 'listAudiences').mockReturnValue(of({ enabled: true, audiences: [] }));
      const photo: AudienceContentImage = { src: 'https://f.hubspotusercontent10.net/hubfs/1/team.png', alt: 'The team', position: 0.5 };
      vi.spyOn(service, 'getAudienceBrandNewsletters').mockReturnValue(of([{ ...previousIssue, headerImage: header, bodyImages: [photo] }]));
      vi.spyOn(service, 'attachExistingAudience').mockReturnValue(
        of({
          master: { listId: '3797', name: 'Acme Newsletter Subscriptions', hubspotUrl: '' },
          suppressionListIds: ['3732', '888'],
          audience: { id: 'aud-2', briefId: 'brief-nl', platform: 'hubspot', platformMasterListId: '3797', status: 'built', version: 1 },
        } as AudienceAttachExistingResult)
      );
      vi.spyOn(service, 'describeAudienceLists').mockReturnValue(of([]));

      select('newsletter');
      expect(internals().newsletterHeaderUploadAvailable(), 'unknown until the portal has answered').toBeNull();
      internals().onEmailProceedFromPlanning(newsletterBrief);
      await vi.waitFor(() => expect(internals().newsletterPreviousHeader()).toEqual(header));
      expect(internals().newsletterPreviousBodyImages(), 'the content images come from the same read').toEqual([photo]);
      // A newsletter never runs the template search that usually answers for the channel, so the
      // issues read, from the same portal, is what opens the header's and the slots' upload pickers.
      expect(internals().newsletterHeaderUploadAvailable(), 'the portal answered, so uploads are offered').toBe(true);
      expect(internals().emailChannelEnabled(), 'the template search’s own flag is left unknown: it means "never searched"').toBeNull();

      // A search's own answer stands: the read does not overrule a "not connected".
      internals().emailChannelEnabled.set(false);
      internals().onEmailProceedFromPlanning({ ...newsletterBrief } as CampaignBriefOutput);
      await vi.waitFor(() => expect(internals().newsletterPreviousHeader()).toEqual(header));
      expect(internals().newsletterHeaderUploadAvailable()).toBe(false);
      internals().emailChannelEnabled.set(null);

      // A new plan starts over: the previous header belongs to the issue it was read for.
      internals().onEmailProceedFromPlanning({
        ...newsletterBrief,
        eventDetails: { ...newsletterBrief.eventDetails, referenceEmailIds: [] },
      } as CampaignBriefOutput);
      expect(internals().newsletterPreviousHeader()).toBeNull();
      expect(internals().newsletterPreviousBodyImages()).toEqual([]);
    });
  });

  /**
   * The newsletter's brand-newsletters read proves the HubSpot channel for the image uploads, in
   * its own signal: the template search's flag means "never answered", and the Email surface
   * searches on arrival only while it is unknown, so setting it from the read left that picker blank.
   */
  it('still searches for templates on the Email surface after a newsletter proved the channel', () => {
    const service = TestBed.inject(CampaignService);
    const search = vi.spyOn(service, 'searchHubSpotEmails').mockReturnValue(NEVER);
    select('email');
    const page = fixture.componentInstance as unknown as {
      newsletterChannelProven: WritableSignal<boolean>;
      emailChannelEnabled: WritableSignal<boolean | null>;
      emailTemplates: WritableSignal<unknown>;
      emailTemplatesLoading: WritableSignal<boolean>;
      loadEmailTemplatesIfNeverAnswered(): void;
    };
    page.emailTemplates.set(null);
    page.emailTemplatesLoading.set(false);
    page.emailChannelEnabled.set(null);
    page.newsletterChannelProven.set(true);
    search.mockClear();
    page.loadEmailTemplatesIfNeverAnswered();
    expect(search).toHaveBeenCalledTimes(1);
  });

  /**
   * The image slots (Dec 5 / Dec 7): the staged draft keeps the previous issue's content images
   * where they were, marked in the copy as `[Image N]` lines, and the notes, an upload or a link
   * fill a slot instead.
   */
  describe('image slots', () => {
    const photo: AudienceContentImage = { src: 'https://f.hubspotusercontent10.net/hubfs/1/team.png', alt: 'The team', position: 0.5 };
    const choice = (partial: Partial<NewsletterBodyImageChoice>): NewsletterBodyImageChoice => ({
      slot: 1,
      mode: 'keep',
      assetId: '',
      imageUrl: '',
      alt: '',
      link: '',
      ready: true,
      previewUrl: '',
      previewName: '',
      ...partial,
    });

    const stageable = (): void => {
      select('newsletter');
      internals().emailBriefOutput.set(newsletterBrief);
      internals().selectedEmailTemplateId.set('900');
      internals().emailAudience.set(builtAudience);
      internals().emailCopy.set(copy({ body: '<h2>One</h2><p>a</p><h2>Two</h2><p>b</p>' }));
      fixture.detectChanges();
    };
    const stage = async (): Promise<Record<string, unknown>> => {
      const service = TestBed.inject(CampaignService);
      vi.spyOn(service, 'persistBrief').mockReturnValue(of({ status: 'saved', approved: true, briefId: 'brief-nl', etag: null }) as never);
      const create = vi.spyOn(service, 'createCampaign').mockReturnValue(of({ jobId: 'j1' }) as never);
      await internals().onStageEmailSend();
      return (create.mock.calls[0][0].hubspotConfig ?? {}) as Record<string, unknown>;
    };

    it('writes a slot line into the copy where the previous issue had each image, in the preview and the staged body', STATE_ONLY, async () => {
      stageable();
      expect(internals().emailBodyHtmlPreview()).not.toContain('[Image');
      internals().newsletterPreviousBodyImages.set([photo]);
      fixture.detectChanges();
      expect(internals().emailBodyHtmlPreview()).toBe('<h2>One</h2><p>a</p><p>[Image 1: The team]</p><h2>Two</h2><p>b</p>');

      const cfg = await stage();
      expect(cfg['bodyHtml']).toContain('<p>[Image 1: The team]</p>');
      expect(cfg['bodyImages'], 'every slot kept: the draft keeps them untold').toBeUndefined();
    });

    it('stages the slots’ own images, slot N at index N-1', STATE_ONLY, async () => {
      stageable();
      internals().newsletterPreviousBodyImages.set([photo, photo]);
      internals().onNewsletterBodyImageChoices([
        choice({ slot: 1 }),
        choice({ slot: 2, mode: 'notes', imageUrl: 'https://cdn.example.com/keynote.png', alt: 'Keynote', link: 'https://acme.example/keynote' }),
      ]);
      const cfg = await stage();
      expect(cfg['bodyImages']).toEqual([{}, { imageUrl: 'https://cdn.example.com/keynote.png', link: 'https://acme.example/keynote', alt: 'Keynote' }]);
    });

    it('offers the image links in the notes to the slots, and nothing on another surface', STATE_ONLY, () => {
      select('newsletter');
      internals().emailBriefOutput.set({
        ...newsletterBrief,
        eventDetails: { ...newsletterBrief.eventDetails, sourceText: `${NOTES}\nKeynote photo: https://cdn.example.com/keynote.png` },
      } as CampaignBriefOutput);
      expect(internals().newsletterNoteImageLinks()).toEqual(['https://cdn.example.com/keynote.png']);
      select('email');
      expect(internals().newsletterNoteImageLinks()).toEqual([]);
    });

    // Full render, driven through the mounted slot control: the page's binding to it is the claim.
    it('holds Stage while a slot’s choice is unfinished, and says why', async () => {
      stageable();
      internals().newsletterPreviousBodyImages.set([photo]);
      internals().selectedEmailTab.set('implementation');
      await fixture.whenStable();
      fixture.detectChanges();
      const slot = fixture.debugElement.query(By.directive(NewsletterBodyImageSlotComponent)).componentInstance as NewsletterBodyImageSlotComponent;
      expect(slot.slot()).toBe(1);
      expect(internals().newsletterBodyImageChoices()).toEqual([expect.objectContaining({ slot: 1, mode: 'keep', ready: true, previous: photo })]);

      slot.form.controls.mode.setValue('upload');
      await fixture.whenStable();
      fixture.detectChanges();
      expect(internals().canStageEmail()).toBe(false);
      // The slot's report reaches the page during that pass; the hint is drawn on the next.
      fixture.detectChanges();
      expect(host().querySelector('[data-testid="campaigns-email-stage-hint"]')?.textContent).toContain('Finish the images above');

      slot.form.controls.mode.setValue('keep');
      await fixture.whenStable();
      fixture.detectChanges();
      expect(internals().canStageEmail()).toBe(true);
    });

    /**
     * The preview's strip of content images: the body frame loads nothing, so each slot's picture
     * is shown beside it, from the slot's vouched URL, with a caption that says what the draft
     * carries there. One row per mode, and one for a slot the notes added past the previous images.
     */
    it('describes each slot beside the preview: what the draft carries at its line, loaded only from the vouched URL', STATE_ONLY, () => {
      select('newsletter');
      internals().newsletterPreviousBodyImages.set([photo, photo, photo, photo, photo]);
      internals().onNewsletterBodyImageChoices([
        choice({ slot: 1, previewUrl: photo.src, previewName: 'The team', previous: photo }),
        choice({
          slot: 2,
          mode: 'upload',
          assetId: '',
          ready: false,
          previewUrl: 'blob:http://localhost/abc',
          previewName: 'keynote.png',
          alt: 'Keynote',
          previous: photo,
        }),
        choice({ slot: 3, mode: 'link', imageUrl: 'https://cdn.example.com/x.png', previewName: 'cdn.example.com', previous: photo }),
        choice({ slot: 4, mode: 'notes', imageUrl: 'https://cdn.example.com/y.png', previewName: 'cdn.example.com' }),
        choice({ slot: 5, mode: 'upload', ready: false }),
      ]);
      expect(internals().newsletterBodyImagePreviews()).toEqual([
        { slot: 1, src: photo.src, alt: 'The team', caption: 'The previous issue’s image is kept: The team' },
        { slot: 2, src: 'blob:http://localhost/abc', alt: 'Keynote', caption: 'Uploading keynote.png…' },
        {
          slot: 3,
          src: '',
          alt: 'The team',
          caption: 'Image from cdn.example.com replaces the previous issue’s image; it is copied into HubSpot when the draft is staged',
        },
        {
          slot: 4,
          src: '',
          alt: 'Image 4',
          caption: 'Image from cdn.example.com, in the notes, is added after the content; it is copied into HubSpot when the draft is staged',
        },
        { slot: 5, src: '', alt: 'Image 5', caption: 'Upload an image for this place' },
      ]);
    });

    /**
     * The header and image controls live inside the Implement step, which Plan and Monitor
     * replace: a trip there and back must not reset them to "keep" and lose what was chosen.
     */
    describe('keeps the image choices across a trip to another tab', () => {
      const header: AudienceHeaderImage = { src: 'https://f.hubspotusercontent10.net/hubfs/1/acme-header.png', alt: 'Acme', link: 'https://acme.example/' };
      const mountImplement = async (): Promise<void> => {
        internals().selectedEmailTab.set('implementation');
        await fixture.whenStable();
        fixture.detectChanges();
        fixture.detectChanges();
      };
      const headerControl = (): NewsletterHeaderImageComponent | undefined =>
        fixture.debugElement.query(By.directive(NewsletterHeaderImageComponent))?.componentInstance as NewsletterHeaderImageComponent | undefined;
      const slotControl = (): NewsletterBodyImageSlotComponent | undefined =>
        fixture.debugElement.query(By.directive(NewsletterBodyImageSlotComponent))?.componentInstance as NewsletterBodyImageSlotComponent | undefined;

      // Chosen before the brief's save has landed: the id is still '' while the operator works.
      const chooseAndLeave = async (): Promise<void> => {
        stageable();
        internals().emailBriefId.set('');
        internals().newsletterPreviousHeader.set(header);
        internals().newsletterPreviousBodyImages.set([photo]);
        await mountImplement();

        // The header: a pasted link. The slot: a finished upload.
        headerControl()!.form.controls.mode.setValue('link');
        headerControl()!.form.controls.url.setValue('https://cdn.example.com/december.png');
        const slot = slotControl()! as unknown as {
          assetId: WritableSignal<string>;
          assetName: WritableSignal<string>;
          form: NewsletterBodyImageSlotComponent['form'];
        };
        slot.form.controls.mode.setValue('upload');
        slot.assetId.set('asset-7');
        slot.assetName.set('team.png');
        await fixture.whenStable();
        fixture.detectChanges();
        expect(internals().newsletterHeaderChoice()).toMatchObject({ mode: 'link', imageUrl: 'https://cdn.example.com/december.png', ready: true });
        expect(internals().newsletterBodyImageChoices()).toEqual([expect.objectContaining({ slot: 1, mode: 'upload', assetId: 'asset-7', ready: true })]);

        internals().selectedEmailTab.set('insights');
        await fixture.whenStable();
        fixture.detectChanges();
        expect(headerControl(), 'Monitor replaces the Implement step').toBeUndefined();
      };

      it('restores an uploaded image and a pasted link, and stages them', async () => {
        await chooseAndLeave();
        await mountImplement();

        expect(headerControl()!.form.getRawValue()).toMatchObject({ mode: 'link', url: 'https://cdn.example.com/december.png' });
        expect(slotControl()!.form.controls.mode.value).toBe('upload');
        expect(internals().newsletterHeaderChoice()).toMatchObject({ mode: 'link', imageUrl: 'https://cdn.example.com/december.png', ready: true });
        // The upload comes back as its stored asset; its local picture went with the old control.
        expect(internals().newsletterBodyImageChoices()).toEqual([
          expect.objectContaining({ slot: 1, mode: 'upload', assetId: 'asset-7', ready: true, previewUrl: '', previewName: 'team.png' }),
        ]);

        const cfg = await stage();
        expect(cfg['heroImageUrl']).toBe('https://cdn.example.com/december.png');
        expect((cfg['bodyImages'] as Record<string, unknown>[])[0]).toMatchObject({ assetId: 'asset-7' });
      });

      it('keeps a choice made before the brief id landed', async () => {
        await chooseAndLeave();
        // The save lands while the operator is away: the id changes, the issue does not.
        internals().emailBriefId.set('brief-saved-later');
        await mountImplement();

        expect(headerControl()!.form.controls.mode.value).toBe('link');
        expect(internals().newsletterBodyImageChoices()).toEqual([expect.objectContaining({ slot: 1, mode: 'upload', assetId: 'asset-7' })]);
      });

      it('starts over for another issue, even one not saved yet', async () => {
        await chooseAndLeave();
        // A new hand-over from Plan, its id still '' as the last one's was not.
        internals().emailBriefOutput.set({
          ...newsletterBrief,
          eventDetails: { ...newsletterBrief.eventDetails, newsletterIssue: 'December 2026' },
        } as CampaignBriefOutput);
        internals().emailBriefId.set('');
        await mountImplement();

        expect(headerControl()!.form.controls.mode.value).toBe('keep');
        expect(slotControl()!.form.controls.mode.value).toBe('keep');
        expect(internals().newsletterHeaderChoice().mode).toBe('keep');
      });

      it('keeps a notes link the operator turned down turned down', async () => {
        stageable();
        internals().emailBriefId.set('brief-nl');
        internals().emailBriefOutput.set({
          ...newsletterBrief,
          eventDetails: { ...newsletterBrief.eventDetails, sourceText: `${NOTES}\nKeynote photo: https://cdn.example.com/keynote.png` },
        } as CampaignBriefOutput);
        internals().newsletterPreviousBodyImages.set([photo]);
        await mountImplement();
        expect(slotControl()!.form.controls.mode.value, 'an image link in the notes is chosen for the slot').toBe('notes');

        // The operator keeps the previous image instead, as a click would: dirty, then set.
        slotControl()!.form.controls.mode.markAsDirty();
        slotControl()!.form.controls.mode.setValue('keep');
        await fixture.whenStable();
        fixture.detectChanges();

        internals().selectedEmailTab.set('insights');
        await fixture.whenStable();
        fixture.detectChanges();
        await mountImplement();
        expect(slotControl()!.form.controls.mode.value).toBe('keep');
        expect(internals().newsletterBodyImageChoices()).toEqual([expect.objectContaining({ slot: 1, mode: 'keep' })]);
      });
    });

    /**
     * The image choices belong to one issue on one foundation, and nothing else may drop or carry
     * them: not a slot unmounting while the previous issue is read again, and not a control left
     * on screen across a foundation switch.
     */
    describe('keeps the image choices to their issue', () => {
      const second: AudienceContentImage = { src: 'https://f.hubspotusercontent10.net/hubfs/1/stage.png', alt: 'Stage', position: 0.9 };
      const mountImplement = async (): Promise<void> => {
        internals().selectedEmailTab.set('implementation');
        await fixture.whenStable();
        fixture.detectChanges();
        fixture.detectChanges();
      };
      const slotControls = (): NewsletterBodyImageSlotComponent[] =>
        fixture.debugElement.queryAll(By.directive(NewsletterBodyImageSlotComponent)).map((el) => el.componentInstance as NewsletterBodyImageSlotComponent);
      const headerControl = (): NewsletterHeaderImageComponent | undefined =>
        fixture.debugElement.query(By.directive(NewsletterHeaderImageComponent))?.componentInstance as NewsletterHeaderImageComponent | undefined;
      /** Slot 1 a finished upload, slot 2 a pasted link, through the mounted slot controls. */
      const chooseInSlots = async (): Promise<void> => {
        const [one, two] = slotControls() as unknown as {
          assetId: WritableSignal<string>;
          assetName: WritableSignal<string>;
          form: NewsletterBodyImageSlotComponent['form'];
        }[];
        one.form.controls.mode.setValue('upload');
        one.assetId.set('asset-7');
        one.assetName.set('team.png');
        two.form.controls.mode.setValue('link');
        two.form.controls.url.setValue('https://cdn.example.com/december.png');
        await fixture.whenStable();
        fixture.detectChanges();
      };
      const expectChosen = (): void => {
        expect(internals().newsletterBodyImageChoices()).toEqual([
          expect.objectContaining({ slot: 1, mode: 'upload', assetId: 'asset-7', ready: true }),
          expect.objectContaining({ slot: 2, mode: 'link', imageUrl: 'https://cdn.example.com/december.png', ready: true }),
        ]);
      };

      it('keeps a finished upload and a pasted link while the previous issue is read again', async () => {
        const service = TestBed.inject(CampaignService);
        const issues = vi
          .spyOn(service, 'getAudienceBrandNewsletters')
          .mockReturnValueOnce(of([{ ...previousIssue, bodyImages: [photo, second] }]))
          .mockReturnValue(NEVER);
        stageable();
        internals().emailBriefId.set('brief-nl');
        internals().onRetryNewsletterAudience();
        await vi.waitFor(() => expect(internals().newsletterPreviousBodyImages()).toEqual([photo, second]));
        await mountImplement();
        await chooseInSlots();
        expectChosen();

        // Read again, and still reading: the slots stay, with what the operator gave them.
        internals().onRetryNewsletterAudience();
        await fixture.whenStable();
        fixture.detectChanges();
        expect(issues).toHaveBeenCalledTimes(2);
        expect(slotControls()).toHaveLength(2);
        expect(slotControls()[0].form.controls.mode.value).toBe('upload');
        expectChosen();
      });

      it('gives a slot that unmounts and mounts again its latest choice', async () => {
        stageable();
        internals().newsletterPreviousBodyImages.set([photo, second]);
        await mountImplement();
        await chooseInSlots();

        internals().newsletterPreviousBodyImages.set([]);
        await fixture.whenStable();
        fixture.detectChanges();
        expect(slotControls()).toHaveLength(0);
        expect(internals().newsletterBodyImageChoices(), 'a slot the issue no longer has stages nothing').toEqual([]);

        internals().newsletterPreviousBodyImages.set([photo, second]);
        await fixture.whenStable();
        fixture.detectChanges();
        fixture.detectChanges();
        expect(slotControls().map((slot) => slot.form.controls.mode.value)).toEqual(['upload', 'link']);
        expectChosen();
      });

      it('starts the controls over when the foundation changes while Implement is open', async () => {
        stageable();
        internals().newsletterPreviousBodyImages.set([photo, second]);
        await mountImplement();
        headerControl()!.form.controls.mode.setValue('link');
        headerControl()!.form.controls.url.setValue('https://cdn.example.com/header.png');
        await chooseInSlots();
        const before = headerControl();
        expect(internals().newsletterHeaderChoice().mode).toBe('link');

        // The selected foundation is stored beyond this page, so it is put back for the specs after this one.
        const context = TestBed.inject(ProjectContextService);
        try {
          context.setFoundation({ uid: 'uid-other', slug: 'other', name: 'Other' }, false);
          TestBed.tick();
          await fixture.whenStable();
          fixture.detectChanges();
          fixture.detectChanges();

          expect(internals().newsletterHeaderChoice().mode, 'the choice was for the other foundation').toBe('keep');
          expect(internals().newsletterBodyImageChoices()).toEqual([]);
          const after = headerControl();
          expect(after, 'the header control is still on screen').toBeDefined();
          expect(after, 'it is a fresh one').not.toBe(before);
          expect(after!.form.controls.mode.value).toBe('keep');
        } finally {
          context.setFoundation({ uid: 'uid-tlf', slug: 'tlf', name: 'tlf' }, false);
        }
      });
    });

    /**
     * campaign-service reads the images of the brand's LATEST issue only, so an issue cloned from
     * an older one has nothing to show or replace: no controls, no slot lines, nothing staged.
     */
    it('offers no image controls for an issue cloned from an older newsletter, and stages none', async () => {
      const service = TestBed.inject(CampaignService);
      const latest: AudienceLastSentEmail = { ...previousIssue, emailId: '901', emailName: '26Q2 - Acme - Newsletter - November' };
      vi.spyOn(service, 'getAudienceBrandNewsletters').mockReturnValue(
        of([
          { ...latest, headerImage: { src: 'https://f.hubspotusercontent10.net/hubfs/1/h.png' }, bodyImages: [photo] },
          { ...previousIssue, bodyImages: [photo] },
        ])
      );
      stageable();
      internals().emailBriefId.set('brief-nl');
      internals().emailAudience.set(builtAudience);
      internals().onRetryNewsletterAudience();
      await vi.waitFor(() => expect(internals().newsletterTemplateIsLatest()).toBe(false));
      expect(internals().newsletterPreviousHeader()).toBeNull();
      expect(internals().newsletterPreviousBodyImages()).toEqual([]);

      internals().selectedEmailTab.set('implementation');
      await fixture.whenStable();
      fixture.detectChanges();
      fixture.detectChanges();
      expect(fixture.debugElement.query(By.directive(NewsletterHeaderImageComponent))).toBeNull();
      expect(fixture.debugElement.query(By.directive(NewsletterBodyImagesComponent))).toBeNull();
      const note = host().querySelector('[data-testid="campaigns-newsletter-images-latest-only"]')?.textContent?.trim();
      expect(note).toBe(
        "Images can be changed when the issue is cloned from the latest issue. This issue keeps 26Q2 - Acme - Newsletter - October's header and images where they were."
      );
      expect(host().querySelector('[data-testid="campaigns-email-preview-newsletter-header-change"]')).toBeNull();
      expect(
        host().querySelector('[data-testid="campaigns-email-preview-newsletter-header-caption"]')?.textContent?.trim(),
        'the header kept is the cloned issue’s, by name'
      ).toBe("26Q2 - Acme - Newsletter - October's header is kept");
      expect(internals().emailBodyHtmlPreview()).not.toContain('[Image');

      const cfg = await stage();
      expect(cfg['heroAssetId']).toBeUndefined();
      expect(cfg['heroImageUrl']).toBeUndefined();
      expect(cfg['bodyImages']).toBeUndefined();
    });

    /** The cloned issue's name is HubSpot's text: a `$&` or `$'` in it is shown as written, never read as a pattern. */
    it('names an older cloned issue exactly as written, replacement patterns and all', STATE_ONLY, () => {
      select('newsletter');
      internals().newsletterTemplateIsLatest.set(false);
      internals().newsletterTemplateName.set("Q4 $& recap $' and $1");
      expect(internals().newsletterImagesLatestOnlyNote()).toBe(
        "Images can be changed when the issue is cloned from the latest issue. This issue keeps Q4 $& recap $' and $1's header and images where they were."
      );
      expect(internals().newsletterHeaderPreviewCaption()).toBe("Q4 $& recap $' and $1's header is kept");
      internals().newsletterTemplateName.set('');
      expect(internals().newsletterHeaderPreviewCaption()).toBe("The chosen issue's header is kept");
    });

    /** The BFF's one definite refusal of a newsletter create: nothing was created, so nothing is held. */
    it('says to try again, and holds nothing, when the BFF cannot confirm the issue is a newsletter', STATE_ONLY, async () => {
      stageable();
      const service = TestBed.inject(CampaignService);
      vi.spyOn(service, 'persistBrief').mockReturnValue(of({ status: 'saved', approved: true, briefId: 'brief-nl', etag: null }) as never);
      vi.spyOn(service, 'createCampaign').mockReturnValue(
        throwError(
          () => new HttpErrorResponse({ status: 503, error: { error: NEWSLETTER_BRIEF_UNCONFIRMED_MESSAGE, code: NEWSLETTER_BRIEF_UNCONFIRMED_CODE } })
        )
      );
      await internals().onStageEmailSend();
      expect(internals().emailStaging()).toBe('error');
      expect(internals().emailStagingMessage()).toBe(NEWSLETTER_BRIEF_UNCONFIRMED_MESSAGE);
      expect(internals().emailStagingUnresolved(), 'nothing was created, so Stage is not held').toBe(false);
    });

    // Full render, driven through the mounted slot control: its report is what the strip shows.
    it('pictures each slot beside the preview body, names an untrusted one, and leads back to the images control', async () => {
      stageable();
      internals().newsletterPreviousBodyImages.set([photo]);
      internals().selectedEmailTab.set('implementation');
      await fixture.whenStable();
      fixture.detectChanges();
      fixture.detectChanges();
      const strip = (): HTMLElement | null => host().querySelector('[data-testid="campaigns-email-preview-newsletter-images"]');
      const picture = (): HTMLImageElement | null => host().querySelector('[data-testid="campaigns-email-preview-newsletter-image-1-picture"]');
      const caption = (): string => host().querySelector('[data-testid="campaigns-email-preview-newsletter-image-1-caption"]')?.textContent?.trim() ?? '';

      expect(strip()).not.toBeNull();
      expect(picture()?.getAttribute('src'), 'the kept image, on a HubSpot host, is loaded').toBe(photo.src);
      expect(picture()?.getAttribute('referrerpolicy')).toBe('no-referrer');
      expect(picture()?.getAttribute('alt')).toBe('The team');
      expect(caption()).toBe('The previous issue’s image is kept: The team');

      const slot = fixture.debugElement.query(By.directive(NewsletterBodyImageSlotComponent)).componentInstance as NewsletterBodyImageSlotComponent;
      slot.form.controls.mode.setValue('link');
      slot.form.controls.url.setValue('https://cdn.example.com/december.png');
      await fixture.whenStable();
      fixture.detectChanges();
      fixture.detectChanges();
      expect(picture(), 'a link on an arbitrary host is named, never fetched').toBeNull();
      expect(caption()).toContain('Image from cdn.example.com');

      const control = fixture.debugElement.query(By.directive(NewsletterBodyImagesComponent)).componentInstance as NewsletterBodyImagesComponent;
      const focus = vi.spyOn(control, 'focus');
      strip()?.querySelector<HTMLButtonElement>('[data-testid="campaigns-email-preview-newsletter-images-change"] button')?.click();
      expect(focus).toHaveBeenCalledTimes(1);
    });
  });

  /**
   * The waits on Implement, named (product feedback, 2026-12-03): the attach and the draft run on
   * arrival and the HubSpot draft on Stage, each a portal read of tens of seconds. The panel is
   * the page's own account of the steps, so these pin what each state maps to.
   */
  describe('progress', () => {
    const states = (): string[] => (internals().newsletterImplementProgress() ?? []).map((step) => step.state);

    it('appears only while a step runs, and only for a newsletter', STATE_ONLY, () => {
      select('newsletter');
      expect(internals().newsletterImplementProgress()).toBeNull();

      internals().newsletterAudienceState.set('loading');
      expect(states()).toEqual(['active', 'pending', 'pending']);

      select('email');
      expect(internals().newsletterImplementProgress()).toBeNull();
    });

    it('walks the steps as the attach, the draft and the staging run', STATE_ONLY, () => {
      select('newsletter');
      internals().newsletterAudienceState.set('attached');
      internals().emailCopyState.set('generating');
      expect(states()).toEqual(['done', 'active', 'pending']);

      internals().emailCopyState.set('idle');
      internals().emailCopy.set(copy());
      internals().emailStaging.set('staging');
      expect(states()).toEqual(['done', 'done', 'active']);

      internals().emailStaging.set('done');
      expect(internals().newsletterImplementProgress(), 'nothing runs any more').toBeNull();
    });

    it('says what a skipped or failed step means while a later one runs', STATE_ONLY, () => {
      select('newsletter');
      internals().newsletterAudienceState.set('suggested');
      internals().emailCopyState.set('generating');
      const steps = internals().newsletterImplementProgress() ?? [];
      expect(steps[0]).toMatchObject({ state: 'skipped', hint: expect.stringContaining('Confirm the suggested recipients') });

      internals().newsletterAudienceState.set('failed');
      expect((internals().newsletterImplementProgress() ?? [])[0]).toMatchObject({ state: 'failed', hint: expect.stringContaining('Send audience') });
    });

    it('is drawn at the top of the Implement step while the recipients attach', () => {
      select('newsletter');
      internals().emailBriefOutput.set(newsletterBrief);
      internals().selectedEmailTab.set('implementation');
      internals().newsletterAudienceState.set('loading');
      fixture.detectChanges();

      const block = host().querySelector('[data-testid="campaigns-email-implementation"]');
      const panel = block?.querySelector('[data-testid="campaigns-newsletter-implement-progress"]');
      expect(panel?.textContent).toContain("Attaching the last issue's recipients");
      // The page keeps its own sr-only live regions; within the step, the panel is the only one.
      expect(block?.querySelectorAll('[role="status"]').length, 'one live region for the step').toBe(1);
    });
  });

  /**
   * A subject-line test (product feedback, 2026-12-03): a newsletter issue keeps one body under the
   * previous issue's header and footer, so its variant B is a subject and a preheader, and
   * campaign-service gives HubSpot's copy of the staged issue those two. The payload carries no
   * body B, and the form offers none.
   */
  describe('subject-line A/B test', () => {
    const stageable = (): void => {
      select('newsletter');
      internals().emailBriefOutput.set(newsletterBrief);
      internals().selectedEmailTemplateId.set('900');
      internals().emailAudience.set(builtAudience);
      internals().emailCopy.set(copy());
      fixture.detectChanges();
    };
    // The subject goes in BEFORE the tick: ticking an empty variant B starts a generation.
    const armVariant = (subjectB: string, preheaderB = ''): void => {
      internals().abTestForm.controls.subjectB.setValue(subjectB);
      internals().abTestForm.controls.preheaderB.setValue(preheaderB);
      internals().abTestForm.controls.enabled.setValue(true);
      fixture.detectChanges();
    };
    const stage = async (): Promise<Record<string, unknown>> => {
      const service = TestBed.inject(CampaignService);
      vi.spyOn(service, 'persistBrief').mockReturnValue(of({ status: 'saved', approved: true, briefId: 'brief-nl', etag: null }) as never);
      const create = vi.spyOn(service, 'createCampaign').mockReturnValue(of({ jobId: 'j1' }) as never);
      await internals().onStageEmailSend();
      // The request names its surface: the BFF's subject-only gate reads it.
      expect(create.mock.calls[0][0].deliveryType).toBe('newsletter');
      return (create.mock.calls[0][0].hubspotConfig ?? {}) as Record<string, unknown>;
    };

    it('stages the variant on its subject alone, with its preheader and no body', STATE_ONLY, async () => {
      stageable();
      armVariant('Acme Newsletter: what November brought', 'The other way round');

      expect(internals().abTestIsStageable()).toBe(true);
      const cfg = await stage();
      expect(cfg['abTestEnabled']).toBe(true);
      expect(cfg['subjectB']).toBe('Acme Newsletter: what November brought');
      expect(cfg['preheaderB']).toBe('The other way round');
      expect(cfg['bodyHtmlB']).toBeUndefined();
    });

    it('is no test without a subject', STATE_ONLY, async () => {
      stageable();
      armVariant('', 'A preheader alone');

      expect(internals().abTestIsStageable()).toBe(false);
      const cfg = await stage();
      expect(cfg['abTestEnabled']).toBeUndefined();
      expect(cfg['subjectB']).toBeUndefined();
    });

    it('offers the subject and preheader, no body editor, and sets the two subjects side by side', () => {
      stageable();
      internals().selectedEmailTab.set('implementation');
      armVariant('Acme Newsletter: what November brought');

      const block = host().querySelector('[data-testid="campaigns-email-abtest"]');
      expect(block, 'the A/B control is offered on a newsletter').not.toBeNull();
      expect(host().querySelector('[data-testid="campaigns-email-abtest-newsletter-note"]')?.textContent).toContain('sample of the list');
      // `lfx-input-text` renders its dataTest as `data-test`.
      expect(host().querySelector('[data-test="campaigns-email-abtest-subject-b"]')).not.toBeNull();
      expect(host().querySelector('[data-test="campaigns-email-abtest-preheader-b"]')).not.toBeNull();
      expect(host().querySelector('[data-testid="campaigns-email-abtest-body-b"]'), 'no body editor: both halves carry the issue').toBeNull();
      expect(host().querySelector('[data-testid="campaigns-email-abtest-preview"]'), 'no body preview either').toBeNull();
      expect(host().querySelector('[data-testid="campaigns-email-abtest-subjects-a"]')?.textContent?.trim()).toBe('Acme Newsletter: the guide is out');
      expect(host().querySelector('[data-testid="campaigns-email-abtest-subjects-b"]')?.textContent?.trim()).toBe('Acme Newsletter: what November brought');
      expect(host().querySelector('[data-testid="campaigns-email-abtest-empty-warning"]')).toBeNull();
    });
  });

  describe('clone source', () => {
    /** A clone takes its sender, subscription type, header and footer from the source. */
    it("picks only the previous issue the plan named, never another brand's newsletter", STATE_ONLY, () => {
      const pick = (templates: { id: string; name: string; state: string }[]): string => {
        internals().selectedEmailTemplateId.set('');
        (fixture.componentInstance as unknown as { autoSelectNewsletterTemplate(t: unknown[]): void }).autoSelectNewsletterTemplate(templates);
        return internals().selectedEmailTemplateId();
      };
      select('newsletter');
      internals().emailBriefOutput.set(newsletterBrief);
      const otherBrand = { id: '500', name: 'Other Foundation Newsletter - October', state: 'PUBLISHED' };

      expect(pick([otherBrand, { id: '900', name: '26Q2 - Acme - Newsletter - October', state: 'PUBLISHED' }])).toBe('900');
      expect(pick([otherBrand])).toBe('');
      internals().emailBriefOutput.set({ ...newsletterBrief, eventDetails: { ...newsletterBrief.eventDetails, referenceEmailIds: [] } } as CampaignBriefOutput);
      expect(pick([otherBrand])).toBe('');
    });
  });

  describe('drafting after a reset', () => {
    /** The latch is once per stage; discarding the copy must re-arm it, or Stage clones the template's old content. */
    it('re-arms the auto-draft when the copy is discarded', STATE_ONLY, () => {
      const component = fixture.componentInstance as unknown as { emailCopyAutoGeneratedFor: string; resetEmailBriefDerivedState(): void };
      component.emailCopyAutoGeneratedFor = 'tlf|acme-newsletter-november-2026|Newsletter';
      component.resetEmailBriefDerivedState();
      expect(component.emailCopyAutoGeneratedFor).toBe('');
    });
  });

  describe('drafting on arrival', () => {
    // Kept on the full render: on the empty-template page the draft on arrival does not start
    // (generateEmailCopy is never called), so a state-only version would not exercise it.
    it('writes the issue as soon as the plan is handed over, with no variant', async () => {
      const service = TestBed.inject(CampaignService);
      vi.spyOn(service, 'persistBrief').mockReturnValue(of({ enabled: true, briefId: 'brief-nl', etag: '"1"', created: true, approved: true }));
      vi.spyOn(service, 'getAudienceBrandNewsletters').mockReturnValue(of([]));
      vi.spyOn(service, 'searchAudienceLists').mockReturnValue(of([]));
      vi.spyOn(service, 'getAudienceSuppressionLists').mockReturnValue(of({ lists: [] }) as never);
      const generateEmailCopy = vi.spyOn(service, 'generateEmailCopy').mockReturnValue(of({ enabled: true, copy: copy() }));

      select('newsletter');
      internals().onEmailProceedFromPlanning(newsletterBrief);
      await fixture.whenStable();
      fixture.detectChanges();

      expect(internals().selectedEmailTab()).toBe('implementation');
      expect(generateEmailCopy).toHaveBeenCalledTimes(1);
      expect(generateEmailCopy).toHaveBeenCalledWith('tlf', 'brief-nl', 'Newsletter', undefined, undefined);
      expect(internals().emailCopy()?.subject).toBe('Acme Newsletter: the guide is out');
      // The template is the first previous issue the planner ticked.
      expect(internals().selectedEmailTemplateId()).toBe('900');
    });
  });

  describe('who the issue goes to', () => {
    /**
     * The recipients are attached FOR the operator and the surface has no Audience tab, so before
     * this the only thing on screen ahead of a send to every subscriber was "Master list 3797".
     */
    it('names, sizes and explains each attached list', async () => {
      const describeAudienceLists = vi
        .spyOn(TestBed.inject(CampaignService), 'describeAudienceLists')
        .mockReturnValue(of([description('3797', 'Acme Newsletter Subscriptions', 13468), description('3732', 'Master Exclusion List')]));

      select('newsletter');
      internals().emailBriefOutput.set(newsletterBrief);
      internals().emailAudience.set(builtAudience);
      internals().selectedEmailTab.set('implementation');
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(describeAudienceLists).toHaveBeenCalledWith('tlf', { listIds: ['3797', '3732', '888'] });
      expect(internals().newsletterAudienceIncludes()).toEqual([
        expect.objectContaining({ listId: '3797', name: 'Acme Newsletter Subscriptions', size: 13468 }),
      ]);
      // A list the read did not answer for keeps its id rather than disappearing.
      expect(
        internals()
          .newsletterAudienceExcludes()
          .map((item) => item.name)
      ).toEqual(['Master Exclusion List', 'List 888']);

      const panel = host().querySelector('[data-testid="campaigns-newsletter-audience-meaning"]');
      expect(panel?.textContent).toContain('Who this issue goes to');
      expect(panel?.textContent).toContain('Acme Newsletter Subscriptions');
      expect(panel?.textContent).toContain('except anyone in any of the 2 excluded lists');
    });

    /**
     * A NEW issue, the ordinary case: the page attaches the previous issue's lists and keeps the
     * row the attach returns. That row is slim, naming the send list but not the suppression
     * lists, which upstream reports beside it. Dropping them made the panel say the issue went to
     * everyone in the included list, until the brief was reopened and its stored row read.
     */
    it('names the exclusions of an audience attached a moment ago, as upstream recorded them', async () => {
      const service = TestBed.inject(CampaignService);
      vi.spyOn(service, 'persistBrief').mockReturnValue(of({ enabled: true, briefId: 'brief-nl', etag: '"1"', created: true, approved: true }));
      vi.spyOn(service, 'generateEmailCopy').mockReturnValue(of({ enabled: true, copy: copy() }));
      // The brief is new: upstream holds no audience for it yet.
      vi.spyOn(service, 'listAudiences').mockReturnValue(of({ enabled: true, audiences: [] }));
      vi.spyOn(service, 'getAudienceBrandNewsletters').mockReturnValue(of([previousIssue]));
      // Upstream records the project's standing suppression list (9001) in place of a standard
      // list it was sent (888), so what it reports is not simply what the page asked for.
      const attachExistingAudience = vi.spyOn(service, 'attachExistingAudience').mockReturnValue(
        of({
          master: { listId: '3797', name: 'Acme Newsletter Subscriptions', hubspotUrl: '' },
          suppressionListIds: ['3732', '9001'],
          audience: { id: 'aud-2', briefId: 'brief-nl', platform: 'hubspot', platformMasterListId: '3797', status: 'built', version: 1 },
        })
      );
      const describeAudienceLists = vi
        .spyOn(service, 'describeAudienceLists')
        .mockReturnValue(
          of([
            description('3797', 'Acme Newsletter Subscriptions', 13468),
            description('3732', 'Master Exclusion List'),
            description('9001', 'Acme Standard Suppression'),
          ])
        );

      select('newsletter');
      internals().onEmailProceedFromPlanning(newsletterBrief);
      await vi.waitFor(() => expect(internals().emailAudience()?.id).toBe('aud-2'));
      await fixture.whenStable();
      fixture.detectChanges();

      expect(attachExistingAudience).toHaveBeenCalledWith('tlf', {
        briefId: 'brief-nl',
        includeListIds: ['3797'],
        suppressionListIds: ['3732', '888'],
        inclusionSummary: 'Same lists as 26Q2 - Acme - Newsletter - October',
      });
      expect(internals().emailAudience()?.suppressionListIds).toEqual(['3732', '9001']);
      expect(describeAudienceLists).toHaveBeenLastCalledWith('tlf', { listIds: ['3797', '3732', '9001'] });
      expect(
        internals()
          .newsletterAudienceExcludes()
          .map((item) => item.name)
      ).toEqual(['Master Exclusion List', 'Acme Standard Suppression']);
      expect(host().querySelector('[data-testid="campaigns-newsletter-audience-meaning"]')?.textContent).toContain(
        'except anyone in any of the 2 excluded lists'
      );
    });

    /**
     * Reopening a saved issue. The stored audience is still being read back when the page decides
     * about the recipients, so deciding on what the page held attached the previous issue's lists
     * again: a second audience row on every reopen, and over lists the operator had confirmed.
     */
    it('does not attach again when the brief already has an audience', async () => {
      const service = TestBed.inject(CampaignService);
      vi.spyOn(service, 'persistBrief').mockReturnValue(of({ enabled: true, briefId: 'brief-nl', etag: '"1"', created: true, approved: true }));
      vi.spyOn(service, 'generateEmailCopy').mockReturnValue(of({ enabled: true, copy: copy() }));
      vi.spyOn(service, 'getAudienceBrandNewsletters').mockReturnValue(of([previousIssue]));
      // The operator confirmed the brand's own lists for this issue, not the previous issue's.
      const confirmed: CampaignAudience = { ...builtAudience, id: 'aud-confirmed', platformMasterListId: '4100', suppressionListIds: ['3732'] };
      // The race itself: the read-back that follows the save has not answered when the page
      // decides, so the page holds no audience. The decision's own read is the second call.
      const listAudiences = vi
        .spyOn(service, 'listAudiences')
        .mockReturnValueOnce(NEVER)
        .mockReturnValue(of({ enabled: true, audiences: [confirmed] }));
      const attachExistingAudience = vi.spyOn(service, 'attachExistingAudience');
      vi.spyOn(service, 'describeAudienceLists').mockReturnValue(of([]));

      select('newsletter');
      internals().onEmailProceedFromPlanning(newsletterBrief);
      await vi.waitFor(() => expect(internals().emailAudience()?.id).toBe('aud-confirmed'));
      await fixture.whenStable();
      fixture.detectChanges();

      expect(listAudiences).toHaveBeenCalledTimes(2);
      expect(listAudiences).toHaveBeenLastCalledWith('tlf', 'brief-nl');
      expect(attachExistingAudience).not.toHaveBeenCalled();
      expect(internals().emailAudience()?.platformMasterListId).toBe('4100');
      expect(host().querySelector('[data-testid="campaigns-newsletter-audience-error"]')).toBeNull();
    });

    /**
     * The brief clones issue 900, but the brand has sent newer issues since and 900 is no longer
     * among the few that are read. Attaching the newest issue's lists would send a clone of one
     * issue to another issue's recipients with nobody choosing them, so nothing is attached and
     * the suggestion is left for the operator to confirm.
     */
    it("does not attach another issue's lists when the issue being cloned is not among those read", STATE_ONLY, async () => {
      const service = TestBed.inject(CampaignService);
      vi.spyOn(service, 'persistBrief').mockReturnValue(of({ enabled: true, briefId: 'brief-nl', etag: '"1"', created: true, approved: true }));
      vi.spyOn(service, 'generateEmailCopy').mockReturnValue(of({ enabled: true, copy: copy() }));
      vi.spyOn(service, 'listAudiences').mockReturnValue(of({ enabled: true, audiences: [] }));
      vi.spyOn(service, 'getAudienceBrandNewsletters').mockReturnValue(
        of([{ ...previousIssue, emailId: '950', emailName: '26Q2 - Acme - Newsletter - November' }])
      );
      const searchAudienceLists = vi.spyOn(service, 'searchAudienceLists').mockReturnValue(of([]));
      vi.spyOn(service, 'getAudienceSuppressionLists').mockReturnValue(of({ lists: [] } as unknown as AudienceSuppressionListsResult));
      const attachExistingAudience = vi.spyOn(service, 'attachExistingAudience');

      select('newsletter');
      internals().onEmailProceedFromPlanning(newsletterBrief);
      await vi.waitFor(() => expect(searchAudienceLists).toHaveBeenCalled());
      await fixture.whenStable();
      fixture.detectChanges();

      expect(attachExistingAudience).not.toHaveBeenCalled();
      expect(internals().emailAudience()).toBeNull();
    });

    it("does not reuse the previous issue's lists when one of them is gone, and suggests instead", STATE_ONLY, async () => {
      const service = TestBed.inject(CampaignService);
      vi.spyOn(service, 'persistBrief').mockReturnValue(of({ enabled: true, briefId: 'brief-nl', etag: '"1"', created: true, approved: true }));
      vi.spyOn(service, 'generateEmailCopy').mockReturnValue(of({ enabled: true, copy: copy() }));
      vi.spyOn(service, 'listAudiences').mockReturnValue(of({ enabled: true, audiences: [] }));
      // One of the three recorded lists no longer exists: the rest is not the audience the
      // previous issue went to, so the page must not claim to reuse it.
      vi.spyOn(service, 'getAudienceBrandNewsletters').mockReturnValue(
        of([{ ...previousIssue, suppressionLists: [previousIssue.suppressionLists[0], { listId: '888', name: 'Unsubscribed', missing: true }] }])
      );
      const searchAudienceLists = vi.spyOn(service, 'searchAudienceLists').mockReturnValue(of([]));
      vi.spyOn(service, 'getAudienceSuppressionLists').mockReturnValue(of({ lists: [] } as unknown as AudienceSuppressionListsResult));
      const attachExistingAudience = vi.spyOn(service, 'attachExistingAudience');

      select('newsletter');
      internals().onEmailProceedFromPlanning(newsletterBrief);
      await vi.waitFor(() => expect(searchAudienceLists).toHaveBeenCalled());
      await fixture.whenStable();
      fixture.detectChanges();

      expect(attachExistingAudience).not.toHaveBeenCalled();
      expect(internals().newsletterAudienceState()).toBe('suggested');
    });

    it('does not reuse a list whose read failed: its id may be an unrecovered one', STATE_ONLY, async () => {
      const service = TestBed.inject(CampaignService);
      vi.spyOn(service, 'persistBrief').mockReturnValue(of({ enabled: true, briefId: 'brief-nl', etag: '"1"', created: true, approved: true }));
      vi.spyOn(service, 'generateEmailCopy').mockReturnValue(of({ enabled: true, copy: copy() }));
      vi.spyOn(service, 'listAudiences').mockReturnValue(of({ enabled: true, audiences: [] }));
      vi.spyOn(service, 'getAudienceBrandNewsletters').mockReturnValue(
        of([{ ...previousIssue, includedLists: [{ ...previousIssue.includedLists[0], unresolved: true }] }])
      );
      const searchAudienceLists = vi.spyOn(service, 'searchAudienceLists').mockReturnValue(of([]));
      vi.spyOn(service, 'getAudienceSuppressionLists').mockReturnValue(of({ lists: [] } as unknown as AudienceSuppressionListsResult));
      const attachExistingAudience = vi.spyOn(service, 'attachExistingAudience');

      select('newsletter');
      internals().onEmailProceedFromPlanning(newsletterBrief);
      await vi.waitFor(() => expect(searchAudienceLists).toHaveBeenCalled());
      await fixture.whenStable();

      expect(attachExistingAudience).not.toHaveBeenCalled();
      expect(internals().newsletterAudienceState()).toBe('suggested');
    });

    it('attaches nothing when the stored audience cannot be read, and offers to try again', async () => {
      const service = TestBed.inject(CampaignService);
      vi.spyOn(service, 'persistBrief').mockReturnValue(of({ enabled: true, briefId: 'brief-nl', etag: '"1"', created: true, approved: true }));
      vi.spyOn(service, 'generateEmailCopy').mockReturnValue(of({ enabled: true, copy: copy() }));
      vi.spyOn(service, 'getAudienceBrandNewsletters').mockReturnValue(of([previousIssue]));
      // An outage is not an absence: attaching now could sit on top of an audience it hid.
      vi.spyOn(service, 'listAudiences').mockReturnValue(of({ enabled: true, audiences: [], error: 'upstream unavailable' }));
      const attachExistingAudience = vi.spyOn(service, 'attachExistingAudience');

      select('newsletter');
      internals().onEmailProceedFromPlanning(newsletterBrief);
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(host().querySelector('[data-testid="campaigns-newsletter-audience-error"]')?.textContent).toContain('could not be read');
      });

      expect(attachExistingAudience).not.toHaveBeenCalled();
      expect(internals().emailAudience()).toBeNull();
      expect(host().querySelector('[data-testid="campaigns-newsletter-audience-retry"]')).not.toBeNull();
    });

    /**
     * The attach is awaited. If the operator plans another issue while it is in flight, its answer
     * arrives on a page showing that other issue, and must not mark ITS recipients as attached.
     */
    it("does not mark another issue as attached when an earlier issue's attach answers late", STATE_ONLY, async () => {
      const service = TestBed.inject(CampaignService);
      vi.spyOn(service, 'persistBrief').mockReturnValue(of({ enabled: true, briefId: 'brief-nl', etag: '"1"', created: true, approved: true }));
      vi.spyOn(service, 'generateEmailCopy').mockReturnValue(of({ enabled: true, copy: copy() }));
      vi.spyOn(service, 'listAudiences').mockReturnValue(of({ enabled: true, audiences: [] }));
      vi.spyOn(service, 'getAudienceBrandNewsletters').mockReturnValue(of([previousIssue]));
      vi.spyOn(service, 'describeAudienceLists').mockReturnValue(of([]));
      const searchAudienceLists = vi.spyOn(service, 'searchAudienceLists').mockReturnValue(of([]));
      vi.spyOn(service, 'getAudienceSuppressionLists').mockReturnValue(of({ lists: [] } as unknown as AudienceSuppressionListsResult));
      const slowAttach = new Subject<AudienceAttachExistingResult>();
      const attachExistingAudience = vi.spyOn(service, 'attachExistingAudience').mockReturnValue(slowAttach);

      select('newsletter');
      // Issue A clones 900, which is among the issues read: its lists are attached, slowly.
      internals().onEmailProceedFromPlanning(newsletterBrief);
      await vi.waitFor(() => expect(attachExistingAudience).toHaveBeenCalledTimes(1));

      // Issue B names a template that is not among them, so it ends on the suggestion.
      const otherIssue = {
        eventDetails: { ...newsletterBrief.eventDetails, name: 'Acme Newsletter - December 2026', referenceEmailIds: ['777'] },
      } as unknown as CampaignBriefOutput;
      internals().onEmailProceedFromPlanning(otherIssue);
      await vi.waitFor(() => expect(searchAudienceLists).toHaveBeenCalled());
      await vi.waitFor(() => expect(internals().newsletterAudienceState()).toBe('suggested'));

      slowAttach.next({
        master: { listId: '3797', name: 'Acme Newsletter Subscriptions', hubspotUrl: '' },
        suppressionListIds: ['3732', '888'],
        audience: { id: 'aud-late', briefId: 'brief-nl', platform: 'hubspot', platformMasterListId: '3797', status: 'built', version: 1 },
      });
      slowAttach.complete();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(internals().newsletterAudienceState(), "issue A's late answer marked issue B as attached").toBe('suggested');
      expect(internals().newsletterAudiencePrecedent()).toBe('');
      expect(internals().emailAudience()).toBeNull();
    });

    it('is not read on any other surface', STATE_ONLY, async () => {
      const describeAudienceLists = vi.spyOn(TestBed.inject(CampaignService), 'describeAudienceLists').mockReturnValue(of([]));

      select('email');
      internals().emailBriefOutput.set(newsletterBrief);
      internals().emailAudience.set(builtAudience);
      fixture.detectChanges();
      await fixture.whenStable();

      expect(describeAudienceLists).not.toHaveBeenCalled();
      expect(internals().newsletterAudienceIncludes()).toEqual([]);
    });
  });
});
