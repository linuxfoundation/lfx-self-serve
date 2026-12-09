// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('./logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), error: vi.fn(), warning: vi.fn(), debug: vi.fn(), info: vi.fn() },
}));
vi.mock('@lfx-one/shared/constants', async () => ({
  ...(await vi.importActual<object>('../../../../../packages/shared/src/constants/event-registration.constants')),
  SHARE_KIT_SLUG_PATTERN: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
}));
vi.mock('@lfx-one/shared/server', async () => ({
  ...(await vi.importActual<object>('../../../../../packages/shared/src/server/registration-template-schema.utils')),
  ...(await vi.importActual<object>('../../../../../packages/shared/src/server/registration-template-match.utils')),
}));
// The real Cvent and LaunchDarkly services pull Angular through the shared utils barrel; every dependency is injected here.
vi.mock('./cvent.service', () => ({ CventService: class {} }));
vi.mock('./launchdarkly-server.service', () => ({ LaunchDarklyServerService: { getInstance: () => ({}) } }));

import type { CventReadResult, RegistrationTemplate, RegistrationTemplateQuestion } from '@lfx-one/shared/interfaces';
import type { Request } from 'express';

import { loadRegistrationTemplate, RegistrationSetupService } from './registration-setup.service';

import type { CventService } from './cvent.service';
import type { LaunchDarklyServerService } from './launchdarkly-server.service';

const EVENT_ID = '6b0e14bf-42c2-4621-a35c-9d0b3eeb8042';
const SLUG = 'test-one-page-form-2027';
const ATTENDEE_TYPE = '50221cf5-5496-4c34-9ec0-3b52b1bf1204';
const PATH = '896e8b55-7fee-49ee-9e75-5c50cf250074';
const ITEM = 'b293b391-7fa0-46b9-bd66-01d3e0b2814d';
const Q_DIET = 'e1016a4b-b823-4583-ae9d-3c5462e7073d';
const Q_ZIP = 'd6a53bac-1f07-4fe2-b902-834952bd2670';
const Q_GHOST = '11111111-1111-1111-1111-111111111111';

const req = {} as Request;
const ok = <T>(data: T): CventReadResult<T> => ({ status: 'ok', data });
interface Fee {
  id: string;
  name: string;
  amount: number;
  currency: string;
  productId: string;
  active: boolean;
  isDefault: boolean;
}
const fees = (items: Fee[], unreadable: { productId: string | null }[] = []) => ok({ items, unreadable });

const rule = (overrides: Partial<RegistrationTemplateQuestion> & Pick<RegistrationTemplateQuestion, 'label' | 'order'>): RegistrationTemplateQuestion => ({
  visibility: 'show',
  source: 'ask',
  required: false,
  group: 'event',
  match: { codes: [], textExact: [], textContains: [] },
  ...overrides,
});

const template: RegistrationTemplate = {
  questions: {
    dietary: rule({
      label: 'Dietary needs',
      order: 20,
      group: 'private',
      source: 'remembered',
      sensitive: true,
      match: { codes: ['Dietary Needs Information'], textExact: [], textContains: [] },
    }),
    accessibility: rule({
      label: 'Accessibility needs',
      order: 10,
      group: 'private',
      source: 'remembered',
      sensitive: true,
      match: { codes: ['ADA Question'], textExact: [], textContains: ['do you have a disability'] },
    }),
    'refund-policy': rule({
      label: 'Refund policy',
      order: 30,
      group: 'agreements',
      required: true,
      legalTextRef: 'legal/refund-policy',
      match: { codes: [], textExact: [], textContains: ['basic refund policy'] },
    }),
    'academic-id-upload': rule({
      label: 'Academic ID',
      order: 40,
      group: 'agreements',
      handoff: true,
      match: { codes: [], textExact: [], textContains: ['academic id upload'] },
    }),
    'individual-attestation': rule({
      label: 'Why you are registering as an individual',
      order: 35,
      group: 'event',
      showForTypes: ['Individual'],
      match: { codes: [], textExact: [], textContains: ['individual registration type is for registrants'] },
    }),
    'cancellation-reason': rule({
      label: 'Reason for cancellation',
      order: 50,
      visibility: 'hide',
      match: { codes: ['Reason for cancellation'], textExact: [], textContains: [] },
    }),
    'placeholder-test': rule({ label: 'Test', order: 60, visibility: 'hide', match: { codes: [], textExact: ['test'], textContains: [] } }),
  },
  unmapped: { visibility: 'show', required: false, source: 'ask' },
  registrationTypes: { public: ['Attendee', 'Academic', 'Day Pass'], internal: ['Speaker', 'LF Staff'], handoff: ['Academic'] },
};

