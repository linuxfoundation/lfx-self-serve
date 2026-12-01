// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { KeyContactDoc, KeyContactEmployee, ProjectMembershipIndexedDoc } from '@lfx-one/shared/interfaces';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SYNTHETIC_ORG_ACCOUNT_ID } from '../../../e2e/fixtures/mock-data/synthetic-org.mock';
import { MicroserviceError } from '../errors';

const { fetchAllQueryResourcesMock, proxyRequestMock, proxyRequestWithResponseMock, invalidatePerUserCache, evictPerUserOrgFetch, getEffectiveUsername } =
  vi.hoisted(() => ({
    fetchAllQueryResourcesMock: vi.fn(),
    proxyRequestMock: vi.fn(),
    proxyRequestWithResponseMock: vi.fn(async () => ({ headers: { etag: '"1"' }, data: {} })),
    invalidatePerUserCache: vi.fn(async () => true),
    evictPerUserOrgFetch: vi.fn(),
    getEffectiveUsername: vi.fn(() => 'tester'),
  }));

vi.mock('./valkey.service', () => ({ invalidatePerUserCache, withPerUserCache: vi.fn() }));
vi.mock('../utils/single-flight', () => ({ evictPerUserOrgFetch }));
vi.mock('../utils/auth-helper', () => ({ getEffectiveUsername }));

vi.mock('../helpers/query-service.helper', () => ({ fetchAllQueryResources: fetchAllQueryResourcesMock }));
// The shared utils barrel pulls in @angular/forms, which cannot load in a plain Node runtime — deep-import
// the two helpers this service actually uses (docs/architecture/shared/package-architecture.md, GH-2381).
vi.mock('@lfx-one/shared/utils', async () => {
  const { isFilterSafeIdentifier } = await import('../../../../../packages/shared/src/utils/org-selector.utils');
  const { agreedUsername } = await import('../../../../../packages/shared/src/utils/identity.utils');
  return { isFilterSafeIdentifier, agreedUsername };
});
vi.mock('./microservice-proxy.service', () => ({
  MicroserviceProxyService: class {
    public proxyRequest = proxyRequestMock;
    public proxyRequestWithResponse = proxyRequestWithResponseMock;
  },
}));
const resolveContext = vi.fn(async () => ({ b2bOrgUid: SYNTHETIC_ORG_ACCOUNT_ID, membershipUid: 'm-active', projectUid: 'p-1' }));
vi.mock('./org-membership-resolver.service', () => ({
  OrgMembershipResolverService: class {
    public resolveContext = resolveContext;
  },
}));
vi.mock('./logger.service', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warning: vi.fn(), error: vi.fn(), startOperation: vi.fn().mockReturnValue(0) },
}));

const { logger } = await import('./logger.service');

const { OrgLensKeyContactsService } = await import('./org-lens-key-contacts.service');

const ORG = SYNTHETIC_ORG_ACCOUNT_ID;
const req = {} as never;

function contact(over: Partial<KeyContactDoc> = {}): KeyContactDoc {
  return {
    uid: 'kc-1',
    membership_uid: 'm-active',
    role: 'Billing Contact',
    status: 'Active',
    first_name: 'Devon',
    last_name: 'Clarke',
    email: 'dclarke@lfx-partner.example',
    ...over,
  };
}

function membership(over: Partial<ProjectMembershipIndexedDoc> = {}): ProjectMembershipIndexedDoc {
  return { uid: 'm-active', project_slug: 'cncf', status: 'Active', ...over };
}

/**
 * The two fetches are issued together, so the stub answers on the query's own `type` rather than call
 * order — a reordering of the Promise.all would otherwise silently feed memberships to the contacts
 * branch and the scoping tests would pass for the wrong reason.
 */
function upstream(contacts: KeyContactDoc[], memberships: ProjectMembershipIndexedDoc[]): void {
  proxyRequestMock.mockImplementation(async (_req: unknown, _service: string, _path: string, _method: string, params: { type?: string }) => ({
    resources: params?.type === 'project_membership' ? memberships : contacts,
  }));
  fetchAllQueryResourcesMock.mockImplementation(async (_req: unknown, page: (token?: string) => Promise<{ resources?: unknown[] }>) => {
    const response = await page(undefined);
    return response.resources ?? [];
  });
}

