/**
 * Tier-2 Voice AI (GHL Voice AI / Retell) — read agents + generate a self-contained, on-brand voice
 * widget embed. Pipeline (verified live, see references/ghl-voice-ai.md):
 *   POST chat-widget/public/start-voice-ai-call/{voiceAiConfigId}  (PUBLIC, CORS-open) → LiveKit token
 *   → wss://retell-ai-4ihahnq7.livekit.cloud → the Retell voice agent.
 *
 * The widget generator emits a single HTML snippet (LiveKit SDK from CDN, no build step) that drops
 * into a GHL Custom-HTML element, a Vibe site, a funnel/blog page — anywhere. This is how the
 * autonomous builder gives any rebuild a real, themed, talking voice agent.
 */
import { resolveInternalToken, isExpired, Tier2AuthError } from './tier2/client.js';

const SERVICES_BASE = 'https://services.leadconnectorhq.com';
const APP_ORIGIN = 'https://app.gohighlevel.com';
export const LIVEKIT_HOST = 'wss://retell-ai-4ihahnq7.livekit.cloud';
export const LIVEKIT_SDK = 'https://cdn.jsdelivr.net/npm/livekit-client@1.15.4/dist/livekit-client.umd.min.js';

export interface VoiceAiCtx { account?: string; token?: string; nowMs: number; version?: string }

function headers(ctx: VoiceAiCtx): Record<string, string> {
  const token = ctx.token || resolveInternalToken(ctx.account);
  if (!token) throw new Error('No Tier-2 token. Run `rlu-ghl auth login`/`auth refresh`.');
  if (isExpired(token, ctx.nowMs)) throw new Tier2AuthError('Tier-2 token expired — run `rlu-ghl auth refresh`.');
  return {
    accept: 'application/json, text/plain, */*',
    authorization: `Bearer ${token}`,
    'token-id': token,
    channel: 'APP',
    source: 'WEB_USER',
    version: ctx.version || '2021-07-28',
    origin: APP_ORIGIN,
    referer: `${APP_ORIGIN}/`,
  };
}

export interface VoiceAgentSummary { id: string; name: string; language?: string; voiceId?: string }

/** List the location's Voice AI agents. */
export async function listVoiceAgents(locationId: string, ctx: VoiceAiCtx): Promise<VoiceAgentSummary[]> {
  const res = await fetch(`${SERVICES_BASE}/voice-ai/agents/all?locationId=${encodeURIComponent(locationId)}`, { headers: headers(ctx) });
  if (res.status === 401 || res.status === 403) throw new Tier2AuthError('Tier-2 auth rejected — run `rlu-ghl auth refresh`.');
  if (!res.ok) throw new Error(`voice-ai list failed (${res.status})`);
  const j = (await res.json()) as Record<string, unknown>;
  const arr = (j.agents || j.data || j) as Array<Record<string, unknown>>;
  return (Array.isArray(arr) ? arr : []).map((a) => ({ id: String(a._id ?? a.id ?? a.agentId ?? ''), name: String(a.agentName ?? a.name ?? 'Voice Agent'), language: typeof a.language === 'string' ? a.language : undefined, voiceId: typeof a.voiceId === 'string' ? a.voiceId : undefined }));
}

/** Get one Voice AI agent's full config. The detail endpoint requires `locationId` or it 403s ("LocationId is required"). */
export async function getVoiceAgent(agentId: string, locationId: string, ctx: VoiceAiCtx): Promise<Record<string, unknown>> {
  const res = await fetch(`${SERVICES_BASE}/voice-ai/agents/${encodeURIComponent(agentId)}?locationId=${encodeURIComponent(locationId)}`, { headers: headers(ctx) });
  if (res.status === 401 || res.status === 403) throw new Tier2AuthError('Tier-2 auth rejected — run `rlu-ghl auth refresh`.');
  if (!res.ok) throw new Error(`voice-ai get failed (${res.status})`);
  return (await res.json()) as Record<string, unknown>;
}

/** One selectable Voice AI voice (ElevenLabs / Retell catalog entry). */
export interface VoiceEntry {
  voiceId: string;
  name: string;
  language?: string;
  gender?: string;
  accent?: string;
  category?: string;
  recommended?: boolean;
  multilingual?: boolean;
  previewUrl?: string;
}

