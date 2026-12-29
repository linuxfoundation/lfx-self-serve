// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { PastMeetingTranscriptStateService } from './past-meeting-transcript-state.service';
import { HttpClient, HttpErrorResponse, HttpHeaders, HttpParams, HttpResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import type {
  BatchRegistrantOperationResponse,
  CreateMeetingRegistrantRequest,
  Meeting,
  MeetingRegistrant,
  MeetingRegistrantWithState,
  UpdateMeetingOccurrenceRequest,
  UpdateMeetingRegistrantRequest,
  UpdateMeetingRequest,
} from '@lfx-one/shared/interfaces';
import { defer, firstValueFrom, Observable, of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MeetingService } from './meeting.service';

const MEETING_UID = 'b0b1f0d6-4c1c-4a2a-9f0e-2f3c1a6d7e10';

/**
 * A saved registrant, every optional string populated. Individual tests blank exactly one field so
 * each omission is asserted on its own rather than through a fixture that clears all three at once.
 */
function registrant(overrides: Partial<MeetingRegistrantWithState> = {}): MeetingRegistrantWithState {
  return {
    uid: 'reg-1',
    meeting_id: MEETING_UID,
    email: 'dana.reyes@acme-motors.example',
    first_name: 'Dana',
    last_name: 'Reyes',
    host: false,
    job_title: 'Staff Engineer',
    org_name: 'Acme Motors',
    occurrence_id: null,
    org_is_member: false,
    org_is_project_member: false,
    avatar_url: null,
    username: null,
    linkedin_profile: null,
    created_at: '2026-01-05T09:00:00.000Z',
    updated_at: '2026-01-05T09:00:00.000Z',
    type: 'committee',
    committee_uid: 'cmt-9d2f',
    invite_accepted: null,
    attended: null,
    state: 'new',
    ...overrides,
  };
}

describe('MeetingService registrant payload mapping', () => {
  let service: MeetingService;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [{ provide: HttpClient, useValue: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() } }],
    });
    service = TestBed.inject(MeetingService);
  });

  describe('stripMetadata', () => {
    it('carries the meeting uid and every populated optional field', () => {
      const body = service.stripMetadata(MEETING_UID, registrant());

      expect(body).toEqual({
        meeting_id: MEETING_UID,
        email: 'dana.reyes@acme-motors.example',
        first_name: 'Dana',
        last_name: 'Reyes',
        host: false,
        job_title: 'Staff Engineer',
        org_name: 'Acme Motors',
        committee_uid: 'cmt-9d2f',
      });
    });

    it('takes the meeting uid from the argument, not from the registrant', () => {
      const body = service.stripMetadata('c7c9a5f4-6d1e-4a68-9c33-1f5b0c9a4d21', registrant({ meeting_id: 'stale-meeting' }));

      expect(body.meeting_id).toBe('c7c9a5f4-6d1e-4a68-9c33-1f5b0c9a4d21');
    });

    // Upstream declares these as non-nullable optional strings, so a blank one has to be absent from
    // the body rather than present as `null` — see the mapper's own docblock. `not.toHaveProperty` is
    // the assertion that tells the two apart; `toBeUndefined` passes for an explicit `undefined` too.
    it.each([
      ['job_title', { job_title: null }],
      ['org_name', { org_name: null }],
      ['committee_uid', { committee_uid: null }],
    ] as const)('omits %s entirely when it is null', (key, blanked) => {
      const body = service.stripMetadata(MEETING_UID, registrant(blanked));

      expect(body).not.toHaveProperty(key);
    });

    it.each([
      ['job_title', { job_title: '' }],
      ['org_name', { org_name: '' }],
      ['committee_uid', { committee_uid: '' }],
    ] as const)('omits %s entirely when it is an empty string', (key, blanked) => {
      const body = service.stripMetadata(MEETING_UID, registrant(blanked));

      expect(body).not.toHaveProperty(key);
    });

    it('omits only the blank field and keeps its neighbours', () => {
      const body = service.stripMetadata(MEETING_UID, registrant({ org_name: null }));

      expect(body).not.toHaveProperty('org_name');
      expect(body.job_title).toBe('Staff Engineer');
      expect(body.committee_uid).toBe('cmt-9d2f');
    });

    it('omits an absent committee_uid, so a direct guest is not attributed to a group', () => {
      const direct = registrant({ type: 'direct' });
      Reflect.deleteProperty(direct, 'committee_uid');

      const body = service.stripMetadata(MEETING_UID, direct);

      expect(body).not.toHaveProperty('committee_uid');
    });

    it('forwards the LFID and avatar of the guest added through "Add myself" (#5798)', () => {
      const self = registrant({
        type: 'direct',
        committee_uid: null,
        username: 'dreyes',
        avatar_url: 'https://avatars.acme-motors.example/dreyes.png',
        selfAdded: true,
      });

      const body = service.stripMetadata(MEETING_UID, self);

      expect(body.username).toBe('dreyes');
      expect(body.avatar_url).toBe('https://avatars.acme-motors.example/dreyes.png');
      expect(body).not.toHaveProperty('selfAdded');
    });

    it('keeps the LFID and avatar off every other guest, including a group member with a username', () => {
      const body = service.stripMetadata(MEETING_UID, registrant({ username: 'dreyes', avatar_url: 'https://avatars.acme-motors.example/dreyes.png' }));

      expect(body).not.toHaveProperty('username');
      expect(body).not.toHaveProperty('avatar_url');
    });

    it('drops the response-only committee enrichment rather than echoing it back', () => {
      const body = service.stripMetadata(
        MEETING_UID,
        registrant({ committee_name: 'Technical Steering', committee_role: 'Chair', committee_category: 'Technical' })
      );

      expect(body).not.toHaveProperty('committee_name');
      expect(body).not.toHaveProperty('committee_role');
      expect(body).not.toHaveProperty('committee_category');
    });

    it('normalises a missing host flag to false rather than leaving it undefined', () => {
      const body = service.stripMetadata(MEETING_UID, registrant({ host: undefined as unknown as boolean }));

      expect(body.host).toBe(false);
    });
  });

  describe('attendance', () => {
    it('sends optional on create and leaves a required guest without the field', () => {
      expect(service.stripMetadata(MEETING_UID, registrant({ attendance: 'optional' }))).toHaveProperty('attendance', 'optional');
      expect(service.stripMetadata(MEETING_UID, registrant())).not.toHaveProperty('attendance');
    });

    it('sends a set value on update and omits it when never set, so the stored value stays', () => {
      expect(service.getChangedFields(registrant({ state: 'modified', attendance: 'required' }))).toHaveProperty('attendance', 'required');
      expect(service.getChangedFields(registrant({ state: 'modified' }))).not.toHaveProperty('attendance');
    });
  });

  describe('getChangedFields', () => {
    // The mirror image of `stripMetadata`: an update body says `null` to erase a stored value, so
    // these fields must be present-and-null instead of omitted. Pinning both halves keeps the
    // asymmetry deliberate rather than something a later cleanup can "tidy" into agreement.
    it('sends null for a cleared field instead of omitting it', () => {
      const body = service.getChangedFields(registrant({ state: 'modified', job_title: null, org_name: '' }));

      expect(body).toHaveProperty('job_title', null);
      expect(body).toHaveProperty('org_name', null);
    });

    it('keeps the meeting id the registrant already carries and never forwards committee_uid', () => {
      const body = service.getChangedFields(registrant({ state: 'modified' }));

      expect(body.meeting_id).toBe(MEETING_UID);
      expect(body).not.toHaveProperty('committee_uid');
    });

    // Upstream treats `user_id` as immutable: leaving it out of an update reads as a change and fails with
    // "user_id cannot be changed". The index record carries it, so it goes back as stored.
    it('sends back the user_id a listed guest is linked to, and omits it when there is none', () => {
      expect(service.getChangedFields(registrant({ state: 'modified', user_id: 'user-123' })).user_id).toBe('user-123');
      expect(service.getChangedFields(registrant({ state: 'modified' }))).not.toHaveProperty('user_id');
    });

    // ITX rejects an update whose `username` differs from the stored one, and a blank counts as different when a
    // username is stored. It is checked after `user_id`, so it matters once that is sent.
    it('sends back the username a listed guest has, and omits it when there is none', () => {
      expect(service.getChangedFields(registrant({ state: 'modified', username: 'guest-a' })).username).toBe('guest-a');
      expect(service.getChangedFields(registrant({ state: 'modified' }))).not.toHaveProperty('username');
      expect(service.getChangedFields(registrant({ state: 'modified', username: null }))).not.toHaveProperty('username');
    });

    // The avatar is derived from the linked user and ITX does not compare it.
    it('never sends the avatar a listed guest carries', () => {
      const body = service.getChangedFields(registrant({ state: 'modified', avatar_url: 'https://avatars.example/guest-a.png' }));

      expect(body).not.toHaveProperty('avatar_url');
    });
  });
});

