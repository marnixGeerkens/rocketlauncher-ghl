# GHL Voice AI Widget — Full Context for Claude Code
# Paste this at the start of any Claude Code session working on rlu-ghl CLI/MCP voice AI tooling

---

## WHAT THIS IS

RocketLauncher AI runs GoHighLevel (GHL) as its white-label SaaS platform.
GHL has a "Voice AI" product — a browser-based voice agent that users can embed
as a widget on any page. Under the hood:

  GHL Chat Widget API  →  Retell AI  →  LiveKit WebRTC  →  browser mic/speakers

The widget POSTs to GHL's chat-widget endpoint to get a LiveKit access token,
then joins a LiveKit room where a Retell AI voice agent is already waiting.
The browser streams mic audio up, receives agent audio back, all over WebRTC.

We have built custom voice portal widgets on top of this — single-file HTML embeds
with WebGL2 visuals, audio visualizers, Web Audio filter chains, mute/timer/status
controls. These drop into GHL as Custom HTML elements on funnel pages or blog posts.

The CLI and MCP we are building (rlu-ghl) need to be able to:
  1. Read, create, and configure Voice AI agents in GHL
  2. Generate widget embed code (the HTML snippet) from agent config
  3. Manage the full Voice AI lifecycle programmatically

---

## ACCOUNT IDs (RocketLauncher AI production)

locationId      : <YOUR_LOCATION_ID>
widgetId        : 69e390300518610c4bff3ceb
voiceAiConfigId : 69e38f373b326c82a2effc38

GHL affiliate ref (always use this, set your own): rocketlauncher

---

## HOW THE CALL FLOW WORKS (exact HTTP + JS)

### Step 1 — Get a LiveKit token

POST https://services.leadconnectorhq.com/chat-widget/public/start-voice-ai-call/{voiceAiConfigId}

Headers:
  Content-Type: application/json
  Accept: */*

Body (all fields required — GHL rejects partial payloads):
```json
{
  "contactId": "<20-char alphanumeric random>",
  "callId": "<mongo-style ObjectId: 4-byte timestamp hex + 8-byte random hex>",
  "widgetId": "69e390300518610c4bff3ceb",
  "locationId": "<YOUR_LOCATION_ID>",
  "sessionId": "<uuid-v4>",
  "sessionFingerprint": "<uuid-v4>",
  "eventData": {
    "source": "direct",
    "referrer": "",
    "keyword": "",
    "adSource": "",
    "url_params": {},
    "page": {
      "url": "https://yourpage.com",
      "title": "Page Title"
    },
    "timestamp": 1234567890000,
    "campaign": "",
    "contactSessionIds": { "ids": ["<same sessionId>"] },
    "type": "page-visit",
    "pageVisitType": "text-widget",
    "domain": "yourpage.com",
    "version": "v3",
    "parentId": "",
    "parentName": "",
    "fingerprint": null,
    "documentURL": "https://yourpage.com"
  }
}
```

Response:
```json
{ "accessToken": "<livekit-jwt>" }
```

### Step 2 — Connect to LiveKit

LiveKit host: wss://retell-ai-4ihahnq7.livekit.cloud
SDK CDN:      https://cdn.jsdelivr.net/npm/livekit-client@1.15.4/dist/livekit-client.umd.min.js

```js
const room = new LivekitClient.Room({
  adaptiveStream: true,
  dynacast: true,
  audioCaptureDefaults: {
    autoGainControl: true,
    echoCancellation: true,
    noiseSuppression: true
  }
});

// When agent speaks — subscribe to audio track
room.on(LivekitClient.RoomEvent.TrackSubscribed, (track, publication, participant) => {
  if (track.kind === LivekitClient.Track.Kind.Audio) {
    // CRITICAL: do NOT use track.attach() → appendChild() directly.
    // That lets Chrome bypass the Web Audio graph silently and breaks iOS.
    // CORRECT pattern:
    const el = track.attach();
    el.muted = true;                    // mute the raw element
    document.body.appendChild(el);     // keep it alive for WebRTC internals
    const stream = new MediaStream([track.mediaStreamTrack]);
    const audioCtx = new AudioContext();
    const source = audioCtx.createMediaStreamSource(stream);
    source.connect(/* your filter chain or */ audioCtx.destination);
  }
});

room.on(LivekitClient.RoomEvent.Disconnected, () => { /* cleanup */ });

