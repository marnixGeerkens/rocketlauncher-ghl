import { describe, it, expect, jest } from '@jest/globals';
import { SnapshotsTools } from '../../src/tools/snapshots-tools.js';

describe('SnapshotsTools create_snapshot_share_link', () => {
  it('sends companyId as a query param and snake_case body fields (real GHL spec), not camelCase in the body', async () => {
    // Regression test for the 422 "companyId not provided": GHL's own OpenAPI spec
    // (create-snapshot-share-link) declares companyId as a query param and the body as
    // snake_case snapshot_id/share_type — the old code put companyId in a camelCase body,
    // which the server never reads, so it always 422'd.
    const makeRequest = jest.fn(async () => ({ id: 'abc', shareLink: 'https://affiliates.gohighlevel.com/?share=abc' }));
    const tools = new SnapshotsTools({ makeRequest } as any);

    await tools.handleToolCall('create_snapshot_share_link', {
      snapshotId: 'snap1',
      companyId: 'co1',
      shareType: 'permanent_link',
    });

    expect(makeRequest).toHaveBeenCalledWith(
      'POST',
      '/snapshots/share/link?companyId=co1',
      { snapshot_id: 'snap1', share_type: 'permanent_link' },
    );
  });

  it('defaults share_type to permanent_link when omitted', async () => {
    const makeRequest = jest.fn(async () => ({}));
    const tools = new SnapshotsTools({ makeRequest } as any);

    await tools.handleToolCall('create_snapshot_share_link', { snapshotId: 'snap1', companyId: 'co1' });

    expect(makeRequest).toHaveBeenCalledWith(
      'POST',
      '/snapshots/share/link?companyId=co1',
      { snapshot_id: 'snap1', share_type: 'permanent_link' },
    );
  });
});