/** Same discrimination, but one arm rejects — the membership index being down while contacts answer. */
function upstreamWithFailure(which: 'contacts' | 'memberships', contacts: KeyContactDoc[], memberships: ProjectMembershipIndexedDoc[]): void {
  proxyRequestMock.mockImplementation(async (_req: unknown, _service: string, _path: string, _method: string, params: { type?: string }) => {
    const isMembership = params?.type === 'project_membership';
    if (isMembership === (which === 'memberships')) throw new Error(`${which} upstream is down`);
    return { resources: isMembership ? memberships : contacts };
  });
  fetchAllQueryResourcesMock.mockImplementation(async (_req: unknown, page: (token?: string) => Promise<{ resources?: unknown[] }>) => {
    const response = await page(undefined);
    return response.resources ?? [];
  });
}

async function roles(contacts: KeyContactDoc[], memberships: ProjectMembershipIndexedDoc[]): Promise<string[]> {
  upstream(contacts, memberships);
  const employees: KeyContactEmployee[] = await new OrgLensKeyContactsService().getEmployees(req, ORG);
  return employees[0]?.roles ?? [];
}

beforeEach(() => {
  vi.clearAllMocks();
  proxyRequestMock.mockResolvedValue({ resources: [] });
});

describe('OrgLensKeyContactsService.getEmployees — roles are scoped to active memberships', () => {
  it('keeps a role whose membership is active', async () => {
    expect(await roles([contact()], [membership()])).toEqual(['Billing Contact']);
  });

  it("keeps a role on a 'Purchased' membership, which is as live as 'Active'", async () => {
    expect(await roles([contact()], [membership({ status: 'Purchased' })])).toEqual(['Billing Contact']);
  });

  it('matches the membership status case-insensitively', async () => {
    expect(await roles([contact()], [membership({ status: 'active' })])).toEqual(['Billing Contact']);
  });

  it('drops a role whose membership has lapsed, even though the contact document is still Active', async () => {
    expect(await roles([contact()], [membership({ status: 'Expired' })])).toEqual([]);
  });

  it("drops a role whose contact is 'Pending', which the Key Contacts tab also omits", async () => {
    expect(await roles([contact({ status: 'Pending' })], [membership()])).toEqual([]);
  });

  it('treats an absent contact status as active, as the Key Contacts tab does', async () => {
    expect(await roles([contact({ status: undefined })], [membership()])).toEqual(['Billing Contact']);
  });

  it('matches the contact status case-insensitively', async () => {
    expect(await roles([contact({ status: 'ACTIVE' })], [membership()])).toEqual(['Billing Contact']);
  });

  it('keeps only the active half when one person holds an active and a pending role on live memberships', async () => {
    const held = await roles(
      [contact({ uid: 'kc-1', role: 'Billing Contact' }), contact({ uid: 'kc-2', role: 'Legal Contact', status: 'Pending' })],
      [membership()]
    );
    expect(held).toEqual(['Billing Contact']);
  });

  it('drops a role whose membership is absent from the org entirely', async () => {
    expect(await roles([contact({ membership_uid: 'm-unknown' })], [membership()])).toEqual([]);
  });

  it('drops a role it cannot attribute to any membership, rather than trusting it', async () => {
    expect(await roles([contact({ membership_uid: undefined })], [membership()])).toEqual([]);
  });

  it('reads the membership from `membership_uid`, the key the Key Contacts tab joins on', async () => {
    expect(await roles([contact({ project_membership_uid: undefined, membership_uid: 'm-active' })], [membership()])).toEqual(['Billing Contact']);
  });

  // The tab joins on membership_uid alone and drops a document without it. Honouring the newer key as a
  // fallback would earn a pill here for a document the tab omits — the disagreement this scoping closes.
  it('drops a role carrying only the newer project_membership_uid, which the tab would omit', async () => {
    expect(await roles([contact({ project_membership_uid: 'm-active', membership_uid: undefined })], [membership()])).toEqual([]);
  });

  it('keeps only the live half when one person holds roles on both a live and a lapsed membership', async () => {
    const held = await roles(
      [contact({ uid: 'kc-1', role: 'Billing Contact' }), contact({ uid: 'kc-2', role: 'Legal Contact', membership_uid: 'm-lapsed' })],
      [membership(), membership({ uid: 'm-lapsed', status: 'Expired' })]
    );
    expect(held).toEqual(['Billing Contact']);
  });

  it('dedupes a role the person holds on two separate live memberships', async () => {
    const held = await roles(
      [contact({ uid: 'kc-1' }), contact({ uid: 'kc-2', membership_uid: 'm-other' })],
      [membership(), membership({ uid: 'm-other', project_slug: 'lf', status: 'Active' })]
    );
    expect(held).toEqual(['Billing Contact']);
  });

  it('sorts the roles so the column renders the same order on every refetch', async () => {
    const held = await roles([contact({ uid: 'kc-1', role: 'Technical Contact' }), contact({ uid: 'kc-2', role: 'Authorized Signatory' })], [membership()]);
    expect(held).toEqual(['Authorized Signatory', 'Technical Contact']);
  });

  it('still lists the person for the pickers when every one of their roles was dropped', async () => {
    upstream([contact({ membership_uid: 'm-lapsed' })], [membership({ uid: 'm-lapsed', status: 'Expired' })]);

    const employees = await new OrgLensKeyContactsService().getEmployees(req, ORG);

    // Scoping removes the ROLE, not the person — the reassign pickers search the whole org.
    expect(employees).toHaveLength(1);
    expect(employees[0].email).toBe('dclarke@lfx-partner.example');
    expect(employees[0].roles).toEqual([]);
  });
});