await room.connect('wss://retell-ai-4ihahnq7.livekit.cloud', data.accessToken);
await room.localParticipant.setMicrophoneEnabled(true);
```

### Step 3 — Cleanup

```js
await room.disconnect();
// Remove audio elements
document.querySelectorAll('[data-voiceai-audio]').forEach(el => el.remove());
// Stop mic tracks
micStream.getTracks().forEach(t => t.stop());
// Close AudioContext
audioCtx.close();
```

---

## WEB AUDIO FILTER CHAIN (agent voice effect)

We route the agent's outbound audio through a filter chain before it hits speakers.
This gives the AI a "spaceship AI announcer" character (think GLaDOS / EDI).

```
LiveKit agent audio track
  → MediaStreamSource
  → HighpassFilter (800 Hz, Q 0.7)       — cuts warmth, adds edge
  → PeakingEQ (+8 dB at 2.5 kHz, Q 1.5) — telephone presence
  → BandpassFilter (1800 Hz, Q 0.4)      — narrows frequency range
  → WaveShaper (bitcrusher curve)        — mild digital grit
  → DelayNode + GainNode (chorus)        — subtle shimmer
  → DynamicsCompressor                   — evenness
  → ConvolverNode (reverb impulse)       — room / space
  → audioCtx.destination
```

Named presets:
- `spaceship` — full chain above, dramatic
- `intercom`  — highpass + bandpass only, walkie-talkie
- `radio`     — bandpass (1200 Hz) + compressor + slight overdrive
- `ai`        — highpass + mild peaking + compressor, subtle
- `dry`       — source → destination, no processing

---

## WIDGET HTML STRUCTURE (embeddable in GHL Custom HTML)

Every widget is a single self-contained HTML snippet:
- Scoped under a unique ID (e.g. `#rl-voiceorb`) to avoid CSS bleed
- No build step, no npm, no external assets except LiveKit SDK from CDN
- Works pasted into GHL Custom HTML element, funnel page, or blog post body

Key UI elements:
- Canvas/WebGL element for the visual orb/portal
- Orb stage (clickable — starts/ends call)
- Status label (Connecting… / Connected / Call ended)
- Timer (counts up during active call)
- Speaker bars (5 bars animated by agent audio analyser)
- Controls row: mute button (🎤/🔇) + end call button (📵)
- Two spinning rings that activate during call state

State machine: `idle → loading → active → idle`

---

## MIC AUDIO VISUALIZER (local)

```js
// After getUserMedia succeeds:
const audioCtx = new AudioContext();
const analyser = audioCtx.createAnalyser();
analyser.fftSize = 128;
analyser.smoothingTimeConstant = 0.8;
const freqData = new Uint8Array(analyser.frequencyBinCount);
const source = audioCtx.createMediaStreamSource(micStream);
source.connect(analyser);
// DO NOT connect analyser → destination (would cause mic feedback)

// In draw loop:
analyser.getByteFrequencyData(freqData);
const avg = freqData.slice(0, 20).reduce((a, b) => a + b, 0) / 20;
const amplitude = avg / 255; // 0..1, drives orb deformation
```

---

## REMOTE AUDIO VISUALIZER (agent)

```js
// After hookRemoteAudio(track):
const remoteAnalyser = audioCtx.createAnalyser();
remoteAnalyser.fftSize = 64;
remoteAnalyser.smoothingTimeConstant = 0.75;
source.connect(remoteAnalyser);
remoteAnalyser.connect(audioCtx.destination); // or filter chain first

// Speaker bar animation:
const d = new Uint8Array(remoteAnalyser.frequencyBinCount);
remoteAnalyser.getByteFrequencyData(d);
// Map to 5 bars using frequency buckets: [0,4], [4,8], [8,14], [14,18], [18,22]
```

---

## VOICE AI SETTINGS IN GHL (where the IDs come from)

In the GHL sidebar:
  Settings → Voice AI → your agent → Builder
  URL pattern: /voice-ai/builder/{voiceAiConfigId}

  Settings → Chat Widget → your widget → Builder  
  URL pattern: /chat-widget/builder/{widgetId}

  Location ID is visible in the URL on any GHL sub-account page:
  URL pattern: /location/{locationId}/...

Voice AI agents in GHL are configured with:
- Agent name
- Voice (Retell AI voice ID or ElevenLabs voice via Retell integration)
- System prompt / persona
- Language
- Ambient sound
- Max call duration
- Post-call webhook URL

---

## CUSTOM VOICE SETUP (Retell AI via GHL)

GHL's Voice AI uses Retell AI under the hood. Custom voices work via:

Option A — Retell native voices:
  Retell has 100+ voices. Select from GHL Voice AI settings dropdown.

Option B — ElevenLabs voice cloning via Retell:
  1. Clone voice in ElevenLabs → get voice_id
  2. In Retell dashboard (app.retellai.com) → Add custom voice → paste ElevenLabs voice_id
  3. Retell generates a retell_voice_id
  4. In GHL Voice AI settings → Custom Voice → paste retell_voice_id