/**
 * List the Voice AI voice catalog — every voice an agent can be set to (this is the "select a voice"
 * surface; custom/cloned voices appear here too). Endpoint: GET /voice-ai/voices (paginated, NO
 * locationId param). Optional `language` (e.g. 'nl-NL') filters the catalog. Verified live 2026-06-25.
 */
export async function listVoices(
  ctx: VoiceAiCtx,
  opts?: { language?: string; page?: number; pageSize?: number },
): Promise<{ voices: VoiceEntry[]; total?: number; page?: number; pageSize?: number }> {
  const q = new URLSearchParams();
  if (opts?.language) q.set('language', opts.language);
  if (opts?.page) q.set('page', String(opts.page));
  if (opts?.pageSize) q.set('pageSize', String(opts.pageSize));
  const qs = q.toString();
  const res = await fetch(`${SERVICES_BASE}/voice-ai/voices${qs ? `?${qs}` : ''}`, { headers: headers(ctx) });
  if (res.status === 401 || res.status === 403) throw new Tier2AuthError('Tier-2 auth rejected — run `rlu-ghl auth refresh`.');
  if (!res.ok) throw new Error(`voice-ai voices failed (${res.status})`);
  const j = (await res.json()) as Record<string, unknown>;
  const arr = (j.voices || j.data || []) as Array<Record<string, unknown>>;
  return {
    voices: (Array.isArray(arr) ? arr : []).map((v) => ({
      voiceId: String(v.voiceId ?? v.id ?? ''),
      name: String(v.name ?? ''),
      language: typeof v.language === 'string' ? v.language : undefined,
      gender: typeof v.gender === 'string' ? v.gender : undefined,
      accent: typeof v.accent === 'string' ? v.accent : undefined,
      category: typeof v.category === 'string' ? v.category : undefined,
      recommended: Boolean(v.recommended),
      multilingual: Boolean(v.multilingual),
      previewUrl: typeof v.previewUrl === 'string' ? v.previewUrl : undefined,
    })),
    total: typeof j.total === 'number' ? j.total : undefined,
    page: typeof j.page === 'number' ? j.page : undefined,
    pageSize: typeof j.pageSize === 'number' ? j.pageSize : undefined,
  };
}

// NOTE on SETTING the voice (agentSettings.voice / voiceSpeed / language): the agent-level
// `PUT …?publishAgent=true&mode=update` and `PATCH /voice-ai/agents/{id}` endpoints BOTH reject
// `agentSettings` ("property agentSettings should not exist") — they only update prompt/name/welcome.
// So the voice/speech save uses a DEDICATED endpoint that must be captured from the builder's own
// Save request (Tier-3: scripts/capture-voice-save.mjs). Until that capture lands, voice SELECTION is
// supported (listVoices) but programmatic voice SET is intentionally not shipped (no fabricated writes).

export interface WidgetOptions {
  voiceAiConfigId: string;
  widgetId: string;
  locationId: string;
  name?: string;          // displayed assistant name (e.g. "Roos")
  language?: string;      // UI copy language: 'nl' | 'en'
  petal?: string;         // bloom petal color
  center?: string;        // flower center color
  leaf?: string;          // stem/leaf color
  bg?: string;            // widget background
  text?: string;          // text color on bg
  accent?: string;        // button / CTA color
}

const NL = {
  idle: 'Klik op {{name}} en stel uw vraag',
  connecting: '{{name}} komt tot leven…',
  active: '{{name}} luistert — spreek maar',
  ended: 'Tot ziens! 🌷',
  cta: '🎤 Praat met {{name}}',
  connecting_btn: 'Verbinden…',
  end: 'Beëindig',
  mic_on: '🎤 Microfoon aan', mic_off: '🔇 Microfoon uit',
  err: 'Er ging iets mis',
};
const EN = {
  idle: 'Tap {{name}} and ask your question',
  connecting: '{{name}} is waking up…',
  active: '{{name}} is listening — go ahead',
  ended: 'Talk soon! 🌷',
  cta: '🎤 Talk to {{name}}',
  connecting_btn: 'Connecting…',
  end: 'End call',
  mic_on: '🎤 Mic on', mic_off: '🔇 Mic off',
  err: 'Something went wrong',
};