// The passcode gates private/restricted meetings server-side; it travels in a header so request
// URLs, which Datadog RUM records as resource events, never carry it.
describe('MeetingService public meeting passcode transport', () => {
  let service: MeetingService;
  let get: ReturnType<typeof vi.fn>;
  let post: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    get = vi.fn(() => of({}));
    post = vi.fn(() => of({}));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: HttpClient, useValue: { get, post } }] });
    service = TestBed.inject(MeetingService);
  });

  it('sends the getPublicMeeting passcode in the header, not the URL', () => {
    service.getPublicMeeting(MEETING_UID, 'SUPER_SECRET').subscribe();

    const [url, options] = get.mock.calls[0];
    expect(url).not.toContain('SUPER_SECRET');
    expect(options.params).toBeUndefined();
    expect((options.headers as HttpHeaders).get('x-meeting-password')).toBe('SUPER_SECRET');
  });

  it.each(['join_page', 'guest_facts'] as const)('opts into %s enrichment only when requested, preserving passcode header transport', (include) => {
    service.getPublicMeeting(MEETING_UID, 'SUPER_SECRET', include).subscribe();
    const [url, options] = get.mock.calls[0];
    expect(url).toBe(`/public/api/meetings/${MEETING_UID}`);
    expect(options.params).toEqual({ include });
    expect((options.headers as HttpHeaders).get('x-meeting-password')).toBe('SUPER_SECRET');
  });

  it.each([
    { include: 'guest_facts' as const, params: { include: 'guest_facts', occurrence_id: '1786456800' } },
    { include: null, params: { occurrence_id: '1786456800' } },
  ])('names the date the total is for, with include $include', ({ include, params }) => {
    service.getPublicMeeting(MEETING_UID, null, include, '1786456800').subscribe();

    expect(get.mock.calls[0][1].params).toEqual(params);
  });

  it('names no date when none is given', () => {
    service.getPublicMeeting(MEETING_UID, null, 'join_page', null).subscribe();

    expect(get.mock.calls[0][1].params).toEqual({ include: 'join_page' });
  });

  it('sends the getPublicMeetingJoinUrl passcode in the header, not the URL', () => {
    service.getPublicMeetingJoinUrl(MEETING_UID, 'SUPER_SECRET', { email: 'dana.reyes@acme-motors.example' }).subscribe();

    const [url, , options] = post.mock.calls[0];
    expect(url).not.toContain('SUPER_SECRET');
    expect(options.params).toBeUndefined();
    expect((options.headers as HttpHeaders).get('x-meeting-password')).toBe('SUPER_SECRET');
  });

  it('sends no passcode header when there is no passcode', () => {
    service.getPublicMeeting(MEETING_UID, null).subscribe();

    expect(get.mock.calls[0][1].headers).toBeUndefined();
  });
});

describe('MeetingService.getPublicPastMeeting include (#6979)', () => {
  let service: MeetingService;
  let get: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    get = vi.fn(() => of({}));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: HttpClient, useValue: { get } }] });
    service = TestBed.inject(MeetingService);
  });

  it('sends no include by default', () => {
    service.getPublicPastMeeting('past-1').subscribe();

    const [url, options] = get.mock.calls[0];
    expect(url).toBe('/public/api/meetings/past/past-1');
    expect(options.params).toBeUndefined();
  });

  it('asks for the hosts alone when requested', () => {
    service.getPublicPastMeeting('past-1', 'hosts').subscribe();

    expect(get.mock.calls[0][1].params).toEqual({ include: 'hosts' });
  });
});

describe('MeetingService.removeMyMeetingRegistration', () => {
  let service: MeetingService;
  let del: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    del = vi.fn(() => of(undefined));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: HttpClient, useValue: { delete: del } }] });
    service = TestBed.inject(MeetingService);
  });

  it('sends a body-less DELETE to the self registrant route, with no registrant id from the client', () => {
    service.removeMyMeetingRegistration(MEETING_UID, 'meeting-card').subscribe();

    expect(del).toHaveBeenCalledTimes(1);
    expect(del.mock.calls[0][0]).toBe(`/api/meetings/${MEETING_UID}/registrants/self`);
  });

  it('sends the saved UID as an optional query on the body-less self DELETE', () => {
    service.removeMyMeetingRegistration(MEETING_UID, 'meeting-card', 'saved/self&uid').subscribe();

    const options = del.mock.calls[0][1];
    expect(options.params.get('registrant_id')).toBe('saved/self&uid');
    expect(options.params.toString()).toContain('saved/self%26uid');
    expect(options.body).toBeUndefined();
    expect(options.headers.get('x-lfx-removal-source')).toBe('meeting-card');
  });

  it.each(['meeting-card', 'meeting-join'] as const)('names the %s surface in the removal-source header', (source) => {
    service.removeMyMeetingRegistration(MEETING_UID, source).subscribe();

    expect(del.mock.calls[0][1].headers.get('x-lfx-removal-source')).toBe(source);
  });
});

describe('MeetingService.resendMyMeetingInvitation', () => {
  let service: MeetingService;
  let post: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    post = vi.fn(() => of({ message: 'Invitation resent successfully' }));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: HttpClient, useValue: { post } }] });
    service = TestBed.inject(MeetingService);
  });

  it('posts to the self resend route, with no registrant id from the client', () => {
    service.resendMyMeetingInvitation(MEETING_UID).subscribe();

    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0][0]).toBe(`/api/meetings/${MEETING_UID}/registrants/self/resend`);
    expect(post.mock.calls[0][1]).toEqual({});
  });

  it('sends the occurrence being viewed so the server picks the registration that fits it', () => {
    service.resendMyMeetingInvitation(MEETING_UID, '1700000000').subscribe();

    expect(post.mock.calls[0][1]).toEqual({ occurrence_id: '1700000000' });
  });

  it.each([[undefined], [null], ['']])('sends an empty body when the occurrence is %j', (occurrenceId) => {
    service.resendMyMeetingInvitation(MEETING_UID, occurrenceId).subscribe();

    expect(post.mock.calls[0][1]).toEqual({});
  });

  it('encodes the meeting id into the path', () => {
    service.resendMyMeetingInvitation('a/b?c').subscribe();

    expect(post.mock.calls[0][0]).toBe('/api/meetings/a%2Fb%3Fc/registrants/self/resend');
  });

  it('rethrows an upstream failure to the caller', () => {
    const failure = new Error('nope');
    post.mockReturnValueOnce(throwError(() => failure));
    const error = vi.fn();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    service.resendMyMeetingInvitation(MEETING_UID).subscribe({ error });

    expect(error).toHaveBeenCalledWith(failure);
  });
});