const baseConfig = () => ({
  enabled: true,
  testersOnly: true,
  cventEventId: EVENT_ID,
  registrationTypes: [] as string[],
  questions: {} as Record<string, string>,
});

function makeService(options: {
  featureOn?: boolean;
  config?: unknown;
  cvent?: Partial<Record<'getEvent' | 'getRegistrationTypes' | 'getAdmissionItems' | 'getFeeItems' | 'getQuestions', CventReadResult<unknown>>>;
  template?: RegistrationTemplate | null;
}) {
  const reads: Record<string, CventReadResult<unknown>> = {
    getEvent: ok({ id: EVENT_ID, name: 'TEST ONE PAGE FORM 2027', code: 'TEST', startDate: null, endDate: null, status: 'Active', timezone: null }),
    getRegistrationTypes: ok([
      { id: '00000000-0000-0000-0000-000000000000', name: '', code: '', pathId: null, openForRegistration: true },
      { id: ATTENDEE_TYPE, name: 'Attendee', code: 'Attendee', pathId: PATH, openForRegistration: true },
      { id: 'speaker-id', name: 'Speaker', code: 'Speaker', pathId: null, openForRegistration: true },
    ]),
    getAdmissionItems: ok([{ id: ITEM, name: 'Event Registration' }]),
    getFeeItems: fees([{ id: 'f1', name: 'LFX test fee', amount: 0, currency: 'USD', productId: ITEM, active: true, isDefault: true }]),
    getQuestions: ok([
      { id: Q_DIET, code: 'Dietary Needs Information', text: 'Dietary Restrictions', type: 'SingleChoice', choices: [{ id: 'c1', text: 'Vegan' }] },
      { id: Q_ZIP, code: null, text: 'Zip Code', type: 'OpenEndedTextOneLine', choices: [] },
    ]),
    ...options.cvent,
  };
  const cvent = Object.fromEntries(Object.entries(reads).map(([name, result]) => [name, vi.fn(async () => result)])) as unknown as CventService;
  const isFlagEnabled = vi.fn(async () => options.featureOn ?? true);
  const getJsonFlag = vi.fn(async () => (options.config === undefined ? { [SLUG]: baseConfig() } : options.config));
  const flags = { isFlagEnabled, getJsonFlag } as unknown as LaunchDarklyServerService;
  const service = new RegistrationSetupService({ cvent, flags, template: options.template === undefined ? template : options.template });
  return { service, cvent, isFlagEnabled, getJsonFlag };
}

