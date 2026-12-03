// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it, vi } from 'vitest';

vi.mock('./logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), error: vi.fn(), warning: vi.fn(), debug: vi.fn(), info: vi.fn() },
}));
vi.mock('@lfx-one/shared/constants', async () => vi.importActual('../../../../../packages/shared/src/constants/event-registration.constants'));

vi.mock('./cvent.service', () => ({ CventService: class {} }));
vi.mock('./registration-setup.service', () => ({
  RegistrationSetupService: class {},
  pickFee: (items: { productId: string; active: boolean; isDefault: boolean }[], id: string) =>
    items.find((fee) => fee.productId === id && fee.active && fee.isDefault) ?? null,
}));

import { Request } from 'express';

import { buildReferenceId, EventRegistrationError, EventRegistrationService, validateAnswers } from './event-registration.service';

const req = {} as Request;
const who = { email: 'person+test@example.com', firstName: 'Pat', lastName: 'Doe' };
const Q_REQUIRED = '11111111-aaaa-4aaa-8aaa-111111111111';
const Q_CHOICE = '22222222-bbbb-4bbb-8bbb-222222222222';

const ticket = {
  registrationTypeId: 't1',
  registrationTypeCode: 'Attendee',
  registrationTypeName: 'Attendee',
  pathId: 'p1',
  admissionItemId: 'a1',
  admissionItemName: 'Event Registration',
  price: 0,
  currency: 'USD',
  isFree: true,
};
const questions = [
  { id: Q_REQUIRED, code: null, text: 'Why?', type: 'Text', choices: [], key: null, required: true, reuse: 'event-only', profileField: null, sensitive: false },
  {
    id: Q_CHOICE,
    code: null,
    text: 'Size?',
    type: 'Choice',
    choices: [{ id: 'c1', text: 'M' }],
    key: null,
    required: false,
    reuse: 'never',
    profileField: null,
    sensitive: false,
  },
] as never;
const setupReady = (overrides: Record<string, unknown> = {}) => ({
  status: 'ready',
  setup: { eventSlug: 'test-one-page-form-2027', cventEventId: 'e1', event: { name: 'Test' }, tickets: [ticket], questions, ...overrides },
});
const fee = (amount: number) => ({ status: 'ok', data: [{ id: 'f1', name: 'fee', amount, currency: 'USD', productId: 'a1', active: true, isDefault: true }] });

function build(opts: { setup?: unknown; fees?: unknown; existing?: unknown; created?: unknown; attendee?: unknown } = {}) {
  const cvent = {
    getFeeItems: vi.fn().mockResolvedValue(opts.fees ?? fee(0)),
    findOrCreateContact: vi.fn().mockResolvedValue({ status: 'ok', data: 'contact-1' }),
    findAttendeeForEmail: vi.fn().mockResolvedValue(opts.existing ?? { status: 'ok', data: null }),
    createAttendee: vi.fn().mockResolvedValue(opts.created ?? { status: 'ok', data: 'att-1' }),
    getAttendee: vi
      .fn()
      .mockResolvedValue(
        opts.attendee ?? { status: 'ok', data: { id: 'att-1', confirmationNumber: 'CONF1', contactId: 'contact-1', referenceId: null, status: 'Accepted' } }
      ),
  };
  const setup = { getSetup: vi.fn().mockResolvedValue(opts.setup ?? setupReady()) };
  const service = new EventRegistrationService({ cvent: cvent as never, setup: setup as never, sleep: async () => undefined });
  return { service, cvent };
}
const answers = [{ questionId: Q_REQUIRED, text: 'because' }];

