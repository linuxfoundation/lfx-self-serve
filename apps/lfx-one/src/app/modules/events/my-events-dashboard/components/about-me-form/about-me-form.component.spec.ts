// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, signal, Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { EventsService } from '@app/shared/services/events.service';
import { SelectComponent } from '@components/select/select.component';
import { UserService } from '@app/shared/services/user.service';
import { ORG_SEARCH_COMPANY_INFO_TOOLTIP } from '@lfx-one/shared/constants';
import { TravelFundAboutMe, TravelFundEmails, TravelFundGithubConnectOutcome, TravelFundOnlinePresence } from '@lfx-one/shared/interfaces';
import { MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { Observable, of, Subject, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { AboutMeFormComponent } from './about-me-form.component';

/** Validators and resets only: no DOM, so the template isn't compiled for these tests. */
@Component({ selector: 'lfx-about-me-form-state-only', template: '' })
class StateOnlyAboutMeFormComponent extends AboutMeFormComponent {}

interface EventInputs {
  eventId?: string;
  isCncfEvent?: boolean;
  isPytorchEvent?: boolean;
  initialValue?: TravelFundAboutMe | null;
  githubConnectOutcome?: TravelFundGithubConnectOutcome;
}

interface MountOptions {
  /** What the online presence endpoint answers; defaults to one linked GitHub account */
  presence?: Observable<TravelFundOnlinePresence>;
  impersonating?: boolean;
  /** What the emails endpoint answers; defaults to EMAILS */
  emails?: Observable<TravelFundEmails>;
  /** The session email */
  sessionEmail?: string;
}

const LINKED: TravelFundOnlinePresence = { githubAccount: { githubId: '11', githubUsername: 'octocat' }, linkedinHandle: '' };
const NOT_LINKED: TravelFundOnlinePresence = { githubAccount: null, linkedinHandle: '' };
const PRIMARY_EMAIL = 'ada@acme-motors.example';
const ALTERNATE_EMAIL = 'ada.alt@acme-motors.example';
const EMAILS: TravelFundEmails = { emails: [PRIMARY_EMAIL, ALTERNATE_EMAIL] };

async function mount<T extends AboutMeFormComponent>(component: Type<T>, inputs: EventInputs = {}, options: MountOptions = {}): Promise<ComponentFixture<T>> {
  await TestBed.configureTestingModule({
    imports: [component],
    providers: [
      provideNoopAnimations(),
      {
        provide: UserService,
        useValue: {
          user: signal(options.sessionEmail ? { email: options.sessionEmail } : null),
          impersonating: signal(options.impersonating ?? false),
        },
      },
      {
        provide: EventsService,
        useValue: {
          searchOrganizations: vi.fn(() => of({ data: [] })),
          getTravelFundOnlinePresence: vi.fn(() => options.presence ?? of(LINKED)),
          getTravelFundEmails: vi.fn(() => options.emails ?? of(EMAILS)),
        },
      },
      { provide: MessageService, useValue: { add: vi.fn() } },
      // The Company field opens its Add Company dialog through DialogService, which the app provides at the root.
      { provide: DialogService, useValue: { open: vi.fn() } },
    ],
  }).compileComponents();

  const fixture = TestBed.createComponent(component);
  setInputs(fixture, { eventId: 'evt-1', ...inputs });
  return fixture;
}

/** Exposes the protected Online presence state to the state-only tests. */
type OnlinePresenceState = AboutMeFormComponent & {
  onlinePresenceLoading: () => boolean;
  githubAccount: () => TravelFundOnlinePresence['githubAccount'];
  githubConnecting: () => boolean;
  githubError: () => string | null;
  linkedinValid: () => boolean;
  linkedinShowsError: () => boolean;
  websiteShowsError: () => boolean;
  onConnectGithub: () => void;
  onRetryOnlinePresence: () => void;
  emailOptions: () => { label: string; value: string }[];
  emailsLoading: () => boolean;
  isDiversityOther: () => boolean;
};

const state = (form: AboutMeFormComponent): OnlinePresenceState => form as OnlinePresenceState;

function setInputs(fixture: ComponentFixture<AboutMeFormComponent>, inputs: EventInputs): void {
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  fixture.detectChanges();
}

function testIds(fixture: ComponentFixture<AboutMeFormComponent>): string[] {
  return Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('[data-testid]')).map((el) => el.getAttribute('data-testid') ?? '');
}

const CNCF_ONLY_IDS = [
  'about-me-scholarship-reason',
  'about-me-received-travel-funding-last-12-months',
  'about-me-is-active-kubernetes-maintainer',
  'about-me-is-cncf-ambassador',
  'about-me-is-active-cncf-project-maintainer',
  'about-me-contributed-cncf-projects-list',
  'about-me-travel-from-country-visa-note',
];
const NON_CNCF_IDS = ['about-me-open-source-involvement', 'about-me-attending-for-company'];
const PYTORCH_ID = 'about-me-is-active-pytorch-contributor-or-maintainer';

describe('AboutMeFormComponent (state)', () => {
  it("defaults the funding answer to 'no_funding'", async () => {
    const { componentInstance: form } = await mount(StateOnlyAboutMeFormComponent);

    expect(form.form.controls.canReceiveFunds.value).toBe('no_funding');
  });

  it('requires the CNCF questions only for a CNCF event, and drops the generic ones it hides', async () => {
    const fixture = await mount(StateOnlyAboutMeFormComponent, { isCncfEvent: true });
    const controls = fixture.componentInstance.form.controls;

    for (const control of [
      controls.scholarshipReason,
      controls.receivedTravelFundingLast12Months,
      controls.isActiveKubernetesMaintainer,
      controls.isCncfAmbassador,
      controls.isActiveCncfProjectMaintainer,
    ]) {
      expect(control.hasError('required')).toBe(true);
    }
    expect(controls.openSourceInvolvement.valid).toBe(true);
    expect(controls.attendingForCompany.valid).toBe(true);
    expect(controls.isActivePytorchContributorOrMaintainer.valid).toBe(true);

    setInputs(fixture, { isCncfEvent: false });

    expect(controls.scholarshipReason.valid).toBe(true);
    expect(controls.isCncfAmbassador.valid).toBe(true);
    expect(controls.openSourceInvolvement.hasError('required')).toBe(true);
    expect(controls.attendingForCompany.hasError('required')).toBe(true);
  });

  it('rejects a whitespace-only answer, which the server would reject', async () => {
    const { componentInstance: form } = await mount(StateOnlyAboutMeFormComponent, { isCncfEvent: true });

    form.form.controls.scholarshipReason.setValue('   ');

    expect(form.form.controls.scholarshipReason.valid).toBe(false);
  });

  it('enforces the CNCF length limits', async () => {
    const { componentInstance: form } = await mount(StateOnlyAboutMeFormComponent, { isCncfEvent: true });

    form.form.controls.scholarshipReason.setValue('a'.repeat(751));
    form.form.controls.contributedCncfProjectsList.setValue('a'.repeat(1001));

    expect(form.form.controls.scholarshipReason.hasError('maxlength')).toBe(true);
    expect(form.form.controls.contributedCncfProjectsList.hasError('maxlength')).toBe(true);
  });

  it('requires the PyTorch question only for a PyTorch event', async () => {
    const fixture = await mount(StateOnlyAboutMeFormComponent, { isPytorchEvent: true });
    const control = fixture.componentInstance.form.controls.isActivePytorchContributorOrMaintainer;

    expect(control.hasError('required')).toBe(true);

    setInputs(fixture, { isPytorchEvent: false });

    expect(control.valid).toBe(true);
  });

  it('resets the project answers and the funding answer when the event changes', async () => {
    const fixture = await mount(StateOnlyAboutMeFormComponent, { isCncfEvent: true });
    const form = fixture.componentInstance.form;
    form.patchValue({
      canReceiveFunds: 'yes',
      companyPayDescription: 'Hotel only',
      scholarshipReason: 'Reason',
      isCncfAmbassador: 'yes',
      contributedCncfProjectsList: 'Example Project',
      openSourceInvolvement: 'Kept',
    });

    setInputs(fixture, { eventId: 'evt-2', isCncfEvent: false });

    expect(form.getRawValue()).toMatchObject({
      canReceiveFunds: 'no_funding',
      companyPayDescription: '',
      scholarshipReason: '',
      isCncfAmbassador: '',
      contributedCncfProjectsList: '',
      openSourceInvolvement: 'Kept',
    });
  });
});

describe('AboutMeFormComponent Online presence (state)', () => {
  it('uses the linked GitHub account and needs no further action', async () => {
    const { componentInstance: form } = await mount(StateOnlyAboutMeFormComponent);

    expect(form.form.controls.githubId.value).toBe('11');
    expect(form.form.controls.githubId.valid).toBe(true);
    expect(state(form).githubError()).toBeNull();
  });

  it('shows no required error while the linked accounts load, then shows it at once when none is linked', async () => {
    const presence = new Subject<TravelFundOnlinePresence>();
    const { componentInstance: form } = await mount(StateOnlyAboutMeFormComponent, {}, { presence });

    expect(state(form).onlinePresenceLoading()).toBe(true);
    expect(state(form).githubError()).toBeNull();

    presence.next(NOT_LINKED);
    presence.complete();

    expect(state(form).onlinePresenceLoading()).toBe(false);
    expect(form.form.controls.githubId.hasError('required')).toBe(true);
    expect(state(form).githubError()).toBe('GitHub is required — please connect your GitHub account.');
  });

  it('reports a failed lookup as such, not as a missing account, and retries it', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { componentInstance: form } = await mount(StateOnlyAboutMeFormComponent, {}, { presence: throwError(() => new Error('down')) });
    const eventsService = TestBed.inject(EventsService) as unknown as { getTravelFundOnlinePresence: ReturnType<typeof vi.fn> };

    expect(form.form.controls.githubId.value).toBe('');
    expect(state(form).githubError()).toBe("Couldn't check your linked GitHub account. Please try again.");
    expect(console.error).toHaveBeenCalled();

    eventsService.getTravelFundOnlinePresence.mockReturnValue(of(LINKED));
    state(form).onRetryOnlinePresence();

    expect(form.form.controls.githubId.value).toBe('11');
    expect(state(form).githubError()).toBeNull();
  });

  it.each<[TravelFundGithubConnectOutcome, string]>([
    ['failed', "Couldn't connect GitHub. Please try again."],
    ['already-linked', 'This GitHub account is already linked to another LFX account. Connect a different GitHub account, or contact support.'],
    ['linked', "Couldn't read your GitHub username after connecting. Please try again."],
    ['none', 'GitHub is required — please connect your GitHub account.'],
  ])('reports a %s connect with no usable account', async (githubConnectOutcome, message) => {
    const { componentInstance: form } = await mount(StateOnlyAboutMeFormComponent, { githubConnectOutcome }, { presence: of(NOT_LINKED) });

    expect(state(form).githubError()).toBe(message);
  });

  it('shows no error once a connect succeeded', async () => {
    const { componentInstance: form } = await mount(StateOnlyAboutMeFormComponent, { githubConnectOutcome: 'failed' });

    expect(state(form).githubError()).toBeNull();
  });

  it('asks the dialog to connect GitHub once, and not while impersonating', async () => {
    const { componentInstance: form } = await mount(StateOnlyAboutMeFormComponent, {}, { presence: of(NOT_LINKED) });
    const connect = vi.fn();
    form.connectGithub.subscribe(connect);

    state(form).onConnectGithub();
    state(form).onConnectGithub();

    expect(connect).toHaveBeenCalledTimes(1);
    expect(state(form).githubConnecting()).toBe(true);

    TestBed.resetTestingModule();
    const { componentInstance: impersonated } = await mount(StateOnlyAboutMeFormComponent, {}, { presence: of(NOT_LINKED), impersonating: true });
    const blocked = vi.fn();
    impersonated.connectGithub.subscribe(blocked);

    state(impersonated).onConnectGithub();

    expect(blocked).not.toHaveBeenCalled();
  });

  it('re-enables Connect GitHub when Back restores the page from the back/forward cache', async () => {
    const { componentInstance: form } = await mount(StateOnlyAboutMeFormComponent, {}, { presence: of(NOT_LINKED) });
    state(form).onConnectGithub();

    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: false }));
    expect(state(form).githubConnecting()).toBe(true);

    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    expect(state(form).githubConnecting()).toBe(false);
  });

  it('drops the previous GitHub account while the linked accounts reload, so About Me is not valid meanwhile', async () => {
    const { componentInstance: form } = await mount(StateOnlyAboutMeFormComponent);
    form.form.patchValue({
      firstName: 'Ada',
      lastName: 'Example',
      citizenshipCountry: 'Example Country',
      company: 'Example Org',
      organizationID: 'org-1',
      travelFromCountry: 'Example Country',
      accommodationNumberOfNights: '2',
      openSourceInvolvement: 'Maintainer',
      attendingForCompany: 'yes',
      willingToBlog: 'no',
    });
    expect(form.form.valid).toBe(true);
    const pending = new Subject<TravelFundOnlinePresence>();
    (TestBed.inject(EventsService).getTravelFundOnlinePresence as ReturnType<typeof vi.fn>).mockReturnValue(pending);

    form.reloadOnlinePresence();

    expect(form.form.controls.githubId.value).toBe('');
    expect(form.form.valid).toBe(false);
    expect(state(form).githubAccount()).toBeNull();
    expect(state(form).githubError()).toBeNull();

    pending.next(LINKED);
    expect(form.form.controls.githubId.value).toBe('11');
    expect(form.form.valid).toBe(true);
  });

  it('reads the linked accounts again when asked', async () => {
    const { componentInstance: form } = await mount(StateOnlyAboutMeFormComponent);
    const lookup = TestBed.inject(EventsService).getTravelFundOnlinePresence as ReturnType<typeof vi.fn>;
    lookup.mockReturnValue(of(NOT_LINKED));

    form.reloadOnlinePresence();

    expect(lookup).toHaveBeenCalledTimes(2);
    expect(state(form).githubAccount()).toBeNull();
    expect(form.form.controls.githubId.value).toBe('');
  });

  it.each([
    ['https://www.linkedin.com/in/jane-doe/', 'jane-doe'],
    ['https://de.linkedin.com/pub/jane-doe', 'jane-doe'],
    ['https://www.linkedin.com/in/jane-doe?utm_source=share&utm_medium=member_desktop', 'jane-doe'],
    ['  jane-doe ', 'jane-doe'],
  ])('normalizes the LinkedIn value %j and shows it as valid straight away', async (typed, slug) => {
    const { componentInstance: form } = await mount(StateOnlyAboutMeFormComponent);

    form.form.controls.linkedinHandle.setValue(typed);

    expect(form.form.controls.linkedinHandle.value).toBe(slug);
    expect(state(form).linkedinValid()).toBe(true);
  });

  it('shows the LinkedIn error only after the field loses focus, and allows it empty', async () => {
    const { componentInstance: form } = await mount(StateOnlyAboutMeFormComponent);
    const control = form.form.controls.linkedinHandle;

    control.setValue('jane doe');
    expect(control.invalid).toBe(true);
    expect(state(form).linkedinShowsError()).toBe(false);

    control.markAsTouched();
    expect(state(form).linkedinShowsError()).toBe(true);

    control.setValue('');
    expect(control.valid).toBe(true);
    expect(state(form).linkedinValid()).toBe(false);
  });

  it('pre-fills LinkedIn only when the field is empty', async () => {
    const { componentInstance: form } = await mount(StateOnlyAboutMeFormComponent, {}, { presence: of({ ...LINKED, linkedinHandle: 'jane-doe' }) });

    expect(form.form.controls.linkedinHandle.value).toBe('jane-doe');

    TestBed.resetTestingModule();
    const restored = { linkedinHandle: 'typed-before', accommodationNumberOfNights: 2 } as TravelFundAboutMe;
    const presence = new Subject<TravelFundOnlinePresence>();
    const { componentInstance: kept } = await mount(StateOnlyAboutMeFormComponent, { initialValue: restored }, { presence });
    presence.next({ ...LINKED, linkedinHandle: 'jane-doe' });

    expect(kept.form.controls.linkedinHandle.value).toBe('typed-before');
  });

  it('leaves out a stored LinkedIn value the field would reject', async () => {
    const { componentInstance: form } = await mount(StateOnlyAboutMeFormComponent, {}, { presence: of({ ...LINKED, linkedinHandle: 'linkedin.com/in/jo' }) });

    expect(form.form.controls.linkedinHandle.value).toBe('');
    expect(form.form.controls.linkedinHandle.valid).toBe(true);
  });

  it("keeps a reopened application's empty LinkedIn answer empty", async () => {
    const restored = { linkedinHandle: '', accommodationNumberOfNights: 2 } as TravelFundAboutMe;
    const presence = new Subject<TravelFundOnlinePresence>();
    const { componentInstance: form } = await mount(StateOnlyAboutMeFormComponent, { initialValue: restored }, { presence });

    presence.next({ ...LINKED, linkedinHandle: 'jane-doe' });

    expect(form.form.controls.linkedinHandle.value).toBe('');
  });

  it('keeps a LinkedIn answer the applicant cleared while the lookup was loading', async () => {
    const presence = new Subject<TravelFundOnlinePresence>();
    const { componentInstance: form } = await mount(StateOnlyAboutMeFormComponent, {}, { presence });
    const linkedin = form.form.controls.linkedinHandle;
    linkedin.setValue('');
    linkedin.markAsDirty();

    presence.next({ ...LINKED, linkedinHandle: 'jane-doe' });

    expect(linkedin.value).toBe('');
  });

  it('checks the website once it changes: an http(s) URL with a dotted host, at most 500 characters', async () => {
    const { componentInstance: form } = await mount(StateOnlyAboutMeFormComponent);
    const control = form.form.controls.websiteUrl;

    expect(state(form).websiteShowsError()).toBe(false);

    control.setValue('yoursite.dev');
    control.markAsDirty();
    expect(control.hasError('websiteUrl')).toBe(true);
    expect(state(form).websiteShowsError()).toBe(true);

    control.setValue(`https://example.org/${'a'.repeat(481)}`);
    expect(control.hasError('maxlength')).toBe(true);

    control.setValue('https://yoursite.dev');
    expect(control.valid).toBe(true);
  });

  it('emits the Online presence answers, and no free-text profile link', async () => {
    const { componentInstance: form } = await mount(StateOnlyAboutMeFormComponent);
    const changes: TravelFundAboutMe[] = [];
    form.formChange.subscribe((value) => changes.push(value));

    form.form.patchValue({ linkedinHandle: 'jane-doe', websiteUrl: 'https://yoursite.dev' });

    expect(changes.at(-1)).toMatchObject({ githubId: '11', linkedinHandle: 'jane-doe', websiteUrl: 'https://yoursite.dev' });
    expect(changes.at(-1)).not.toHaveProperty('profileLink');
  });

  it("puts back a restored application's answers after the event's reset, but re-reads the GitHub account", async () => {
    const restored = {
      githubId: 'stale-99',
      email: 'someone-else@acme-motors.example',
      firstName: 'Ada',
      citizenshipCountry: 'Example Country',
      accommodationNumberOfNights: 3,
      scholarshipReason: 'Reason',
      isCncfAmbassador: 'yes',
      linkedinHandle: 'jane-doe',
    } as TravelFundAboutMe;
    const { componentInstance: form } = await mount(StateOnlyAboutMeFormComponent, { isCncfEvent: true, initialValue: restored });
    const controls = form.form.controls;

    expect(controls.firstName.value).toBe('Ada');
    expect(controls.accommodationNumberOfNights.value).toBe('3');
    expect(controls.scholarshipReason.value).toBe('Reason');
    expect(controls.isCncfAmbassador.value).toBe('yes');
    expect(controls.linkedinHandle.value).toBe('jane-doe');
    expect(controls.githubId.value).toBe('11');
    // The restored email is no longer one of the applicant's, so the primary is selected instead.
    expect(controls.email.value).toBe(PRIMARY_EMAIL);
  });

  it('marks the restored answers as entered, so one that was invalid shows its error again', async () => {
    const restored = {
      firstName: 'Ada',
      lastName: '',
      websiteUrl: 'foo',
      linkedinHandle: 'jane doe',
      isWoman: false,
      accommodationNumberOfNights: 2,
    } as TravelFundAboutMe;
    const { componentInstance: form } = await mount(StateOnlyAboutMeFormComponent, { initialValue: restored });
    const controls = form.form.controls;

    expect(state(form).websiteShowsError()).toBe(true);
    expect(state(form).linkedinShowsError()).toBe(true);
    expect(controls.firstName.touched).toBe(true);
    expect(controls.accommodationNumberOfNights.touched).toBe(true);
    // Empty answers stay as a fresh form leaves them, and the GitHub account isn't a restored answer.
    expect(controls.lastName.touched).toBe(false);
    expect(controls.isWoman.touched).toBe(false);
    expect(controls.githubId.touched).toBe(false);
  });
});