describe('RegistrationSetupService.getSetup', () => {
  describe('switches', () => {
    it('is disabled when the feature flag is off, without reading the config or Cvent', async () => {
      const { service, getJsonFlag, cvent } = makeService({ featureOn: false });
      expect(await service.getSetup(req, SLUG)).toEqual({ status: 'disabled', reason: 'feature_off' });
      expect(getJsonFlag).not.toHaveBeenCalled();
      expect(cvent.getEvent).not.toHaveBeenCalled();
    });

    it('is disabled when the config has no entry for the slug', async () => {
      const { service, cvent } = makeService({ config: { 'some-other-event': baseConfig() } });
      expect(await service.getSetup(req, SLUG)).toEqual({ status: 'disabled', reason: 'not_configured' });
      expect(cvent.getEvent).not.toHaveBeenCalled();
    });

    it.each([
      ['an empty object', {}],
      ['null', null],
      ['a list', []],
    ])('is disabled when the config flag is %s', async (_label, config) => {
      const { service } = makeService({ config });
      expect(await service.getSetup(req, SLUG)).toEqual({ status: 'disabled', reason: 'not_configured' });
    });

    it('finds the entry whose slug field matches when its flag key is something else', async () => {
      const { service, cvent } = makeService({ config: { 'cvent-test-entry': { ...baseConfig(), slug: SLUG } } });
      const result = await service.getSetup(req, SLUG);
      expect(result.status).toBe('ready');
      expect(cvent.getEvent).toHaveBeenCalledWith(req, EVENT_ID);
    });

    it('does not match a slug field that names a different event', async () => {
      const { service } = makeService({ config: { 'cvent-test-entry': { ...baseConfig(), slug: 'some-other-event' } } });
      expect(await service.getSetup(req, SLUG)).toEqual({ status: 'disabled', reason: 'not_configured' });
    });

    it('does not read inherited keys of the config as a slug entry', async () => {
      const { service } = makeService({ config: {} });
      expect(await service.getSetup(req, 'constructor')).toEqual({ status: 'disabled', reason: 'not_configured' });
    });

    it('is disabled when the event entry has enabled false', async () => {
      const { service } = makeService({ config: { [SLUG]: { ...baseConfig(), enabled: false } } });
      expect(await service.getSetup(req, SLUG)).toEqual({ status: 'disabled', reason: 'event_off' });
    });

    it('rejects a slug that is not a slug without evaluating a flag', async () => {
      const { service, isFlagEnabled } = makeService({});
      expect(await service.getSetup(req, '../x')).toEqual({ status: 'disabled', reason: 'not_configured' });
      expect(isFlagEnabled).not.toHaveBeenCalled();
    });

    it('is unavailable (config_invalid) for a malformed entry', async () => {
      const { service } = makeService({ config: { [SLUG]: { enabled: 'yes' } } });
      expect(await service.getSetup(req, SLUG)).toEqual({ status: 'unavailable', reason: 'config_invalid' });
    });

    it('is unavailable (event_id_unresolved) when the entry has no cventEventId', async () => {
      const { service, cvent } = makeService({ config: { [SLUG]: { ...baseConfig(), cventEventId: undefined } } });
      expect(await service.getSetup(req, SLUG)).toEqual({ status: 'unavailable', reason: 'event_id_unresolved' });
      expect(cvent.getEvent).not.toHaveBeenCalled();
    });

    it('is unavailable (template_invalid) when the template did not load', async () => {
      const { service } = makeService({ template: null });
      expect(await service.getSetup(req, SLUG)).toEqual({ status: 'unavailable', reason: 'template_invalid' });
    });
  });

  describe('Cvent failure', () => {
    it.each(['getEvent', 'getRegistrationTypes', 'getAdmissionItems', 'getFeeItems', 'getQuestions'] as const)('is unavailable when %s fails', async (read) => {
      const { service } = makeService({ cvent: { [read]: { status: 'unavailable', reason: 'server_error' } } });
      expect(await service.getSetup(req, SLUG)).toEqual({ status: 'unavailable', reason: 'server_error' });
    });

    it('never throws: an unexpected error becomes unavailable', async () => {
      const { service, cvent } = makeService({});
      vi.mocked(cvent.getEvent).mockRejectedValueOnce(new Error('boom'));
      expect(await service.getSetup(req, SLUG)).toEqual({ status: 'unavailable', reason: 'network' });
    });
  });

  describe('tickets', () => {
    it('returns the Attendee ticket with its type id, path id, admission item and the price read from fee-items', async () => {
      const { service } = makeService({});
      const result = await service.getSetup(req, SLUG);
      expect(result.status).toBe('ready');
      if (result.status !== 'ready') return;
      expect(result.setup.tickets).toEqual([
        {
          registrationTypeId: ATTENDEE_TYPE,
          registrationTypeCode: 'Attendee',
          registrationTypeName: 'Attendee',
          pathId: PATH,
          admissionItemId: ITEM,
          admissionItemName: 'Event Registration',
          price: 0,
          currency: 'USD',
          isFree: true,
          handoff: false,
        },
      ]);
      expect(result.setup.cventEventId).toBe(EVENT_ID);
      expect(result.setup.eventSlug).toBe(SLUG);
    });

    it('reads a $100 price from fee-items and marks it not free', async () => {
      const { service } = makeService({
        cvent: { getFeeItems: fees([{ id: 'f1', name: 'LFX test fee', amount: 100, currency: 'USD', productId: ITEM, active: true, isDefault: true }]) },
      });
      const result = await service.getSetup(req, SLUG);
      expect(result.status === 'ready' && result.setup.tickets[0]).toMatchObject({ price: 100, isFree: false });
    });

    it('matches a configured registration type case-insensitively on code or name', async () => {
      const { service } = makeService({ config: { [SLUG]: { ...baseConfig(), registrationTypes: ['attendee'] } } });
      const result = await service.getSetup(req, SLUG);
      expect(result.status === 'ready' && result.setup.tickets.map((t) => t.registrationTypeId)).toEqual([ATTENDEE_TYPE]);

      const byName = makeService({
        cvent: {
          getRegistrationTypes: ok([{ id: 'x1', name: 'Early Bird', code: 'EB', pathId: PATH, openForRegistration: true }]),
        },
        config: { [SLUG]: { ...baseConfig(), registrationTypes: ['EARLY BIRD'] } },
      });
      const named = await byName.service.getSetup(req, SLUG);
      expect(named.status === 'ready' && named.setup.tickets.map((t) => t.registrationTypeId)).toEqual(['x1']);
    });

    it('skips the all-zero default registration type even when it is configured', async () => {
      const { service } = makeService({
        cvent: {
          getRegistrationTypes: ok([
            { id: '00000000-0000-0000-0000-000000000000', name: 'Attendee', code: 'Attendee', pathId: PATH, openForRegistration: true },
          ]),
        },
        config: { [SLUG]: { ...baseConfig(), registrationTypes: ['Attendee'] } },
      });
      expect(await service.getSetup(req, SLUG)).toEqual({ status: 'unavailable', reason: 'no_tickets' });
    });

    it('does not offer a public type that has no registration path', async () => {
      const { service } = makeService({
        cvent: { getRegistrationTypes: ok([{ id: ATTENDEE_TYPE, name: 'Attendee', code: 'Attendee', pathId: null, openForRegistration: true }]) },
      });
      expect(await service.getSetup(req, SLUG)).toEqual({ status: 'unavailable', reason: 'no_tickets' });
    });

    it('does not offer a type that is closed for registration', async () => {
      const { service } = makeService({
        cvent: { getRegistrationTypes: ok([{ id: ATTENDEE_TYPE, name: 'Attendee', code: 'Attendee', pathId: PATH, openForRegistration: false }]) },
      });
      expect(await service.getSetup(req, SLUG)).toEqual({ status: 'unavailable', reason: 'no_tickets' });
    });

    it('is unavailable (no_tickets) when the event has no public type and the exception names none that exists', async () => {
      const { service } = makeService({
        cvent: { getRegistrationTypes: ok([{ id: 'sp1', name: 'Speaker', code: 'Speaker', pathId: PATH, openForRegistration: true }]) },
        config: { [SLUG]: { ...baseConfig(), registrationTypes: ['Nonexistent'] } },
      });
      expect(await service.getSetup(req, SLUG)).toEqual({ status: 'unavailable', reason: 'no_tickets' });
    });

    it('does not offer the same type twice', async () => {
      const { service } = makeService({ config: { [SLUG]: { ...baseConfig(), registrationTypes: ['Attendee', 'attendee'] } } });
      const result = await service.getSetup(req, SLUG);
      expect(result.status === 'ready' && result.setup.tickets).toHaveLength(1);
    });

    describe('public and internal types', () => {
      const types = ok([
        { id: ATTENDEE_TYPE, name: 'Attendee', code: 'Attendee', pathId: PATH, openForRegistration: true },
        { id: 'corp', name: 'Corporate (Tax Exempt)', code: 'Corporate (Tax Exempt)', pathId: PATH, openForRegistration: true },
        { id: 'day', name: 'Day Pass Thursday', code: 'Day Pass Thursday', pathId: PATH, openForRegistration: true },
        { id: 'staff', name: 'LF Staff', code: 'LF Staff', pathId: PATH, openForRegistration: true },
        { id: 'spk', name: 'Speaker', code: 'Speaker', pathId: PATH, openForRegistration: true },
        { id: 'vip', name: 'VIP', code: 'VIP', pathId: PATH, openForRegistration: true },
      ]);

      it('offers the template public types and never the internal or unlisted ones', async () => {
        const { service } = makeService({ cvent: { getRegistrationTypes: types } });
        const result = await service.getSetup(req, SLUG);
        expect(result.status === 'ready' && result.setup.tickets.map((t) => t.registrationTypeId)).toEqual([ATTENDEE_TYPE, 'day']);
      });

      it('offers an internal or unlisted type only when the event lists it as an exception', async () => {
        const { service } = makeService({
          cvent: { getRegistrationTypes: types },
          config: { [SLUG]: { ...baseConfig(), registrationTypes: ['VIP', 'speaker'] } },
        });
        const result = await service.getSetup(req, SLUG);
        expect(result.status === 'ready' && result.setup.tickets.map((t) => t.registrationTypeId)).toEqual([ATTENDEE_TYPE, 'day', 'spk', 'vip']);
      });

      it('matches an exception on code or name, case-insensitively', async () => {
        const { service } = makeService({
          cvent: { getRegistrationTypes: ok([{ id: 'x1', name: 'Early Bird', code: 'EB', pathId: PATH, openForRegistration: true }]) },
          config: { [SLUG]: { ...baseConfig(), registrationTypes: ['EARLY BIRD'] } },
        });
        const named = await service.getSetup(req, SLUG);
        expect(named.status === 'ready' && named.setup.tickets.map((t) => t.registrationTypeId)).toEqual(['x1']);
      });
    });

    describe('handoff', () => {
      const academic = ok([
        { id: ATTENDEE_TYPE, name: 'Attendee', code: 'Attendee', pathId: PATH, openForRegistration: true },
        { id: 'acad', name: 'Academic (Tax Exempt)', code: 'Academic (Tax Exempt)', pathId: PATH, openForRegistration: true },
      ]);
      const upload = { id: 'q-up', code: null, text: 'Academic ID Upload', type: 'FileUpload', choices: [] };

      it('marks the Academic type as handoff when the event asks an upload question, and leaves other types native', async () => {
        const { service } = makeService({ cvent: { getRegistrationTypes: academic, getQuestions: ok([upload]) } });
        const result = await service.getSetup(req, SLUG);
        expect(result.status === 'ready' && result.setup.tickets.map((t) => [t.registrationTypeId, t.handoff])).toEqual([
          [ATTENDEE_TYPE, false],
          ['acad', true],
        ]);
        expect(result.status === 'ready' && result.setup.questions[0]).toMatchObject({ key: 'academic-id-upload', handoff: true });
      });

      it('does not mark a type as handoff when the event has no upload question', async () => {
        const { service } = makeService({ cvent: { getRegistrationTypes: academic } });
        const result = await service.getSetup(req, SLUG);
        expect(result.status === 'ready' && result.setup.tickets.every((t) => !t.handoff)).toBe(true);
      });

      it('treats any FileUpload question as a handoff question even when no template key matches it', async () => {
        const { service } = makeService({
          cvent: {
            getRegistrationTypes: academic,
            getQuestions: ok([{ id: 'q-x', code: null, text: 'Upload your badge photo', type: 'FileUpload', choices: [] }]),
          },
        });
        const result = await service.getSetup(req, SLUG);
        expect(result.status === 'ready' && result.setup.questions[0]).toMatchObject({ key: null, handoff: true });
        expect(result.status === 'ready' && result.setup.tickets.find((t) => t.registrationTypeId === 'acad')?.handoff).toBe(true);
      });

      it('hands off every ticket for an upload no template key knows, even on an Attendee-only event', async () => {
        const { service } = makeService({
          cvent: {
            getRegistrationTypes: ok([{ id: ATTENDEE_TYPE, name: 'Attendee', code: 'Attendee', pathId: PATH, openForRegistration: true }]),
            getQuestions: ok([{ id: 'q-x', code: null, text: 'Upload your badge photo', type: 'FileUpload', choices: [] }]),
          },
        });
        const result = await service.getSetup(req, SLUG);
        expect(result.status === 'ready' && result.setup.tickets.map((t) => [t.registrationTypeId, t.handoff])).toEqual([[ATTENDEE_TYPE, true]]);
      });

      it('hands off only the Academic type for the known Academic proof', async () => {
        const { service } = makeService({ cvent: { getRegistrationTypes: academic, getQuestions: ok([upload]) } });
        const result = await service.getSetup(req, SLUG);
        expect(result.status === 'ready' && result.setup.tickets.filter((t) => t.handoff).map((t) => t.registrationTypeId)).toEqual(['acad']);
      });

      it('hands off every ticket when an unknown upload sits beside the Academic proof', async () => {
        const { service } = makeService({
          cvent: {
            getRegistrationTypes: academic,
            getQuestions: ok([upload, { id: 'q-x', code: null, text: 'Upload your badge photo', type: 'FileUpload', choices: [] }]),
          },
        });
        const result = await service.getSetup(req, SLUG);
        expect(result.status === 'ready' && result.setup.tickets.every((t) => t.handoff)).toBe(true);
      });
    });

    it('never defaults a missing price to free: no matching fee item leaves the price null', async () => {
      const { service } = makeService({ cvent: { getFeeItems: fees([]) } });
      const result = await service.getSetup(req, SLUG);
      expect(result.status === 'ready' && result.setup.tickets[0]).toMatchObject({ price: null, currency: null, isFree: false });
    });

    it('matches the fee item to the admission item case-insensitively and ignores inactive fees', async () => {
      const { service } = makeService({
        cvent: {
          getFeeItems: fees([
            { id: 'f0', name: 'Old', amount: 5, currency: 'USD', productId: ITEM, active: false, isDefault: false },
            { id: 'f2', name: 'Default', amount: 25, currency: 'USD', productId: ITEM.toUpperCase(), active: true, isDefault: true },
            { id: 'f3', name: 'Other product', amount: 99, currency: 'USD', productId: 'other-item', active: true, isDefault: true },
          ]),
        },
      });
      const result = await service.getSetup(req, SLUG);
      expect(result.status === 'ready' && result.setup.tickets[0].price).toBe(25);
    });

    it('leaves the price unknown when a $0 default fee has an active $100 non-default fee beside it', async () => {
      const { service } = makeService({
        cvent: {
          getFeeItems: fees([
            { id: 'f1', name: 'Default', amount: 0, currency: 'USD', productId: ITEM, active: true, isDefault: true },
            { id: 'f2', name: 'Late fee', amount: 100, currency: 'USD', productId: ITEM, active: true, isDefault: false },
          ]),
        },
      });
      const result = await service.getSetup(req, SLUG);
      expect(result.status === 'ready' && result.setup.tickets[0]).toMatchObject({ price: null, currency: null, isFree: false });
    });

    it('leaves the price unknown when more than one default fee applies', async () => {
      const { service } = makeService({
        cvent: {
          getFeeItems: fees([
            { id: 'f1', name: 'A', amount: 0, currency: 'USD', productId: ITEM, active: true, isDefault: true },
            { id: 'f2', name: 'B', amount: 50, currency: 'USD', productId: ITEM, active: true, isDefault: true },
          ]),
        },
      });
      const result = await service.getSetup(req, SLUG);
      expect(result.status === 'ready' && result.setup.tickets[0]).toMatchObject({ price: null, isFree: false });
    });

    it('leaves the price unknown when the only active fee is not the default one', async () => {
      const { service } = makeService({
        cvent: { getFeeItems: fees([{ id: 'f1', name: 'Tier', amount: 0, currency: 'USD', productId: ITEM, active: true, isDefault: false }]) },
      });
      const result = await service.getSetup(req, SLUG);
      expect(result.status === 'ready' && result.setup.tickets[0]).toMatchObject({ price: null, isFree: false });
    });

    it("leaves the price unknown when an unreadable fee row names the ticket's product, in either letter case", async () => {
      for (const productId of [ITEM, ITEM.toUpperCase()]) {
        const { service } = makeService({
          cvent: {
            getFeeItems: fees([{ id: 'f1', name: 'Default', amount: 0, currency: 'USD', productId: ITEM, active: true, isDefault: true }], [{ productId }]),
          },
        });
        const result = await service.getSetup(req, SLUG);
        expect(result.status === 'ready' && result.setup.tickets[0]).toMatchObject({ price: null, isFree: false });
      }
    });

    it('keeps the price when the unreadable fee rows belong to other products or name none', async () => {
      const { service } = makeService({
        cvent: {
          getFeeItems: fees(
            [{ id: 'f1', name: 'Default', amount: 0, currency: 'USD', productId: ITEM, active: true, isDefault: true }],
            [{ productId: 'session-product' }, { productId: null }]
          ),
        },
      });
      const result = await service.getSetup(req, SLUG);
      expect(result.status === 'ready' && result.setup.tickets[0]).toMatchObject({ price: 0, isFree: true });
    });

    it('does not guess an admission item when the event has several', async () => {
      const { service } = makeService({
        cvent: {
          getAdmissionItems: ok([
            { id: ITEM, name: 'A' },
            { id: 'other-item', name: 'B' },
          ]),
        },
      });
      const result = await service.getSetup(req, SLUG);
      expect(result.status === 'ready' && result.setup.tickets[0]).toMatchObject({ admissionItemId: null, price: null, isFree: false });
    });
  });

  describe('questions', () => {
    const q = (id: string, text: string, code: string | null = null, type = 'SingleChoice') => ({ id, code, text, type, choices: [] });

    it('matches by code first and by text second, and gives unmatched questions the unmapped default', async () => {
      const { service } = makeService({
        cvent: {
          getQuestions: ok([
            q(Q_DIET, 'Dietary Restrictions', 'Dietary Needs Information'),
            q('q-text', 'Do you have a disability that we should be mindful of?'),
            q(Q_ZIP, 'Zip Code', null, 'OpenEndedTextOneLine'),
          ]),
        },
      });
      const result = await service.getSetup(req, SLUG);
      expect(result.status).toBe('ready');
      if (result.status !== 'ready') return;
      expect(result.setup.questions.map((x) => [x.id, x.key])).toEqual([
        ['q-text', 'accessibility'],
        [Q_DIET, 'dietary'],
        [Q_ZIP, null],
      ]);
      expect(result.setup.questions[2]).toMatchObject({
        label: 'Zip Code',
        required: false,
        source: 'ask',
        group: null,
        order: null,
        sensitive: false,
        handoff: false,
        showForTypes: [],
      });
    });

    it('lets a code win over text that another key would match', async () => {
      const { service } = makeService({ cvent: { getQuestions: ok([q('q1', 'Do you have a disability? Dietary', 'Dietary Needs Information')]) } });
      const result = await service.getSetup(req, SLUG);
      expect(result.status === 'ready' && result.setup.questions[0].key).toBe('dietary');
    });

    it('never returns a hidden question, matched by code or by exact text', async () => {
      const { service } = makeService({
        cvent: {
          getQuestions: ok([q('q-cancel', 'Why are you cancelling?', 'Reason for cancellation'), q('q-test', 'Test'), q('q-latest', 'The latest news')]),
        },
      });
      const result = await service.getSetup(req, SLUG);
      expect(result.status === 'ready' && result.setup.questions.map((x) => x.id)).toEqual(['q-latest']);
    });

    it('drops unmatched questions when the template hides the unmapped default', async () => {
      const hidden = { ...template, unmapped: { visibility: 'hide' as const, required: false, source: 'ask' as const } };
      const { service } = makeService({ template: hidden, cvent: { getQuestions: ok([q('q-1', 'Something new')]) } });
      const result = await service.getSetup(req, SLUG);
      expect(result.status === 'ready' && result.setup.questions).toEqual([]);
    });

    it('carries wording, group, order, source, required, sensitive and the legal text reference from the template', async () => {
      const { service } = makeService({
        cvent: {
          getQuestions: ok([
            q('q-refund', 'Please note: {[E-CUSTOM TAG:4.3 BASIC REFUND POLICY]}'),
            q(Q_DIET, 'Dietary Restrictions', 'Dietary Needs Information'),
          ]),
        },
      });
      const result = await service.getSetup(req, SLUG);
      expect(result.status === 'ready' && result.setup.questions).toMatchObject([
        { key: 'dietary', label: 'Dietary needs', group: 'private', order: 20, source: 'remembered', required: false, sensitive: true, legalTextRef: null },
        {
          key: 'refund-policy',
          label: 'Refund policy',
          group: 'agreements',
          order: 30,
          source: 'ask',
          required: true,
          sensitive: false,
          legalTextRef: 'legal/refund-policy',
        },
      ]);
    });

    it('carries the registration types a question is limited to', async () => {
      const { service } = makeService({
        cvent: {
          getQuestions: ok([
            {
              id: 'q-ind',
              code: null,
              text: 'The Individual Registration type is for registrants who are not funded by a company.',
              type: 'SingleChoice',
              choices: [],
            },
            { id: 'q-zip', code: null, text: 'Zip Code', type: 'OpenEndedTextOneLine', choices: [] },
          ]),
        },
      });
      const result = await service.getSetup(req, SLUG);
      expect(result.status === 'ready' && result.setup.questions.map((x) => [x.key, x.showForTypes])).toEqual([
        ['individual-attestation', ['Individual']],
        [null, []],
      ]);
    });

    it('defaults to optional for everything the template does not mark required', async () => {
      const { service } = makeService({});
      const result = await service.getSetup(req, SLUG);
      expect(result.status === 'ready' && result.setup.questions.map((x) => x.required)).toEqual([false, false]);
    });

    it('lets the event question map override matching, case-insensitively', async () => {
      const { service } = makeService({ config: { [SLUG]: { ...baseConfig(), questions: { [Q_ZIP.toUpperCase()]: 'DIETARY' } } } });
      const result = await service.getSetup(req, SLUG);
      expect(result.status === 'ready' && result.setup.questions.find((x) => x.id === Q_ZIP)).toMatchObject({ key: 'dietary', label: 'Dietary needs' });
    });

    it('falls back to template matching when the question map names a key that does not exist', async () => {
      const { service } = makeService({ config: { [SLUG]: { ...baseConfig(), questions: { [Q_DIET]: 'nope' } } } });
      const result = await service.getSetup(req, SLUG);
      expect(result.status === 'ready' && result.setup.questions.find((x) => x.id === Q_DIET)?.key).toBe('dietary');
    });

    it('ignores a mapped id that Cvent does not return', async () => {
      const { service } = makeService({ config: { [SLUG]: { ...baseConfig(), questions: { [Q_GHOST]: 'refund-policy' } } } });
      const result = await service.getSetup(req, SLUG);
      expect(result.status === 'ready' && result.setup.questions.every((x) => x.key !== 'refund-policy')).toBe(true);
    });
  });
});