describe('OrgLensKeyContactsService.getEmployees — a membership outage costs roles, not people', () => {
  it('still returns the employees when the membership read fails, with no roles', async () => {
    upstreamWithFailure('memberships', [contact()], [membership()]);

    const employees = await new OrgLensKeyContactsService().getEmployees(req, ORG);

    // The pickers search this list and replaceKeyContact reads it to choose PUT over create+delete, and
    // the directory folds this source in with allSettled — a rejection here would drop every
    // key-contact-only person out of the roster for the sake of a column.
    expect(employees).toHaveLength(1);
    expect(employees[0].email).toBe('dclarke@lfx-partner.example');
    expect(employees[0].roles).toEqual([]);
  });

  it('says so in the logs rather than failing quietly', async () => {
    upstreamWithFailure('memberships', [contact()], [membership()]);

    await new OrgLensKeyContactsService().getEmployees(req, ORG);

    expect(logger.warning).toHaveBeenCalledWith(req, 'get_org_key_contact_employees', expect.stringContaining('Membership read failed'), expect.anything());
  });

  it('still fails when the contacts themselves fail, since they are the read', async () => {
    upstreamWithFailure('contacts', [contact()], [membership()]);

    await expect(new OrgLensKeyContactsService().getEmployees(req, ORG)).rejects.toThrow('contacts upstream is down');
  });
});

