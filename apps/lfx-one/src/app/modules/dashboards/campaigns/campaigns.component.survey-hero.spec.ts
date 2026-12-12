// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import type { Signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  CAMPAIGN_EMAIL_HERO_IMAGE_ACCEPT,
  CAMPAIGN_EMAIL_HERO_IMAGE_ALT_MAX_LENGTH,
  CAMPAIGN_EMAIL_HERO_IMAGE_FAILED_MESSAGE,
  CAMPAIGN_EMAIL_HERO_IMAGE_MAX_BYTES,
  CAMPAIGN_EMAIL_HERO_IMAGE_TOO_LARGE_MESSAGE,
  CAMPAIGN_EMAIL_HERO_IMAGE_WRONG_TYPE_MESSAGE,
} from '@lfx-one/shared/constants';
import type {
  CampaignAudience,
  CampaignBriefOutput,
  CampaignDeliveryType,
  CampaignEmailHeroImage,
  CampaignEmailHeroUploadStatus,
  EmailBriefCopy,
  ProjectContext,
} from '@lfx-one/shared/interfaces';
import { CampaignService } from '@services/campaign.service';
import { PersonaService } from '@services/persona.service';
import { ProjectContextService } from '@services/project-context.service';
import { MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock, MockInstance } from 'vitest';
import { CampaignsComponent } from './campaigns.component';
import { campaignsComponentUnderTest, seedSelectedFoundation, STATE_ONLY, trackStateOnlyTests } from './campaigns.spec-helper';

seedSelectedFoundation({ uid: 'uid-tlf', slug: 'tlf', name: 'tlf' });
trackStateOnlyTests();

/**
 * The hero image a survey or report email is uploaded with. State is asserted on the empty-template page (`STATE_ONLY`); the
 * few claims about what is drawn (the control is offered on the survey surface and only there, the thumbnail, the preview)
 * are on the full template, where an "is absent" check means something.
 */