describe('the committed registration template', () => {
  // Same guarantee the share kits get: an invalid file fails the PR here, not every native event in production.
  it('is valid', () => {
    const dir = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'content', 'registration');
    const loaded = loadRegistrationTemplate(dir);
    expect(loaded).not.toBeNull();
    expect(JSON.parse(readFileSync(join(dir, 'registration-template.json'), 'utf8'))).toEqual(loaded);
  });
});

describe('loadRegistrationTemplate', () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
    vi.clearAllMocks();
  });
  const dirWith = (content?: string) => {
    const dir = mkdtempSync(join(tmpdir(), 'reg-template-'));
    dirs.push(dir);
    mkdirSync(dir, { recursive: true });
    if (content !== undefined) writeFileSync(join(dir, 'registration-template.json'), content);
    return dir;
  };

  it('loads a valid template', () => {
    expect(loadRegistrationTemplate(dirWith(JSON.stringify(template)))).toEqual(template);
  });

  it('returns null for a missing file, bad JSON, and an invalid template', () => {
    expect(loadRegistrationTemplate(dirWith())).toBeNull();
    expect(loadRegistrationTemplate(dirWith('{not json'))).toBeNull();
    expect(loadRegistrationTemplate(dirWith(JSON.stringify({ questions: {}, unmapped: { required: false, reuse: 'forever' } })))).toBeNull();
  });
});
