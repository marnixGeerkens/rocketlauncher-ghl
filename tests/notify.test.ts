/**
 * STAGE 19 — notify (build-ready email via the user's own GHL account). Offline: a fake
 * GHLApiClient captures the calls, so these tests lock the verified upsert→sendEmail path
 * without any network/auth.
 */
process.env.RLU_NOTIFY_TO = 'ops@example.com';
import { notify, notifyOnReady, plainToHtml, DEFAULT_NOTIFY_TO } from '../src/notify.js';
import type { GHLConfig } from '../src/types/ghl-types.js';

const config: GHLConfig = {
  accessToken: 'pit-test',
  baseUrl: 'https://services.leadconnectorhq.com',
  version: '2021-07-28',
  locationId: 'loc_test',
};

interface Call { method: string; args: unknown[] }

function fakeClient(overrides?: { upsertFails?: boolean; sendFails?: boolean }) {
  const calls: Call[] = [];
  const client = {
    async upsertContact(contactData: unknown) {
      calls.push({ method: 'upsertContact', args: [contactData] });
      if (overrides?.upsertFails) return { success: false, error: { message: 'boom', statusCode: 400 } };
      return { success: true, data: { contact: { id: 'contact_123', locationId: 'loc_test' }, new: true } };
    },
    async sendEmail(contactId: string, subject: string, message?: string, html?: string, options?: unknown) {
      calls.push({ method: 'sendEmail', args: [contactId, subject, message, html, options] });
      if (overrides?.sendFails) return { success: false, error: { message: 'nope', statusCode: 500 } };
      return { success: true, data: { conversationId: 'conv_1', messageId: 'msg_1', emailMessageId: 'em_1' } };
    },
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { client: client as any, calls };
}

describe('notify', () => {
  it('upserts the recipient then sends the email (verified path), tagging rlu-notify', async () => {
    const { client, calls } = fakeClient();
    const res = await notify(config, { subject: 'Hi', message: 'Body line' }, client);

    expect(calls[0].method).toBe('upsertContact');
    const contactArg = calls[0].args[0] as Record<string, unknown>;
    expect(contactArg.email).toBe(DEFAULT_NOTIFY_TO);
    expect(contactArg.tags).toEqual(['rlu-notify']);
    expect(contactArg.locationId).toBe('loc_test');

    expect(calls[1].method).toBe('sendEmail');
    const [cid, subject, message, html] = calls[1].args;
    expect(cid).toBe('contact_123');
    expect(subject).toBe('Hi');
    expect(message).toBe('Body line');
    expect(String(html)).toContain('Body line'); // auto HTML body

    expect(res).toMatchObject({ to: DEFAULT_NOTIFY_TO, contactId: 'contact_123', contactIsNew: true, messageId: 'msg_1' });
  });

  it('honors an explicit recipient, custom html, from, and attachments', async () => {
    const { client, calls } = fakeClient();
    await notify(
      config,
      { to: 'someone@example.com', subject: 'S', message: 'm', html: '<b>x</b>', from: 'me@biz.com', attachments: ['https://x/y.mp4'] },
      client,
    );
    const contactArg = calls[0].args[0] as Record<string, unknown>;
    expect(contactArg.email).toBe('someone@example.com');
    const [, , , html, options] = calls[1].args;
    expect(html).toBe('<b>x</b>'); // explicit html wins
    expect(options).toMatchObject({ emailFrom: 'me@biz.com', attachments: ['https://x/y.mp4'] });
  });

  it('rejects an invalid recipient email before any network call', async () => {
    const { client, calls } = fakeClient();
    await expect(notify(config, { to: 'not-an-email', subject: 'S', message: 'm' }, client)).rejects.toThrow(/invalid recipient/);
    expect(calls).toHaveLength(0);
  });

  it('requires a subject and a body', async () => {
    const { client } = fakeClient();
    await expect(notify(config, { subject: '', message: 'm' }, client)).rejects.toThrow(/subject/);
    await expect(notify(config, { subject: 'S', message: '' }, client)).rejects.toThrow(/message or html/);
  });

  it('surfaces upsert and send failures with the API error message', async () => {
    const up = fakeClient({ upsertFails: true });
    await expect(notify(config, { subject: 'S', message: 'm' }, up.client)).rejects.toThrow(/upsert failed — boom/);
    const sd = fakeClient({ sendFails: true });
    await expect(notify(config, { subject: 'S', message: 'm' }, sd.client)).rejects.toThrow(/send failed — nope/);
  });

  it('notifyOnReady formats a build-ready subject + body with the view link', async () => {
    const { client, calls } = fakeClient();
    const res = await notifyOnReady(
      config,
      { kind: 'Website rebuild', name: 'Hardy Bloemen', url: 'https://hardy.example', attachments: ['https://x/shot.png'] },
      { client },
    );
    const [, subject, message] = calls[1].args;
    expect(subject).toBe('✅ Website rebuild ready: Hardy Bloemen');
    expect(String(message)).toContain('https://hardy.example');
    const [, , , , options] = calls[1].args;
    expect(options).toMatchObject({ attachments: ['https://x/shot.png'] });
    expect(res.to).toBe(DEFAULT_NOTIFY_TO);
  });

  it('plainToHtml escapes and wraps each line in a paragraph', () => {
    const html = plainToHtml('a <b> & "c"\nsecond');
    expect(html).toContain('&lt;b&gt;');
    expect(html).toContain('&amp;');
    expect(html).toContain('&quot;');
    expect((html.match(/<p /g) ?? []).length).toBe(2);
  });
});