/**
 * Generate a self-contained talking-flower voice widget (single HTML snippet, no build step).
 * Drops into GHL Custom HTML / any page. Speaks to the given Voice AI agent over LiveKit.
 */
export function generateFlowerWidget(o: WidgetOptions): string {
  const name = o.name || 'Roos';
  const t = o.language === 'en' ? EN : NL;
  const L = Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v.replaceAll('{{name}}', name)]));
  const petal = o.petal || '#c57b6b', center = o.center || '#c98a3d', leaf = o.leaf || '#3c5a44';
  const bg = o.bg || '#2f4734', text = o.text || '#fbf8f1', accent = o.accent || '#fbf8f1';
  const uid = 'rlvw_' + o.voiceAiConfigId.slice(-6);
  const outer = Array.from({ length: 12 }, (_, i) => i * 30);
  const inner = Array.from({ length: 8 }, (_, i) => i * 45 + 22);
  const petalsOuter = outer.map((d) => `<ellipse class="petal po" cx="0" cy="-58" rx="20" ry="44" transform="rotate(${d})"/>`).join('');
  const petalsInner = inner.map((d) => `<ellipse class="petal pi" cx="0" cy="-38" rx="15" ry="30" transform="rotate(${d})"/>`).join('');

  // NOTE: kept as one self-contained block; theme via CSS vars; LiveKit from CDN.
  return `<div id="${uid}" class="rlvw">
  <style>
  #${uid}.rlvw{--petal:${petal};--center:${center};--leaf:${leaf};--bg:${bg};--text:${text};--accent:${accent};--amp:0;
    background:var(--bg);color:var(--text);border-radius:28px;padding:40px 24px;max-width:520px;margin:0 auto;
    text-align:center;font-family:'Plus Jakarta Sans',system-ui,sans-serif}
  #${uid} .stage{position:relative;width:250px;height:300px;margin:0 auto;cursor:pointer;outline:none}
  #${uid} .svg{width:100%;height:100%;overflow:visible;display:block}
  #${uid} .aura{position:absolute;left:50%;top:38%;width:230px;height:230px;transform:translate(-50%,-50%) scale(calc(1 + var(--amp)*.25));
    border-radius:50%;background:radial-gradient(circle,color-mix(in srgb,var(--petal) 40%,transparent),transparent 70%);filter:blur(14px);opacity:.5;transition:transform .1s linear;pointer-events:none}
  #${uid}.active .aura{opacity:calc(.5 + var(--amp)*.5)}
  #${uid} .ring{position:absolute;left:50%;top:38%;width:200px;height:200px;margin:-100px 0 0 -100px;border-radius:50%;
    border:2px solid transparent;border-top-color:color-mix(in srgb,var(--text) 70%,transparent);opacity:0;pointer-events:none}
  #${uid}.connecting .ring{opacity:1;animation:rlvwspin 1.1s linear infinite}
  #${uid} .stem{fill:none;stroke:var(--leaf);stroke-width:7;stroke-linecap:round}
  #${uid} .leaf{fill:color-mix(in srgb,var(--leaf) 80%,#fff)}
  #${uid} .bloom{transform-box:fill-box;transform-origin:center;animation:rlvwbreathe 6s ease-in-out infinite}
  #${uid}.active .bloom{transform:scale(calc(1 + var(--amp)*.07));transition:transform .08s linear}
  #${uid} .po{fill:var(--petal)} #${uid} .pi{fill:color-mix(in srgb,var(--petal) 55%,#fff);opacity:.95}
  #${uid} .center{fill:var(--center)} #${uid} .cglow{fill:#ffd98a;opacity:calc(var(--amp)*.85);transition:opacity .1s linear}
  #${uid} .ew{fill:#fffaf2} #${uid} .pu{fill:#2f2a26}
  #${uid} .eye{transform-box:fill-box;transform-origin:center;animation:rlvwblink 5.2s ease-in-out infinite}
  #${uid} .blush{fill:color-mix(in srgb,var(--petal) 70%,#fff);opacity:.55}
  #${uid} .mouth{fill:#7a3b2e;transform-box:fill-box;transform-origin:center;transform:scaleY(calc(.5 + var(--amp)*2.2));transition:transform .08s linear}
  #${uid} .status{margin-top:18px;font-size:14px;opacity:.85}
  #${uid} .btn{margin-top:12px;border:0;border-radius:999px;background:var(--accent);color:var(--bg);padding:10px 22px;font-size:14px;font-weight:600;cursor:pointer}
  #${uid} .btn[disabled]{opacity:.6;cursor:default}
  #${uid} .ctrls{margin-top:12px;display:flex;gap:8px;justify-content:center;align-items:center;flex-wrap:wrap}
  #${uid} .pill{border:1px solid color-mix(in srgb,var(--text) 25%,transparent);background:transparent;color:var(--text);border-radius:999px;padding:7px 14px;font-size:12px;cursor:pointer}
  #${uid} .pill.end{background:#c57b6b;color:#fff;border:0}
  #${uid} .tmr{font-variant-numeric:tabular-nums;font-size:12px;opacity:.6;padding:7px 12px;border-radius:999px;background:color-mix(in srgb,var(--text) 10%,transparent)}
  #${uid} .note{margin-top:10px;font-size:11px;opacity:.45}
  @keyframes rlvwbreathe{0%,100%{transform:scale(1) rotate(-2.5deg)}50%{transform:scale(1.04) rotate(2.5deg)}}
  @keyframes rlvwblink{0%,92%,100%{transform:scaleY(1)}96%{transform:scaleY(.1)}}
  @keyframes rlvwspin{to{transform:rotate(360deg)}}
  @media (prefers-reduced-motion:reduce){#${uid} .bloom,#${uid} .eye{animation:none}}
  </style>
  <div class="stage" role="button" tabindex="0" aria-label="${L.cta}">
    <div class="aura"></div>
    <svg viewBox="0 0 240 280" class="svg" aria-hidden="true">
      <path d="M120 165 C120 200 120 230 120 268" class="stem"/>
      <path d="M120 210 C92 198 74 206 66 226 C92 232 112 226 120 210 Z" class="leaf"/>
      <path d="M120 230 C148 220 166 228 174 246 C148 252 128 246 120 230 Z" class="leaf"/>
      <g transform="translate(120 110)"><g class="bloom">
        ${petalsOuter}${petalsInner}
        <circle class="center" r="34"/><circle class="cglow" r="34"/>
        <g class="eye"><circle cx="-12" cy="-4" r="6.2" class="ew"/><circle cx="-10.5" cy="-3" r="3" class="pu"/></g>
        <g class="eye"><circle cx="12" cy="-4" r="6.2" class="ew"/><circle cx="13.5" cy="-3" r="3" class="pu"/></g>
        <circle cx="-20" cy="9" r="4.5" class="blush"/><circle cx="20" cy="9" r="4.5" class="blush"/>
        <ellipse cx="0" cy="13" rx="7" ry="4" class="mouth"/>
      </g></g>
    </svg>
    <div class="ring"></div>
  </div>
  <div class="status">${L.idle}</div>
  <button class="btn">${L.cta}</button>
  <div class="ctrls" style="display:none"></div>
  <div class="note">${o.language === 'en' ? 'Live voice · in the browser' : 'Live spraak · in het Vlaams'}</div>
  </div>
  <script>(function(){
    var CFG=${JSON.stringify({ configId: o.voiceAiConfigId, widgetId: o.widgetId, locationId: o.locationId, host: LIVEKIT_HOST, sdk: LIVEKIT_SDK })};
    var T=${JSON.stringify(L)};
    var root=document.getElementById(${JSON.stringify(uid)});
    var stage=root.querySelector('.stage'),statusEl=root.querySelector('.status'),btn=root.querySelector('.btn'),ctrls=root.querySelector('.ctrls');
    var room=null,ctx=null,raf=0,tmr=0,secs=0,muted=false,els=[];
    function sdk(){if(window.LivekitClient)return Promise.resolve();return new Promise(function(res,rej){var s=document.createElement('script');s.src=CFG.sdk;s.onload=res;s.onerror=function(){rej(new Error('sdk'))};document.head.appendChild(s)})}
    var B62='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    function cid(){var a=crypto.getRandomValues(new Uint8Array(20)),s='';for(var i=0;i<20;i++)s+=B62[a[i]%62];return s}
    function oid(){var ts=Math.floor(Date.now()/1000).toString(16).padStart(8,'0'),r=crypto.getRandomValues(new Uint8Array(8)),h='';for(var i=0;i<8;i++)h+=r[i].toString(16).padStart(2,'0');return ts+h}
    function loop(an){var d=new Uint8Array(an.frequencyBinCount);an.getByteFrequencyData(d);var s=0;for(var i=0;i<16;i++)s+=d[i];root.style.setProperty('--amp',Math.min(1,s/16/180).toFixed(3));raf=requestAnimationFrame(function(){loop(an)})}
    function clean(){cancelAnimationFrame(raf);clearInterval(tmr);els.forEach(function(e){try{e.pause();e.remove()}catch(x){}});els=[];if(ctx){try{ctx.close()}catch(x){}ctx=null}root.style.setProperty('--amp','0')}
    function setState(s){root.className='rlvw'+(s==='active'?' active':s==='connecting'?' connecting':'');statusEl.textContent=T[s]||T.idle}
    function fmt(n){return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')}
    function showCtrls(on){ctrls.style.display=on?'flex':'none';btn.style.display=on?'none':'';if(on){ctrls.innerHTML='<span class="tmr">00:00</span><button class="pill mic">'+T.mic_on+'</button><button class="pill end">'+T.end+'</button>';ctrls.querySelector('.mic').onclick=function(e){e.stopPropagation();toggleMute()};ctrls.querySelector('.end').onclick=function(e){e.stopPropagation();end()}}}
    async function start(){setState('connecting');try{await sdk();var LK=window.LivekitClient;ctx=new(window.AudioContext||window.webkitAudioContext)();
      var sid=crypto.randomUUID();var payload={contactId:cid(),callId:oid(),widgetId:CFG.widgetId,locationId:CFG.locationId,sessionId:sid,sessionFingerprint:crypto.randomUUID(),eventData:{source:'direct',referrer:'',keyword:'',adSource:'',url_params:{},page:{url:location.href,title:document.title},timestamp:Date.now(),campaign:'',contactSessionIds:{ids:[sid]},type:'page-visit',pageVisitType:'text-widget',domain:location.hostname,version:'v3',parentId:'',parentName:'',fingerprint:null,documentURL:location.href}};
      var r=await fetch('${SERVICES_BASE}/chat-widget/public/start-voice-ai-call/'+CFG.configId,{method:'POST',headers:{'Content-Type':'application/json',Accept:'*/*'},body:JSON.stringify(payload)});
      if(!r.ok)throw new Error('connect '+r.status);var tok=(await r.json()).accessToken;if(!tok)throw new Error('no token');
      room=new LK.Room({adaptiveStream:true,dynacast:true,audioCaptureDefaults:{autoGainControl:true,echoCancellation:true,noiseSuppression:true}});
      room.on(LK.RoomEvent.TrackSubscribed,function(track){if(track.kind!==LK.Track.Kind.Audio)return;var el=track.attach();el.muted=true;el.setAttribute('data-voiceai-audio','1');document.body.appendChild(el);els.push(el);var st=new MediaStream([track.mediaStreamTrack]);var src=ctx.createMediaStreamSource(st);var an=ctx.createAnalyser();an.fftSize=64;an.smoothingTimeConstant=.75;src.connect(an);an.connect(ctx.destination);cancelAnimationFrame(raf);raf=requestAnimationFrame(function(){loop(an)})});
      room.on(LK.RoomEvent.Disconnected,function(){end()});
      await room.connect(CFG.host,tok);await room.localParticipant.setMicrophoneEnabled(true);
      setState('active');showCtrls(true);secs=0;tmr=setInterval(function(){secs++;var t=ctrls.querySelector('.tmr');if(t)t.textContent=fmt(secs)},1000);
    }catch(e){clean();setState('idle');statusEl.textContent=T.err;showCtrls(false)}}
    async function end(){if(room){try{await room.disconnect()}catch(x){}}room=null;clean();showCtrls(false);setState('ended');setTimeout(function(){setState('idle')},2600)}
    function toggleMute(){if(!room||!room.localParticipant)return;muted=!muted;room.localParticipant.setMicrophoneEnabled(!muted);var m=ctrls.querySelector('.mic');if(m)m.textContent=muted?T.mic_off:T.mic_on}
    function tap(){if(root.classList.contains('active')||root.classList.contains('connecting'))end();else start()}
    stage.addEventListener('click',tap);btn.addEventListener('click',tap);
    stage.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' ')tap()});
  })();</script>`;
}
