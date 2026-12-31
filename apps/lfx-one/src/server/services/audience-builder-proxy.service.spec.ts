// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from 'vitest';

// Same pattern as access-check.service.spec.ts: the `@lfx-one/shared/*` alias is not wired into
// this app's vitest config, so runtime collaborators are mocked.
const { proxyRequest } = vi.hoisted(() => ({ proxyRequest: vi.fn() }));

vi.mock('./microservice-proxy.service', () => ({
  MicroserviceProxyService: class {
    public proxyRequest = proxyRequest;
  },
}));
vi.mock('./logger.service', () => ({
  logger: {
    startOperation: vi.fn(() => 0),
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    debug: vi.fn(),
    info: vi.fn(),
    sanitize: (v: unknown) => v,
  },
}));

import type { Request } from 'express';

import { MicroserviceError } from '../errors/microservice.error';

import { AUDIENCE_BUILDER_REQUEST_TIMEOUT_MS } from '@lfx-one/shared/constants';

import { AudienceBuilderProxyService, AudienceComposePartialError } from './audience-builder-proxy.service';
import { logger } from './logger.service';

const req = {} as unknown as Request;

/**
 * These pin the ADAPTER, which the component specs cannot: they mock the service, so a field
 * dropped here is invisible to them. Every case below is a field that upstream sends and this
 * mapping silently discarded — each one turned an unknown into a confident-looking answer.
 */