describe('MeetingService removed-registration state', () => {
  let service: MeetingService;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: HttpClient, useValue: { delete: vi.fn(() => of(undefined)) } }] });
    service = TestBed.inject(MeetingService);
  });

  it('records a removal by meeting id and forgets it once the viewer registers again', () => {
    service.markRegistrationRemoved('mtg-1');
    expect(service.removedRegistrationMeetingIds().has('mtg-1')).toBe(true);
    expect(service.removedRegistrationMeetingIds().has('mtg-2')).toBe(false);

    service.clearRemovedRegistration('mtg-1');
    expect(service.removedRegistrationMeetingIds().has('mtg-1')).toBe(false);
  });

  it('keeps a removal while only the removed registrant is listed, and lifts it for a new one', () => {
    service.markRegistrationRemoved('mtg-1', ['reg-old']);

    service.clearRemovalIfReinvited('mtg-1', ['reg-old']);
    expect(service.removedRegistrationMeetingIds().has('mtg-1')).toBe(true);

    service.clearRemovalIfReinvited('mtg-1', ['reg-old', 'reg-new']);
    expect(service.removedRegistrationMeetingIds().has('mtg-1')).toBe(false);
  });

  it('keeps the uids of an earlier partial removal when a retry finishes it', () => {
    service.rememberRemovedRegistrants('mtg-1', ['reg-a']);
    service.markRegistrationRemoved('mtg-1', ['reg-b']);

    service.clearRemovalIfReinvited('mtg-1', ['reg-a', 'reg-b']);
    expect(service.removedRegistrationMeetingIds().has('mtg-1')).toBe(true);
  });

  it('remembers the first removed registrant after a re-invite and a second removal', () => {
    service.markRegistrationRemoved('mtg-1', ['reg-a']);
    service.clearRemovalIfReinvited('mtg-1', ['reg-b']);
    expect(service.removedRegistrationMeetingIds().has('mtg-1')).toBe(false);

    service.markRegistrationRemoved('mtg-1', ['reg-b']);
    service.clearRemovalIfReinvited('mtg-1', ['reg-a']);
    expect(service.removedRegistrationMeetingIds().has('mtg-1')).toBe(true);
  });

  it('keeps a removal recorded without registrant uids', () => {
    service.markRegistrationRemoved('mtg-1');

    service.clearRemovalIfReinvited('mtg-1', ['reg-new']);
    expect(service.removedRegistrationMeetingIds().has('mtg-1')).toBe(true);
  });

  // A drawer reopened on a reconciled date must not trust its list row's cached counts (#6979).
  it('records past meetings whose participants changed, for the rest of the session', () => {
    const before = service.changedPastMeetingIds();
    service.markPastMeetingParticipantsChanged('mtg-1-1700000000000');
    const after = service.changedPastMeetingIds();
    service.markPastMeetingParticipantsChanged('mtg-1-1700000000000');

    expect(before.size).toBe(0);
    expect(after.has('mtg-1-1700000000000')).toBe(true);
    expect(after.has('mtg-2-1700000000000')).toBe(false);
    // Marking again keeps the same set, so readers do not re-run.
    expect(service.changedPastMeetingIds()).toBe(after);
  });
});

describe('MeetingService attachment scope overrides', () => {
  const OCCURRENCE_ID = '1893456000';
  let service: MeetingService;
  let get: ReturnType<typeof vi.fn>;
  let del: ReturnType<typeof vi.fn>;

  const attachment = (uid: string, occurrenceId?: string) => ({
    uid,
    meeting_id: 'mtg-1',
    type: 'link' as const,
    name: uid,
    created_at: '2030-01-01T00:00:00Z',
    occurrence_id: occurrenceId,
  });

  beforeEach(() => {
    get = vi.fn();
    del = vi.fn();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: HttpClient, useValue: { get, delete: del } }] });
    service = TestBed.inject(MeetingService);
  });

  it('records a saved scope, using an empty value for "all occurrences"', () => {
    service.recordAttachmentScopeChanges([{ uid: 'a', occurrence_id: OCCURRENCE_ID }, { uid: 'b' }]);

    expect(service.attachmentScopeOverrides().get('a')).toBe(OCCURRENCE_ID);
    expect(service.attachmentScopeOverrides().get('b')).toBe('');
  });

  it('keeps an override after a read that still returns the old scope', async () => {
    service.recordAttachmentScopeChanges([{ uid: 'a', occurrence_id: OCCURRENCE_ID }]);
    get.mockReturnValue(of([attachment('a')]));

    await firstValueFrom(service.getMeetingAttachments('mtg-1'));

    expect(service.attachmentScopeOverrides().get('a')).toBe(OCCURRENCE_ID);
  });

  // Each card keeps its own fetched list and only the one that saved refetches, so a read agreeing with the saved scope must
  // not drop the override: the other cards would fall back to their stale snapshot.
  it('keeps an override after a read that already shows the saved scope', async () => {
    service.recordAttachmentScopeChanges([{ uid: 'a', occurrence_id: OCCURRENCE_ID }, { uid: 'b' }]);
    get.mockReturnValue(of([attachment('a', OCCURRENCE_ID), attachment('b')]));

    await firstValueFrom(service.getMeetingAttachments('mtg-1'));

    expect(service.attachmentScopeOverrides().get('a')).toBe(OCCURRENCE_ID);
    expect(service.attachmentScopeOverrides().get('b')).toBe('');
  });

  it('replaces an override when the same attachment is changed again', () => {
    service.recordAttachmentScopeChanges([{ uid: 'a', occurrence_id: OCCURRENCE_ID }]);
    service.recordAttachmentScopeChanges([{ uid: 'a' }]);

    expect(service.attachmentScopeOverrides().get('a')).toBe('');
  });

  describe('recording attachments added and removed', () => {
    it('keeps what was added and removed per meeting', () => {
      service.recordAttachmentChanges('mtg-1', { added: [attachment('a')], deletedUids: ['x'] });
      service.recordAttachmentChanges('mtg-1', { added: [attachment('b')], deletedUids: ['y'] });
      service.recordAttachmentChanges('mtg-2', { added: [attachment('c')] });

      expect(
        service
          .attachmentChanges()
          .get('mtg-1')
          ?.added.map((a) => a.uid)
      ).toEqual(['a', 'b']);
      expect([...(service.attachmentChanges().get('mtg-1')?.deletedUids ?? [])]).toEqual(['x', 'y']);
      expect(
        service
          .attachmentChanges()
          .get('mtg-2')
          ?.added.map((a) => a.uid)
      ).toEqual(['c']);
    });

    it('forgets an addition that is deleted afterwards', () => {
      service.recordAttachmentChanges('mtg-1', { added: [attachment('a')] });
      service.recordAttachmentChanges('mtg-1', { deletedUids: ['a'] });

      expect(service.attachmentChanges().get('mtg-1')?.added).toEqual([]);
    });

    it('records a successful delete from any caller, so an earlier addition is not listed again', async () => {
      service.recordAttachmentChanges('mtg-1', { added: [attachment('a')] });
      del.mockReturnValue(of(undefined));

      await firstValueFrom(service.deleteMeetingAttachment('mtg-1', 'a'));

      expect(service.attachmentChanges().get('mtg-1')?.added).toEqual([]);
      expect([...(service.attachmentChanges().get('mtg-1')?.deletedUids ?? [])]).toEqual(['a']);
    });

    it('does not record a delete that failed', async () => {
      del.mockReturnValue(throwError(() => new Error('rejected')));

      await expect(firstValueFrom(service.deleteMeetingAttachment('mtg-1', 'a'))).rejects.toThrow('rejected');

      expect(service.attachmentChanges().has('mtg-1')).toBe(false);
    });

    it('records nothing for an empty change', () => {
      service.recordAttachmentChanges('mtg-1', { added: [], deletedUids: [] });

      expect(service.attachmentChanges().has('mtg-1')).toBe(false);
    });

    // Each card keeps its own fetched list, so a read agreeing with the change must not drop it for the other cards.
    it('keeps a change after a read that already shows it', async () => {
      service.recordAttachmentChanges('mtg-1', { added: [attachment('a')], deletedUids: ['x'] });
      get.mockReturnValue(of([attachment('a')]));

      await firstValueFrom(service.getMeetingAttachments('mtg-1'));

      expect(
        service
          .attachmentChanges()
          .get('mtg-1')
          ?.added.map((a) => a.uid)
      ).toEqual(['a']);
    });
  });
});

