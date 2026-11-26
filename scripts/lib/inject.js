/**
 * IN-PAGE AUDIO HIJACK for the LeadConnector softphone (Twilio Voice WebRTC).
 *
 * Injected via context.addInitScript BEFORE any GHL/Twilio script runs, in every frame.
 * It replaces the microphone the softphone captures with a synthetic stream WE drive, and
 * taps the remote (callee) audio so an AI can hear them.
 *
 *   Outbound (AI -> callee): getUserMedia({audio}) returns a MediaStreamDestination track.
 *                            window.__rluEnqueuePcm(b64)  -> queue PCM16@24k to play to callee.
 *                            window.__rluPlayWav(b64)     -> decode+play a full WAV to callee.
 *                            window.__rluClear()          -> stop/flush AI audio (barge-in).
 *   Inbound  (callee -> AI): RTCPeerConnection ontrack -> downsample to PCM16@24k ->
 *                            window.__rluRemote(b64)  (bound from Node).
 *
 * Everything is namespaced under window.__rlu so it is observable/debuggable from Playwright.
 */
(() => {
  if (window.__rlu) return; // idempotent across frames/navigations
  const TARGET_RATE = 24000; // OpenAI Realtime + our WAV pipeline use 24 kHz mono PCM16
  const R = (window.__rlu = {
    ctx: null,
    dest: null,
    nextTime: 0,
    gumCalls: 0,
    pcCount: 0,
    remoteHooked: false,
    log: [],
  });
  const note = (m) => { R.log.push({ t: Date.now(), m }); try { console.log('[RLU]', m); } catch {} };

  function ctx() {
    if (!R.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      R.ctx = new AC();
      R.dest = R.ctx.createMediaStreamDestination();
      // Keepalive: a muted constant source so the track is always "live" even during silence.
      const osc = R.ctx.createOscillator();
      const g = R.ctx.createGain();
      g.gain.value = 0.0;
      osc.connect(g).connect(R.dest);
      osc.start();
      R.nextTime = R.ctx.currentTime;
    }
    if (R.ctx.state === 'suspended') R.ctx.resume().catch(() => {});
    return R.ctx;
  }

  function b64ToBytes(b64) {
    const bin = atob(b64);
    const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return u8;
  }

  // Schedule PCM16-mono@24k (base64) to play into the callee's stream, gaplessly.
  R.enqueuePcm = (b64) => {
    const c = ctx();
    const bytes = b64ToBytes(b64);
    const pcm = new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2));
    const f32 = new Float32Array(pcm.length);
    for (let i = 0; i < pcm.length; i++) f32[i] = Math.max(-1, Math.min(1, pcm[i] / 32768));
    const buf = c.createBuffer(1, f32.length, TARGET_RATE); // graph resamples 24k -> ctx rate
    buf.copyToChannel(f32, 0);
    const src = c.createBufferSource();
    src.buffer = buf;
    src.connect(R.dest);
    const start = Math.max(c.currentTime + 0.02, R.nextTime);
    src.start(start);
    R.nextTime = start + buf.duration;
    R.sources = R.sources || [];
    R.sources.push(src);
    src.onended = () => { R.sources = R.sources.filter((s) => s !== src); };
  };
  window.__rluEnqueuePcm = R.enqueuePcm;

  // Decode + play a full WAV (base64) to the callee. Used for the no-API injection proof.
  R.playWav = async (b64) => {
    const c = ctx();
    const bytes = b64ToBytes(b64);
    const audio = await c.decodeAudioData(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    const src = c.createBufferSource();
    src.buffer = audio;
    src.connect(R.dest);
    const start = Math.max(c.currentTime + 0.05, R.nextTime);
    src.start(start);
    R.nextTime = start + audio.duration;
    note('playWav scheduled, dur=' + audio.duration.toFixed(2) + 's');
    return audio.duration;
  };
  window.__rluPlayWav = R.playWav;

  // Barge-in: stop everything queued so the AI yields to the callee.
  R.clear = () => {
    (R.sources || []).forEach((s) => { try { s.stop(); } catch {} });
    R.sources = [];
    if (R.ctx) R.nextTime = R.ctx.currentTime;
    note('cleared AI audio (barge-in)');
  };
  window.__rluClear = R.clear;

  // A branded black video track (canvas) for video calls — keeps the real camera off.
  function fakeVideoTrack() {
    try {
      const c = document.createElement('canvas'); c.width = 640; c.height = 480;
      const g = c.getContext('2d');
      const draw = (t) => { g.fillStyle = '#0b1020'; g.fillRect(0, 0, 640, 480); g.fillStyle = '#7cf'; g.font = 'bold 30px sans-serif'; g.textAlign = 'center'; g.fillText('🚀 Rocket Launcher AI', 320, 230); g.fillStyle = '#9aa'; g.font = '18px sans-serif'; g.fillText('AI voice agent', 320, 268); g.fillStyle = 'rgba(124,200,255,' + (0.3 + 0.2 * Math.sin(t / 400)) + ')'; g.fillRect(0, 470 - (t / 30 % 10), 640, 4); };
      draw(0);
      const stream = c.captureStream(10);
      R._vfx = setInterval(() => draw(Date.now()), 100); // keep the track live (avoid frozen-frame)
      return stream.getVideoTracks()[0];
    } catch (e) { note('fake video fail: ' + e.message); return null; }
  }

  // ---- Outbound: replace the mic (and camera, for video calls) with our synthetic media ----
  try {
    const md = navigator.mediaDevices;
    if (md && md.getUserMedia) {
      const orig = md.getUserMedia.bind(md);
      md.getUserMedia = async (constraints) => {
        const wantAudio = !!(constraints && constraints.audio);
        const wantVideo = !!(constraints && constraints.video);
        if (wantAudio || wantVideo) {
          R.gumCalls++;
          note('getUserMedia intercepted (audio=' + wantAudio + ', video=' + wantVideo + ') #' + R.gumCalls);
          ctx();
          const out = new MediaStream();
          if (wantAudio) R.dest.stream.getAudioTracks().forEach((t) => out.addTrack(t));
          if (wantVideo) { const vt = fakeVideoTrack(); if (vt) out.addTrack(vt); }
          return out;
        }
        return orig(constraints);
      };
      note('getUserMedia patched (audio+video aware)');
    }
  } catch (e) { note('gum patch fail: ' + e.message); }

  // ---- Inbound: tap the remote (callee) audio for the AI to hear ----
  function hookRemote(track) {
    if (track.kind !== 'audio') return;
    // Keep ONLY the first remote audio track (the softphone's callee). Later RTCPeerConnections
    // (e.g. the LiveKit agent session) also fire ontrack — we must NOT overwrite the callee with
    // the agent's own voice, or the agent ends up hearing itself instead of the caller.
    if (R.calleeTrack) return;
    R.calleeTrack = track;
    const c = ctx();
    const srcNode = c.createMediaStreamSource(new MediaStream([track]));
    const proc = c.createScriptProcessor(4096, 1, 1);
    const ratio = c.sampleRate / TARGET_RATE;
    srcNode.connect(proc);
    // ScriptProcessor needs a sink to pump; route to a muted gain (do NOT echo callee to speakers).
    const sink = c.createGain(); sink.gain.value = 0.0; proc.connect(sink).connect(c.destination);
    proc.onaudioprocess = (e) => {
      const input = e.inputBuffer.getChannelData(0);
      const outLen = Math.floor(input.length / ratio);
      const pcm = new Int16Array(outLen);
      for (let i = 0; i < outLen; i++) {
        const s = Math.max(-1, Math.min(1, input[Math.floor(i * ratio)]));
        pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
      }
      let bin = '';
      const u8 = new Uint8Array(pcm.buffer);
      for (let i = 0; i < u8.length; i++) bin += String.fromCharCode(u8[i]);
      if (window.__rluRemote) { try { window.__rluRemote(btoa(bin)); } catch {} }
    };
    R.remoteHooked = true;
    note('remote audio hooked (callee -> AI), ctxRate=' + c.sampleRate);
  }

  try {
    const OrigPC = window.RTCPeerConnection || window.webkitRTCPeerConnection;
    if (OrigPC) {
      const Patched = function (...args) {
        const pc = new OrigPC(...args);
        R.pcCount++;
        note('RTCPeerConnection #' + R.pcCount);
        pc.addEventListener('track', (ev) => { try { hookRemote(ev.track); } catch (e) { note('hookRemote fail ' + e.message); } });
        return pc;
      };
      Patched.prototype = OrigPC.prototype;
      Object.getOwnPropertyNames(OrigPC).forEach((k) => { try { Patched[k] = OrigPC[k]; } catch {} });
      window.RTCPeerConnection = Patched;
      window.webkitRTCPeerConnection = Patched;
      note('RTCPeerConnection patched');
    }
  } catch (e) { note('pc patch fail: ' + e.message); }

  note('inject ready');
})();