describe('AudienceBuilderProxyService wire mapping', () => {
  let service: AudienceBuilderProxyService;

  beforeEach(() => {
    proxyRequest.mockReset();
    service = new AudienceBuilderProxyService();
  });

  it("keeps upstream's reason a connection is unusable", async () => {
    // `hubspot_configured: false` covers BOTH "no credentials" and "a connection exists but
    // cannot produce a client". Dropping `detail` made the UI state the first for both, sending
    // an administrator to configure credentials that are already there.
    proxyRequest.mockResolvedValue({ hubspot_configured: false, detail: 'The HubSpot connection for this project is inactive.' });

    const caps = await service.getCapabilities(req, 'tlf');

    expect(caps.hubspotConfigured).toBe(false);
    expect(caps.detail, "upstream's remediation detail was dropped").toBe('The HubSpot connection for this project is inactive.');
  });

  // A hung upstream holds a socket and a request for the whole ceiling, and the page fires several
  // reads at once. `capabilities` answers one boolean about whether a connection row exists, so it
  // opts down. Everything else walks the HubSpot Marketing API -- `last-sent` was measured at 32s
  // at the limit the panel asks for -- and keeps the long ceiling, which is why that ceiling
  // exists: at 30s the call aborted mid-flight while upstream went on to answer 200.
  it('reads configuration on a shorter ceiling than a portal walk', async () => {
    proxyRequest.mockResolvedValue({ hubspot_configured: true });

    await service.getCapabilities(req, 'tlf');

    expect(proxyRequest.mock.calls.at(-1)?.at(7), 'a config read could hold a socket for two minutes').toEqual({ timeoutMs: 30_000 });
  });

  it('keeps the long ceiling on a call that walks the portal', async () => {
    proxyRequest.mockResolvedValue({ emails: [] });

    await service.getLastSent(req, 'tlf', 'Synthetic Summit', 'LF', 3);

    expect(proxyRequest.mock.calls.at(-1)?.at(7), 'a measured 32s read was put back on a 30s ceiling').toEqual({
      timeoutMs: AUDIENCE_BUILDER_REQUEST_TIMEOUT_MS,
    });
  });

  it('omits detail rather than carrying an empty string', async () => {
    proxyRequest.mockResolvedValue({ hubspot_configured: true, detail: '   ' });

    const caps = await service.getCapabilities(req, 'tlf');

    expect(caps.detail, 'a blank detail would render an empty banner line').toBeUndefined();
  });

  it('fails a malformed 2xx instead of reporting it as a verified empty result', async () => {
    // `lists ?? []` turned an unverifiable suppression read into a verified empty set, which
    // clears `suppressionFailed` and enables Compose without the exclusions the UI never
    // managed to confirm — the exact unsafe state the failure arm exists to prevent.
    proxyRequest.mockResolvedValue({});

    await expect(service.getSuppressionLists(req, 'tlf', 'LF', 'Synthetic Summit')).rejects.toThrow(/lists/);
  });

  it('asks for the registrants row only with an edition, and maps will_create', async () => {
    proxyRequest.mockResolvedValue({
      lists: [
        {
          key: 'current_registrants',
          label: 'Current registrants',
          list_id: '',
          name: 'S 2026 - Current Registrants',
          category: 'current_registrants',
          hubspot_url: '',
          will_create: true,
        },
        {
          key: 'lf_events_gdpr',
          label: 'GDPR',
          list_id: '201',
          name: 'GDPR',
          category: 'standard',
          hubspot_url: 'https://app.hubspot.com/l/201',
          will_create: false,
        },
      ],
    });

    const { lists, standardList } = await service.getSuppressionLists(req, 'tlf', '', '', 'Synthetic Summit 2026');
    expect(standardList, 'no standing list upstream means none exists yet').toBeUndefined();
    expect(proxyRequest.mock.calls.at(-1)?.[4]).toEqual({ registrants_event: 'Synthetic Summit 2026' });
    expect(lists[0].willCreate).toBe(true);
    expect(lists[1], 'a false will_create is left out, not carried as false').not.toHaveProperty('willCreate');

    await service.getSuppressionLists(req, 'tlf', '', '');
    expect(proxyRequest.mock.calls.at(-1)?.[4], 'an empty edition is a filter matching nothing, so it is omitted').toEqual({});
  });

  it("passes the project's standing standard list through, and drops one without an id", async () => {
    proxyRequest.mockResolvedValue({
      lists: [],
      standard_list: { list_id: '300', name: 'LFX Standard Suppressions - tlf', hubspot_url: 'https://app.hubspot.com/l/300', size: 42 },
    });

    const result = await service.getSuppressionLists(req, 'tlf', '', '');
    expect(result.standardList).toEqual({ listId: '300', name: 'LFX Standard Suppressions - tlf', hubspotUrl: 'https://app.hubspot.com/l/300', size: 42 });

    proxyRequest.mockResolvedValue({ lists: [], standard_list: { list_id: ' ', name: 'x', hubspot_url: '' } });
    const blank = await service.getSuppressionLists(req, 'tlf', '', '');
    expect(blank, 'a standing list with no id is no evidence it exists').not.toHaveProperty('standardList');
  });

  it('forwards the registrants edition on compose', async () => {
    proxyRequest.mockResolvedValue({
      master: { list_id: '900', name: 'Master', hubspot_url: 'https://app.hubspot.com/l/1' },
      source_list_ids: ['1'],
      recorded: false,
    });

    await service.composeMaster(req, 'tlf', { listIds: ['1'], excludeListIds: ['201'], currentRegistrantsEvent: 'Synthetic Summit 2026' });

    const [, , , , , body] = proxyRequest.mock.calls.at(-1) ?? [];
    expect(body).toMatchObject({ compose: { current_registrants_event: 'Synthetic Summit 2026' } });
  });

  // A 2xx compose means the master EXISTS, so an unusable reply is a do-not-retry partial, never a
  // plain error: the client lets an operator retry a plain error, and a retry composes a second
  // master list (the orphaned duplicates of the blank-portal-id incident).
  it('turns a compose reply missing its master into a partial, never a retryable error', async () => {
    // `{ master: {} }` rendered "Master list created" with no list id the operator could act on.
    proxyRequest.mockResolvedValue({ master: {}, source_list_ids: [] });

    const error = await service.composeMaster(req, 'tlf', { listIds: ['1'], excludeListIds: [], name: 'Requested' }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(AudienceComposePartialError);
    expect((error as AudienceComposePartialError).masterName, 'the requested name is the one to search by').toBe('Requested');
    expect((error as AudienceComposePartialError).master).toBeUndefined();
  });

  it('turns a compose whose master id is blank into a partial carrying the name to search by', async () => {
    // A blank string passes every null check and then reaches "Master list created" as a list
    // with nothing to open or search — the same unusable create, through a narrower door.
    proxyRequest.mockResolvedValue({ master: { list_id: '  ', name: 'M', hubspot_url: 'https://app.hubspot.com/l/1' }, source_list_ids: [] });

    const error = await service.composeMaster(req, 'tlf', { listIds: ['1'], excludeListIds: [] }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(AudienceComposePartialError);
    expect((error as AudienceComposePartialError).masterName).toBe('M');
    expect((error as AudienceComposePartialError).master, 'an unconfirmed master is never passed as a list').toBeUndefined();
  });

  it('turns a compose whose SUPPRESSION name is blank into a partial that keeps the master and orphans nothing', async () => {
    // The suppression object was passed through unchecked beside a validated master, so a
    // create with a blank suppression name still rendered as confirmed and actionable. On a 2xx
    // the suppression is the master's own exclusion list: it must never reach the ORPHAN banner,
    // which tells the operator to delete it.
    proxyRequest.mockResolvedValue({
      master: { list_id: '900', name: 'Master', hubspot_url: 'https://app.hubspot.com/l/1' },
      suppression: { list_id: '901', name: '', hubspot_url: 'https://app.hubspot.com/l/1' },
      source_list_ids: [],
    });

    const error = await service.composeMaster(req, 'tlf', { listIds: ['1'], excludeListIds: [] }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(AudienceComposePartialError);
    const partial = error as AudienceComposePartialError;
    expect(partial.master?.listId).toBe('900');
    expect(partial.masterName, 'never beside a confirmed master').toBeUndefined();
    expect(partial.suppression, "the master's suppression is not an orphan").toBeUndefined();
    expect(partial.suppressionName).toBeUndefined();
  });

  it('never passes a confirmed master without a name', async () => {
    proxyRequest.mockResolvedValue({ master: { list_id: '900', name: ' ', hubspot_url: '' }, source_list_ids: null });

    const named = await service.composeMaster(req, 'tlf', { listIds: ['1'], excludeListIds: [], name: 'Requested' }).catch((e: unknown) => e);
    expect((named as AudienceComposePartialError).master?.name, 'the requested name').toBe('Requested');

    const unnamed = await service.composeMaster(req, 'tlf', { listIds: ['1'], excludeListIds: [] }).catch((e: unknown) => e);
    expect((unnamed as AudienceComposePartialError).master?.name, 'the id when nothing else names it').toBe('list 900');
  });

  it('logs which field made a compose reply unusable', async () => {
    proxyRequest.mockResolvedValue({ master: { list_id: '900', name: 'Master', hubspot_url: '' } });

    await service.composeMaster(req, 'tlf', { listIds: ['1'], excludeListIds: [] }).catch(() => undefined);

    expect(logger.warning).toHaveBeenCalledWith(
      req,
      'audience_compose_master',
      expect.any(String),
      expect.objectContaining({ reason: expect.stringContaining('source_list_ids'), master_list_id: '900' })
    );
  });

  it('does NOT apply that strictness to the partial path', async () => {
    // The partial path runs inside a catch: throwing there would replace the orphan banner with
    // a generic error and destroy the one record of a list that already exists in the portal.
    // A blank name must be tolerated so the operator still gets the id and link.
    const err = new MicroserviceError('compose failed', 500, 'UPSTREAM', {
      errorBody: { suppression: { list_id: '901', name: '', hubspot_url: 'https://app.hubspot.com/l/1' } },
    });
    proxyRequest.mockRejectedValue(err);

    await expect(service.composeMaster(req, 'tlf', { listIds: ['1'], excludeListIds: [] })).rejects.toThrow(AudienceComposePartialError);
  });

  it("maps compose's optional suppression_list_ids, and leaves it out when upstream omits it", async () => {
    proxyRequest.mockResolvedValue({
      master: { list_id: '900', name: 'Master', hubspot_url: 'https://app.hubspot.com/l/1' },
      source_list_ids: ['1'],
      suppression_list_ids: ['300', '202', '9001'],
    });
    const result = await service.composeMaster(req, 'tlf', { listIds: ['1'], excludeListIds: ['201'] });
    expect(result.suppressionListIds).toEqual(['300', '202', '9001']);

    proxyRequest.mockResolvedValue({ master: { list_id: '900', name: 'Master', hubspot_url: 'https://app.hubspot.com/l/1' }, source_list_ids: ['1'] });
    const older = await service.composeMaster(req, 'tlf', { listIds: ['1'], excludeListIds: ['201'] });
    expect(older).not.toHaveProperty('suppressionListIds');
  });

  it('rethrows a 409 squatted-name conflict unchanged rather than as a compose partial', async () => {
    const err = MicroserviceError.fromMicroserviceResponse(
      409,
      'Conflict',
      { code: '409', message: 'a HubSpot list (id 4242) already uses the name "S 2026 - Current Registrants"; rename or remove it in HubSpot' },
      'LFX_V2_CAMPAIGN_SERVICE',
      '/x',
      'compose'
    );
    proxyRequest.mockRejectedValue(err);

    await expect(service.composeMaster(req, 'tlf', { listIds: ['1'], excludeListIds: ['201'] })).rejects.toBe(err);
    await expect(service.attachExisting(req, 'tlf', { briefId: 'brief-1', masterListId: '501', suppressionListIds: ['201'] })).rejects.toBe(err);
    expect(err.toResponse()['error']).toContain('rename or remove it in HubSpot');
  });

  it('forwards brief_id only when the caller supplied one', async () => {
    // A present-but-empty `brief_id` is a DIFFERENT request upstream: it reads it as an attach,
    // fails the brief lookup and 404s — refusing to create anything for an exploratory compose
    // that never asked to be attached to anything.
    proxyRequest.mockResolvedValue({ master: { list_id: '900', name: 'Master', hubspot_url: 'https://app.hubspot.com/l/1' }, source_list_ids: [] });

    await service.composeMaster(req, 'tlf', { listIds: ['1'], excludeListIds: [] });
    const [, , , , , withoutBrief] = proxyRequest.mock.calls[0];
    expect(withoutBrief.compose, 'an absent brief id must not become an empty one').not.toHaveProperty('brief_id');

    proxyRequest.mockClear();
    await service.composeMaster(req, 'tlf', { listIds: ['1'], excludeListIds: [], briefId: 'brief-1' });
    const [, , , , , withBrief] = proxyRequest.mock.calls[0];
    expect(withBrief.compose.brief_id).toBe('brief-1');
  });

  it('reports a compose as unattached when upstream never mentions recording', async () => {
    // THE OLD-UPSTREAM CASE, and the reason `recorded` is read rather than inferred from
    // `audience`. Goa ignores unknown body fields, so a campaign-service deployed before this
    // feature accepts `brief_id`, composes normally and answers without either field. Defaulting
    // to attached there would tell the operator a send is wired up to a list nothing points at.
    proxyRequest.mockResolvedValue({ master: { list_id: '900', name: 'Master', hubspot_url: 'https://app.hubspot.com/l/1' }, source_list_ids: ['1'] });

    const result = await service.composeMaster(req, 'tlf', { listIds: ['1'], excludeListIds: [], briefId: 'brief-1' });

    expect(result.recorded).toBe(false);
    expect(result.audience).toBeUndefined();
  });

  it('maps the recorded audience onto the row the UI gates staging on', async () => {
    proxyRequest.mockResolvedValue({
      master: { list_id: '900', name: 'Master', hubspot_url: 'https://app.hubspot.com/l/1' },
      source_list_ids: ['1'],
      recorded: true,
      audience: { id: 'aud-1', status: 'built', version: 3, platform_master_list_id: '900' },
    });

    const result = await service.composeMaster(req, 'tlf', { listIds: ['1'], excludeListIds: [], briefId: 'brief-1' });

    expect(result.recorded).toBe(true);
    // `briefId` comes from the REQUEST, not the response: upstream's recorded-audience object is
    // deliberately slim and carries no brief id, and the id sent is the one it attached to.
    expect(result.audience).toEqual({ id: 'aud-1', briefId: 'brief-1', platform: 'hubspot', platformMasterListId: '900', status: 'built', version: 3 });
  });

  it('refuses a recorded compose whose audience object is unusable', async () => {
    // `recorded: true` beside a rewritten `audience: {}` is the one combination that would render
    // "Audience attached" over a row with no id — an attachment the operator cannot verify or
    // undo, on a create that cannot be retried.
    proxyRequest.mockResolvedValue({
      master: { list_id: '900', name: 'Master', hubspot_url: 'https://app.hubspot.com/l/1' },
      source_list_ids: ['1'],
      recorded: true,
      audience: {},
    });

    // The master exists, so this is a do-not-retry partial, never a retryable error. Upstream
    // reported the attach, so no list is passed: the client must not call it "unattached".
    const error = await service.composeMaster(req, 'tlf', { listIds: ['1'], excludeListIds: [], briefId: 'brief-1' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AudienceComposePartialError);
    expect((error as AudienceComposePartialError).master).toBeUndefined();
    expect((error as AudienceComposePartialError).masterName).toBeUndefined();
    expect((error as AudienceComposePartialError).message).toContain('Refresh the campaign');
  });

  it('coerces an unrecognised recorded status to failed rather than trusting it', async () => {
    // `canStageEmail` admits only `built`. A status upstream never declared must not be able to
    // reach that gate by arriving as a string nobody checked.
    proxyRequest.mockResolvedValue({
      master: { list_id: '900', name: 'Master', hubspot_url: 'https://app.hubspot.com/l/1' },
      source_list_ids: ['1'],
      recorded: true,
      audience: { id: 'aud-1', status: 'enqueued', version: 1, platform_master_list_id: '900' },
    });

    const result = await service.composeMaster(req, 'tlf', { listIds: ['1'], excludeListIds: [], briefId: 'brief-1' });

    expect(result.audience?.status).toBe('failed');
  });

  it('carries a CONFIRMED master through the partial path', async () => {
    // The fifth shape: both lists exist and only the attach failed. Before it was recognised this
    // body fell through to a generic error, losing the link to a master list that is real and
    // usable — on the one partial where the operator's route out is that exact list.
    const err = new MicroserviceError('compose failed', 500, 'UPSTREAM', {
      errorBody: { master: { list_id: '900', name: 'Master', hubspot_url: 'https://app.hubspot.com/l/1' }, message: 'Lists created but not attached.' },
    });
    proxyRequest.mockRejectedValue(err);

    await expect(service.composeMaster(req, 'tlf', { listIds: ['1'], excludeListIds: [], briefId: 'brief-1' })).rejects.toMatchObject({
      master: { listId: '900', name: 'Master' },
    });
  });

  it('drops a partial master whose id is blank rather than linking to it', async () => {
    // Same rule the suppression arm follows, and it matters more here: this shape's whole message
    // is "the master EXISTS, attach it by hand", so a blank id sends the operator hunting for a
    // list that was never confirmed to exist.
    const err = new MicroserviceError('compose failed', 500, 'UPSTREAM', {
      errorBody: { master: { list_id: '  ', name: 'Master', hubspot_url: 'https://app.hubspot.com/l/1' }, master_name: 'Master' },
    });
    proxyRequest.mockRejectedValue(err);

    await expect(service.composeMaster(req, 'tlf', { listIds: ['1'], excludeListIds: [] })).rejects.toMatchObject({ master: undefined });
  });

  it('carries lists_unavailable so an unread selection is not an empty one', async () => {
    // Both list arrays arrive empty whether the send targeted nobody or the read failed. Without
    // this flag the UI renders "None recorded." for an outage — an unknown audience presented as
    // verified precedent for the operator's next send.
    proxyRequest.mockResolvedValue({
      emails: [
        {
          email_id: '55',
          email_name: 'Synthetic Summit Invite',
          hubspot_url: 'https://app.hubspot.com/x/55',
          included_lists: [],
          suppression_lists: [],
          lists_unavailable: true,
        },
      ],
    });

    const [email] = await service.getLastSent(req, 'tlf', 'Synthetic Summit', 'LF', 5);

    expect(email.listsUnavailable, 'a failed selection read was reported as an empty selection').toBe(true);
    expect(email.includedLists).toEqual([]);
  });

  it('leaves listsUnavailable unset for a send that genuinely targeted nothing', async () => {
    proxyRequest.mockResolvedValue({
      emails: [
        {
          email_id: '56',
          email_name: 'Synthetic Summit Recap',
          hubspot_url: 'https://app.hubspot.com/x/56',
          included_lists: [],
          suppression_lists: [],
        },
      ],
    });

    const [email] = await service.getLastSent(req, 'tlf', 'Synthetic Summit', 'LF', 5);

    expect(email.listsUnavailable, 'a genuinely empty selection was marked unreadable').toBeUndefined();
  });

  it('drops a hubspot_url that is not http(s) so it can never reach an [href]', async () => {
    proxyRequest.mockResolvedValue({
      emails: [
        {
          email_id: '57',
          email_name: 'Synthetic Summit Reminder',
          hubspot_url: 'javascript:alert(1)',
          included_lists: [{ list_id: '1', name: 'L', missing: false, hubspot_url: 'data:text/html,x' }],
          suppression_lists: [],
        },
      ],
    });

    const [email] = await service.getLastSent(req, 'tlf', 'Synthetic Summit', 'LF', 5);

    expect(email.hubspotUrl, 'a javascript: url survived the mapper').toBe('');
    expect(email.includedLists[0]?.hubspotUrl, 'a data: url survived the mapper').toBeUndefined();
  });

  // The link is not an identifying field: the list is found by its id and name. Upstream returns a
  // blank hubspot_url when the portal id is unknown, and failing on it reported a created master
  // as an error and invited the retry that orphaned a duplicate.
  it.each([
    ['blank', ''],
    ['non-http', 'javascript:void(0)'],
  ])('reports a created master with a %s link as created, without the link', async (_label, url) => {
    proxyRequest.mockResolvedValue({ master: { list_id: '900', name: 'Master', hubspot_url: url }, source_list_ids: [] });

    const result = await service.composeMaster(req, 'tlf', { listIds: ['1'], excludeListIds: [] });

    expect(result.master).toEqual({ listId: '900', name: 'Master', hubspotUrl: '', size: undefined });
  });

  it('posts an attach with the wire field names and maps the recorded audience', async () => {
    const req = {} as Request;
    proxyRequest.mockResolvedValue({
      master: { list_id: '501', name: 'Prospects', hubspot_url: 'https://app.hubspot.com/l/1' },
      suppression_list_ids: ['201'],
      audience: { id: 'aud-2', status: 'built', version: 1, platform_master_list_id: '501' },
    });

    const result = await service.attachExisting(req, 'tlf', { briefId: 'brief-1', masterListId: '501', suppressionListIds: ['201'] });

    const [, , path, method, , body] = proxyRequest.mock.calls[0];
    expect(path).toContain('/audience-builder/attach-existing');
    expect(method).toBe('POST');
    expect(body).toEqual({ attach: { brief_id: 'brief-1', master_list_id: '501', suppression_list_ids: ['201'] } });
    expect(result.audience.briefId).toBe('brief-1');
    expect(result.suppressionListIds).toEqual(['201']);
  });

  it('maps the standing standard suppression list and forwards the registrants edition', async () => {
    const req = {} as Request;
    proxyRequest.mockResolvedValue({
      master: { list_id: '501', name: 'Prospects', hubspot_url: 'https://app.hubspot.com/l/1' },
      suppression_list_ids: ['40000', '9001'],
      suppression: { list_id: '40000', name: 'LFX Standard Suppressions - tlf', hubspot_url: 'https://app.hubspot.com/l/2' },
      audience: { id: 'aud-4', status: 'built', version: 1, platform_master_list_id: '501' },
    });

    const result = await service.attachExisting(req, 'tlf', {
      briefId: 'brief-1',
      masterListId: '501',
      suppressionListIds: ['201', '202'],
      currentRegistrantsEvent: 'Synthetic Summit 2026',
    });

    const [, , , , , body] = proxyRequest.mock.calls[0];
    expect(body).toEqual({
      attach: { brief_id: 'brief-1', master_list_id: '501', suppression_list_ids: ['201', '202'], current_registrants_event: 'Synthetic Summit 2026' },
    });
    expect(result.suppressionListIds).toEqual(['40000', '9001']);
    expect(result.standardSuppression?.listId).toBe('40000');
    expect(result.standardSuppression?.name).toBe('LFX Standard Suppressions - tlf');
  });

  it('posts several include lists and maps them back onto the audience', async () => {
    const req = {} as Request;
    proxyRequest.mockResolvedValue({
      master: { list_id: '101', name: 'Registrants', hubspot_url: 'https://app.hubspot.com/l/1' },
      suppression_list_ids: ['201'],
      include_list_ids: ['101', '102'],
      audience: { id: 'aud-3', status: 'built', version: 1, platform_master_list_id: '101', include_list_ids: ['101', '102'] },
    });

    const result = await service.attachExisting(req, 'tlf', { briefId: 'brief-1', includeListIds: ['101', '102'], suppressionListIds: ['201'] });

    const [, , , , , body] = proxyRequest.mock.calls[0];
    expect(body).toEqual({ attach: { brief_id: 'brief-1', include_list_ids: ['101', '102'], suppression_list_ids: ['201'] } });
    expect(result.audience.includeListIds).toEqual(['101', '102']);
    expect(result.audience.platformMasterListId).toBe('101');
  });

  it('maps a list brief HubSpot link when upstream sends one', async () => {
    const req = {} as Request;
    proxyRequest.mockResolvedValue({
      emails: [
        {
          email_id: 'e1',
          email_name: 'Send',
          sent_at: '2026-01-01T00:00:00Z',
          hubspot_url: 'https://app.hubspot.com/l/2',
          included_lists: [{ list_id: '1', name: 'L', missing: false, hubspot_url: 'https://app.hubspot.com/contacts/1/objectLists/1/filters' }],
          suppression_lists: [],
        },
      ],
    });

    const [sent] = await service.getLastSent(req, 'tlf', 'Synthetic Summit', 'LF', 5);

    expect(sent?.includedLists[0]?.hubspotUrl).toContain('/objectLists/1/');
  });
});

describe('AudienceBuilderProxyService custom audiences', () => {
  let service: AudienceBuilderProxyService;

  beforeEach(() => {
    proxyRequest.mockReset();
    service = new AudienceBuilderProxyService();
  });

  const criteria = {
    cities: ['Seoul'],
    countries: [],
    contactLocation: true,
    eventRegistered: false,
    educationEnrolled: false,
    registeredFor: [],
    gateEventHistory: false,
    gateListId: '26716',
    propertyFilters: [{ property: 'industry', operator: 'is_any_of' as const, values: ['X'] }],
    speakers: { scope: 'current' as const, eventNames: ['OSS Korea 2026'] },
    ambassadors: false,
    educationTopics: ['Kubernetes'],
    pageViewUrls: [],
  };

  it('sends snake_case criteria and omits blank optional ids', async () => {
    proxyRequest.mockResolvedValue({ name: 'n', criteria: {}, branch_count: 3, warnings: [] });

    await service.previewCustom(req, 'tlf', { criteria });

    const [, , path, method, , body] = proxyRequest.mock.calls[0];
    expect(path).toBe('/projects/tlf/audience-builder/custom/preview');
    expect(method).toBe('POST');
    expect(body.custom.criteria).toMatchObject({
      contact_location: true,
      gate_list_id: '26716',
      property_filters: [{ property: 'industry', operator: 'is_any_of', values: ['X'] }],
    });
    expect(body.custom.criteria.speakers).toEqual({ scope: 'current', event_names: ['OSS Korea 2026'] });
    expect(body.custom).not.toHaveProperty('name');
    expect(body.custom.criteria.education_topics).toEqual(['Kubernetes']);
    expect(body.custom.criteria, 'no topic property is sent unless the operator picked one').not.toHaveProperty('education_topic_property');
  });

  it('maps similar lists, dropping one with no id and an unknown recommendation', async () => {
    proxyRequest.mockResolvedValue({
      criteria: {},
      questions: [],
      notes: [],
      similar: [
        {
          list: { list_id: '411', name: '25Q3 - Seoul - Mailable Contacts', hubspot_url: 'https://app.hubspot.com/x/411' },
          recommendation: 'update',
          reason: 'older',
        },
        { list: { list_id: '', name: 'blank' }, recommendation: 'reuse' },
        { list: { list_id: '412', name: 'Seoul Meetup', hubspot_url: 'https://app.hubspot.com/x/412' }, recommendation: 'maybe' },
      ],
    });

    const out = await service.interpretCustom(req, 'tlf', { request: 'Seoul' });

    expect(out.similar.map((s) => s.list.listId)).toEqual(['411', '412']);
    expect(out.similar[0].recommendation).toBe('update');
    expect(out.similar[1].recommendation).toBeUndefined();
  });

  it('maps an interpretation, defaulting every array', async () => {
    proxyRequest.mockResolvedValue({
      criteria: { cities: ['Seoul'], contact_location: true, gate_list_id: '26716' },
      brand_short: 'LF',
      gate: { list_id: '26716', name: 'LF Master-list', hubspot_url: 'javascript:alert(1)' },
      questions: [{ id: 'mailability', question: 'Gate?', options: ['a', 'b'] }],
      notes: [],
    });

    const out = await service.interpretCustom(req, 'tlf', { request: 'Seoul', answers: [{ answer: 'a' }] });

    expect(proxyRequest.mock.calls[0][5]).toEqual({ request: 'Seoul', answers: [{ answer: 'a' }] });
    expect(out.criteria.countries).toEqual([]);
    expect(out.criteria.propertyFilters).toEqual([]);
    expect(out.criteria.eventRegistered).toBe(false);
    expect(out.gate?.hubspotUrl, 'a non-http link is dropped').toBe('');
    expect(out.questions[0].why).toBeUndefined();
  });

  // Upstream answered 2xx, so the list exists: an unusable reply is a do-not-retry partial, never a
  // plain error the client would let the operator retry into a second list.
  it.each([['no id', { list_id: '', name: 'Seoul', hubspot_url: 'https://app.hubspot.com/x' }]])(
    'turns a created list with %s into a partial carrying its name',
    async (_label, wire) => {
      proxyRequest.mockResolvedValue(wire);

      const error = await service.createCustom(req, 'tlf', { criteria }).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(AudienceComposePartialError);
      expect((error as AudienceComposePartialError).masterName).toBe('Seoul');
    }
  );

  it('reads the master lists, and plans a brand master by its brand', async () => {
    proxyRequest.mockResolvedValueOnce({
      lists: [{ list_id: '26716', name: '26Q2 - The Linux Foundation - Master-list', hubspot_url: 'https://app.hubspot.com/x/26716' }],
    });
    const lists = await service.listMasterLists(req, 'tlf');
    expect(lists).toEqual([
      { listId: '26716', name: '26Q2 - The Linux Foundation - Master-list', size: undefined, hubspotUrl: 'https://app.hubspot.com/x/26716' },
    ]);
    expect(proxyRequest.mock.calls[0]?.[2]).toContain('audience-builder/master-lists');

    proxyRequest.mockResolvedValueOnce({
      brand: 'PyTorch',
      name: '26Q4 - PyTorch - Master-list',
      ready: true,
      components: [
        {
          role: 'opt-in',
          required: true,
          probe: 'Opt-In Contacts For LF newsletter or LF Events or PyTorch',
          list: { list_id: '26794', name: 'Opt-in', hubspot_url: 'https://app.hubspot.com/x/26794' },
        },
        { role: 'education', required: false, probe: 'All Education Enrolled' },
        { role: 'something-new', required: false, probe: 'x' },
      ],
    });
    const plan = await service.planBrandMaster(req, 'tlf', 'PyTorch');
    expect(proxyRequest.mock.calls[1]?.[2]).toContain('audience-builder/master-lists/plan');
    expect(proxyRequest.mock.calls[1]?.[4]).toEqual({ brand: 'PyTorch' });
    expect(plan.name).toBe('26Q4 - PyTorch - Master-list');
    expect(plan.ready).toBe(true);
    expect(plan.existing).toBeUndefined();
    expect(
      plan.components.map((c) => c.role),
      'an unknown role is dropped, never shown under a wrong label'
    ).toEqual(['opt-in', 'education']);
    expect(plan.components[0].list?.listId).toBe('26794');
    expect(plan.components[1].list).toBeUndefined();
  });

  it('creates a brand master, and turns an unconfirmed create into a do-not-retry partial by name', async () => {
    const plan = { brand: 'PyTorch', name: '26Q4 - PyTorch - Master-list', ready: true, components: [] };
    proxyRequest.mockResolvedValueOnce({ list: { list_id: '7777', name: plan.name, hubspot_url: 'https://app.hubspot.com/x/7777' }, created: true, plan });
    const result = await service.createBrandMaster(req, 'tlf', 'PyTorch');
    expect(proxyRequest.mock.calls[0]?.[3]).toBe('POST');
    expect(proxyRequest.mock.calls[0]?.[5]).toEqual({ brand: 'PyTorch' });
    expect(result.created).toBe(true);
    expect(result.list.listId).toBe('7777');
    expect(result.plan.name).toBe(plan.name);

    proxyRequest.mockRejectedValueOnce(
      new MicroserviceError('unconfirmed', 500, 'UPSTREAM', { errorBody: { code: '500', message: 'do not retry', master_name: plan.name } })
    );
    const error = await service.createBrandMaster(req, 'tlf', 'PyTorch').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AudienceComposePartialError);
    expect((error as AudienceComposePartialError).masterName).toBe(plan.name);

    proxyRequest.mockResolvedValueOnce({ list: { list_id: '  ', name: plan.name, hubspot_url: '' }, created: true, plan });
    const blank = await service.createBrandMaster(req, 'tlf', 'PyTorch').catch((e: unknown) => e);
    expect(blank, 'a 2xx with no usable id is a list that exists: never a retry').toBeInstanceOf(AudienceComposePartialError);
    expect((blank as AudienceComposePartialError).masterName).toBe(plan.name);

    proxyRequest.mockResolvedValueOnce({ list: { list_id: '7777', name: plan.name, hubspot_url: '' }, created: true });
    const noPlan = await service.createBrandMaster(req, 'tlf', 'PyTorch').catch((e: unknown) => e);
    expect(noPlan, 'a 2xx missing its plan is still a list that exists: never a plain error').toBeInstanceOf(AudienceComposePartialError);
    expect((noPlan as AudienceComposePartialError).masterName).toBe(plan.name);
  });

  it('reports a created custom list with a non-http link as created, without the link', async () => {
    proxyRequest.mockResolvedValue({ list_id: '7', name: 'Seoul', hubspot_url: 'javascript:alert(1)' });

    const list = await service.createCustom(req, 'tlf', { criteria });

    expect(list).toEqual({ listId: '7', name: 'Seoul', hubspotUrl: '', size: undefined });
  });

  it('names a malformed create by the requested name when the reply carries none', async () => {
    proxyRequest.mockResolvedValue(null);

    const error = await service.createCustom(req, 'tlf', { criteria, name: 'My list' }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(AudienceComposePartialError);
    expect((error as AudienceComposePartialError).masterName).toBe('My list');
  });

  // A dropped filter or scope would widen the audience the operator then creates, so an unknown
  // criteria enum fails the reply instead.
  it.each([
    ['operator', { property_filters: [{ property: 'jobtitle', operator: 'is_like', values: ['x'] }] }, /property_filters.operator/],
    ['speaker scope', { speakers: { scope: 'future', event_names: [] } }, /speakers.scope/],
  ])('refuses an unknown upstream %s rather than dropping it', async (_label, criteria, field) => {
    proxyRequest.mockResolvedValue({ criteria, questions: [], notes: [] });

    await expect(service.interpretCustom(req, 'tlf', { request: 'x' })).rejects.toThrow(field);
  });

  it('drops a planned event with no name and malformed questions', async () => {
    proxyRequest.mockResolvedValue({
      criteria: {},
      questions: [{ id: 'ok', question: 'Gate?', options: ['a', 2] }, { question: 'no id' }, { id: 'bad', question: 'x', options: 'nope' }, null],
      notes: [],
      event: { brand_short: 'X', event_dates: 'not-an-array' },
    });

    const out = await service.interpretCustom(req, 'tlf', { request: 'x' });

    expect(out.event, 'the tab reads the event name; one without it is no event').toBeUndefined();
    expect(out.questions).toEqual([{ id: 'ok', question: 'Gate?', why: undefined, options: ['a'] }]);
  });

  it('turns an unconfirmed create into a partial carrying the name', async () => {
    proxyRequest.mockRejectedValue(
      new MicroserviceError('boom', 500, 'UPSTREAM', { errorBody: { code: '500', message: 'unconfirmed', master_name: 'Seoul test' } })
    );

    const error = await service.createCustom(req, 'tlf', { criteria }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(AudienceComposePartialError);
    expect((error as AudienceComposePartialError).masterName).toBe('Seoul test');
  });

  it('forwards the event name to QA and keeps the current-registrants check when it ran', async () => {
    const check = { verdict: 'PASS', findings: [] };
    proxyRequest.mockResolvedValue({
      needs_disambiguation: false,
      list_id: '1',
      name: 'm',
      checks: {
        signal_mapping: check,
        suppression: { ...check, applied_gdpr: true, applied_opt_out: true },
        exclusion_completeness: { ...check, exclusion_count: 1 },
        current_registrants: { verdict: 'FAIL', findings: [] },
      },
      overall: 'FAIL',
    });

    const out = await service.runQa(req, 'tlf', { listRef: '1', eventName: 'KubeCon Japan 2026' });

    expect(proxyRequest.mock.calls[0][5]).toMatchObject({ event_name: 'KubeCon Japan 2026' });
    expect(out.needsDisambiguation === false && out.checks.currentRegistrants?.verdict).toBe('FAIL');
  });

  // lfx-v2-campaign-service#244.
  it('forwards the stage as campaign-service spells it, and keeps a NOT APPLICABLE check with its note', async () => {
    const check = { verdict: 'PASS', findings: [] };
    const note = 'Not applicable to a Post-Event send: this edition attendees are its intended audience.';
    proxyRequest.mockResolvedValueOnce({
      needs_disambiguation: false,
      list_id: '1',
      name: 'L',
      checks: {
        signal_mapping: check,
        suppression: { ...check, applied_gdpr: true, applied_opt_out: true },
        exclusion_completeness: { ...check, exclusion_count: 1 },
        current_registrants: { verdict: 'NOT APPLICABLE', findings: [], note },
      },
      overall: 'PASS',
    });

    const out = await service.runQa(req, 'tlf', { listRef: '1', eventName: 'KubeCon Japan 2026', stage: 'Post-Event' });

    expect(proxyRequest.mock.calls[0][5]).toMatchObject({ event_name: 'KubeCon Japan 2026', stage: 'Post-Event' });
    expect(out.needsDisambiguation === false && out.checks.currentRegistrants).toEqual({ verdict: 'NOT APPLICABLE', findings: [], note });
  });

  it('sends no stage when the request has none', async () => {
    proxyRequest.mockResolvedValueOnce({ needs_disambiguation: true, candidates: [] });

    await service.runQa(req, 'tlf', { listRef: '1' });

    expect(proxyRequest.mock.calls[0][5]).not.toHaveProperty('stage');
  });
});

describe('AudienceBuilderProxyService end-to-end test fields', () => {
  let service: AudienceBuilderProxyService;

  beforeEach(() => {
    proxyRequest.mockReset();
    service = new AudienceBuilderProxyService();
  });

  it("maps the hidden count, and each prior send's subject and match reason", async () => {
    proxyRequest.mockResolvedValueOnce({ event: { event_name: 'E' }, lists: [], missing_signals: [], hidden: 5 });
    const discovered = await service.discover(req, 'tlf', 'https://events.example.org/e');
    expect(discovered.result.hidden).toBe(5);

    proxyRequest.mockResolvedValueOnce({
      emails: [
        {
          email_id: '1',
          email_name: 'N',
          hubspot_url: 'https://app.hubspot.com/x',
          included_lists: [],
          suppression_lists: [],
          subject: 'S',
          match_reason: 'brand_only',
        },
      ],
    });
    const sent = await service.getLastSent(req, 'tlf', 'E', '', 3);
    expect(sent[0]).toMatchObject({ subject: 'S', matchReason: 'brand_only' });
  });

  it('maps the event an event audience was planned from', async () => {
    proxyRequest.mockResolvedValue({
      criteria: {},
      questions: [],
      notes: [],
      similar: [],
      event: { event_name: 'E', brand_short: 'AAIF', event_dates: ['2026-09-10'] },
    });

    const out = await service.interpretCustom(req, 'tlf', { request: 'x', eventUrl: 'https://events.example.org/e' });

    expect(out.event).toEqual({ eventName: 'E', brandShort: 'AAIF', eventDates: ['2026-09-10'] });
  });
});

/**
 * The describe adapter: a status upstream adds later must not reach the UI as a state it has no
 * copy for, and an absent size must stay absent rather than become 0.
 */
describe('AudienceBuilderProxyService list descriptions', () => {
  let service: AudienceBuilderProxyService;

  beforeEach(() => {
    proxyRequest.mockReset();
    service = new AudienceBuilderProxyService();
  });

  it('posts the ids to lists/describe and maps every field', async () => {
    proxyRequest.mockResolvedValue({
      lists: [
        {
          list_id: '31764',
          name: 'AGNTCon + MCPCon Japan 2026 - Current Registrants',
          size: 914,
          processing_type: 'DYNAMIC',
          hubspot_url: 'https://app.hubspot.com/contacts/1/objectLists/31764/filters',
          status: 'described',
          summary: 'Contacts matching one rule: registered for an event.',
          match: 'any',
          groups: [{ conditions: ['Registered for an event where event name is “AGNTCon + MCPCon Japan 2026”'] }],
          complete: true,
        },
      ],
    });

    const lists = await service.describeLists(req, 'tlf', ['31764']);

    const call = proxyRequest.mock.calls[0];
    expect(call[2]).toBe('/projects/tlf/audience-builder/lists/describe');
    expect(call[3]).toBe('POST');
    expect(call[5]).toEqual({ list_ids: ['31764'] });
    expect(lists).toEqual([
      {
        listId: '31764',
        name: 'AGNTCon + MCPCon Japan 2026 - Current Registrants',
        size: 914,
        processingType: 'DYNAMIC',
        hubspotUrl: 'https://app.hubspot.com/contacts/1/objectLists/31764/filters',
        status: 'described',
        summary: 'Contacts matching one rule: registered for an event.',
        match: 'any',
        groups: [{ conditions: ['Registered for an event where event name is “AGNTCon + MCPCon Japan 2026”'] }],
        complete: true,
      },
    ]);
  });

  it('reads an unknown status as unreadable, keeps an absent size absent and drops a non-http link', async () => {
    proxyRequest.mockResolvedValue({ lists: [{ list_id: '9', status: 'archived', hubspot_url: 'javascript:alert(1)', groups: [{}] }] });

    const [list] = await service.describeLists(req, 'tlf', ['9']);

    expect(list.status).toBe('unreadable');
    expect(list.size).toBeUndefined();
    expect(list.hubspotUrl).toBe('');
    expect(list.match).toBe('any');
    expect(list.groups).toEqual([{ conditions: [] }]);
    expect(list.complete).toBe(false);
  });
});

describe('AudienceBuilderProxyService newsletter brands and issues', () => {
  let service: AudienceBuilderProxyService;

  beforeEach(() => {
    proxyRequest.mockReset();
    service = new AudienceBuilderProxyService();
  });

  it('reads the upcoming events and maps every wire field', async () => {
    proxyRequest.mockResolvedValue({
      stale: true,
      events: [
        {
          id: '31',
          name: ' Synthetic Summit Japan ',
          url: 'https://events.example.org/synthetic-summit-japan/',
          start_date: '2027-03-09',
          end_date: '2027-03-11',
          city: 'Tokyo',
          country: 'Japan',
          virtual: false,
        },
        { id: '12', name: 'Build Day', url: 'https://events.example.org/build-day/', virtual: true },
      ],
    });

    const result = await service.getUpcomingEvents(req, 'tlf');

    const call = proxyRequest.mock.calls[0];
    expect(call[2]).toBe('/projects/tlf/audience-builder/events');
    expect(call[3]).toBe('GET');
    expect(result).toEqual({
      stale: true,
      events: [
        {
          id: '31',
          name: 'Synthetic Summit Japan',
          url: 'https://events.example.org/synthetic-summit-japan/',
          startDate: '2027-03-09',
          endDate: '2027-03-11',
          city: 'Tokyo',
          country: 'Japan',
          virtual: false,
        },
        { id: '12', name: 'Build Day', url: 'https://events.example.org/build-day/', virtual: true },
      ],
    });
  });

  it('drops an upcoming event it could not show or draft from, and a malformed date', async () => {
    proxyRequest.mockResolvedValue({
      events: [
        { id: '1', name: '   ', url: 'https://events.example.org/unnamed/' },
        { id: '2', name: 'No Page Day', url: 'javascript:alert(1)' },
        { id: '3', name: 'Odd Date Day', url: 'https://events.example.org/odd/', start_date: '2027/03/09', city: '  ' },
      ],
    });

    const result = await service.getUpcomingEvents(req, 'tlf');

    expect(result).toEqual({ stale: false, events: [{ id: '3', name: 'Odd Date Day', url: 'https://events.example.org/odd/', virtual: false }] });
  });

  it('answers no upcoming events when upstream sends none', async () => {
    proxyRequest.mockResolvedValue({});

    expect(await service.getUpcomingEvents(req, 'tlf')).toEqual({ events: [], stale: false });
  });

  it('reads newsletter-brands and maps every wire field', async () => {
    proxyRequest.mockResolvedValue({
      brands: [
        {
          brand: 'Synthetic Foundation',
          latest_email_name: 'Synthetic Foundation Newsletter - October 2026',
          latest_sent_at: '2026-10-07T15:00:00Z',
          issues: 4,
        },
      ],
    });

    const brands = await service.getNewsletterBrands(req, 'tlf');

    const call = proxyRequest.mock.calls[0];
    expect(call[2]).toBe('/projects/tlf/audience-builder/newsletter-brands');
    expect(call[3]).toBe('GET');
    expect(brands).toEqual([
      { brand: 'Synthetic Foundation', latestEmailName: 'Synthetic Foundation Newsletter - October 2026', latestSentAt: '2026-10-07T15:00:00Z', issues: 4 },
    ]);
  });

  it('drops a blank brand and defaults the fields upstream left out', async () => {
    proxyRequest.mockResolvedValue({
      brands: [{ brand: '   ', latest_email_name: 'Unnamed Newsletter', issues: 2 }, { brand: 'Synthetic Project' }],
    });

    const brands = await service.getNewsletterBrands(req, 'tlf');

    expect(brands, 'a blank brand would render an empty picker row').toEqual([{ brand: 'Synthetic Project', latestEmailName: '', issues: 0 }]);
  });

  it('answers an empty list when upstream sends no brands', async () => {
    proxyRequest.mockResolvedValue({});

    expect(await service.getNewsletterBrands(req, 'tlf')).toEqual([]);
  });

  it('reads brand-newsletters with the brand and limit as query params and maps the rows', async () => {
    proxyRequest.mockResolvedValue({
      emails: [
        {
          email_id: '9001',
          email_name: 'Synthetic Foundation Newsletter - October 2026',
          subject: 'October news',
          sent_at: '2026-10-07T15:00:00Z',
          hubspot_url: 'https://app.hubspot.com/email/1/details/9001',
          source_url: 'https://example.org/newsletter/october',
          included_lists: [{ list_id: '11', name: 'Synthetic Subscribers', size: 120 }],
          suppression_lists: [{ list_id: '12', name: 'Synthetic Unsubscribed', size: 7 }],
          header_image: { src: 'https://f.hubspotusercontent10.net/hubfs/1/header.png', alt: ' Synthetic Foundation ', link: 'https://example.org/' },
          body_images: [
            { src: 'https://f.hubspotusercontent10.net/hubfs/1/keynote.png', alt: ' Keynote ', link: 'https://example.org/keynote', position: 0.25 },
            { src: 'javascript:alert(1)', position: 0.5 },
            { src: 'https://f.hubspotusercontent10.net/hubfs/1/team.png', position: 7 },
          ],
        },
      ],
    });

    const emails = await service.getBrandNewsletters(req, 'tlf', 'Synthetic Foundation', 3);

    const call = proxyRequest.mock.calls[0];
    expect(call[2]).toBe('/projects/tlf/audience-builder/brand-newsletters');
    expect(call[3]).toBe('GET');
    expect(call[4], 'the brand and limit must travel as query params, not a body').toEqual({ brand: 'Synthetic Foundation', limit: 3 });
    expect(emails).toHaveLength(1);
    expect(emails[0]).toMatchObject({
      emailId: '9001',
      emailName: 'Synthetic Foundation Newsletter - October 2026',
      subject: 'October news',
      sentAt: '2026-10-07T15:00:00Z',
      hubspotUrl: 'https://app.hubspot.com/email/1/details/9001',
      sourceUrl: 'https://example.org/newsletter/october',
    });
    expect(emails[0].headerImage, "the newest issue's header image is what the next issue keeps or replaces").toEqual({
      src: 'https://f.hubspotusercontent10.net/hubfs/1/header.png',
      alt: 'Synthetic Foundation',
      link: 'https://example.org/',
    });
    expect(emails[0].bodyImages, "the newest issue's content images, slot N at index N-1: an unusable src keeps its slot, not its address").toEqual([
      { src: 'https://f.hubspotusercontent10.net/hubfs/1/keynote.png', alt: 'Keynote', link: 'https://example.org/keynote', position: 0.25 },
      { src: '', position: 0.5 },
      { src: 'https://f.hubspotusercontent10.net/hubfs/1/team.png', position: 1 },
    ]);
    expect(emails[0].includedLists.map((list) => list.listId)).toEqual(['11']);
    expect(emails[0].suppressionLists.map((list) => list.listId)).toEqual(['12']);
    expect(emails[0].listsUnavailable).toBeUndefined();
  });

  it('drops an unusable link, defaults a missing send date and keeps the lists-unavailable flag', async () => {
    proxyRequest.mockResolvedValue({
      emails: [
        {
          email_id: '9002',
          email_name: 'Synthetic Foundation Newsletter - September 2026',
          hubspot_url: 'javascript:alert(1)',
          source_url: 'ftp://example.org/x',
          header_image: { src: 'javascript:alert(1)', alt: 'x' },
          lists_unavailable: true,
        },
      ],
    });

    const [email] = await service.getBrandNewsletters(req, 'tlf', 'Synthetic Foundation', 3);

    expect(email.hubspotUrl, 'a non-http link reached an [href]').toBe('');
    expect(email.sourceUrl).toBeUndefined();
    expect(email.headerImage, 'a non-http header src would reach an <img src>').toBeUndefined();
    expect(email.bodyImages, 'an issue with no content images has no slots').toBeUndefined();
    expect(email.sentAt).toBe('');
    expect(email.subject).toBeUndefined();
    expect(email.includedLists).toEqual([]);
    expect(email.suppressionLists).toEqual([]);
    expect(email.listsUnavailable, 'a failed list read rendered as "None recorded"').toBe(true);
  });

  it("keeps a list's unresolved flag: a failed read is not a list to reuse", async () => {
    proxyRequest.mockResolvedValue({
      emails: [
        {
          email_id: '9003',
          email_name: 'Synthetic Foundation Newsletter - August 2026',
          hubspot_url: '',
          included_lists: [{ list_id: '11', name: 'Synthetic Subscribers', missing: false, unresolved: true }],
          suppression_lists: [{ list_id: '12', name: 'Synthetic Unsubscribed', missing: false, unresolved: false }],
        },
      ],
    });

    const [email] = await service.getBrandNewsletters(req, 'tlf', 'Synthetic Foundation', 3);

    expect(email.includedLists[0].unresolved).toBe(true);
    expect(email.suppressionLists[0].unresolved).toBeUndefined();
  });
});