// lfx-self-serve-ops#439: the BFF refuses a registrant batch longer than MEETING_REGISTRANT_BATCH_MAX
// (100) and runs each one's items at bounded concurrency, so the service splits saves into sequential
// requests of MEETING_REGISTRANT_CLIENT_CHUNK_SIZE (25) and merges the responses. Smaller chunks reduce
// serial upstream rounds and timeout risk; they do not enforce an ingress deadline.
describe('MeetingService registrant batch chunking', () => {
  let service: MeetingService;
  let post: ReturnType<typeof vi.fn>;
  let put: ReturnType<typeof vi.fn>;
  let del: ReturnType<typeof vi.fn>;

  /** A response that reports every item of the chunk as created, echoing its emails. */
  function allCreated(chunk: CreateMeetingRegistrantRequest[]): BatchRegistrantOperationResponse<MeetingRegistrant> {
    return {
      successes: chunk.map((item) => ({ email: item.email }) as MeetingRegistrant),
      failures: [],
      summary: { total: chunk.length, successful: chunk.length, failed: 0 },
    };
  }

  /** The 400 the BFF answers when every item of a chunk failed upstream — the per-item results ride in the body. */
  function allFailed(chunk: CreateMeetingRegistrantRequest[], message: string): HttpErrorResponse {
    const body: BatchRegistrantOperationResponse<MeetingRegistrant> = {
      successes: [],
      failures: chunk.map((input) => ({ input, error: { message } })),
      summary: { total: chunk.length, successful: 0, failed: chunk.length },
    };
    return new HttpErrorResponse({ status: 400, error: body });
  }

  function guests(count: number): CreateMeetingRegistrantRequest[] {
    return Array.from({ length: count }, (_, i) => ({ meeting_id: MEETING_UID, email: `guest-${i}@acme-motors.example` }) as CreateMeetingRegistrantRequest);
  }

  beforeEach(() => {
    post = vi.fn((_url: string, chunk: CreateMeetingRegistrantRequest[]) => of(allCreated(chunk)));
    put = vi.fn((_url: string, chunk: { uid: string }[]) =>
      of({
        successes: chunk.map((item) => ({ uid: item.uid }) as MeetingRegistrant),
        failures: [],
        summary: { total: chunk.length, successful: chunk.length, failed: 0 },
      })
    );
    del = vi.fn((_url: string, options: { body: string[] }) =>
      of({ successes: options.body, failures: [], summary: { total: options.body.length, successful: options.body.length, failed: 0 } })
    );
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: HttpClient, useValue: { post, put, delete: del } }] });
    service = TestBed.inject(MeetingService);
  });

  it('sends a batch of exactly the chunk size in a single request', async () => {
    const response = await firstValueFrom(service.addMeetingRegistrants(MEETING_UID, guests(25)));

    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0][1]).toHaveLength(25);
    expect(response.summary).toEqual({ total: 25, successful: 25, failed: 0 });
  });

  it('splits a larger batch into sequential requests and merges the responses', async () => {
    const response = await firstValueFrom(service.addMeetingRegistrants(MEETING_UID, guests(60)));

    expect(post).toHaveBeenCalledTimes(3);
    expect(post.mock.calls.map((call) => call[1].length)).toEqual([25, 25, 10]);
    expect(post.mock.calls[1][1][0].email).toBe('guest-25@acme-motors.example');
    expect(response.summary).toEqual({ total: 60, successful: 60, failed: 0 });
    expect(response.successes.map((item) => item.email)).toEqual(guests(60).map((item) => item.email));
  });

  it('waits for each chunk to finish before sending the next', () => {
    const firstChunk = new Subject<BatchRegistrantOperationResponse<MeetingRegistrant>>();
    post.mockImplementationOnce(() => firstChunk);

    service.addMeetingRegistrants(MEETING_UID, guests(30)).subscribe();

    expect(post).toHaveBeenCalledTimes(1);
    firstChunk.next(allCreated(guests(25)));
    firstChunk.complete();
    expect(post).toHaveBeenCalledTimes(2);
  });

  it('continues after an intermediate request errors and merges successes around the failed chunk', async () => {
    const registrants = guests(60);
    post.mockImplementationOnce((_url: string, chunk: CreateMeetingRegistrantRequest[]) => of(allCreated(chunk)));
    post.mockImplementationOnce(() => throwError(() => new Error('Service unavailable')));

    const response = await firstValueFrom(service.addMeetingRegistrants(MEETING_UID, registrants));

    expect(post).toHaveBeenCalledTimes(3);
    expect(post.mock.calls[2][1]).toEqual(registrants.slice(50));
    expect(response.summary).toEqual({ total: 60, successful: 35, failed: 25 });
    expect(response.successes.map((item) => item.email)).toEqual([...registrants.slice(0, 25), ...registrants.slice(50)].map((item) => item.email));
    expect(response.failures).toEqual(registrants.slice(25, 50).map((input) => ({ input, error: { message: 'Service unavailable' } })));
  });

  it('errors when the first request fails, as a single request would', async () => {
    const forbidden = new HttpErrorResponse({ status: 403, error: { message: 'Forbidden' } });
    post.mockImplementationOnce(() => throwError(() => forbidden));

    await expect(firstValueFrom(service.addMeetingRegistrants(MEETING_UID, guests(30)))).rejects.toBe(forbidden);
    expect(post).toHaveBeenCalledTimes(1);
  });

  // A single request carrying all of these would have attempted every item and answered 207, so an
  // all-failed first chunk must not stop the rest from being sent.
  it('merges an all-failed first chunk and still sends the remaining chunks', async () => {
    post.mockImplementationOnce((_url: string, chunk: CreateMeetingRegistrantRequest[]) => throwError(() => allFailed(chunk, 'Already registered')));

    const response = await firstValueFrom(service.addMeetingRegistrants(MEETING_UID, guests(30)));

    expect(post).toHaveBeenCalledTimes(2);
    expect(response.summary).toEqual({ total: 30, successful: 5, failed: 25 });
    expect(response.failures[0]).toEqual({ input: guests(30)[0], error: { message: 'Already registered' } });
  });

  it("keeps the BFF's per-item messages when a later chunk fails entirely", async () => {
    post.mockImplementationOnce((_url: string, chunk: CreateMeetingRegistrantRequest[]) => of(allCreated(chunk)));
    post.mockImplementationOnce((_url: string, chunk: CreateMeetingRegistrantRequest[]) => throwError(() => allFailed(chunk, 'Invalid email')));

    const response = await firstValueFrom(service.addMeetingRegistrants(MEETING_UID, guests(30)));

    expect(response.summary).toEqual({ total: 30, successful: 25, failed: 5 });
    expect(response.failures.map((failure) => failure.error.message)).toEqual(Array(5).fill('Invalid email'));
  });

  it('still errors on an all-failed batch that fits in one request', async () => {
    const error = allFailed(guests(3), 'Already registered');
    post.mockImplementationOnce(() => throwError(() => error));

    await expect(firstValueFrom(service.addMeetingRegistrants(MEETING_UID, guests(3)))).rejects.toBe(error);
  });

  it('chunks updates the same way', async () => {
    const updates = Array.from({ length: 30 }, (_, i) => ({ uid: `reg-${i}`, changes: { first_name: 'Alice' } as UpdateMeetingRegistrantRequest }));

    const response = await firstValueFrom(service.updateMeetingRegistrants(MEETING_UID, updates));

    expect(put).toHaveBeenCalledTimes(2);
    expect(put.mock.calls[0]).toEqual([`/api/meetings/${MEETING_UID}/registrants`, updates.slice(0, 25)]);
    expect(put.mock.calls[1]).toEqual([`/api/meetings/${MEETING_UID}/registrants`, updates.slice(25)]);
    expect(response.summary).toEqual({ total: 30, successful: 30, failed: 0 });
  });

  it("sends each delete chunk's uids in the request body", async () => {
    const uids = Array.from({ length: 30 }, (_, i) => `reg-${i}`);

    const response = await firstValueFrom(service.deleteMeetingRegistrants(MEETING_UID, uids));

    expect(del).toHaveBeenCalledTimes(2);
    expect(del.mock.calls[0]).toEqual([`/api/meetings/${MEETING_UID}/registrants`, { body: uids.slice(0, 25) }]);
    expect(del.mock.calls[1]).toEqual([`/api/meetings/${MEETING_UID}/registrants`, { body: uids.slice(25) }]);
    expect(response.summary).toEqual({ total: 30, successful: 30, failed: 0 });
  });
});