describe('CampaignsComponent — survey and report hero image', () => {
  let fixture: ComponentFixture<CampaignsComponent>;
  let service: CampaignService;

  // The page's members are protected; the tests reach them through one narrow cast, as the sibling email specs do.
  interface HeroInternals {
    selectorForm: { controls: { deliveryType: { setValue(v: CampaignDeliveryType): void } } };
    selectedEmailTab: WritableSignal<string>;
    emailBriefOutput: WritableSignal<CampaignBriefOutput | null>;
    emailBriefId: WritableSignal<string>;
    emailAudience: WritableSignal<CampaignAudience | null>;
    selectedEmailTemplateId: WritableSignal<string>;
    emailCopy: WritableSignal<EmailBriefCopy | null>;
    emailStaging: Signal<'idle' | 'staging' | 'done' | 'error'>;
    emailHeroImageUrl: Signal<string>;
    emailHeroAlt: Signal<string>;
    emailRegistrationUrl: Signal<string>;
    surveyHeroImage: WritableSignal<CampaignEmailHeroImage | null>;
    surveyHeroPreviewUrl: WritableSignal<string>;
    surveyHeroStatus: WritableSignal<CampaignEmailHeroUploadStatus>;
    surveyHeroError: WritableSignal<string>;
    surveyHeroUploading: Signal<boolean>;
    surveyEmailCount: Signal<number>;
    surveySequenceSends: WritableSignal<readonly { stage: string; label: string; briefId: string; copy: EmailBriefCopy }[]>;
    canStageEmail: Signal<boolean>;
    canStageSequence: Signal<boolean>;
    onSurveyHeroFileSelected(event: Event): Promise<void>;
    onRemoveSurveyHero(): void;
    onSelectEmailType(typeId: string): void;
    onEmailProceedFromPlanning(brief: CampaignBriefOutput): void;
    onSurveyEmailCountChange(count: number): void;
    onStageEmailSend(): Promise<void>;
    onStageSequenceSends(): Promise<void>;
    surveyHeroLocked: Signal<boolean>;
    onStartSeriesOver(): void;
    emailTemplatesTruncated: WritableSignal<boolean>;
    sequenceStagingMessage: Signal<string>;
    emailTemplates: WritableSignal<{ id: string; name?: string; state?: string }[] | null>;
    emailTemplateSubmittedQuery: WritableSignal<string>;
    surveyTemplateProblem: Signal<string>;
  }
  const hero = (): HeroInternals => fixture.componentInstance as unknown as HeroInternals;

  const HOSTED: CampaignEmailHeroImage = {
    url: 'https://cdn.example.test/hubfs/email-staging/banner-abc123.png',
    contentType: 'image/png',
    byteSize: 1024,
    width: 600,
    height: 314,
  };
  const SECOND: CampaignEmailHeroImage = { ...HOSTED, url: 'https://cdn.example.test/hubfs/email-staging/second-def456.png', width: 800, height: 400 };

  const surveyBrief = {
    deliveryType: 'survey',
    emailStage: 'Survey Promo',
    eventDetails: {
      name: '2026 Cloud Native Survey',
      slug: 'cloud-native-2026',
      countryCode: '',
      registrationUrl: 'https://surveys.example.com/r/cloud-native-2026',
      sourceText: '2026 Cloud Native Survey',
    },
  } as unknown as CampaignBriefOutput;

  const copyFor = (stage = 'Survey Promo'): EmailBriefCopy =>
    ({ subject: `${stage} subject`, preheader: `${stage} preheader`, body: `<p>${stage} body</p>`, cta: 'Take the survey', ctaUrl: '' }) as EmailBriefCopy;

  const png = (size = 1024): File => new File([new Uint8Array(size)], 'banner.png', { type: 'image/png' });
  // The handler reads `event.target.files[0]` and then clears `value`, so a plain object with those two is a faithful input.
  const pick = (file: File | null): Promise<void> =>
    hero().onSurveyHeroFileSelected({ target: { files: file === null ? [] : [file], value: 'C:\\fakepath\\banner.png' } } as unknown as Event);

  const selectSurvey = (): void => {
    hero().selectorForm.controls.deliveryType.setValue('survey');
    fixture.detectChanges();
  };
  const selectEmail = (): void => {
    hero().selectorForm.controls.deliveryType.setValue('email');
    fixture.detectChanges();
  };

  // A survey page that can stage, set up AFTER the surface switch (which resets everything derived from a brief).
  const stageable = (sends = 1): void => {
    TestBed.inject(ProjectContextService).setFoundation({ uid: 'f-t', slug: 'tlf', name: 'TLF' } as ProjectContext, false);
    selectSurvey();
    hero().onSurveyEmailCountChange(sends === 3 ? 3 : 1);
    hero().emailBriefOutput.set(surveyBrief);
    hero().selectedEmailTemplateId.set('hs-1');
    hero().emailAudience.set({ id: 'aud-1', status: 'built' } as never);
    // A single send has no series rows: the page stages the brief it holds. Three sends are the written series.
    const stages = sends === 3 ? ['Survey Promo', 'Survey Reminder', 'Survey Closing'] : [];
    hero().surveySequenceSends.set(stages.map((stage, i) => ({ stage, label: stage, briefId: `brief-${i + 1}`, copy: copyFor(stage) })));
  };

  // jsdom implements neither object-URL function; they are the browser's, and what matters here is that they are
  // made for a pick that landed and revoked when it is replaced, removed or cleared.
  const realCreateObjectUrl = URL.createObjectURL;
  const realRevokeObjectUrl = URL.revokeObjectURL;
  let objectUrls = 0;
  let createObjectURL: Mock<(blob: Blob | MediaSource) => string>;
  let revokeObjectURL: Mock<(url: string) => void>;

  let uploadEmailHeroImage: MockInstance;

  beforeEach(async () => {
    sessionStorage.clear();
    objectUrls = 0;
    createObjectURL = vi.fn<(blob: Blob | MediaSource) => string>(() => `blob:hero-${++objectUrls}`);
    revokeObjectURL = vi.fn<(url: string) => void>();
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = revokeObjectURL;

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
    service = TestBed.inject(CampaignService);
    uploadEmailHeroImage = vi.spyOn(service, 'uploadEmailHeroImage').mockReturnValue(of(HOSTED));
    let nextBrief = 0;
    vi.spyOn(service, 'persistBrief').mockImplementation(
      () => of({ enabled: true, briefId: `brief-${++nextBrief}`, etag: '"1"', approved: true, created: true }) as never
    );
    vi.spyOn(service, 'listAudiences').mockReturnValue(of({ enabled: true, audiences: [] }) as never);
    fixture.detectChanges();
  });

  afterEach(() => {
    URL.createObjectURL = realCreateObjectUrl;
    URL.revokeObjectURL = realRevokeObjectUrl;
  });

  describe('uploading the picked file', () => {
    it('uploads it for the foundation on screen and holds the hosted copy, previewing the file itself', STATE_ONLY, async () => {
      selectSurvey();

      await pick(png());

      expect(uploadEmailHeroImage).toHaveBeenCalledTimes(1);
      const [file, project] = uploadEmailHeroImage.mock.calls[0];
      expect((file as File).name).toBe('banner.png');
      expect(project).toBe('tlf');
      expect(hero().surveyHeroImage()).toEqual(HOSTED);
      expect(hero().surveyHeroStatus()).toBe('idle');
      expect(hero().surveyHeroError()).toBe('');
      // The preview is the local file, made after the upload landed: the hosted copy is never fetched by the browser.
      expect(createObjectURL).toHaveBeenCalledTimes(1);
      expect(hero().surveyHeroPreviewUrl()).toBe('blob:hero-1');
    });

    it('reports an upload in flight, which holds staging back until it lands', STATE_ONLY, async () => {
      selectSurvey();
      const answer = new Subject<CampaignEmailHeroImage>();
      uploadEmailHeroImage.mockReturnValue(answer);

      const picking = pick(png());
      await vi.waitFor(() => expect(uploadEmailHeroImage).toHaveBeenCalled());
      expect(hero().surveyHeroStatus()).toBe('uploading');
      expect(hero().surveyHeroUploading()).toBe(true);

      answer.next(HOSTED);
      answer.complete();
      await picking;
      expect(hero().surveyHeroUploading()).toBe(false);
    });

    it('ignores a pick that carries no file, such as a cancelled dialog', STATE_ONLY, async () => {
      selectSurvey();

      await pick(null);

      expect(uploadEmailHeroImage).not.toHaveBeenCalled();
      expect(hero().surveyHeroStatus()).toBe('idle');
      expect(hero().surveyHeroError()).toBe('');
    });

    it.each([
      ['a type outside the allowlist', new File([new Uint8Array(10)], 'banner.webp', { type: 'image/webp' }), CAMPAIGN_EMAIL_HERO_IMAGE_WRONG_TYPE_MESSAGE],
      [
        'an image over 2 MB',
        new File([new Uint8Array(CAMPAIGN_EMAIL_HERO_IMAGE_MAX_BYTES + 1)], 'banner.png', { type: 'image/png' }),
        CAMPAIGN_EMAIL_HERO_IMAGE_TOO_LARGE_MESSAGE,
      ],
    ])('refuses %s without uploading it, and keeps the hero already uploaded', STATE_ONLY, async (_label, file, reason) => {
      selectSurvey();
      await pick(png());
      expect(hero().surveyHeroImage()).toEqual(HOSTED);
      uploadEmailHeroImage.mockClear();

      await pick(file);

      expect(uploadEmailHeroImage).not.toHaveBeenCalled();
      expect(hero().surveyHeroError()).toBe(reason);
      expect(hero().surveyHeroStatus()).toBe('error');
      // A refused replacement removes nothing: the earlier image and its preview are still there.
      expect(hero().surveyHeroImage()).toEqual(HOSTED);
      expect(hero().surveyHeroPreviewUrl()).toBe('blob:hero-1');
    });

    it("shows the server's own reason when the upload fails, and keeps the hero already uploaded", STATE_ONLY, async () => {
      selectSurvey();
      await pick(png());
      uploadEmailHeroImage.mockReturnValue(
        throwError(() => new HttpErrorResponse({ status: 413, error: { error: CAMPAIGN_EMAIL_HERO_IMAGE_TOO_LARGE_MESSAGE } }))
      );

      await pick(png());

      expect(hero().surveyHeroError()).toBe(CAMPAIGN_EMAIL_HERO_IMAGE_TOO_LARGE_MESSAGE);
      expect(hero().surveyHeroStatus()).toBe('error');
      expect(hero().surveyHeroImage()).toEqual(HOSTED);
      // No object URL is made for a pick that failed, so there is nothing to leak or to revoke.
      expect(createObjectURL).toHaveBeenCalledTimes(1);
      expect(revokeObjectURL).not.toHaveBeenCalled();
    });

    it('falls back to a plain sentence when the failure carries no reason the page can use', STATE_ONLY, async () => {
      selectSurvey();
      uploadEmailHeroImage.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 0 })));

      await pick(png());

      expect(hero().surveyHeroError()).toBe(CAMPAIGN_EMAIL_HERO_IMAGE_FAILED_MESSAGE);
      expect(hero().surveyHeroImage()).toBeNull();
    });

    it('swaps in a replacement that lands, and revokes the object URL of the one it replaces', STATE_ONLY, async () => {
      selectSurvey();
      await pick(png());
      uploadEmailHeroImage.mockReturnValue(of(SECOND));

      await pick(png());

      expect(hero().surveyHeroImage()).toEqual(SECOND);
      expect(hero().surveyHeroPreviewUrl()).toBe('blob:hero-2');
      expect(revokeObjectURL).toHaveBeenCalledTimes(1);
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:hero-1');
    });

    it('refuses to upload with no foundation selected rather than filing the image under a default one', STATE_ONLY, async () => {
      selectSurvey();
      // The slug is derived from the shared project context; pinned empty here so what is asserted is the page's own refusal.
      Object.defineProperty(fixture.componentInstance, 'activeFoundationSlug', { value: () => '' });

      await pick(png());

      expect(uploadEmailHeroImage).not.toHaveBeenCalled();
      expect(hero().surveyHeroStatus()).toBe('error');
      expect(hero().surveyHeroError()).not.toBe('');
    });
  });

  describe('removing and resetting', () => {
    const uploaded = async (): Promise<void> => {
      selectSurvey();
      await pick(png());
      expect(hero().surveyHeroImage(), 'fixture precondition').toEqual(HOSTED);
    };

    it('Remove drops the image, its preview and its status, and revokes the object URL', STATE_ONLY, async () => {
      await uploaded();

      hero().onRemoveSurveyHero();

      expect(hero().surveyHeroImage()).toBeNull();
      expect(hero().surveyHeroPreviewUrl()).toBe('');
      expect(hero().surveyHeroStatus()).toBe('idle');
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:hero-1');
    });

    it('a different asset type drops it: a survey and a report are each their own brief', STATE_ONLY, async () => {
      await uploaded();

      hero().onSelectEmailType('report-promo');

      expect(hero().surveyHeroImage()).toBeNull();
      expect(hero().surveyHeroPreviewUrl()).toBe('');
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:hero-1');
    });

    it('selecting the type already selected keeps it', STATE_ONLY, async () => {
      await uploaded();
      const current = (fixture.componentInstance as unknown as { selectedEmailTypeId: Signal<string> }).selectedEmailTypeId();

      hero().onSelectEmailType(current);

      expect(hero().surveyHeroImage()).toEqual(HOSTED);
    });

    it('a new brief drops it, so the previous survey banner never lands on this one', STATE_ONLY, async () => {
      await uploaded();

      hero().onEmailProceedFromPlanning(surveyBrief);

      expect(hero().surveyHeroImage()).toBeNull();
      expect(hero().surveyHeroPreviewUrl()).toBe('');
    });

    it('a foundation switch drops it: the image went to the previous foundation HubSpot portal', STATE_ONLY, async () => {
      await uploaded();

      TestBed.inject(ProjectContextService).setFoundation({ uid: 'f-other', slug: 'cncf', name: 'CNCF' } as ProjectContext, false);
      fixture.detectChanges();

      expect(hero().surveyHeroImage()).toBeNull();
    });

    it('keeps it across generating or regenerating the email content', STATE_ONLY, async () => {
      await uploaded();

      // What `onGenerateEmailCopy` does to the page before and after its request: the copy goes and comes back.
      hero().emailCopy.set(copyFor());
      hero().emailCopy.set(null);
      hero().emailCopy.set(copyFor());

      expect(hero().surveyHeroImage()).toEqual(HOSTED);
    });

    it('drops an upload that was still on the wire when the context changed, instead of restoring the previous one image', STATE_ONLY, async () => {
      selectSurvey();
      const answer = new Subject<CampaignEmailHeroImage>();
      uploadEmailHeroImage.mockReturnValue(answer);

      const picking = pick(png());
      await vi.waitFor(() => expect(uploadEmailHeroImage).toHaveBeenCalled());
      hero().onSelectEmailType('report-promo');
      expect(hero().surveyHeroUploading(), 'the change of context ended the wait').toBe(false);
      answer.next(HOSTED);
      answer.complete();
      await picking;

      expect(hero().surveyHeroImage()).toBeNull();
      expect(hero().surveyHeroStatus()).toBe('idle');
      expect(createObjectURL).not.toHaveBeenCalled();
    });

    it('a second pick supersedes one still on the wire, so the first answer cannot overwrite it', STATE_ONLY, async () => {
      selectSurvey();
      const first = new Subject<CampaignEmailHeroImage>();
      uploadEmailHeroImage.mockReturnValueOnce(first).mockReturnValueOnce(of(SECOND));

      const firstPick = pick(png());
      await vi.waitFor(() => expect(uploadEmailHeroImage).toHaveBeenCalledTimes(1));
      await pick(png());
      first.next(HOSTED);
      first.complete();
      await firstPick;

      expect(hero().surveyHeroImage()).toEqual(SECOND);
    });
  });

  describe('what is staged', () => {
    const stageCreate = (): MockInstance => {
      vi.spyOn(service, 'getCreateResult').mockReturnValue(
        of({ campaigns: [], errors: [], platformResults: [{ platform: 'hubspot', ok: true, campaignId: 'em-1' }] }) as never
      );
      return vi.spyOn(service, 'createCampaign').mockReturnValue(of({ jobId: 'job-1' }) as never);
    };

    it('uses the uploaded image as the survey hero, behind a stageable body', STATE_ONLY, () => {
      stageable();
      hero().surveyHeroImage.set(HOSTED);

      // No copy yet, so no body: a hero with no body to sit beside would replace the cloned template's body with nothing.
      expect(hero().emailHeroImageUrl()).toBe('');

      hero().emailCopy.set(copyFor());
      expect(hero().emailHeroImageUrl()).toBe(HOSTED.url);

      hero().surveyHeroImage.set(null);
      expect(hero().emailHeroImageUrl()).toBe('');
    });

    it('keeps the event surface on its scraped banner, never the uploaded image', STATE_ONLY, () => {
      selectEmail();
      hero().surveyHeroImage.set(HOSTED);
      hero().emailBriefOutput.set({
        eventDetails: {
          name: 'KubeCon EU 2026',
          slug: 'kubecon-eu-2026',
          registrationUrl: 'https://events.example.org/kubecon/',
          heroImageUrl: 'https://cdn.example.org/banner.png',
        },
      } as unknown as CampaignBriefOutput);
      hero().emailCopy.set(copyFor());

      expect(hero().emailHeroImageUrl()).toBe('https://cdn.example.org/banner.png');
      // And no alt text of its own: the event banner keeps campaign-service's default.
      expect(hero().emailHeroAlt()).toBe('');
    });

    it('describes the survey hero with the campaign name, sanitized and capped', STATE_ONLY, () => {
      stageable();
      expect(hero().emailHeroAlt()).toBe('2026 Cloud Native Survey');

      hero().emailBriefOutput.set({
        ...surveyBrief,
        eventDetails: { ...surveyBrief.eventDetails, name: `\u202ELong${'x'.repeat(CAMPAIGN_EMAIL_HERO_IMAGE_ALT_MAX_LENGTH + 40)}` },
      } as CampaignBriefOutput);
      expect(hero().emailHeroAlt()).toBe(`Long${'x'.repeat(CAMPAIGN_EMAIL_HERO_IMAGE_ALT_MAX_LENGTH - 4)}`);
    });

    it('stages the single send with the hero, its link to the promoted survey, and its alt text', STATE_ONLY, async () => {
      stageable();
      hero().emailBriefId.set('brief-primary');
      hero().emailCopy.set(copyFor());
      hero().surveyHeroImage.set(HOSTED);
      const create = stageCreate();

      await hero().onStageEmailSend();

      expect(create).toHaveBeenCalledTimes(1);
      const cfg = create.mock.calls[0][0].hubspotConfig;
      expect(cfg.heroImageUrl).toBe(HOSTED.url);
      // The link being promoted, so the banner opens the survey or the report.
      expect(cfg.heroLinkUrl).toBe('https://surveys.example.com/r/cloud-native-2026');
      expect(cfg.heroImageAlt).toBe('2026 Cloud Native Survey');
      expect(cfg.bodyHtml).toContain('Survey Promo body');
    });

    it('sends no hero fields at all when none was uploaded', STATE_ONLY, async () => {
      stageable();
      hero().emailBriefId.set('brief-primary');
      hero().emailCopy.set(copyFor());
      const create = stageCreate();

      await hero().onStageEmailSend();

      const cfg = create.mock.calls[0][0].hubspotConfig;
      expect(cfg).not.toHaveProperty('heroImageUrl');
      expect(cfg).not.toHaveProperty('heroLinkUrl');
      expect(cfg).not.toHaveProperty('heroImageAlt');
    });

    it('leaves the hero unlinked, not unstaged, when the promoted link is not a usable http(s) URL', STATE_ONLY, async () => {
      stageable();
      hero().emailBriefOutput.set({ ...surveyBrief, eventDetails: { ...surveyBrief.eventDetails, registrationUrl: 'not a url' } } as CampaignBriefOutput);
      hero().emailBriefId.set('brief-primary');
      hero().emailCopy.set(copyFor());
      hero().surveyHeroImage.set(HOSTED);
      const create = stageCreate();

      await hero().onStageEmailSend();

      const cfg = create.mock.calls[0][0].hubspotConfig;
      expect(cfg.heroImageUrl).toBe(HOSTED.url);
      expect(cfg).not.toHaveProperty('heroLinkUrl');
    });

    it('stages every send of a series with the same hero', STATE_ONLY, async () => {
      stageable(3);
      hero().surveyHeroImage.set(HOSTED);
      const create = stageCreate();

      await hero().onStageSequenceSends();

      expect(create).toHaveBeenCalledTimes(3);
      for (const [request] of create.mock.calls) {
        expect(request.hubspotConfig).toMatchObject({
          heroImageUrl: HOSTED.url,
          heroLinkUrl: 'https://surveys.example.com/r/cloud-native-2026',
          heroImageAlt: '2026 Cloud Native Survey',
        });
      }
    });

    it('reads the series hero once, so a Remove during the run cannot leave later sends without it', STATE_ONLY, async () => {
      stageable(3);
      hero().surveyHeroImage.set(HOSTED);
      const create = stageCreate();
      create.mockImplementation(() => {
        // The operator removes the image while the first draft is being created.
        if (create.mock.calls.length === 1) {
          hero().onRemoveSurveyHero();
        }
        return of({ jobId: 'job-1' }) as never;
      });

      await hero().onStageSequenceSends();

      expect(create).toHaveBeenCalledTimes(3);
      expect(create.mock.calls.map(([request]) => request.hubspotConfig.heroImageUrl)).toEqual([HOSTED.url, HOSTED.url, HOSTED.url]);
    });

    // The hero is fixed once a series has drafts: a change between a failed send and its retry would give the remaining
    // drafts a different banner from the ones already created.
    it('fixes the hero once a send of the series is staged: a pick uploads nothing and Remove keeps it', STATE_ONLY, async () => {
      stageable(3);
      hero().surveyHeroImage.set(HOSTED);
      stageCreate();
      expect(hero().surveyHeroLocked()).toBe(false);

      await hero().onStageSequenceSends();
      expect(hero().surveyHeroLocked()).toBe(true);

      uploadEmailHeroImage.mockClear();
      await pick(png());
      hero().onRemoveSurveyHero();

      expect(uploadEmailHeroImage).not.toHaveBeenCalled();
      expect(hero().surveyHeroImage()).toEqual(HOSTED);
    });

    // A single send locks too: staging it again reuses its draft, so a new image would change only the preview. The lock
    // covers the create in flight and the staged draft, and Start the series over releases it.
    it('fixes the hero for a single send while it stages and once it is staged, until the series is started over', STATE_ONLY, async () => {
      stageable();
      hero().emailBriefId.set('brief-primary');
      hero().emailCopy.set(copyFor());
      hero().surveyHeroImage.set(HOSTED);
      vi.spyOn(service, 'getCreateResult').mockReturnValue(
        of({ campaigns: [], errors: [], platformResults: [{ platform: 'hubspot', ok: true, campaignId: 'em-1' }] }) as never
      );
      const answer = new Subject<{ jobId: string }>();
      const create = vi.spyOn(service, 'createCampaign').mockReturnValue(answer.asObservable() as never);
      expect(hero().surveyHeroLocked()).toBe(false);

      const staging = hero().onStageEmailSend();
      // Answered only once the create has subscribed: the brief id is resolved first, over several awaits, and an answer
      // emitted before that would be lost and leave the send unresolved rather than staged.
      await vi.waitFor(() => expect(create).toHaveBeenCalled());
      expect(hero().emailStaging()).toBe('staging');
      expect(hero().surveyHeroLocked(), 'locked while the create is in flight').toBe(true);

      answer.next({ jobId: 'job-1' });
      answer.complete();
      await staging;
      // A real, successful stage -- not an unresolved one, which would also lock.
      expect(hero().emailStaging()).toBe('done');
      expect(hero().surveyHeroLocked(), 'locked once the draft exists').toBe(true);

      uploadEmailHeroImage.mockClear();
      await pick(png());
      hero().onRemoveSurveyHero();
      expect(uploadEmailHeroImage).not.toHaveBeenCalled();
      expect(hero().surveyHeroImage()).toEqual(HOSTED);

      hero().onStartSeriesOver();
      expect(hero().surveyHeroLocked(), 'Start the series over releases it').toBe(false);
      await pick(png());
      expect(uploadEmailHeroImage).toHaveBeenCalledTimes(1);
    });

    // Each draft's warnings stay on its row, so a retry that skips the drafts already created still reports them.
    it("keeps a draft's warnings through a later send's failure and shows them again when the retry finishes", STATE_ONLY, async () => {
      stageable(3);
      const warning = "The draft still holds its template's subject or body: the generated copy could not be written to it.";
      vi.spyOn(service, 'getCreateResult').mockReturnValue(
        of({ campaigns: [], errors: [], platformResults: [{ platform: 'hubspot', ok: true, campaignId: 'em-1', warnings: [warning] }] }) as never
      );
      const create = vi.spyOn(service, 'createCampaign');
      create
        .mockReturnValueOnce(of({ jobId: 'job-1' }) as never)
        .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 400, error: { message: 'refused' } })) as never);

      await hero().onStageSequenceSends();
      expect(hero().sequenceStagingMessage()).toContain(`Survey Promo: ${warning}`);

      create.mockReturnValue(of({ jobId: 'job-2' }) as never);
      vi.spyOn(service, 'getCreateResult').mockReturnValue(
        of({ campaigns: [], errors: [], platformResults: [{ platform: 'hubspot', ok: true, campaignId: 'em-2' }] }) as never
      );
      await hero().onStageSequenceSends();

      expect(hero().sequenceStagingMessage()).toContain('check them before building the workflow');
      expect(hero().sequenceStagingMessage()).toContain(`Survey Promo: ${warning}`);
    });

    // A series send keeps the disclosure's Privacy Policy link, as a single send does: vouched in the body and sent to the
    // controller as a secondary link.
    it('sends the disclosure link as a secondary link on every send of a series', STATE_ONLY, async () => {
      stageable(3);
      const create = stageCreate();

      await hero().onStageSequenceSends();

      expect(create).toHaveBeenCalledTimes(3);
      for (const [request] of create.mock.calls) {
        expect(request.hubspotConfig.secondaryLinkUrls).toContain('https://linuxfoundation.org/privacy');
      }
    });

    it('sends no hero on a series that has none', STATE_ONLY, async () => {
      stageable(3);
      const create = stageCreate();

      await hero().onStageSequenceSends();

      expect(create).toHaveBeenCalledTimes(3);
      for (const [request] of create.mock.calls) {
        expect(request.hubspotConfig).not.toHaveProperty('heroImageUrl');
      }
    });
  });

  describe('staging waits for an upload in flight', () => {
    it('holds the single send back, and releases it when the upload ends', STATE_ONLY, () => {
      stageable();
      hero().emailBriefId.set('brief-primary');
      hero().emailCopy.set(copyFor());
      // Starts from a genuine true, so the assertions below cannot pass on some other gate.
      expect(hero().canStageEmail()).toBe(true);

      hero().surveyHeroStatus.set('uploading');
      expect(hero().canStageEmail()).toBe(false);

      hero().surveyHeroStatus.set('error');
      expect(hero().canStageEmail(), 'a failed upload does not hold staging').toBe(true);
    });

    it('holds the whole series back, and releases it when the upload ends', STATE_ONLY, () => {
      stageable(3);
      expect(hero().canStageSequence()).toBe(true);

      hero().surveyHeroStatus.set('uploading');
      expect(hero().canStageSequence()).toBe(false);

      hero().surveyHeroStatus.set('idle');
      expect(hero().canStageSequence()).toBe(true);
    });

    it('re-checks at the click: a stage started during an upload creates nothing', STATE_ONLY, async () => {
      stageable();
      hero().emailBriefId.set('brief-primary');
      hero().emailCopy.set(copyFor());
      const create = vi.spyOn(service, 'createCampaign');
      hero().surveyHeroStatus.set('uploading');

      await hero().onStageEmailSend();

      expect(create).not.toHaveBeenCalled();
      expect(hero().emailStaging()).toBe('idle');
    });

    it('re-checks the series at the click too', STATE_ONLY, async () => {
      stageable(3);
      const create = vi.spyOn(service, 'createCampaign');
      hero().surveyHeroStatus.set('uploading');

      await hero().onStageSequenceSends();

      expect(create).not.toHaveBeenCalled();
    });
  });

  // What is drawn. These render the real template, because a claim that something is NOT offered is only meaningful there.
  describe('the control and the preview', () => {
    const host = (): HTMLElement => fixture.nativeElement as HTMLElement;
    const byTestId = (id: string): Element | null => host().querySelector(`[data-testid="${id}"]`);

    it('offers the control on the survey and report surface, and only there', async () => {
      selectSurvey();
      hero().selectedEmailTab.set('implementation');
      fixture.detectChanges();

      expect(byTestId('campaigns-email-hero')).not.toBeNull();
      expect(byTestId('campaigns-email-hero-file')?.getAttribute('accept')).toBe(CAMPAIGN_EMAIL_HERO_IMAGE_ACCEPT);
      expect(byTestId('campaigns-email-hero-thumbnail'), 'nothing uploaded yet, so nothing to preview').toBeNull();

      selectEmail();
      fixture.detectChanges();
      // The event surface scrapes its banner; an upload control there would promise a hero it does not use.
      expect(byTestId('campaigns-email-hero')).toBeNull();
    });

    it('says where the image goes, in the picker format line the limit lives beside', () => {
      selectSurvey();
      hero().selectedEmailTab.set('implementation');
      fixture.detectChanges();

      const text = byTestId('campaigns-email-hero')?.textContent ?? '';
      expect(text).toContain('PNG, JPEG or GIF, up to 2 MB.');
      expect(text).toContain('under the LF Research logo');
    });

    it('shows the picked file back with its size and a Remove, then takes them away', async () => {
      selectSurvey();
      hero().selectedEmailTab.set('implementation');
      await pick(png());
      fixture.detectChanges();

      const thumbnail = byTestId('campaigns-email-hero-thumbnail');
      expect(thumbnail?.getAttribute('src')).toBe('blob:hero-1');
      expect(byTestId('campaigns-email-hero-uploaded')?.textContent).toContain('600');
      expect(byTestId('campaigns-email-hero-uploaded')?.textContent).toContain('314');
      expect(byTestId('campaigns-email-hero-remove')).not.toBeNull();

      hero().onRemoveSurveyHero();
      fixture.detectChanges();
      expect(byTestId('campaigns-email-hero-thumbnail')).toBeNull();
      expect(byTestId('campaigns-email-hero-remove')).toBeNull();
    });

    it('announces a refusal as an alert', async () => {
      selectSurvey();
      hero().selectedEmailTab.set('implementation');
      await pick(new File([new Uint8Array(10)], 'banner.webp', { type: 'image/webp' }));
      fixture.detectChanges();

      const alert = byTestId('campaigns-email-hero-error');
      expect(alert?.getAttribute('role')).toBe('alert');
      expect(alert?.textContent?.trim()).toBe(CAMPAIGN_EMAIL_HERO_IMAGE_WRONG_TYPE_MESSAGE);
    });

    it('puts the uploaded image at the top of the on-page preview, from the local file', async () => {
      stageable();
      hero().selectedEmailTab.set('implementation');
      hero().emailCopy.set(copyFor());
      await pick(png());
      fixture.detectChanges();

      const preview = byTestId('campaigns-email-preview');
      expect(preview).not.toBeNull();
      const image = preview?.querySelector('[data-testid="campaigns-email-preview-hero-image"]');
      expect(image?.getAttribute('src'), 'the local file, so nothing is fetched to show it').toBe('blob:hero-1');
      expect(preview?.querySelector('[data-testid="campaigns-email-preview-hero"]')?.textContent).toContain('under the LF Research logo');
      // At the TOP: before the body the preview frames.
      const body = preview?.querySelector('[data-testid="campaigns-email-preview-body"]');
      expect(image && body ? Boolean(image.compareDocumentPosition(body) & Node.DOCUMENT_POSITION_FOLLOWING) : false).toBe(true);
    });

    it('shows no hero in the preview when none was uploaded', () => {
      stageable();
      hero().selectedEmailTab.set('implementation');
      hero().emailCopy.set(copyFor());
      fixture.detectChanges();

      expect(byTestId('campaigns-email-preview')).not.toBeNull();
      expect(byTestId('campaigns-email-preview-hero')).toBeNull();
      expect(byTestId('campaigns-email-preview-hero-image')).toBeNull();
    });

    it('explains why Stage Email Draft waits during an upload', () => {
      stageable();
      hero().selectedEmailTab.set('implementation');
      hero().emailBriefId.set('brief-primary');
      hero().emailCopy.set(copyFor());
      hero().surveyHeroStatus.set('uploading');
      fixture.detectChanges();

      // One branch per term of `canStageEmail`: a disabled button with no reason reads as a broken panel.
      expect(byTestId('campaigns-email-stage-hint')?.textContent).toContain('Wait for the hero image to finish uploading');
    });
  });

  // Staged drafts are never a clone source. When the portal's listing holds nothing else, the page says why no template was
  // taken -- but not for a list narrowed by an earlier search, where a finished template may only be filtered out.
  describe('a portal whose emails are all earlier staged drafts', () => {
    const staged = [{ id: 'd-1', name: '2026 Cloud Native Survey — 46e6130a-bc46-43b4-ae65-443971cc567d', state: 'DRAFT' }];

    it('says no template was taken, and why', STATE_ONLY, () => {
      stageable();
      hero().selectedEmailTemplateId.set('');
      hero().emailTemplates.set(staged);

      expect(hero().selectedEmailTemplateId()).toBe('');
      expect(hero().surveyTemplateProblem()).toContain('staged earlier');
    });

    it('describes a capped listing as what it showed, not as the whole portal', STATE_ONLY, () => {
      stageable();
      hero().selectedEmailTemplateId.set('');
      hero().emailTemplatesTruncated.set(true);
      hero().emailTemplates.set(staged);

      expect(hero().surveyTemplateProblem()).toContain('most recent marketing emails');
      expect(hero().surveyTemplateProblem()).not.toContain('Every marketing email');
    });

    it('says nothing of the kind for a search-narrowed list', STATE_ONLY, () => {
      stageable();
      hero().selectedEmailTemplateId.set('');
      hero().emailTemplateSubmittedQuery.set('Cloud Native');
      hero().emailTemplates.set(staged);

      expect(hero().surveyTemplateProblem()).not.toContain('staged earlier');
    });
  });
});