describe('AboutMeFormComponent email (state)', () => {
  it('offers the emails the server accepts, in its order, and selects the primary', async () => {
    const { componentInstance: form } = await mount(StateOnlyAboutMeFormComponent, {}, { sessionEmail: 'session@acme-motors.example' });

    expect(
      state(form)
        .emailOptions()
        .map((option) => option.value)
    ).toEqual([PRIMARY_EMAIL, ALTERNATE_EMAIL]);
    expect(form.form.controls.email.value).toBe(PRIMARY_EMAIL);
    expect(form.form.controls.email.valid).toBe(true);
  });

  it('emits the chosen email', async () => {
    const { componentInstance: form } = await mount(StateOnlyAboutMeFormComponent);
    const changes: TravelFundAboutMe[] = [];
    form.formChange.subscribe((value) => changes.push(value));

    form.form.controls.email.setValue(ALTERNATE_EMAIL);

    expect(changes.at(-1)?.email).toBe(ALTERNATE_EMAIL);
  });

  it('requires an email', async () => {
    const { componentInstance: form } = await mount(StateOnlyAboutMeFormComponent);

    form.form.controls.email.setValue('');

    expect(form.form.controls.email.hasError('required')).toBe(true);
  });

  it('keeps the session email when the emails cannot be read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { componentInstance: form } = await mount(
      StateOnlyAboutMeFormComponent,
      {},
      { sessionEmail: 'session@acme-motors.example', emails: throwError(() => new Error('down')) }
    );

    expect(
      state(form)
        .emailOptions()
        .map((option) => option.value)
    ).toEqual(['session@acme-motors.example']);
    expect(form.form.controls.email.value).toBe('session@acme-motors.example');
  });

  it('selects nothing while the emails load, so the session email is never saved as a choice', async () => {
    const emails = new Subject<TravelFundEmails>();
    const { componentInstance: form } = await mount(StateOnlyAboutMeFormComponent, {}, { sessionEmail: ALTERNATE_EMAIL, emails });
    const changes: TravelFundAboutMe[] = [];
    form.formChange.subscribe((value) => changes.push(value));

    expect(state(form).emailsLoading()).toBe(true);
    expect(state(form).emailOptions()).toEqual([]);
    expect(form.form.controls.email.value).toBe('');
    expect(form.form.controls.email.valid).toBe(false);
    form.form.controls.firstName.setValue('Ada');
    expect(changes.at(-1)?.email).toBe('');

    emails.next(EMAILS);
    emails.complete();

    expect(state(form).emailsLoading()).toBe(false);
    // The session email is a verified alternate here, and still loses to the primary: it was never chosen.
    expect(form.form.controls.email.value).toBe(PRIMARY_EMAIL);
    expect(changes.at(-1)?.email).toBe(PRIMARY_EMAIL);
  });

  it('reads the emails again when asked, keeping the choice while it is still listed', async () => {
    const { componentInstance: form } = await mount(StateOnlyAboutMeFormComponent);
    const eventsService = TestBed.inject(EventsService) as unknown as { getTravelFundEmails: ReturnType<typeof vi.fn> };
    form.form.controls.email.setValue(ALTERNATE_EMAIL);

    form.reloadEmails();
    expect(eventsService.getTravelFundEmails).toHaveBeenCalledTimes(2);
    expect(form.form.controls.email.value).toBe(ALTERNATE_EMAIL);

    eventsService.getTravelFundEmails.mockReturnValueOnce(of({ emails: [PRIMARY_EMAIL] }));
    form.reloadEmails();
    expect(
      state(form)
        .emailOptions()
        .map((option) => option.value)
    ).toEqual([PRIMARY_EMAIL]);
    expect(form.form.controls.email.value).toBe(PRIMARY_EMAIL);
  });

  it('keeps reporting the chosen email while the list reloads, so an application saved meanwhile keeps it', async () => {
    const { componentInstance: form } = await mount(StateOnlyAboutMeFormComponent);
    const eventsService = TestBed.inject(EventsService) as unknown as { getTravelFundEmails: ReturnType<typeof vi.fn> };
    const changes: TravelFundAboutMe[] = [];
    form.formChange.subscribe((value) => changes.push(value));
    form.form.controls.email.setValue(ALTERNATE_EMAIL);
    const reloaded = new Subject<TravelFundEmails>();
    eventsService.getTravelFundEmails.mockReturnValueOnce(reloaded);

    form.reloadEmails();

    // The field is empty, so the step can't be left, but what the dialog would save is still the choice.
    expect(form.form.controls.email.value).toBe('');
    expect(form.form.valid).toBe(false);
    expect(changes.at(-1)?.email).toBe(ALTERNATE_EMAIL);

    reloaded.next(EMAILS);
    expect(form.form.controls.email.value).toBe(ALTERNATE_EMAIL);
    expect(changes.at(-1)?.email).toBe(ALTERNATE_EMAIL);
  });

  it("reports a restored application's email while the list first loads", async () => {
    const emails = new Subject<TravelFundEmails>();
    const restored = { firstName: 'Ada', email: ALTERNATE_EMAIL } as TravelFundAboutMe;
    const { componentInstance: form } = await mount(StateOnlyAboutMeFormComponent, { initialValue: restored }, { emails });
    const changes: TravelFundAboutMe[] = [];
    form.formChange.subscribe((value) => changes.push(value));

    form.form.controls.firstName.setValue('Ada B');

    expect(form.form.controls.email.value).toBe('');
    expect(changes.at(-1)?.email).toBe(ALTERNATE_EMAIL);
  });

  it("puts back a restored application's email that is still listed, whether the emails load before or after", async () => {
    const restored = { firstName: 'Ada', email: ALTERNATE_EMAIL } as TravelFundAboutMe;

    const loadedFirst = await mount(StateOnlyAboutMeFormComponent, { initialValue: restored });
    expect(loadedFirst.componentInstance.form.controls.email.value).toBe(ALTERNATE_EMAIL);

    TestBed.resetTestingModule();
    const emails = new Subject<TravelFundEmails>();
    const loadedLater = await mount(StateOnlyAboutMeFormComponent, { initialValue: restored }, { emails });
    emails.next(EMAILS);
    expect(loadedLater.componentInstance.form.controls.email.value).toBe(ALTERNATE_EMAIL);
  });
});