// #501: a meeting just created by this user can 403/404 for a few seconds while the ITX index /
// FGA organizer tuple it reads from catches up with the write. getMeetingDetail is the one place
// both the writerGuard's `meetings` probe and this edit-page load go through, so retrying there
// (via retryPropagationLag, unit-tested on its own in http-error.utils.spec.ts) fixes the race for
// both callers at once. These tests pin the end-to-end wiring: the retry only applies to an id this
// client just created (via createMeeting), the cache, and that a terminal failure logs exactly once
// (not once per attempt). A plain read of an id nobody just created still fails on the first 403/404
// — see 'does not retry a 403 for a meeting id nobody just created'.
/** What `http.get(..., { observe: 'response' })` emits for the meeting detail fetch, with the ETag header when given. */
const detailResponse = <T>(body: T, etag?: string): HttpResponse<T> =>
  new HttpResponse({ body, headers: new HttpHeaders(etag === undefined ? {} : { ETag: etag }) });

describe('MeetingService.getMeetingDetail propagation-lag retry (#501)', () => {
  let get: ReturnType<typeof vi.fn>;
  let post: ReturnType<typeof vi.fn>;
  let service: MeetingService;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.resetTestingModule();
    get = vi.fn();
    post = vi.fn();
    TestBed.configureTestingModule({ providers: [{ provide: HttpClient, useValue: { get, post } }] });
    service = TestBed.inject(MeetingService);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  // `getMeetingDetail` calls `this.http.get(...)` once and pipes `retryPropagationLag()` directly
  // onto that Observable, so a retry resubscribes to the SAME Observable instance rather than
  // re-invoking `get()` — exactly how a real HttpClient Observable behaves (cold: each subscribe
  // re-fires the request). These mocks track subscriptions, not calls to `get`.
  function flakyGet(status: number, failuresBeforeSuccess: number, value: unknown) {
    let attempts = 0;
    return new Observable((subscriber) => {
      attempts += 1;
      if (attempts <= failuresBeforeSuccess) {
        subscriber.error(new HttpErrorResponse({ status }));
        return;
      }
      subscriber.next(detailResponse(value));
      subscriber.complete();
    });
  }

  function countingErrorGet(status: number, onSubscribe: () => void) {
    return new Observable((subscriber) => {
      onSubscribe();
      subscriber.error(new HttpErrorResponse({ status }));
    });
  }

  /** Puts `id` in the service's recently-created window, the way a real create-then-edit navigation does. */
  async function createMeeting(id: string): Promise<void> {
    post.mockReturnValueOnce(of({ id, project_uid: 'project-1' }));
    await firstValueFrom(service.createMeeting({ project_uid: 'project-1' } as never));
  }

  it('retries a 403 that resolves before the schedule is exhausted, never surfacing the error', async () => {
    await createMeeting(MEETING_UID);
    const meeting = { id: MEETING_UID, project_uid: 'project-1' };
    get.mockReturnValue(flakyGet(403, 1, meeting));

    const result = firstValueFrom(service.getMeetingDetail(MEETING_UID));
    await vi.advanceTimersByTimeAsync(1000);
    await expect(result).resolves.toEqual(meeting);
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('logs once (not once per attempt) and evicts the cache on a terminal 404', async () => {
    await createMeeting(MEETING_UID);
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let attempts = 0;
    get.mockReturnValue(countingErrorGet(404, () => (attempts += 1)));

    // `.rejects` attaches its handler synchronously, before the timers below resolve the
    // rejection — asserting on a separately-awaited promise would otherwise let the rejection
    // go briefly unhandled and fail the run.
    const assertion = expect(firstValueFrom(service.getMeetingDetail(MEETING_UID))).rejects.toBeInstanceOf(HttpErrorResponse);
    await vi.advanceTimersByTimeAsync(1000 + 2000);
    await assertion;

    // 1 initial attempt + 2 retries (PROPAGATION_LAG_RETRY_DELAYS_MS has 2 entries) = 3 subscriptions
    // to the same source Observable, but only the single terminal failure reaches the logging catchError.
    expect(attempts).toBe(3);
    expect(consoleError).toHaveBeenCalledTimes(1);

    // The cache was evicted on the terminal failure, so a later call issues a fresh request
    // rather than replaying the same rejected observable.
    get.mockReturnValue(of(detailResponse({ id: MEETING_UID, project_uid: 'project-1' })));
    await expect(firstValueFrom(service.getMeetingDetail(MEETING_UID))).resolves.toEqual({ id: MEETING_UID, project_uid: 'project-1' });

    consoleError.mockRestore();
  });

  it('does not retry a 403 for a meeting id nobody just created', async () => {
    let attempts = 0;
    get.mockReturnValue(countingErrorGet(403, () => (attempts += 1)));

    await expect(firstValueFrom(service.getMeetingDetail(MEETING_UID))).rejects.toBeInstanceOf(HttpErrorResponse);

    // No retry schedule applied: a single subscription, failing immediately — a genuine denial
    // (or a stale/unrelated id) must not pay the propagation-lag retry delay.
    expect(attempts).toBe(1);
  });
});

describe('MeetingService project-lens meeting fetchers (#4964)', () => {
  let service: MeetingService;
  let get: ReturnType<typeof vi.fn>;
  let put: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    get = vi.fn();
    put = vi.fn();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: HttpClient, useValue: { get, put } }] });
    service = TestBed.inject(MeetingService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('getUpcomingMeetingsByProject emits the page data scoped by project tag', async () => {
    get.mockReturnValue(of({ data: [{ id: 'm-1' }], page_token: undefined }));

    await expect(firstValueFrom(service.getUpcomingMeetingsByProject('project-1'))).resolves.toEqual([{ id: 'm-1' }]);
    expect(get.mock.calls[0][0]).toBe('/api/meetings');
    expect(get.mock.calls[0][1].params.get('tags')).toBe('project_uid:project-1');
  });

  it('getPastMeetingsByProject emits the page data scoped by project tag and sorted by name', async () => {
    get.mockReturnValue(of({ data: [{ id: 'pm-1' }], page_token: undefined }));

    await expect(firstValueFrom(service.getPastMeetingsByProject('project-1'))).resolves.toEqual([{ id: 'pm-1' }]);
    expect(get.mock.calls[0][0]).toBe('/api/past-meetings');
    expect(get.mock.calls[0][1].params.get('tags')).toBe('project_uid:project-1');
    expect(get.mock.calls[0][1].params.get('sort')).toBe('name_desc');
  });

  it.each([
    [
      'getPastMeetingsByProject',
      () => service.getPastMeetingsByProject('project-1'),
      () => service.getPastMeetingsByProject('project-1', { includeArtifacts: true }),
    ],
    [
      'getPastMeetingsByCommittee',
      () => service.getPastMeetingsByCommittee('c-1'),
      () => service.getPastMeetingsByCommittee('c-1', undefined, { includeArtifacts: true }),
    ],
  ])('%s asks for artifacts only when told to', async (_name, plain, withArtifacts) => {
    get.mockReturnValue(of({ data: [] }));

    await firstValueFrom(plain());
    expect(get.mock.calls[0][1].params.has('include')).toBe(false);
    await firstValueFrom(withArtifacts());
    expect(get.mock.calls[1][1].params.get('include')).toBe('artifacts');
  });

  it.each([
    ['getUpcomingMeetingsByProject', '/api/meetings', 'Failed to load project meetings:'],
    ['getPastMeetingsByProject', '/api/past-meetings', 'Failed to load past project meetings:'],
  ] as const)('%s logs and propagates an HTTP failure instead of emitting an empty list', async (method, url, message) => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const failure = new HttpErrorResponse({ status: 502, url });
    get.mockReturnValue(throwError(() => failure));

    await expect(firstValueFrom(service[method]('project-1'))).rejects.toBe(failure);
    expect(errorLog).toHaveBeenCalledExactlyOnceWith(message, failure);
  });

  describe('roll-up (GH-5566)', () => {
    const params = (): HttpParams => get.mock.calls[0][1].params;

    it('sends the roll-up root and only the filters that are set', async () => {
      get.mockReturnValue(of({ data: [], page_token: undefined }));

      await firstValueFrom(
        service.getMeetingsByProjectPaginated('root', undefined, undefined, undefined, undefined, {
          includeSubProjects: true,
          projectUids: ['a', 'b'],
          committeeUid: 'c',
          groupType: 'Board',
          pageSize: 1000,
        })
      );

      expect(params().get('root_project_uid')).toBe('root');
      expect(params().get('project_uids')).toBe('a,b');
      expect(params().get('committee_uid')).toBe('c');
      expect(params().get('group_type')).toBe('Board');
      expect(params().get('page_size')).toBe('1000');
      expect(params().has('tags')).toBe(false);
    });

    it('omits unset filters and keeps a single project scoped by tag without the roll-up', async () => {
      get.mockReturnValue(of({ count: 0 }));

      await firstValueFrom(service.getPastMeetingsCountByProject('root', { includeSubProjects: true }));
      await firstValueFrom(service.getPastMeetingsCountByProject('project-1', { projectUids: ['ignored'] }));

      const [rollup, single] = get.mock.calls.map((call) => call[1].params as HttpParams);
      expect(rollup.keys()).toEqual(['root_project_uid']);
      expect(single.keys()).toEqual(['tags']);
      expect(single.get('tags')).toBe('project_uid:project-1');
    });

    it('sends the root as the only project for the default root-only view', async () => {
      get.mockReturnValue(of({ data: [], page_token: undefined }));

      await firstValueFrom(
        service.getMeetingsByProjectPaginated('root', undefined, undefined, undefined, undefined, { includeSubProjects: true, rootOnly: true })
      );

      expect(params().get('project_uids')).toBe('root');
    });

    it('sends orderBy as sort, not order — the only sort param query-service reads', async () => {
      get.mockReturnValue(of({ data: [], page_token: undefined }));

      await firstValueFrom(service.getMeetingsByProjectPaginated('root', 'name_asc'));

      expect(params().get('sort')).toBe('name_asc');
      expect(params().has('order')).toBe(false);
    });

    it('reads the saved project selection for a root, and treats a failed read as nothing saved', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      get.mockReturnValueOnce(of({ project_uids: ['a'] }));
      get.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 503 })));

      await expect(firstValueFrom(service.getRollupProjectsPreference('root'))).resolves.toEqual(['a']);
      await expect(firstValueFrom(service.getRollupProjectsPreference('root'))).resolves.toBeNull();
      expect(get.mock.calls[0][0]).toBe('/api/meetings/rollup-projects');
      expect(params().get('root_project_uid')).toBe('root');
    });

    it('saves the project selection for a root, and reports a failed save without throwing', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      put.mockReturnValueOnce(of({ project_uids: [] }));
      put.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 503 })));

      await expect(firstValueFrom(service.saveRollupProjectsPreference('root', []))).resolves.toBe(true);
      await expect(firstValueFrom(service.saveRollupProjectsPreference('root', ['a']))).resolves.toBe(false);
      expect(put).toHaveBeenNthCalledWith(1, '/api/meetings/rollup-projects', { root_project_uid: 'root', project_uids: [] });
    });

    it('fetches the filter options for a root, and offers none when that fails', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      get.mockReturnValueOnce(of({ projects: [{ uid: 'p', name: 'P', slug: 'p' }], groups: [], complete: true }));
      get.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500 })));

      await expect(firstValueFrom(service.getRollupFilterOptions('root'))).resolves.toEqual({
        projects: [{ uid: 'p', name: 'P', slug: 'p' }],
        groups: [],
        complete: true,
      });
      await expect(firstValueFrom(service.getRollupFilterOptions('root'))).resolves.toEqual({ projects: [], groups: [], complete: false });
      expect(get.mock.calls[0][0]).toBe('/api/meetings/rollup-filters');
      expect(params().get('root_project_uid')).toBe('root');
    });
  });
});