Option C — ElevenLabs audio_url method (for avatar/HeyGen pipelines):
  Pass audio_url in the Retell LLM response — Retell streams that audio instead of TTS.
  Used in the multilingual video pipeline (HeyGen + ElevenLabs voice clone).

---

## GHL API v2 (for CLI/MCP tooling)

Base URL: https://services.leadconnectorhq.com
Auth: Bearer {PIT token}  (Private Integration Token, per-location)

Relevant endpoints for Voice AI:
  GET    /voice-ai/{locationId}/agents          — list all voice AI agents
  POST   /voice-ai/{locationId}/agents          — create agent
  GET    /voice-ai/{locationId}/agents/{id}     — get agent config
  PUT    /voice-ai/{locationId}/agents/{id}     — update agent
  DELETE /voice-ai/{locationId}/agents/{id}     — delete agent

  GET    /voice-ai/{locationId}/agents/{id}/widget-snippet  — get embed HTML
  POST   /chat-widget/public/start-voice-ai-call/{configId} — start call (public, no auth)

Chat widget endpoints:
  GET    /chat-widget/{locationId}              — get widget config
  PUT    /chat-widget/{locationId}              — update widget config

NOTE: The public call-start endpoint (/start-voice-ai-call/) requires NO auth header —
it is a public endpoint. All management endpoints require Bearer PIT token.

---

## CLI COMMANDS WE WANT (rlu-ghl voice-ai namespace)

```
rlu-ghl voice-ai list                          # list all voice AI agents in location
rlu-ghl voice-ai get <agentId>                 # get agent config as JSON
rlu-ghl voice-ai create --name "..." --voice "..." --prompt "..."
rlu-ghl voice-ai update <agentId> --prompt "..."
rlu-ghl voice-ai delete <agentId>
rlu-ghl voice-ai widget <agentId>              # output embed HTML snippet to stdout
rlu-ghl voice-ai widget <agentId> --variant orb|portal|matrix|minimal
                                               # generate styled widget variant
rlu-ghl voice-ai call-start <agentId>          # fire a test call (headless, returns token)
rlu-ghl voice-ai voices list                   # list available Retell voices
```

## MCP TOOLS WE WANT (FastMCP server)

```python
@mcp.tool()
async def voice_ai_list_agents(location_id: str) -> list[dict]:
    """List all Voice AI agents for a GHL location."""

@mcp.tool()
async def voice_ai_get_agent(location_id: str, agent_id: str) -> dict:
    """Get full config for a Voice AI agent."""

@mcp.tool()
async def voice_ai_create_agent(location_id: str, name: str, voice_id: str, system_prompt: str) -> dict:
    """Create a new Voice AI agent."""

@mcp.tool()
async def voice_ai_update_agent(location_id: str, agent_id: str, **kwargs) -> dict:
    """Update an existing Voice AI agent."""

@mcp.tool()
async def voice_ai_generate_widget(
    location_id: str,
    widget_id: str,
    voice_ai_config_id: str,
    variant: str = "orb",    # orb | minimal | portal | matrix
    voice_filter: str = "ai" # dry | ai | spaceship | intercom | radio
) -> str:
    """Generate a self-contained HTML widget embed for a Voice AI agent."""

@mcp.tool()
async def voice_ai_test_call(location_id: str, voice_ai_config_id: str) -> dict:
    """Fire a test call-start request and return the LiveKit token (for debugging)."""
```

---

## KNOWN GOTCHAS

1. **`createMediaElementSource` bypass bug** — In Chrome, calling `track.attach()` and
   appending the element normally lets the dry WebRTC audio bypass your Web Audio graph.
   On iOS it fails silently. ALWAYS use the `el.muted = true` + MediaStream pattern above.

2. **GHL payload completeness** — The /start-voice-ai-call/ endpoint returns 400 if
   any eventData fields are missing, even empty strings. Send all fields.

3. **contactId format** — Must be 20 alphanumeric chars (base62). GHL validates this.

4. **callId format** — Must look like a MongoDB ObjectId (24 hex chars, first 8 = unix
   timestamp in seconds hex). GHL validates structure.

5. **LiveKit SDK version** — Pin to 1.15.4. Newer versions have changed the Room API.
   `RoomEvent.TrackSubscribed` signature: `(track, publication, participant)`.

6. **HTTPS only** — `getUserMedia` requires a secure origin. Always deploy on SSL.

7. **GHL Custom HTML CSP** — `cdn.jsdelivr.net` is allowed. If blocked on a specific
   funnel page, self-host `livekit-client.umd.min.js` on Hetzner VPS.