describe('EventRegistrationService.register', () => {
  it('registers a $0 Attendee and returns the confirmation number', async () => {
    const { service, cvent } = build();
    await expect(service.register(req, 'test-one-page-form-2027', who, { answers, tracking: { utm_source: 'x' } })).resolves.toEqual({
      confirmationNumber: 'CONF1',
      attendeeId: 'att-1',
    });
    expect(cvent.getFeeItems).toHaveBeenCalledWith(req, 'e1', { refresh: true });
    expect(cvent.createAttendee.mock.calls[0][1]).toMatchObject({ referenceId: 'utm_source=x', contactId: 'contact-1', eventId: 'e1' });
  });

  it('refuses and never creates when the re-read fee is not $0', async () => {
    const { service, cvent } = build({ fees: fee(100) });
    await expect(service.register(req, 'test-one-page-form-2027', who, { answers })).rejects.toMatchObject({ statusCode: 409, code: 'FEE_NOT_FREE' });
    expect(cvent.createAttendee).not.toHaveBeenCalled();
    expect(cvent.findOrCreateContact).not.toHaveBeenCalled();
  });

  it('refuses a ticket that was not free at setup time', async () => {
    const { service, cvent } = build({ setup: setupReady({ tickets: [{ ...ticket, price: 100, isFree: false }] }) });
    await expect(service.register(req, 'test-one-page-form-2027', who, { answers })).rejects.toMatchObject({ code: 'FEE_NOT_FREE' });
    expect(cvent.createAttendee).not.toHaveBeenCalled();
  });

  it('is 404 and writes nothing when the event is not native', async () => {
    const { service, cvent } = build({ setup: { status: 'disabled', reason: 'not_configured' } });
    await expect(service.register(req, 'other-event', who, { answers })).rejects.toMatchObject({ statusCode: 404 });
    expect(cvent.findOrCreateContact).not.toHaveBeenCalled();
  });

  it('does not create a second attendee on retry', async () => {
    const { service, cvent } = build({
      existing: { status: 'ok', data: { id: 'att-9', confirmationNumber: 'CONF9', contactId: 'contact-1', referenceId: 'lfx', status: 'Accepted' } },
    });
    await expect(service.register(req, 'test-one-page-form-2027', who, { answers })).resolves.toEqual({ confirmationNumber: 'CONF9', attendeeId: 'att-9' });
    expect(cvent.createAttendee).not.toHaveBeenCalled();
    expect(cvent.findOrCreateContact).not.toHaveBeenCalled();
    expect(cvent.findAttendeeForEmail).toHaveBeenCalledWith(req, 'e1', who.email);
  });

  it('passes the LFID username to the contact pick for a new attendee', async () => {
    const { service, cvent } = build();
    await service.register(req, 'test-one-page-form-2027', { ...who, username: 'lfid-user' }, { answers });
    expect(cvent.findOrCreateContact.mock.calls[0][1]).toMatchObject({ username: 'lfid-user' });
  });

  it('recovers when the create POST failed after Cvent processed it', async () => {
    const { service, cvent } = build({ created: { status: 'unavailable', reason: 'network' } });
    cvent.findAttendeeForEmail.mockResolvedValueOnce({ status: 'ok', data: null }).mockResolvedValueOnce({
      status: 'ok',
      data: { id: 'att-2', confirmationNumber: 'CONF2', contactId: 'contact-1', referenceId: 'lfx', status: 'Accepted' },
    });
    await expect(service.register(req, 'test-one-page-form-2027', who, { answers })).resolves.toEqual({ confirmationNumber: 'CONF2', attendeeId: 'att-2' });
  });

  it('reports a Cvent failure as 502 with the finishing copy', async () => {
    const { service } = build({ created: { status: 'unavailable', reason: 'server_error' } });
    await expect(service.register(req, 'test-one-page-form-2027', who, { answers })).rejects.toMatchObject({ statusCode: 502, code: 'CVENT_FAILURE' });
  });

  it('polls the confirmation read-back when Cvent answers 404 right after create', async () => {
    const { service, cvent } = build();
    cvent.getAttendee
      .mockResolvedValueOnce({ status: 'unavailable', reason: 'not_found' })
      .mockResolvedValueOnce({ status: 'unavailable', reason: 'not_found' })
      .mockResolvedValueOnce({
        status: 'ok',
        data: { id: 'att-1', confirmationNumber: 'LATE1', contactId: 'contact-1', referenceId: null, status: 'Accepted' },
      });
    await expect(service.register(req, 'test-one-page-form-2027', who, { answers })).resolves.toEqual({ confirmationNumber: 'LATE1', attendeeId: 'att-1' });
    expect(cvent.createAttendee).toHaveBeenCalledTimes(1);
  });

  it('falls back to the event + email lookup when the read-back keeps answering 404', async () => {
    const { service, cvent } = build();
    cvent.getAttendee.mockResolvedValue({ status: 'unavailable', reason: 'not_found' });
    cvent.findAttendeeForEmail.mockResolvedValueOnce({ status: 'ok', data: null }).mockResolvedValueOnce({
      status: 'ok',
      data: { id: 'att-1', confirmationNumber: 'VIALIST', contactId: 'contact-1', referenceId: null, status: 'Accepted' },
    });
    await expect(service.register(req, 'test-one-page-form-2027', who, { answers })).resolves.toEqual({ confirmationNumber: 'VIALIST', attendeeId: 'att-1' });
    expect(cvent.getAttendee).toHaveBeenCalledTimes(4);
  });

  it('rejects missing required answers before any Cvent write', async () => {
    const { service, cvent } = build();
    await expect(service.register(req, 'test-one-page-form-2027', who, { answers: [] })).rejects.toMatchObject({ statusCode: 400 });
    expect(cvent.findOrCreateContact).not.toHaveBeenCalled();
  });
});