describe('AboutMeFormComponent "Other" group description (state)', () => {
  it('requires a non-blank description of at most 255 characters only while Other is checked', async () => {
    const { componentInstance: form } = await mount(StateOnlyAboutMeFormComponent);
    const { isDiversityOther, diversityOtherDescription } = form.form.controls;

    expect(state(form).isDiversityOther()).toBe(false);
    expect(diversityOtherDescription.valid).toBe(true);

    isDiversityOther.setValue(true);
    expect(state(form).isDiversityOther()).toBe(true);
    expect(diversityOtherDescription.hasError('required')).toBe(true);
    diversityOtherDescription.setValue('   ');
    expect(diversityOtherDescription.valid).toBe(false);
    diversityOtherDescription.setValue('a'.repeat(256));
    expect(diversityOtherDescription.hasError('maxlength')).toBe(true);
    diversityOtherDescription.setValue('a'.repeat(255));
    expect(diversityOtherDescription.valid).toBe(true);
  });

  it('emits the description, and clears it when Other is unchecked', async () => {
    const { componentInstance: form } = await mount(StateOnlyAboutMeFormComponent);
    const changes: TravelFundAboutMe[] = [];
    form.formChange.subscribe((value) => changes.push(value));
    const { isDiversityOther, diversityOtherDescription } = form.form.controls;

    isDiversityOther.setValue(true);
    diversityOtherDescription.setValue('Example group');
    expect(changes.at(-1)).toMatchObject({ isDiversityOther: true, diversityOtherDescription: 'Example group' });

    isDiversityOther.setValue(false);
    expect(diversityOtherDescription.value).toBe('');
    expect(diversityOtherDescription.valid).toBe(true);
    expect(changes.at(-1)).toMatchObject({ isDiversityOther: false, diversityOtherDescription: '' });
  });
});