describe('OrgLensKeyContactsService — a key-contact write drops the caller’s cached roster', () => {
  // The directory merges key contacts as one of its four sources, so a write changes the All Employees
  // roster and its Key Contact cells. Mirrors OrgLensBoardCommitteeService.invalidateCallerSeatCaches.
  beforeEach(() => {
    upstream([contact()], [membership()]);
    proxyRequestMock.mockResolvedValue({ uid: 'kc-new', role: 'Billing Contact', status: 'Active', email: 'new@lfx-partner.example' });
  });

  it('invalidates the directory cache after adding a contact', async () => {
    await new OrgLensKeyContactsService()
      .addKeyContact(req, ORG, 'cncf', { contactType: 'billing', email: 'new@lfx-partner.example', firstName: 'New', lastName: 'Person' } as never)
      .catch(() => undefined);

    expect(evictPerUserOrgFetch).toHaveBeenCalledWith('org-people-dir:v7:roster', 'tester', ORG);
    expect(invalidatePerUserCache).toHaveBeenCalledWith('org-people-dir:v7:roster', 'tester', ORG);
  });

  // Since #5539 the directory's live merge reads key contacts through OrgPeopleKeyContactsService, which
  // serves them from its own per-caller entry. Dropping only the directory would refill it from pre-write
  // assignments, so the source entry has to go with it — including its in-flight fill, or a read that
  // started before the write restores it.
  it('drops the key-contact source entry the directory reads through, not just the directory', async () => {
    await new OrgLensKeyContactsService()
      .addKeyContact(req, ORG, 'cncf', { contactType: 'billing', email: 'new@lfx-partner.example', firstName: 'New', lastName: 'Person' } as never)
      .catch(() => undefined);

    expect(evictPerUserOrgFetch).toHaveBeenCalledWith('org-people-kc:v1', 'tester', ORG);
    expect(invalidatePerUserCache).toHaveBeenCalledWith('org-people-kc:v1', 'tester', ORG);
  });

  it('evicts the in-flight fill as well as the stored entry', async () => {
    await new OrgLensKeyContactsService()
      .addKeyContact(req, ORG, 'cncf', { contactType: 'billing', email: 'new@lfx-partner.example', firstName: 'New', lastName: 'Person' } as never)
      .catch(() => undefined);

    // A merge that started before the write would otherwise be joined by the next read and write the
    // pre-write roster back after the delete.
    const evictOrder = evictPerUserOrgFetch.mock.invocationCallOrder[0];
    const deleteOrder = invalidatePerUserCache.mock.invocationCallOrder[0];
    expect(evictOrder).toBeLessThan(deleteOrder);
  });

  // upsertRow re-reads the indexer after the write has landed, so it can throw on a call that already
  // changed the role row. The roster must not survive that.
  it('still invalidates when the post-write reconcile throws', async () => {
    // The resolver is stubbed, so the reconcile's row read is the only query this call makes.
    fetchAllQueryResourcesMock.mockRejectedValue(new Error('indexer unavailable'));

    await expect(
      new OrgLensKeyContactsService().addKeyContact(req, ORG, 'cncf', {
        contactType: 'billing',
        email: 'new@lfx-partner.example',
        firstName: 'New',
        lastName: 'Person',
      } as never)
    ).rejects.toThrow();

    expect(invalidatePerUserCache).toHaveBeenCalledWith('org-people-dir:v7:roster', 'tester', ORG);
  });

  // A create-then-delete replace leaves the role holding both contacts in between, so one eviction
  // before the delete is not enough: a read that starts in that window caches the two-holder roster.
  it('invalidates again after the delete half of a create-then-delete replace', async () => {
    // Not in the org's contacts, so replaceKeyContact takes the create+delete path rather than the PUT.
    upstream([], [membership()]);
    proxyRequestMock.mockResolvedValue({ uid: 'kc-new', role: 'Billing Contact', status: 'Active', email: 'new@lfx-partner.example' });

    await new OrgLensKeyContactsService().replaceKeyContact(req, ORG, 'cncf', 'kc-old', {
      contactType: 'billing',
      email: 'new@lfx-partner.example',
      firstName: 'New',
      lastName: 'Person',
    } as never);

    // Each invalidation sweeps every scope, so count the rounds by one representative namespace.
    const rosterDrops = invalidatePerUserCache.mock.calls.filter((c) => (c as unknown as string[])[0] === 'org-people-dir:v7:roster').length;
    expect(rosterDrops).toBeGreaterThanOrEqual(2);
  });

  it('leaves the cache alone when the write itself fails', async () => {
    // removeKeyContact rejects before it reaches the invalidation when the contact is not on the row.
    await expect(new OrgLensKeyContactsService().removeKeyContact(req, ORG, 'cncf', 'kc-absent')).rejects.toThrow();

    expect(invalidatePerUserCache).not.toHaveBeenCalled();
    expect(evictPerUserOrgFetch).not.toHaveBeenCalled();
  });
});

