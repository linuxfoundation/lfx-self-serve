// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it, vi } from 'vitest';

vi.mock('./microservice-proxy.service', () => ({ MicroserviceProxyService: class {} }));

const { MicroserviceError } = await import('../errors');
const { MyCompanyCodesService } = await import('./my-company-codes.service');

const code = (registerUrl: string) => ({
  event_uid: 'Uid1',
  event_name: 'Acme Summit 2027',
  start: '2027-03-01',
  discount: { method: 'percent', value: 100 },
  expires_at: '2027-02-01',
  company_name: 'Acme Corp',
  register_url: registerUrl,
});

const serviceAnswering = (answer: () => Promise<unknown>) => new MyCompanyCodesService({ proxyRequest: vi.fn(answer) as never });

describe('MyCompanyCodesService', () => {
  it('rebuilds the register path on this app, whatever host the answer names', async () => {
    const service = serviceAnswering(async () => ({ codes: [code('https://elsewhere.example/events/acme-summit/register?code=AB%2012&next=x')] }));
    await expect(service.list({} as never)).resolves.toEqual([
      expect.objectContaining({ companyName: 'Acme Corp', registerPath: '/events/acme-summit/register?code=AB%2012' }),
    ]);
  });

  it('keeps a register URL built from an event ID, case kept', async () => {
    const service = serviceAnswering(async () => ({ codes: [code('https://lfx.example/events/a0AMockEventId0001/register?code=AB12')] }));
    await expect(service.list({} as never)).resolves.toEqual([expect.objectContaining({ registerPath: '/events/a0AMockEventId0001/register?code=AB12' })]);
  });

  it.each(['https://lfx.example/login?code=x', '/events/acme-summit/register', ''])('drops a code whose register URL is %j', async (url) => {
    await expect(serviceAnswering(async () => ({ codes: [code(url)] })).list({} as never)).resolves.toEqual([]);
  });

  it('is empty while the route is not released, and fails on an outage', async () => {
    const upstream = (status: number) => async () => {
      throw MicroserviceError.fromMicroserviceResponse(status, 'x', {}, 'api_client_service', '/me/company-codes', 'op');
    };
    await expect(serviceAnswering(upstream(404)).list({} as never)).resolves.toEqual([]);
    await expect(serviceAnswering(upstream(503)).list({} as never)).rejects.toMatchObject({ statusCode: 503 });
  });
});