describe('MeetingService project meetings home fetchers', () => {
  let service: MeetingService;
  let get: ReturnType<typeof vi.fn>;
  const params = (call = 0): HttpParams => get.mock.calls[call][1].params;

  beforeEach(() => {
    get = vi.fn();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: HttpClient, useValue: { get } }] });
    service = TestBed.inject(MeetingService);
  });

  it('reads every upcoming page at the max page size with the home fields', async () => {
    get.mockReturnValueOnce(of({ data: [{ id: 'm-1' }], page_token: 'next' })).mockReturnValueOnce(of({ data: [{ id: 'm-2' }], page_token: undefined }));

    await expect(firstValueFrom(service.getProjectMeetingsForHome('project-1'))).resolves.toEqual([{ id: 'm-1' }, { id: 'm-2' }]);
    expect(get.mock.calls[0][0]).toBe('/api/meetings');
    expect(params().get('tags')).toBe('project_uid:project-1');
    expect(params().get('page_size')).toBe('1000');
    expect(params().get('include')).toBe('viewer_rsvp');
    expect(params(1).get('page_token')).toBe('next');
  });

  it('reads organizer counts for the listed meetings in one request', async () => {
    const data = { 'm-1': { occurrences: {} } };
    get.mockReturnValueOnce(of({ data }));

    await expect(firstValueFrom(service.getMeetingRsvpSummaries(['m-1', 'm-2']))).resolves.toBe(data);
    expect(get.mock.calls[0][0]).toBe('/api/meetings/rsvp-summaries');
    expect(params().get('meeting_ids')).toBe('m-1,m-2');
  });

  it('propagates a failed upcoming page so the page can show its error', async () => {
    const failure = new HttpErrorResponse({ status: 502 });
    get.mockReturnValue(throwError(() => failure));

    await expect(firstValueFrom(service.getProjectMeetingsForHome('project-1'))).rejects.toBe(failure);
  });

  it('reads one past page with search, cursor and home fields, keyed by occurrence and without unkeyed rows', async () => {
    get.mockReturnValue(
      of({
        data: [
          { id: 'past-uid-1', meeting_and_occurrence_id: 'm-1:1' },
          { id: 'past-uid-2', meeting_and_occurrence_id: undefined },
        ],
        page_token: 'next',
      })
    );

    await expect(firstValueFrom(service.getProjectPastMeetingsForHome('project-1', 'weekly', 'cursor'))).resolves.toEqual({
      meetings: [{ id: 'm-1:1', meeting_and_occurrence_id: 'm-1:1' }],
      pageToken: 'next',
    });
    expect(get.mock.calls[0][0]).toBe('/api/past-meetings');
    expect(params().get('sort')).toBe('name_desc');
    expect(params().get('include')).toBe('artifacts,attendance');
    expect(params().get('include_viewer_attendance')).toBe('true');
    expect(params().get('name')).toBe('weekly');
    expect(params().get('page_token')).toBe('cursor');
    expect(params().get('page_size')).toBe('50');
  });

  it('leaves out search and cursor when there are none', async () => {
    get.mockReturnValue(of({ data: [], page_token: undefined }));

    await firstValueFrom(service.getProjectPastMeetingsForHome('project-1', ''));

    expect(params().has('name')).toBe(false);
    expect(params().has('page_token')).toBe(false);
    expect(params().has('filters')).toBe(false);
  });

  it('sends the roll-up filters and query-service filters it is given', async () => {
    get.mockReturnValue(of({ data: [], page_token: undefined }));

    await firstValueFrom(
      service.getProjectPastMeetingsForHome(
        'project-1',
        '',
        undefined,
        undefined,
        { includeSubProjects: true, projectUids: ['project-2'], committeeUid: 'c-1', groupType: 'Working Group' },
        ['meeting_type:Board']
      )
    );

    expect(params().get('root_project_uid')).toBe('project-1');
    expect(params().get('project_uids')).toBe('project-2');
    expect(params().get('committee_uid')).toBe('c-1');
    expect(params().get('group_type')).toBe('Working Group');
    expect(params().getAll('filters')).toEqual(['meeting_type:Board']);
  });
});

/**
 * Covers LFXV2-3393's follow-up review finding: updateMeeting/updateOccurrence only evicted the
 * meeting detail cache on a successful write, so a rejected save (a 409, or anything else) left the
 * pre-write payload cached for the rest of its short TTL. The composer's conflict banner reopens
 * through this same cache right after that kind of failure (reloadAfterConflict -> initialize ->
 * getMeeting -> getMeetingDetail), so without evicting on error too, Reload served the organizer
 * their own stale draft back instead of fetching the version that actually won.
 */