describe('validateAnswers', () => {
  const choice = (type: string) =>
    [
      {
        id: Q_REQUIRED,
        code: null,
        text: 'Why?',
        type: 'OpenEndedTextOneLine',
        choices: [],
        key: null,
        required: true,
        reuse: 'event-only',
        profileField: null,
        sensitive: false,
      },
      {
        id: Q_CHOICE,
        code: null,
        text: 'Size?',
        type,
        choices: [
          { id: 'c1', text: 'M' },
          { id: 'c2', text: 'L' },
          { id: null, text: 'Other' },
        ],
        key: null,
        required: false,
        reuse: 'never',
        profileField: null,
        sensitive: false,
      },
    ] as unknown as Parameters<typeof validateAnswers>[0];
  const text = { questionId: Q_REQUIRED, text: 'x' };
  const bad = (qs: ReturnType<typeof choice>, extra: Parameters<typeof validateAnswers>[1]) =>
    expect(() => validateAnswers(qs, [text, ...extra])).toThrow(EventRegistrationError);

  it('rejects unknown and duplicate questions', () => {
    bad(choice('SingleChoice'), [{ questionId: 'nope', text: 'x' }]);
    bad(choice('SingleChoice'), [{ questionId: Q_REQUIRED, text: 'again' }]);
  });
  it("rejects choice ids that are not the question's choices, and text on a choice question", () => {
    bad(choice('SingleChoice'), [{ questionId: Q_CHOICE, choiceIds: ['zzz'] }]);
    bad(choice('SingleChoice'), [{ questionId: Q_CHOICE, text: 'M' }]);
  });
  it('allows one choice for SingleChoice and rejects two', () => {
    expect(validateAnswers(choice('SingleChoice'), [text, { questionId: Q_CHOICE, choiceIds: ['C1'] }])[1]).toEqual({
      questionId: Q_CHOICE,
      values: ['M'],
    });
    bad(choice('SingleChoice'), [{ questionId: Q_CHOICE, choiceIds: ['c1', 'c2'] }]);
  });
  it('allows several distinct choices for MultiChoice and de-duplicates', () => {
    expect(validateAnswers(choice('MultiChoice'), [text, { questionId: Q_CHOICE, choiceIds: ['c1', 'C1', 'c2'] }])[1]).toEqual({
      questionId: Q_CHOICE,
      values: ['M', 'L'],
    });
  });
  it('rejects choice ids on a text question and over-long text', () => {
    expect(() => validateAnswers(choice('SingleChoice'), [{ questionId: Q_REQUIRED, choiceIds: ['c1'] }])).toThrow(EventRegistrationError);
    expect(() => validateAnswers(choice('SingleChoice'), [{ questionId: Q_REQUIRED, text: 'x'.repeat(2001) }])).toThrow(EventRegistrationError);
  });
});

describe('buildReferenceId', () => {
  it('keeps utm_*, ref and click ids; drops everything else', () => {
    expect(buildReferenceId({ utm_source: 'x', ref: 'friend', gclid: 'g1', email: 'a@b.c', foo: 'bar' })).toBe('gclid=g1|ref=friend|utm_source=x');
  });
  it('never exceeds 100 characters and strips quotes', () => {
    const id = buildReferenceId({ utm_source: 'a'.repeat(80), utm_medium: 'b'.repeat(80), utm_campaign: "it's" });
    expect(id.length).toBeLessThanOrEqual(100);
    expect(id).not.toContain("'");
  });
  it('falls back to lfx with no tracking', () => {
    expect(buildReferenceId(undefined)).toBe('lfx');
  });
});