describe('OrgLensKeyContactsService.replaceKeyContact — single-slot roles', () => {
  const body = {
    contactType: 'representative',
    email: 'new@lfx-partner.example',
    firstName: 'New',
    lastName: 'Person',
  } as never;
  const previous = contact({ uid: 'kc-old', role: 'Representative/Voting Contact', first_name: 'Old', last_name: 'Holder', email: 'old@lfx-partner.example' });
  const OLD = 'create:old@lfx-partner.example';
  const NEW = 'create:new@lfx-partner.example';

  interface StubOptions {
    snapshot?: KeyContactDoc;
    // member-service refuses the new contact outright (4xx).
    createFails?: boolean;
    // The new contact's POST ends without a definite refusal, so it may still land upstream.
    createUnconfirmedError?: Error;
    restoreFails?: boolean;
    // DELETE commits upstream but still reports an error.
    deleteFailsAfterCommit?: boolean;
    // DELETE fails and nothing is removed.
    deleteFailsNoop?: boolean;
    // The BFF stops waiting on the DELETE (transport timeout) while it is still in flight upstream.
    deleteTimesOutInFlight?: boolean;
    // The follow-up read cannot tell whether the contact exists.
    existenceCheckFails?: boolean;
  }

  // Records the order of writes; the create is rejected while the old holder is still present, as member-service does.
  function stubWrites(opts: StubOptions = {}): string[] {
    const writes: string[] = [];
    let oldHolderPresent = true;
    let reads = 0;
    proxyRequestWithResponseMock.mockImplementation(async () => {
      reads += 1;
      // The first read is the snapshot; later reads are the existence check after a failed DELETE.
      if (reads > 1 && opts.existenceCheckFails) throw new Error('indexer unavailable');
      if (reads > 1 && !oldHolderPresent) throw new MicroserviceError('not found', 404, 'NOT_FOUND');
      return { headers: { etag: '"1"' }, data: opts.snapshot ?? previous };
    });
    proxyRequestMock.mockImplementation(
      async (_req: unknown, _service: string, _path: string, method: string, params: { type?: string }, data?: { email?: string }) => {
        if (method === 'DELETE') {
          writes.push('delete');
          if (opts.deleteFailsNoop) throw new Error('upstream unavailable');
          if (opts.deleteTimesOutInFlight) throw new MicroserviceError('Request timeout after 30000ms', 408, 'TIMEOUT', { transportFailure: true });
          oldHolderPresent = false;
          if (opts.deleteFailsAfterCommit) throw new Error('post-commit failure');
          return undefined;
        }
        if (method === 'POST') {
          writes.push(`create:${data?.email}`);
          if (oldHolderPresent) throw new Error('Representative/Voting Contact is limited to 1 per membership');
          if (opts.createFails && data?.email === 'new@lfx-partner.example') throw new MicroserviceError('invalid email', 400, 'BAD_REQUEST');
          if (opts.createUnconfirmedError && data?.email === 'new@lfx-partner.example') throw opts.createUnconfirmedError;
          if (opts.restoreFails && data?.email === 'old@lfx-partner.example') throw new Error('restore failed');
          return { uid: 'kc-created', role: 'Representative/Voting Contact', status: 'Active', email: data?.email };
        }
        return { resources: params?.type === 'project_membership' ? [membership()] : [] };
      }
    );
    return writes;
  }

  function replace(): Promise<unknown> {
    return new OrgLensKeyContactsService().replaceKeyContact(req, ORG, 'cncf', 'kc-old', body);
  }

  function rosterDrops(): number {
    return invalidatePerUserCache.mock.calls.filter((c) => (c as unknown as string[])[0] === 'org-people-dir:v7:roster').length;
  }

  beforeEach(() => {
    fetchAllQueryResourcesMock.mockImplementation(async (_req: unknown, page: (token?: string) => Promise<{ resources?: unknown[] }>) => {
      const response = await page(undefined);
      return response.resources ?? [];
    });
  });

  it('removes the old holder before creating the new one so the role cap is not hit', async () => {
    const writes = stubWrites();

    const row = (await replace()) as { people: { personId: string }[] };

    expect(writes).toEqual(['delete', NEW]);
    expect(row.people.map((p) => p.personId)).toEqual(['kc-created']);
  });

  it('drops the cached roster again after the create, the final write', async () => {
    stubWrites();

    await replace();

    // After the delete and after the create.
    expect(rosterDrops()).toBeGreaterThanOrEqual(2);
    const lastDrop = invalidatePerUserCache.mock.invocationCallOrder.at(-1) ?? 0;
    const createOrder = proxyRequestMock.mock.invocationCallOrder[proxyRequestMock.mock.calls.findIndex((c) => c[3] === 'POST')];
    expect(lastDrop).toBeGreaterThan(createOrder);
  });

  it('restores the old holder and asks for a reload when the create fails', async () => {
    const writes = stubWrites({ createFails: true });

    await expect(replace()).rejects.toThrow(/restored under a new record.*Reload/);

    expect(writes).toEqual(['delete', NEW, OLD]);
  });

  it('asks for a reload when the create fails and the old holder cannot be restored', async () => {
    const writes = stubWrites({ createFails: true, restoreFails: true });

    await expect(replace()).rejects.toThrow(/may not have been restored.*Reload/);

    expect(writes).toEqual(['delete', NEW, OLD]);
  });

  it.each([
    ['times out in the BFF', new MicroserviceError('Request timeout after 30000ms', 408, 'TIMEOUT', { transportFailure: true })],
    ['loses its connection', new MicroserviceError('fetch failed', 503, 'NETWORK_ERROR', { transportFailure: true })],
    ['gets a gateway timeout', new MicroserviceError('Gateway Timeout', 504, 'GATEWAY_TIMEOUT')],
    ['gets a server error, which can follow a committed Salesforce insert', new MicroserviceError('creating key contact in Salesforce', 500, 'INTERNAL_ERROR')],
  ])('does not restore the old holder when the create %s, since the new contact may still land', async (_case, error) => {
    const writes = stubWrites({ createUnconfirmedError: error });

    await expect(replace()).rejects.toThrow(/may still have been added.*not restored.*Reload/);

    expect(writes).toEqual(['delete', NEW]);
    expect(rosterDrops()).toBeGreaterThanOrEqual(1);
  });

  it('refuses before deleting when the snapshot is too incomplete to restore', async () => {
    const writes = stubWrites({ snapshot: contact({ uid: 'kc-old', role: 'Representative/Voting Contact', first_name: 'Old', last_name: '', email: '' }) });

    await expect(replace()).rejects.toThrow(/record is incomplete/);

    expect(writes).toEqual([]);
  });

  it('restores from the first emails[] entry when the primary email is absent', async () => {
    const writes = stubWrites({ createFails: true, snapshot: { ...previous, email: undefined, emails: ['old@lfx-partner.example'] } });

    await expect(replace()).rejects.toThrow(/restored under a new record/);

    expect(writes).toEqual(['delete', NEW, OLD]);
  });

  it('keeps going when the DELETE errors after the old holder was removed', async () => {
    const writes = stubWrites({ deleteFailsAfterCommit: true });

    await expect(replace()).resolves.toBeDefined();

    expect(writes).toEqual(['delete', NEW]);
    expect(rosterDrops()).toBeGreaterThanOrEqual(1);
  });

  it('rethrows the DELETE error without creating when the old holder is still there', async () => {
    const writes = stubWrites({ deleteFailsNoop: true });

    await expect(replace()).rejects.toThrow('upstream unavailable');

    expect(writes).toEqual(['delete']);
  });

  it('asks for a reload when the DELETE times out, even though the contact still reads as present', async () => {
    const writes = stubWrites({ deleteTimesOutInFlight: true });

    await expect(replace()).rejects.toThrow(/could not be confirmed/);

    expect(writes).toEqual(['delete']);
    expect(rosterDrops()).toBeGreaterThanOrEqual(1);
  });

  it('asks for a reload when a failed DELETE cannot be confirmed either way', async () => {
    const writes = stubWrites({ deleteFailsAfterCommit: true, existenceCheckFails: true });

    await expect(replace()).rejects.toThrow(/could not be confirmed/);

    expect(writes).toEqual(['delete']);
    expect(rosterDrops()).toBeGreaterThanOrEqual(1);
  });
});