describe('AboutMeFormComponent (render)', () => {
  it('opens the step with the Online presence section', async () => {
    const fixture = await mount(AboutMeFormComponent);
    const ids = testIds(fixture);

    expect(ids.indexOf('about-me-online-presence')).toBeGreaterThanOrEqual(0);
    expect(ids.indexOf('about-me-online-presence')).toBeLessThan(ids.indexOf('about-me-can-receive-funds'));
  });

  it('shows the connected GitHub account and no Connect button', async () => {
    const fixture = await mount(AboutMeFormComponent);
    const root = fixture.nativeElement as HTMLElement;

    expect(root.querySelector('[data-testid="about-me-github-connected"]')?.textContent).toContain('Connected as @octocat');
    expect(root.querySelector('[data-testid="about-me-github-card"]')?.textContent).toContain('Connected');
    expect(root.querySelector('[data-testid="about-me-github-connect"]')).toBeNull();
    expect(root.querySelector('[data-testid="about-me-github-error"]')).toBeNull();
  });

  it('shows Connect GitHub and the required error when no account is linked', async () => {
    const fixture = await mount(AboutMeFormComponent, {}, { presence: of(NOT_LINKED) });
    const root = fixture.nativeElement as HTMLElement;

    expect(root.querySelector('[data-testid="about-me-github-connect"] button')?.textContent).toContain('Connect GitHub');
    expect(root.querySelector('[data-testid="about-me-github-error"]')?.textContent).toContain('GitHub is required — please connect your GitHub account.');
  });

  it('disables Connect GitHub while impersonating, and says why to keyboard users', async () => {
    const fixture = await mount(AboutMeFormComponent, {}, { presence: of(NOT_LINKED), impersonating: true });
    const connect = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="about-me-github-connect"]');

    expect(connect?.querySelector('button')?.disabled).toBe(true);
    expect(connect?.parentElement?.getAttribute('tabindex')).toBe('0');
    expect(connect?.parentElement?.getAttribute('aria-label')).toBe('Connecting GitHub is not available while impersonating another user');
  });

  it('offers a retry, not Connect GitHub, when the lookup fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const fixture = await mount(AboutMeFormComponent, {}, { presence: throwError(() => new Error('down')) });
    const root = fixture.nativeElement as HTMLElement;

    expect(root.querySelector('[data-testid="about-me-github-retry"]')).not.toBeNull();
    expect(root.querySelector('[data-testid="about-me-github-connect"]')).toBeNull();
    expect(root.querySelector('[data-testid="about-me-github-error"]')?.textContent).toContain("Couldn't check your linked GitHub account.");
  });

  it('shows the error of an invalid answer restored after connecting GitHub', async () => {
    const fixture = await mount(AboutMeFormComponent, { initialValue: { websiteUrl: 'foo', accommodationNumberOfNights: 2 } as TravelFundAboutMe });
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="about-me-website-error"]')?.textContent).toContain(
      'Enter a valid URL starting with http:// or https://'
    );
  });

  it('shows the LinkedIn and website errors', async () => {
    const fixture = await mount(AboutMeFormComponent);
    const root = fixture.nativeElement as HTMLElement;
    const { linkedinHandle, websiteUrl } = fixture.componentInstance.form.controls;

    linkedinHandle.setValue('jane doe');
    linkedinHandle.markAsTouched();
    websiteUrl.setValue('yoursite.dev');
    websiteUrl.markAsDirty();
    fixture.detectChanges();

    expect(root.querySelector('[data-testid="about-me-linkedin-error"]')?.textContent).toContain('Enter a valid LinkedIn URL or handle');
    expect(root.querySelector('[data-testid="about-me-website-error"]')?.textContent).toContain('Enter a valid URL starting with http:// or https://');
  });

  it('shows the CNCF questions and hides the generic ones it replaces', async () => {
    const ids = testIds(await mount(AboutMeFormComponent, { isCncfEvent: true }));

    expect(ids).toEqual(expect.arrayContaining(CNCF_ONLY_IDS));
    for (const id of [...NON_CNCF_IDS, PYTORCH_ID]) expect(ids).not.toContain(id);
  });

  it('shows the PyTorch question alongside the generic ones', async () => {
    const ids = testIds(await mount(AboutMeFormComponent, { isPytorchEvent: true }));

    expect(ids).toEqual(expect.arrayContaining([...NON_CNCF_IDS, PYTORCH_ID]));
    for (const id of CNCF_ONLY_IDS) expect(ids).not.toContain(id);
  });

  it('shows no project-specific question for any other event', async () => {
    const ids = testIds(await mount(AboutMeFormComponent));

    expect(ids).toEqual(expect.arrayContaining(NON_CNCF_IDS));
    for (const id of [...CNCF_ONLY_IDS, PYTORCH_ID]) expect(ids).not.toContain(id);
  });

  it('keeps one company field across event types and changes only its label', async () => {
    const fixture = await mount(AboutMeFormComponent);
    const companyField = () => fixture.debugElement.query((el) => el.name === 'lfx-org-search-field');
    const before = companyField().componentInstance;

    setInputs(fixture, { eventId: 'evt-cncf', isCncfEvent: true });

    expect(companyField().componentInstance).toBe(before);
    expect((companyField().nativeElement as HTMLElement).querySelector('label')?.textContent).toContain('Student / Independent');
    expect((companyField().nativeElement as HTMLElement).querySelector('[data-testid="org-search-company-info"]')?.getAttribute('aria-label')).toBe(
      ORG_SEARCH_COMPANY_INFO_TOOLTIP
    );
  });

  it('links the new questions to their labels for screen readers', async () => {
    const fixture = await mount(AboutMeFormComponent, { isCncfEvent: true });
    const root = fixture.nativeElement as HTMLElement;

    const reason = root.querySelector('[data-testid="about-me-scholarship-reason"] textarea');
    expect(reason?.id).toBe('about-me-scholarship-reason-input');
    expect(root.querySelector('label[for="about-me-scholarship-reason-input"]')).not.toBeNull();
    expect(root.querySelector('#about-me-is-cncf-ambassador-label')?.textContent).toContain('Are you a CNCF Ambassador?');
    expect(root.querySelector('#org-search-company-input')).not.toBeNull();
    expect(root.querySelector('label[for="org-search-company-input"]')?.textContent).toContain('Student / Independent');
    expect(root.querySelector('[data-testid="about-me-is-cncf-ambassador"] [aria-labelledby="about-me-is-cncf-ambassador-label"]')).not.toBeNull();
  });

  it('keeps the financial-need answers out of Session Replay', async () => {
    const fixture = await mount(AboutMeFormComponent, { isCncfEvent: true });
    fixture.componentInstance.form.controls.canReceiveFunds.setValue('partial_assistance');
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;

    // Free text is masked; the funding selects are hidden, because mask keeps text length and aria-selected.
    for (const [id, level] of [
      ['about-me-company-pay-description', 'mask'],
      ['about-me-scholarship-reason', 'mask'],
      ['about-me-can-receive-funds', 'hidden'],
      ['about-me-received-travel-funding-last-12-months', 'hidden'],
    ]) {
      const host = root.querySelector(`[data-testid="${id}"]`);
      expect(host?.getAttribute('data-dd-privacy'), id).toBe(level);
      expect(host?.getAttribute('data-dd-action-name'), id).toBeTruthy();
    }
    // The dropdown panels render in <body>, outside the hidden hosts, so they carry Datadog's hidden class themselves.
    for (const id of ['about-me-can-receive-funds', 'about-me-received-travel-funding-last-12-months']) {
      const select = fixture.debugElement.query((el) => el.attributes['data-testid'] === id).componentInstance as SelectComponent;
      expect(select.panelStyleClass(), id).toBe('dd-privacy-hidden');
      expect(select.optionActionName(), id).toBeTruthy();
    }
  });

  it('asks for the "Other" group description only while Other is checked, and keeps it out of Session Replay', async () => {
    const fixture = await mount(AboutMeFormComponent);
    expect(testIds(fixture)).not.toContain('about-me-diversity-other-description');

    fixture.componentInstance.form.controls.isDiversityOther.setValue(true);
    fixture.detectChanges();
    const host = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="about-me-diversity-other-description"]');
    expect(host?.getAttribute('data-dd-privacy')).toBe('mask');
    expect(host?.querySelector('input')?.getAttribute('maxlength')).toBe('255');
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('You selected Other. Specify your group');

    fixture.componentInstance.form.controls.isDiversityOther.setValue(false);
    fixture.detectChanges();
    expect(testIds(fixture)).not.toContain('about-me-diversity-other-description');
  });

  it('offers the email as a select, kept out of Session Replay', async () => {
    const fixture = await mount(AboutMeFormComponent);
    const host = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="about-me-email"]');
    const select = fixture.debugElement.query((el) => el.attributes['data-testid'] === 'about-me-email').componentInstance as SelectComponent;

    expect(select).toBeInstanceOf(SelectComponent);
    expect(select.options().map((option: { value: string }) => option.value)).toEqual([PRIMARY_EMAIL, ALTERNATE_EMAIL]);
    expect(host?.getAttribute('data-dd-privacy')).toBe('mask');
    expect(select.panelStyleClass()).toBe('dd-privacy-mask');
    expect(select.ariaLabelledBy()).toBe('about-me-email-label');
  });

  it('asks for the partial funding description only for Partial Assistance', async () => {
    const fixture = await mount(AboutMeFormComponent);
    expect(testIds(fixture)).not.toContain('about-me-company-pay-description');

    fixture.componentInstance.form.controls.canReceiveFunds.setValue('partial_assistance');
    fixture.detectChanges();
    expect(testIds(fixture)).toContain('about-me-company-pay-description');

    fixture.componentInstance.form.controls.canReceiveFunds.setValue('no_funding');
    fixture.detectChanges();
    expect(testIds(fixture)).not.toContain('about-me-company-pay-description');
  });
});