8. **iOS AudioContext** — Must be created (or resumed) inside a user gesture handler.
   Create it inside the click handler, not at module load time.

9. **Mic analyser feedback** — Connect mic source → analyser but do NOT connect
   analyser → destination. The mic should only go UP to LiveKit, not to speakers.

10. **Voice AI configId vs widgetId** — These are different things. voiceAiConfigId
    comes from /voice-ai/builder/{id}. widgetId comes from /chat-widget/builder/{id}.
    Both are required in the call-start payload.

---

## FILE STRUCTURE (voice portal variant repo)

```
voice-portal/
├── SKILL.md                    # this context doc (for Claude Code)
├── template/
│   └── widget.template.html    # base template with all fixed blocks
├── variants/
│   ├── 01-orb/
│   │   └── widget.html         # canvas blob orb + mic analyser
│   ├── 02-matrix/
│   │   └── widget.html         # WebGL2 matrix rain sphere
│   ├── 03-stargate/
│   │   └── widget.html         # iris with chevrons + kawoosh
│   └── 04-inception/
│       └── widget.html         # KIFS raymarcher, gold/cyan voice seams
├── gallery/
│   └── index.html              # iframe grid, all variants side by side
└── docs/
    └── ghl-embed-guide.md      # how to paste into GHL Custom HTML element
```

---

## CURRENT STATUS

- Widget variants 01-orb, 02-matrix, 03-stargate, 04-inception: built and working
- IDs confirmed: locationId, widgetId, voiceAiConfigId all valid
- Audio bug fix (muted element + MediaStream pattern): applied to all variants
- rlu-ghl CLI: in active development (voice-ai namespace not yet implemented)
- MCP server: in active development (voice-ai tools not yet implemented)

Next: implement voice-ai endpoints in both CLI and MCP using the HTTP patterns above.

---

# STAGE 19 (2026-06-25) — Voice selection + agent config shape (verified live)

## Agent config: where the voice lives
`GET /voice-ai/agents/{id}?locationId={loc}` (Tier-2 headers: `token-id`, `channel:APP`, `source:WEB_USER`,
`version:2021-07-28`, `origin/referer` = app). The voice + speech knobs are under **`agentSettings`**:
```jsonc
agentSettings: {
  voice:            { voiceId: "g6xIsTj2HwM6VR4iXFCw", name: "Jessica", provider: "RETELL" },
  language:         { code: "nl-NL", name: "Dutch" },
  voiceSpeed:       0.95,     // 0.5–2.0
  voiceVolume:      0.7,      // 0–1
  voiceTemperature: 0.15,     // expressiveness
  denoisingMode:    "noise-cancellation",
  sttMode:          "accurate",
  maxCallDuration:  300,
  endCallAfterSilenceMs: 10000, beginMessageDelayMs: 0, ringDurationMs: 5000,
  // + backgroundSound, backchannelWords[], boostedKeywords[], pronunciationDictionary[], …
}
```
Other agent-level keys: `agentPrompt`, `agentWelcomeMessage`/`welcomeMessageMode`, `llmModel` (e.g.
`flash_v2`), `knowledgeBaseIds[]`, `agentWorkingHours`, `inboundNumbers[]`, the `*Actions` tool arrays.

## Voice catalog — the "select a voice" surface (✅ implemented)
`GET /voice-ai/voices` → `{ voices[], total, page, pageSize }`. **No `locationId` param** (422 if sent).
- **1020 voices total**; paginated (`page`, `pageSize`); filterable by **`language`** (e.g. `nl-NL` → 12 Dutch).
- Each voice: `{ voiceId, name, previewUrl, recommended, multilingual, language, accent, category, gender }`.
- Custom/cloned voices surface in this same list. `previewUrl` = an mp3 sample.
- Code: `listVoices(ctx,{language?,page?,pageSize?})` in `src/voice-ai.ts`; CLI `rlu-ghl voice-ai voices [--language nl-NL]`.

## Setting the voice — endpoint still to capture
The agent-level writes **do NOT accept `agentSettings`**: both
`PUT /voice-ai/agents/{id}?publishAgent=true&mode=update` and `PATCH /voice-ai/agents/{id}` return
422 `"property agentSettings should not exist"` (they only update prompt/name/welcome). So the
voice/speech save uses a **dedicated endpoint** — capture it from the builder's own Save request
(Tier-3, `scripts/capture-voice-save.mjs`: change the voice in the UI → record the PUT/PATCH URL +
body). Until then voice SELECTION ships; programmatic voice SET is intentionally NOT shipped
(no fabricated writes — HARD RULE 8).
