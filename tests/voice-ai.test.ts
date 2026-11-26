/**
 * voice-ai — offline unit tests for the talking-flower widget generator (pure, no network).
 */
process.env.GHL_LOCATION_ID = process.env.GHL_LOCATION_ID || 'loc_test';

import { generateFlowerWidget, LIVEKIT_HOST } from '../src/voice-ai.js';

const opts = { voiceAiConfigId: 'cfg123abc', widgetId: 'wid456def', locationId: 'jyjLOC' };

describe('voice-ai: generateFlowerWidget', () => {
  const html = generateFlowerWidget(opts);

  it('embeds the exact call-start endpoint + ids so the widget can place a call', () => {
    expect(html).toContain('/chat-widget/public/start-voice-ai-call/');
    expect(html).toContain('cfg123abc'); // configId
    expect(html).toContain('wid456def'); // widgetId
    expect(html).toContain('jyjLOC');    // locationId
    expect(html).toContain(LIVEKIT_HOST);
  });

  it('is self-contained: loads LiveKit from CDN, no build step', () => {
    expect(html).toContain('livekit-client@1.15.4');
    expect(html).toMatch(/<script>/);
    expect(html).toMatch(/<style>/);
  });

  it('defaults to Dutch (Flemish) copy + name Roos, themable via CSS vars', () => {
    expect(html).toContain('Praat met Roos');
    expect(html).toContain('--petal:');
    expect(html).toContain('--bg:');
  });

  it('honors English + custom theme', () => {
    const en = generateFlowerWidget({ ...opts, language: 'en', name: 'Daisy', petal: '#ff0000' });
    expect(en).toContain('Talk to Daisy');
    expect(en).toContain('--petal:#ff0000');
    expect(en).not.toContain('Praat met');
  });

  it('scopes everything under a unique id to avoid CSS/JS bleed', () => {
    const a = generateFlowerWidget(opts);
    const b = generateFlowerWidget({ ...opts, voiceAiConfigId: 'zzz999zzz' });
    const idA = /id="(rlvw_[^"]+)"/.exec(a)?.[1];
    const idB = /id="(rlvw_[^"]+)"/.exec(b)?.[1];
    expect(idA).toBeTruthy();
    expect(idA).not.toBe(idB);
  });
});

import { listVoices } from '../src/voice-ai.js';

// A JWT whose payload.exp is far in the future, so isExpired() accepts it offline.
const b64u = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
const FUTURE_JWT = `${b64u({ alg: 'HS256', typ: 'JWT' })}.${b64u({ exp: 9_999_999_999 })}.sig`;

describe('voice-ai: listVoices (the voice catalog / "select a voice" surface)', () => {
  const realFetch = global.fetch;
  afterEach(() => { global.fetch = realFetch; });

  it('calls GET /voice-ai/voices with the language filter and maps the catalog entries', async () => {
    let calledUrl = '';
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    global.fetch = (async (url: string) => {
      calledUrl = String(url);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          voices: [
            { voiceId: 'v1', name: 'Jeroen - Clear Storyteller', language: 'nl-NL', gender: 'male', recommended: true, previewUrl: 'https://x/p.mp3' },
            { voiceId: 'v2', name: 'Anneke', language: 'nl-NL', gender: 'female' },
          ],
          total: 12, page: 1, pageSize: 10,
        }),
      };
    }) as any;

    const r = await listVoices({ nowMs: Date.now(), token: FUTURE_JWT }, { language: 'nl-NL' });
    expect(calledUrl).toContain('/voice-ai/voices?');
    expect(calledUrl).toContain('language=nl-NL');
    expect(calledUrl).not.toContain('locationId'); // endpoint rejects locationId
    expect(r.total).toBe(12);
    expect(r.voices).toHaveLength(2);
    expect(r.voices[0]).toMatchObject({ voiceId: 'v1', name: 'Jeroen - Clear Storyteller', language: 'nl-NL', gender: 'male', recommended: true });
  });
});
