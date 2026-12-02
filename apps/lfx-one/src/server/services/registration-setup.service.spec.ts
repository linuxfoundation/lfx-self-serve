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
vi.mock('@lfx-one/shared/server', async () => vi.importActual('../../../../../packages/shared/src/server/registration-template-schema.utils'));
// The real Cvent and LaunchDarkly services pull Angular through the shared utils barrel; every dependency is injected here.
vi.mock('./cvent.service', () => ({ CventService: class {} }));
vi.mock('./launchdarkly-server.service', () => ({ LaunchDarklyServerService: { getInstance: () => ({}) } }));

import type { CventReadResult, RegistrationTemplate } from '@lfx-one/shared/interfaces';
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

const template: RegistrationTemplate = {
  questions: {
    dietary: { profileField: 'dietary', required: false, reuse: 'profile' },
    accessibility: { profileField: 'accessibility', required: false, reuse: 'profile', sensitive: true },
    coc: { profileField: null, required: true, reuse: 'never' },
  },
  unmapped: { required: false, reuse: 'event-only' },
};

const baseConfig = () => ({
  enabled: true,
  testersOnly: true,
  cventEventId: EVENT_ID,
  registrationTypes: ['Attendee'],
  questions: { [Q_DIET]: 'dietary' } as Record<string, string>,
});

function makeService(options: {
  featureOn?: boolean;
  config?: unknown;
  cvent?: Partial<Record<'getEvent' | 'getRegistrationTypes' | 'getAdmissionItems' | 'getFeeItems' | 'getQuestions', CventReadResult<unknown>>>;
  template?: RegistrationTemplate | null;
}) {
  const reads: Record<string, CventReadResult<unknown>> = {
    getEvent: ok({ id: EVENT_ID, name: 'TEST ONE PAGE FORM 2027', code: 'TEST', startDate: null, endDate: null, status: 'Active' }),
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
      });
      expect(await service.getSetup(req, SLUG)).toEqual({ status: 'unavailable', reason: 'no_tickets' });
    });

    it('does not offer a configured type that has no registration path', async () => {
      const { service } = makeService({ config: { [SLUG]: { ...baseConfig(), registrationTypes: ['Speaker'] } } });
      expect(await service.getSetup(req, SLUG)).toEqual({ status: 'unavailable', reason: 'no_tickets' });
    });

    it('does not offer a type that is closed for registration', async () => {
      const { service } = makeService({
        cvent: { getRegistrationTypes: ok([{ id: ATTENDEE_TYPE, name: 'Attendee', code: 'Attendee', pathId: PATH, openForRegistration: false }]) },
      });
      expect(await service.getSetup(req, SLUG)).toEqual({ status: 'unavailable', reason: 'no_tickets' });
    });

    it('is unavailable (no_tickets) when no configured type exists on the event', async () => {
      const { service } = makeService({ config: { [SLUG]: { ...baseConfig(), registrationTypes: ['Nonexistent'] } } });
      expect(await service.getSetup(req, SLUG)).toEqual({ status: 'unavailable', reason: 'no_tickets' });
    });

    it('does not offer the same type twice', async () => {
      const { service } = makeService({ config: { [SLUG]: { ...baseConfig(), registrationTypes: ['Attendee', 'attendee'] } } });
      const result = await service.getSetup(req, SLUG);
      expect(result.status === 'ready' && result.setup.tickets).toHaveLength(1);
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
    it('uses the template rule for a mapped question and the unmapped default for the rest', async () => {
      const { service } = makeService({});
      const result = await service.getSetup(req, SLUG);
      expect(result.status).toBe('ready');
      if (result.status !== 'ready') return;
      const [diet, zip] = result.setup.questions;
      expect(diet).toMatchObject({ id: Q_DIET, key: 'dietary', required: false, reuse: 'profile', profileField: 'dietary', sensitive: false });
      expect(diet.choices).toEqual([{ id: 'c1', text: 'Vegan' }]);
      expect(zip).toMatchObject({ id: Q_ZIP, code: null, key: null, required: false, reuse: 'event-only', profileField: null, sensitive: false });
    });

    it('carries the template required flag and sensitive marker', async () => {
      const { service } = makeService({ config: { [SLUG]: { ...baseConfig(), questions: { [Q_DIET]: 'accessibility', [Q_ZIP]: 'coc' } } } });
      const result = await service.getSetup(req, SLUG);
      expect(result.status === 'ready' && result.setup.questions).toMatchObject([
        { key: 'accessibility', sensitive: true, profileField: 'accessibility' },
        { key: 'coc', required: true, reuse: 'never' },
      ]);
    });

    it('treats a question mapped to a template key that does not exist as unmapped', async () => {
      const { service } = makeService({ config: { [SLUG]: { ...baseConfig(), questions: { [Q_DIET]: 'nope' } } } });
      const result = await service.getSetup(req, SLUG);
      expect(result.status === 'ready' && result.setup.questions[0]).toMatchObject({ key: null, required: false, reuse: 'event-only' });
    });

    it('matches question ids and template keys case-insensitively', async () => {
      const { service } = makeService({ config: { [SLUG]: { ...baseConfig(), questions: { [Q_DIET.toUpperCase()]: 'DIETARY' } } } });
      const result = await service.getSetup(req, SLUG);
      expect(result.status === 'ready' && result.setup.questions[0]).toMatchObject({ key: 'DIETARY', profileField: 'dietary' });
    });

    it('ignores a mapped id that Cvent does not return', async () => {
      const { service } = makeService({ config: { [SLUG]: { ...baseConfig(), questions: { [Q_GHOST]: 'coc' } } } });
      const result = await service.getSetup(req, SLUG);
      expect(result.status === 'ready' && result.setup.questions.every((q) => q.key === null)).toBe(true);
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