describe('MeetingService cache eviction on a failed write', () => {
  let get: ReturnType<typeof vi.fn>;
  let put: ReturnType<typeof vi.fn>;
  let service: MeetingService;

  beforeEach(() => {
    TestBed.resetTestingModule();
    get = vi.fn();
    put = vi.fn();
    TestBed.configureTestingModule({ providers: [{ provide: HttpClient, useValue: { get, put } }] });
    service = TestBed.inject(MeetingService);
  });

  it('evicts the cache when updateMeeting is rejected, not just when it succeeds', async () => {
    const stale = { id: MEETING_UID, title: 'Stale' } as Meeting;
    const fresh = { id: MEETING_UID, title: 'Fresh' } as Meeting;
    get.mockReturnValueOnce(of(detailResponse(stale))).mockReturnValueOnce(of(detailResponse(fresh)));
    put.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409 })));
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await firstValueFrom(service.getMeetingDetail(MEETING_UID)); // populates the cache with `stale`

    await expect(firstValueFrom(service.updateMeeting(MEETING_UID, {} as UpdateMeetingRequest))).rejects.toBeInstanceOf(HttpErrorResponse);

    // Without the fix this resolves to the cached `stale` observable instead of fetching again.
    await expect(firstValueFrom(service.getMeetingDetail(MEETING_UID))).resolves.toEqual(fresh);
    expect(get).toHaveBeenCalledTimes(2);
    consoleError.mockRestore();
  });

  it('evicts the cache when updateOccurrence is rejected', async () => {
    const stale = { id: MEETING_UID, title: 'Stale' } as Meeting;
    const fresh = { id: MEETING_UID, title: 'Fresh' } as Meeting;
    get.mockReturnValueOnce(of(detailResponse(stale))).mockReturnValueOnce(of(detailResponse(fresh)));
    put.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409 })));

    await firstValueFrom(service.getMeetingDetail(MEETING_UID));

    await expect(firstValueFrom(service.updateOccurrence(MEETING_UID, 'occ-1', {} as UpdateMeetingOccurrenceRequest))).rejects.toBeInstanceOf(
      HttpErrorResponse
    );

    await expect(firstValueFrom(service.getMeetingDetail(MEETING_UID))).resolves.toEqual(fresh);
    expect(get).toHaveBeenCalledTimes(2);
  });
});

/**
 * The meeting's ETag is its revision. It is kept from the detail fetch and sent as `If-Match` on the
 * meeting and occurrence PUTs, so a save made after someone else saved is refused. The PUT answers with
 * no new ETag, so it is dropped on every write attempt and the next edit reads the meeting again.
 */
describe('MeetingService sends the meeting ETag as If-Match', () => {
  let get: ReturnType<typeof vi.fn>;
  let put: ReturnType<typeof vi.fn>;
  let service: MeetingService;

  const sentIfMatch = (call: number): string | null | undefined => (put.mock.calls[call][2] as { headers?: HttpHeaders } | undefined)?.headers?.get('If-Match');

  beforeEach(() => {
    TestBed.resetTestingModule();
    get = vi.fn();
    put = vi.fn().mockReturnValue(of(undefined));
    TestBed.configureTestingModule({ providers: [{ provide: HttpClient, useValue: { get, put } }] });
    service = TestBed.inject(MeetingService);
  });

  it('sends the ETag of the detail fetch on a meeting update', async () => {
    get.mockReturnValue(of(detailResponse({ id: MEETING_UID }, '3')));

    await firstValueFrom(service.getMeetingDetail(MEETING_UID));
    await firstValueFrom(service.updateMeeting(MEETING_UID, {} as UpdateMeetingRequest));

    expect(sentIfMatch(0)).toBe('3');
  });

  it('keeps an ETag of 0, because 0 is a real revision', async () => {
    get.mockReturnValue(of(detailResponse({ id: MEETING_UID }, '0')));

    await firstValueFrom(service.getMeetingDetail(MEETING_UID));
    await firstValueFrom(service.updateMeeting(MEETING_UID, {} as UpdateMeetingRequest));

    expect(sentIfMatch(0)).toBe('0');
  });

  it("guards an occurrence edit with the meeting's ETag", async () => {
    get.mockReturnValue(of(detailResponse({ id: MEETING_UID }, '8')));

    await firstValueFrom(service.getMeetingDetail(MEETING_UID));
    await firstValueFrom(service.updateOccurrence(MEETING_UID, 'occ-1', { start_time: '2030-01-08T15:00:00.000Z', duration: 30 }));

    expect(sentIfMatch(0)).toBe('8');
  });

  it('sends no If-Match when the fetch carried no ETag, which is how a write stays unconditional before upstream sends one', async () => {
    get.mockReturnValue(of(detailResponse({ id: MEETING_UID })));

    await firstValueFrom(service.getMeetingDetail(MEETING_UID));
    await firstValueFrom(service.updateMeeting(MEETING_UID, {} as UpdateMeetingRequest));

    expect(sentIfMatch(0)).toBeUndefined();
  });

  it('drops the ETag after a write, so a second write has to read the meeting again', async () => {
    get.mockReturnValue(of(detailResponse({ id: MEETING_UID }, '3')));

    await firstValueFrom(service.getMeetingDetail(MEETING_UID));
    await firstValueFrom(service.updateMeeting(MEETING_UID, {} as UpdateMeetingRequest));
    await firstValueFrom(service.updateMeeting(MEETING_UID, {} as UpdateMeetingRequest));

    expect(sentIfMatch(0)).toBe('3');
    expect(sentIfMatch(1)).toBeUndefined();
  });

  it('keeps the ETag when the write is refused as stale, so a retry of the stale draft is refused again', async () => {
    get.mockReturnValue(of(detailResponse({ id: MEETING_UID }, '3')));
    put.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 412 })));
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await firstValueFrom(service.getMeetingDetail(MEETING_UID));
    await expect(firstValueFrom(service.updateMeeting(MEETING_UID, {} as UpdateMeetingRequest))).rejects.toBeInstanceOf(HttpErrorResponse);
    await firstValueFrom(service.updateMeeting(MEETING_UID, {} as UpdateMeetingRequest));

    expect(sentIfMatch(0)).toBe('3');
    expect(sentIfMatch(1)).toBe('3');
    consoleError.mockRestore();
  });

  describe('meeting attachment', () => {
    it('reads the attachment with its ETag when an edit starts, and null when the server sent none or a weak one', async () => {
      get
        .mockReturnValueOnce(of(detailResponse({ uid: 'att-1' }, '4')))
        .mockReturnValueOnce(of(detailResponse({})))
        .mockReturnValueOnce(of(detailResponse({}, 'W/"abc"')));

      await expect(firstValueFrom(service.getMeetingAttachmentForEdit('m-1', 'att-1'))).resolves.toEqual({ attachment: { uid: 'att-1' }, etag: '4' });
      await expect(firstValueFrom(service.getMeetingAttachmentForEdit('m-1', 'att-1'))).resolves.toMatchObject({ etag: null });
      await expect(firstValueFrom(service.getMeetingAttachmentForEdit('m-1', 'att-1'))).resolves.toMatchObject({ etag: null });
      expect(get.mock.calls[0][0]).toBe('/api/meetings/m-1/attachments/att-1');
    });

    it('sends the ETag it was given as If-Match, and none when it has none', async () => {
      await firstValueFrom(service.updateMeetingAttachment('m-1', 'att-1', { occurrence_id: 'occ-1' } as never, '0'));
      await firstValueFrom(service.updateMeetingAttachment('m-1', 'att-1', { occurrence_id: 'occ-1' } as never, null));
      await firstValueFrom(service.updateMeetingAttachment('m-1', 'att-1', { occurrence_id: 'occ-1' } as never));

      expect(sentIfMatch(0)).toBe('0');
      expect(sentIfMatch(1)).toBeUndefined();
      expect(sentIfMatch(2)).toBeUndefined();
    });
  });

  describe('past meeting summary', () => {
    it('reads the summary with its ETag when an edit starts, and null when the server sent none or a weak one', async () => {
      get
        .mockReturnValueOnce(of(detailResponse({ uid: 'sum-1' }, '6')))
        .mockReturnValueOnce(of(detailResponse({})))
        .mockReturnValueOnce(of(detailResponse({}, 'W/"abc"')));

      await expect(firstValueFrom(service.getPastMeetingSummaryForEdit('pm-1', 'sum-1'))).resolves.toEqual({ summary: { uid: 'sum-1' }, etag: '6' });
      await expect(firstValueFrom(service.getPastMeetingSummaryForEdit('pm-1', 'sum-1'))).resolves.toMatchObject({ etag: null });
      await expect(firstValueFrom(service.getPastMeetingSummaryForEdit('pm-1', 'sum-1'))).resolves.toMatchObject({ etag: null });
      expect(get.mock.calls[0][0]).toBe('/api/past-meetings/pm-1/summary/sum-1');
    });

    it('sends the ETag it was given as If-Match, and none when it has none', async () => {
      await firstValueFrom(service.updatePastMeetingSummary('pm-1', 'sum-1', { edited_content: 'x' }, '0'));
      await firstValueFrom(service.updatePastMeetingSummary('pm-1', 'sum-1', { edited_content: 'x' }, null));

      expect(sentIfMatch(0)).toBe('0');
      expect(sentIfMatch(1)).toBeUndefined();
    });
  });
});

