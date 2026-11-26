import { describe, it, expect, beforeEach, afterEach, jest } from '@jest/globals';
import { SaasTools } from '../../src/tools/saas-tools.js';

describe('SaasTools V2 /saas/* routes', () => {
  let saasTools: SaasTools;
  let makeRequest: jest.Mock;
  const envBackup = process.env.GHL_COMPANY_ID;

  beforeEach(() => {
    delete process.env.GHL_COMPANY_ID;
    makeRequest = jest.fn(async () => ({ success: true, data: {} }));
    saasTools = new SaasTools({
      getConfig: () => ({
        accessToken: 'test',
        baseUrl: 'https://services.leadconnectorhq.com',
        version: '2021-07-28',
        locationId: 'default_location',
      }),
      makeRequest,
    } as any);
  });

  afterEach(() => {
    if (envBackup === undefined) delete process.env.GHL_COMPANY_ID;
    else process.env.GHL_COMPANY_ID = envBackup;
  });

  it('never uses the deprecated /saas-api/public-api prefix', async () => {
    const calls: Array<[string, Record<string, unknown>]> = [
      ['get_saas_locations', { companyId: 'c1', customerId: 'cus', subscriptionId: 'sub' }],
      ['list_saas_locations_by_company', { companyId: 'c1' }],
      ['get_saas_subscription', { companyId: 'c1', locationId: 'l1' }],
      ['get_saas_agency_plans', { companyId: 'c1' }],
      ['get_saas_plan', { companyId: 'c1', planId: 'p1' }],
      ['enable_saas_location', { companyId: 'c1', locationId: 'l1' }],
      ['pause_saas_location', { companyId: 'c1', locationId: 'l1', paused: true }],
      ['update_saas_subscription', { companyId: 'c1', locationId: 'l1', subscriptionId: 's', customerId: 'c' }],
      ['bulk_enable_saas', { companyId: 'c1', locationIds: ['l1'], saasPlanId: 'p1' }],
      ['bulk_disable_saas', { companyId: 'c1', locationIds: ['l1'] }],
      ['rebilling_update', { companyId: 'c1', product: 'Phone', locationIds: ['l1'], config: { enabled: true } }],
    ];
    for (const [name, args] of calls) await saasTools.handleToolCall(name, args);
    for (const [, path] of makeRequest.mock.calls as any[]) {
      expect(path).toMatch(/^\/saas\//);
      expect(path).not.toContain('/saas-api/public-api');
    }
  });

  it('GET routes', async () => {
    await saasTools.handleToolCall('get_saas_locations', { companyId: 'c1', customerId: 'cus_1', subscriptionId: 'sub_1' });
    expect(makeRequest).toHaveBeenCalledWith('GET', '/saas/locations?companyId=c1&customerId=cus_1&subscriptionId=sub_1');

    await saasTools.handleToolCall('list_saas_locations_by_company', { companyId: 'c1', page: 2 });
    expect(makeRequest).toHaveBeenCalledWith('GET', '/saas/saas-locations/c1?page=2');

    await saasTools.handleToolCall('get_saas_subscription', { companyId: 'c1', locationId: 'l1' });
    expect(makeRequest).toHaveBeenCalledWith('GET', '/saas/get-saas-subscription/l1?companyId=c1');

    await saasTools.handleToolCall('get_saas_agency_plans', { companyId: 'c1' });
    expect(makeRequest).toHaveBeenCalledWith('GET', '/saas/agency-plans/c1');

    await saasTools.handleToolCall('get_saas_plan', { companyId: 'c1', planId: 'p1' });
    expect(makeRequest).toHaveBeenCalledWith('GET', '/saas/saas-plan/p1?companyId=c1');
  });

  it('write routes and bodies', async () => {
    await saasTools.handleToolCall('enable_saas_location', { companyId: 'c1', locationId: 'l1', saasPlanId: 'p1', email: 'a@b.c' });
    expect(makeRequest).toHaveBeenCalledWith('POST', '/saas/enable-saas/l1', { isSaaSV2: true, saasPlanId: 'p1', email: 'a@b.c', companyId: 'c1' });

    await saasTools.handleToolCall('pause_saas_location', { companyId: 'c1', locationId: 'l1', paused: true });
    expect(makeRequest).toHaveBeenCalledWith('POST', '/saas/pause/l1', { paused: true, companyId: 'c1' });

    await saasTools.handleToolCall('update_saas_subscription', { companyId: 'c1', locationId: 'l1', subscriptionId: 'sub_1', customerId: 'cus_1' });
    expect(makeRequest).toHaveBeenCalledWith('PUT', '/saas/update-saas-subscription/l1', { subscriptionId: 'sub_1', customerId: 'cus_1', companyId: 'c1' });

    await saasTools.handleToolCall('bulk_enable_saas', { companyId: 'c1', locationIds: ['l1', 'l2'], saasPlanId: 'p1', priceId: 'pr1' });
    expect(makeRequest).toHaveBeenCalledWith('POST', '/saas/bulk-enable-saas/c1', {
      locationIds: ['l1', 'l2'],
      isSaaSV2: true,
      actionPayload: { saasPlanId: 'p1', priceId: 'pr1' },
    });

    await saasTools.handleToolCall('bulk_disable_saas', { companyId: 'c1', locationIds: ['l1'] });
    expect(makeRequest).toHaveBeenCalledWith('POST', '/saas/bulk-disable-saas/c1', { locationIds: ['l1'] });

    await saasTools.handleToolCall('rebilling_update', { companyId: 'c1', product: 'Phone', locationIds: ['l1'], config: { enabled: true, markup: 10 } });
    expect(makeRequest).toHaveBeenCalledWith('POST', '/saas/update-rebilling/c1', { product: 'Phone', locationIds: ['l1'], config: { enabled: true, markup: 10 } });
  });

  it('get_saas_location filters the company list client-side', async () => {
    makeRequest.mockResolvedValueOnce({ data: { locations: [{ _id: 'l1', name: 'A' }, { _id: 'l2', name: 'B' }] } } as never);
    const res = await saasTools.handleToolCall('get_saas_location', { companyId: 'c1', locationId: 'l2' });
    expect(makeRequest).toHaveBeenCalledWith('GET', '/saas/saas-locations/c1?page=1');
    expect(res).toEqual({ _id: 'l2', name: 'B' });
  });

  it('falls back to GHL_COMPANY_ID and errors without one', async () => {
    process.env.GHL_COMPANY_ID = 'env_co';
    await saasTools.handleToolCall('get_saas_agency_plans', {});
    expect(makeRequest).toHaveBeenCalledWith('GET', '/saas/agency-plans/env_co');

    delete process.env.GHL_COMPANY_ID;
    await expect(saasTools.handleToolCall('get_saas_agency_plans', {})).rejects.toThrow(/companyId/);
  });
});