describe('MeetingService.downloadPastMeetingExport', () => {
  let service: MeetingService;
  let get: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    get = vi.fn();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: HttpClient, useValue: { get } }] });
    service = TestBed.inject(MeetingService);
  });

  afterEach(() => vi.restoreAllMocks());

  it('requests the blob with the meta line and returns the server file name', async () => {
    const blob = new Blob(['%PDF']);
    const headers = new HttpHeaders({ 'Content-Disposition': `attachment; filename="2026-09-25_sync_summary.pdf"` });
    get.mockReturnValue(of({ body: blob, headers }));

    const file = await firstValueFrom(service.downloadPastMeetingExport('m-1', 'summary', 'pdf', 'Sep 25 · TSC'));

    const [url, options] = get.mock.calls[0];
    expect(url).toBe('/api/past-meetings/m-1/summary/export/pdf');
    expect(options).toMatchObject({ responseType: 'blob', observe: 'response' });
    expect((options.params as HttpParams).get('meta')).toBe('Sep 25 · TSC');
    expect(file).toEqual({ blob, fileName: '2026-09-25_sync_summary.pdf' });
  });

  it('falls back to the kind and format when the header has no file name', async () => {
    get.mockReturnValue(of({ body: new Blob(), headers: new HttpHeaders() }));

    const file = await firstValueFrom(service.downloadPastMeetingExport('m-1', 'transcript', 'docx', ''));

    expect(file.fileName).toBe('transcript.docx');
  });

  it('errors when the response has no body', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    get.mockReturnValue(of({ body: null, headers: new HttpHeaders() }));

    await expect(firstValueFrom(service.downloadPastMeetingExport('m-1', 'summary', 'pdf', ''))).rejects.toThrow('Empty summary export');
  });

  it('logs a failed download and passes the error on', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const failure = new Error('synthetic 404');
    get.mockReturnValue(throwError(() => failure));

    await expect(firstValueFrom(service.downloadPastMeetingExport('m-1', 'transcript', 'pdf', ''))).rejects.toBe(failure);
    expect(consoleError).toHaveBeenCalledWith('Failed to export past meeting transcript:', failure);
  });
});

describe('MeetingService restored recording link', () => {
  const tombstone = { deleted_at: '2026-12-07T12:00:00Z', sessions: [] };
  const live = { sessions: [{ total_size: 1, share_url: 'https://zoom.example/rec' }] };
  let service: MeetingService;
  let get: ReturnType<typeof vi.fn>;
  let requests: number;

  beforeEach(() => {
    vi.useFakeTimers();
    requests = 0;
    get = vi.fn();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: HttpClient, useValue: { get, post: vi.fn(() => of(undefined)) } }] });
    service = TestBed.inject(MeetingService);
  });

  afterEach(() => vi.useRealTimers());

  it('asks again until the search index returns the link of a recording restored this session', async () => {
    const answers = [tombstone, tombstone, live];
    // Like HttpClient, each subscription is its own request.
    get.mockImplementation(() =>
      defer(() => {
        requests++;
        return of(answers.shift() ?? live);
      })
    );
    service.restorePastMeetingRecording('pm-1').subscribe();

    const result = firstValueFrom(service.getPastMeetingRecording('pm-1', { waitForRestoredLink: true }));
    await vi.advanceTimersByTimeAsync(20_000);

    expect(await result).toEqual(live);
    expect(requests).toBe(3);
  });

  it('reports a restored recording as pending until its link is back', async () => {
    const answers = [tombstone, live];
    get.mockImplementation(() => defer(() => of(answers.shift() ?? live)));
    expect(service.isRestoredRecordingLinkPending('pm-1')).toBe(false);

    service.restorePastMeetingRecording('pm-1').subscribe();
    expect(service.isRestoredRecordingLinkPending('pm-1')).toBe(true);

    const result = firstValueFrom(service.getPastMeetingRecording('pm-1', { waitForRestoredLink: true }));
    await vi.advanceTimersByTimeAsync(20_000);
    await result;

    expect(service.isRestoredRecordingLinkPending('pm-1')).toBe(false);
  });

  it('gives the last answer instead of an error when the index never catches up', async () => {
    get.mockImplementation(() =>
      defer(() => {
        requests++;
        return of(tombstone);
      })
    );
    service.restorePastMeetingRecording('pm-1').subscribe();

    const result = firstValueFrom(service.getPastMeetingRecording('pm-1', { waitForRestoredLink: true }));
    await vi.advanceTimersByTimeAsync(120_000);

    expect(await result).toEqual(tombstone);
    expect(requests).toBe(7);
    // The retries gave up, but the link is still missing, so a page opened now keeps explaining the wait.
    expect(service.isRestoredRecordingLinkPending('pm-1')).toBe(true);
  });

  it('passes a real failure on at once, without asking again', async () => {
    const failure = new HttpErrorResponse({ status: 403 });
    get.mockImplementation(() =>
      defer(() => {
        requests++;
        return throwError(() => failure);
      })
    );
    service.restorePastMeetingRecording('pm-1').subscribe();

    const result = firstValueFrom(service.getPastMeetingRecording('pm-1', { waitForRestoredLink: true })).catch((error) => error);
    await vi.advanceTimersByTimeAsync(120_000);

    expect(await result).toBe(failure);
    expect(requests).toBe(1);
  });

  it('does not hold up a caller that does not ask to wait', async () => {
    get.mockReturnValue(of(tombstone));
    service.restorePastMeetingRecording('pm-1').subscribe();

    expect(await firstValueFrom(service.getPastMeetingRecording('pm-1'))).toEqual(tombstone);
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('stops waiting for a link once the recording is deleted again', async () => {
    const del = vi.fn(() => of(undefined));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: HttpClient, useValue: { get, post: vi.fn(() => of(undefined)), delete: del } }] });
    service = TestBed.inject(MeetingService);
    get.mockReturnValue(of(tombstone));
    service.restorePastMeetingRecording('pm-1').subscribe();
    service.deletePastMeetingRecording('pm-1').subscribe();

    expect(await firstValueFrom(service.getPastMeetingRecording('pm-1', { waitForRestoredLink: true }))).toEqual(tombstone);
    expect(get).toHaveBeenCalledTimes(1);
    expect(service.isRestoredRecordingLinkPending('pm-1')).toBe(false);
  });

  it('fetches once, as before, for a recording that was not restored', async () => {
    get.mockReturnValue(of(tombstone));

    expect(await firstValueFrom(service.getPastMeetingRecording('pm-2'))).toEqual(tombstone);
    expect(get).toHaveBeenCalledTimes(1);
  });
});

describe('MeetingService past meeting transcript changes', () => {
  it('records a successful delete and restore for every surface to read', async () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: HttpClient, useValue: { delete: () => of(null), post: () => of(null) } }] });
    const service = TestBed.inject(MeetingService);
    const state = TestBed.inject(PastMeetingTranscriptStateService);

    await firstValueFrom(service.deletePastMeetingTranscript('synthetic-past'));
    expect(state.changeOf('synthetic-past')).toBe('deleted');

    await firstValueFrom(service.restorePastMeetingTranscript('synthetic-past'));
    expect(state.changeOf('synthetic-past')).toBe('restored');
  });
});
