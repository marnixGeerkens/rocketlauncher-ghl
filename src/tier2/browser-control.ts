/**
 * Browser control for Ask AI — a Playwright-backed replacement for GHL's Chrome extension.
 *
 * GHL's cloud agent can drive a browser: with `browserControlEnabled: true` on a chat, it issues
 * `browser.tool.execute` over a Socket.IO channel and waits for `browser.tool.result`. The
 * shipped executor is the "LeadConnector - Ask AI" Chrome extension, which needs a human at a
 * keyboard. This module speaks the same protocol and executes the same 15 tools against
 * Playwright contexts instead — headless, scriptable, several chats in parallel.
 *
 * Protocol, tool list, argument shapes and the timing/limit constants below were all decoded
 * from the extension's own bundle (v1.0.2); see `docs/ask-ai-platform.md` §4. Behaviour is kept
 * faithful to the extension so the cloud agent gets the outputs it was trained against.
 *
 * Concurrency: registration is keyed `browser-control:<userId>` — ONE channel per GHL user. The
 * `sessionId` inside each execute is the *chat* session, and each maps to its own isolated
 * BrowserContext here (the extension uses a Chrome tab group).
 */
import type { BrowserContext, Page } from 'playwright';

import { type AgentsCtx, SERVICES_BASE } from './agents.js';
import { type AskAiScope } from './askai.js';
import { resolveWebIdentity } from './identity.js';
import { SocketIoClient } from './socketio.js';
import { launchBrowser } from '../tier3/browser.js';
import { hasStorageState, storageStatePath } from '../tier3/session.js';

const WS_PATH = '/copilot/ask-ai/ws';
const CHANNEL_PREFIX = 'browser-control';
const EV = {
  ping: 'client.ping',
  sessionStart: 'session.start',
  sessionReady: 'session.ready',
  execute: 'browser.tool.execute',
  result: 'browser.tool.result',
  runError: 'run:error',
} as const;

/** Constants lifted from the extension bundle so behaviour matches what the agent expects. */
const KEEPALIVE_MS = 15_000;
const VIEWPORT = { width: 1200, height: 750 };   // the extension downscales screenshots to this
const JPEG_QUALITY = 70;
const PAGE_TEXT_MAX = 20_000;
const WAIT_DEFAULT_MS = 3_000;
const WAIT_MAX_MS = 10_000;
const DOM_IDLE_MS = 350;
const MAX_ACTIONS = 30;              // per `computer` call
const MAX_COMPUTER_WAIT_S = 30;
const ACTION_DELAY_MIN_MS = 40;
const ACTION_DELAY_MAX_MS = 140;
const SCROLL_PX_PER_UNIT = 100;
const SCROLL_DEFAULT_AMOUNT = 3;
const LOG_LIMIT = 100;               // default read_* limit
const LOG_BUFFER = 1_000;            // ring size per page

const PAGE_TOOLS = ['get_page_text', 'ping', 'wait', 'cursor'];
const NAV_TOOLS = ['navigate', 'go_back', 'go_forward', 'reload', 'open_tab', 'switch_tab', 'list_tabs', 'close_tab'];
const POWER_TOOLS = ['computer', 'read_console_messages', 'read_network_requests', 'run_javascript'];
/** Tools the extension follows with a settle + screenshot. */
const SCREENSHOT_AFTER = new Set(['navigate', 'go_back', 'go_forward', 'reload', 'open_tab', 'switch_tab']);

export const BROWSER_TOOLS = [...PAGE_TOOLS, ...NAV_TOOLS, ...POWER_TOOLS];

export interface ToolResult {
  output?: unknown;
  isError: boolean;
  errorMessage?: string;
  /** `data:image/jpeg;base64,…` */
  screenshot?: string;
}

const ok = (output: unknown): ToolResult => ({ output, isError: false });
const fail = (errorMessage: string): ToolResult => ({ isError: true, errorMessage });

interface ConsoleEntry { level: string; text: string; url?: string; ts: number }
interface NetworkEntry { url: string; method: string; status: number; type?: string; ts: number }

/** One chat session's isolated browser: the Playwright answer to a Chrome tab group. */
interface Workspace {
  context: BrowserContext;
  active: number;
  console: Map<Page, ConsoleEntry[]>;
  network: Map<Page, NetworkEntry[]>;
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

function requireString(v: unknown, name: string): string {
  if (typeof v !== 'string' || !v) throw new Error(`${name} is required`);
  return v;
}

function requireNumber(v: unknown, name: string): number {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) throw new Error(`${name} must be a number`);
  return n;
}

/** The extension accepts `[x, y]` or `{x, y}`. */
function coordinate(v: unknown): [number, number] {
  if (Array.isArray(v) && v.length >= 2) return [Number(v[0]) || 0, Number(v[1]) || 0];
  const o = v as { x?: unknown; y?: unknown } | undefined;
  return [Number(o?.x) || 0, Number(o?.y) || 0];
}

const MODIFIER_NAMES: Record<string, 'Alt' | 'Control' | 'Meta' | 'Shift'> = {
  alt: 'Alt', option: 'Alt', ctrl: 'Control', control: 'Control',
  cmd: 'Meta', command: 'Meta', meta: 'Meta', super: 'Meta', win: 'Meta', shift: 'Shift',
};

function parseModifiers(v: unknown): Array<'Alt' | 'Control' | 'Meta' | 'Shift'> {
  if (!v) return [];
  return String(v)
    .split(/[+,\s]+/)
    .map((m) => MODIFIER_NAMES[m.trim().toLowerCase()])
    .filter((m): m is 'Alt' | 'Control' | 'Meta' | 'Shift' => Boolean(m));
}

const KEY_NAMES: Record<string, string> = {
  enter: 'Enter', return: 'Enter', tab: 'Tab', escape: 'Escape', esc: 'Escape',
  backspace: 'Backspace', delete: 'Delete', space: 'Space', up: 'ArrowUp', down: 'ArrowDown',
  left: 'ArrowLeft', right: 'ArrowRight', home: 'Home', end: 'End',
  pageup: 'PageUp', pagedown: 'PageDown', insert: 'Insert',
};

/** "ctrl+a" / "Enter" / "cmd+shift+p" → a Playwright `keyboard.press` string. */
export function toPlaywrightKey(raw: string, modifiers?: unknown): string {
  const parts = raw.split(/[+]/).map((p) => p.trim()).filter(Boolean);
  const mods = [...parseModifiers(modifiers)];
  const keys: string[] = [];
  for (const p of parts) {
    const asMod = MODIFIER_NAMES[p.toLowerCase()];
    if (asMod) { if (!mods.includes(asMod)) mods.push(asMod); continue; }
    keys.push(KEY_NAMES[p.toLowerCase()] ?? (p.length === 1 ? p : p[0].toUpperCase() + p.slice(1)));
  }
  return [...mods, ...keys].join('+');
}

/** Replicates the extension's readability heuristic so page text reads the same. */
const CONTENT_SELECTORS = [
  'article', 'main', '[class*="articleBody"]', '[class*="post-content"]',
  '[class*="entry-content"]', '[role="main"]', '.content', '#content',
];

export interface BrowserControlOptions {
  scope: AskAiScope;
  ctx: AgentsCtx;
  headless?: boolean;
  /**
   * Attach to an ALREADY-RUNNING Chrome over CDP (e.g. `http://127.0.0.1:9222`) instead of
   * launching a fresh browser. Chrome must have been started with `--remote-debugging-port`;
   * the flag cannot be added to a running instance. In this mode every chat shares the real
   * profile's context — its live tabs, its logins — and nothing is closed on stop.
   */
  cdpEndpoint?: string;
  /** Pinned by the extension to claude-opus-4-8. */
  model?: string;
  provider?: string;
  timezone?: string;
  onLog?: (line: string) => void;
}

export interface BrowserControlHandle {
  /** `browser-control:<userId>` — the registration key. */
  channel: string;
  stop: () => Promise<void>;
}

/**
 * Connect as a browser-control client and serve tool calls until `stop()`.
 * Resolves once the socket is open; the work loop runs in the background.
 */
export async function startBrowserControl(opts: BrowserControlOptions): Promise<BrowserControlHandle> {
  const { scope, ctx } = opts;
  // Both tokens matter: `authToken` authenticates the socket, `tokenId` (the Firebase ID token)
  // is what session.start validates — sending the custom token instead answers `Unauthorized: E003`.
  const identity = await resolveWebIdentity(ctx);
  const log = opts.onLog ?? ((): void => {});
  const account = ctx.account ?? 'default';

  const attached = Boolean(opts.cdpEndpoint);
  const browser = attached
    ? await (await import('playwright')).chromium.connectOverCDP(opts.cdpEndpoint!)
    : await launchBrowser({ headless: opts.headless ?? true });
  const spaces = new Map<string, Workspace>();

  /**
   * Attached mode: one shared context — the user's real profile. Isolating chats would mean
   * new contexts, which is exactly what "use the browser I already have open" rules out, so
   * chats share the tabs and differ only in which one they treat as active.
   */
  const sharedContext = attached
    ? browser.contexts()[0] ?? await browser.newContext()
    : undefined;

  const workspace = async (sessionId: string): Promise<Workspace> => {
    const existing = spaces.get(sessionId);
    if (existing && existing.context.pages().length) return existing;

    const context = sharedContext ?? await browser.newContext({
      viewport: VIEWPORT,
      deviceScaleFactor: 1,
      ...(hasStorageState(account) ? { storageState: storageStatePath(account) } : {}),
    });
    const space: Workspace = { context, active: 0, console: new Map(), network: new Map() };
    context.on('page', (p) => instrument(space, p));
    if (attached) {
      // Adopt the tabs that are already open; start on whichever one is frontmost.
      context.pages().forEach((p) => instrument(space, p));
      space.active = Math.max(0, context.pages().length - 1);
      log(`▶ chat ${sessionId} attached to your Chrome (${context.pages().length} open tab(s))`);
      // Screenshots come back at the real window size. The agent was trained against the
      // extension's 1200×750 frame, so a much larger window can skew its click coordinates.
      const vp = context.pages()[space.active]?.viewportSize();
      if (vp) {
        log(`   viewport ${vp.width}×${vp.height}${vp.width > VIEWPORT.width * 1.4 || vp.height > VIEWPORT.height * 1.4 ? ' — larger than the 1200×750 the agent expects; resize the window if clicks land off' : ''}`);
      }
    } else {
      const page = await context.newPage();
      instrument(space, page);
      log(`▶ new browser context for chat ${sessionId}`);
    }
    spaces.set(sessionId, space);
    return space;
  };

  const executor = new ToolExecutor(workspace);

  const socket = new SocketIoClient({
    origin: SERVICES_BASE,
    path: WS_PATH,
    auth: { authorization: `Bearer ${identity.authToken}`, source: 'WEB_USER' },
    onLog: log,
  });

  const channel = `${CHANNEL_PREFIX}:${identity.userId}`;
  // Both tokens live ~1 h, and this client is meant to stay up much longer, so every (re)connect
  // re-mints them rather than replaying a pair that may have aged out.
  const register = async (fresh = identity): Promise<void> => {
    socket.send(EV.sessionStart, {
      sessionId: channel,
      payload: {
        provider: opts.provider ?? 'anthropic',
        model: opts.model ?? 'claude-opus-4-8',
        userId: fresh.userId,
        companyId: fresh.companyId || scope.companyId,
        locationId: scope.locationId,
        timezone: opts.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
        token: fresh.tokenId,
        authorization: `Bearer ${fresh.authToken}`,
        source: 'WEB_USER',
        browserCapable: true,
      },
    });
  };

  let first = true;
  socket.on('connect', () => {
    void (async (): Promise<void> => {
      log(`🔌 connected — registering ${channel}`);
      const fresh = first ? identity : await resolveWebIdentity(ctx).catch((e: Error) => { log(`⚠ token refresh failed: ${e.message}`); return identity; });
      first = false;
      await register(fresh);
    })();
  });
  socket.on(EV.sessionReady, () => log('✅ session.ready — the agent can drive this browser'));
  socket.on(EV.runError, (e: unknown) => log(`⚠ run:error ${JSON.stringify(e).slice(0, 300)}`));
  socket.on('error', (e: Error) => log(`⚠ ${e.message}`));

  socket.on(EV.execute, (msg: unknown) => {
    const m = (msg ?? {}) as { sessionId?: string; toolCallId?: string; toolName?: string; args?: Record<string, unknown> };
    if (!m.sessionId || !m.toolCallId) return;
    void (async (): Promise<void> => {
      log(`→ ${m.toolName} ${JSON.stringify(m.args ?? {}).slice(0, 160)}`);
      const result = await executor.run(m.sessionId!, m.toolName ?? '', m.args ?? {});
      log(`← ${m.toolName} ${result.isError ? `ERROR ${result.errorMessage}` : 'ok'}${result.screenshot ? ' +shot' : ''}`);
      socket.send(EV.result, { payload: { toolCallId: m.toolCallId, sessionId: m.sessionId, ...result } });
    })();
  });

  socket.open();
  const keepalive = setInterval(() => socket.send(EV.ping), KEEPALIVE_MS);

  return {
    channel,
    stop: async (): Promise<void> => {
      clearInterval(keepalive);
      socket.close();
      // Attached mode drives the user's own Chrome — detach, never close their windows.
      if (attached) { await browser.close().catch(() => {}); return; }
      for (const s of spaces.values()) await s.context.close().catch(() => {});
      await browser.close().catch(() => {});
    },
  };
}

/** Attach the console + network ring buffers `read_console_messages`/`read_network_requests` read. */
function instrument(space: Workspace, page: Page): void {
  const push = <T>(map: Map<Page, T[]>, entry: T): void => {
    const arr = map.get(page) ?? [];
    arr.push(entry);
    if (arr.length > LOG_BUFFER) arr.splice(0, arr.length - LOG_BUFFER);
    map.set(page, arr);
  };
  page.on('console', (m) => push(space.console, { level: m.type(), text: m.text(), url: m.location().url, ts: Date.now() }));
  page.on('pageerror', (e) => push(space.console, { level: 'error', text: e.message, ts: Date.now() }));
  page.on('request', (r) => push(space.network, { url: r.url(), method: r.method(), status: 0, type: r.resourceType(), ts: Date.now() }));
  page.on('response', (r) => push(space.network, { url: r.url(), method: r.request().method(), status: r.status(), type: r.request().resourceType(), ts: Date.now() }));
  page.on('close', () => { space.console.delete(page); space.network.delete(page); });
}

/** Runs one tool call against a chat session's workspace. */
class ToolExecutor {
  constructor(private readonly workspace: (sessionId: string) => Promise<Workspace>) {}

  async run(sessionId: string, toolName: string, args: Record<string, unknown>): Promise<ToolResult> {
    try {
      const space = await this.workspace(sessionId);
      const result = await this.dispatch(space, toolName, args);
      if (!result.isError && SCREENSHOT_AFTER.has(toolName)) {
        await this.settle(space);
        const shot = await this.screenshot(space);
        if (shot) result.screenshot = shot;
      }
      return result;
    } catch (e) {
      return fail(e instanceof Error ? e.message : String(e));
    }
  }

  private async dispatch(space: Workspace, tool: string, a: Record<string, unknown>): Promise<ToolResult> {
    switch (tool) {
      // ── page ──────────────────────────────────────────────────────────────
      case 'ping':
        return ok('pong');
      case 'wait': {
        const ms = Math.min(Number(a.ms ?? WAIT_DEFAULT_MS) || WAIT_DEFAULT_MS, WAIT_MAX_MS);
        await this.settle(space, ms);
        return ok('waited');
      }
      case 'cursor':
        // Cosmetic in the extension (an injected pointer overlay); nothing to do headless.
        return ok('cursor');
      case 'get_page_text': {
        const maxChars = typeof a.maxChars === 'number' ? a.maxChars : PAGE_TEXT_MAX;
        const page = this.page(space);
        const data = await page.evaluate(
          ([selectors, limit]) => {
            let root: Element | null = null;
            for (const s of selectors as string[]) { root = document.querySelector(s); if (root) break; }
            root = root ?? document.body;
            const clone = root.cloneNode(true) as Element;
            clone.querySelectorAll('script, style, noscript, template, svg').forEach((el) => el.remove());
            const text = (clone.textContent ?? '').replace(/\s+/g, ' ').trim();
            return {
              title: document.title || '',
              url: location.href,
              sourceTag: root.tagName.toLowerCase(),
              text: text.substring(0, limit as number),
            };
          },
          [CONTENT_SELECTORS, maxChars] as [string[], number],
        );
        return ok(JSON.stringify(data));
      }

      // ── navigation ────────────────────────────────────────────────────────
      case 'navigate':
        await this.page(space).goto(requireString(a.url, 'url'), { waitUntil: 'domcontentloaded' });
        return ok('navigated');
      case 'go_back':
        await this.page(space).goBack({ waitUntil: 'domcontentloaded' });
        return ok('went back');
      case 'go_forward':
        await this.page(space).goForward({ waitUntil: 'domcontentloaded' });
        return ok('went forward');
      case 'reload':
        await this.page(space).reload({ waitUntil: 'domcontentloaded' });
        return ok('reloaded');
      case 'open_tab': {
        const page = await space.context.newPage();
        await page.goto(requireString(a.url, 'url'), { waitUntil: 'domcontentloaded' });
        space.active = space.context.pages().indexOf(page);
        return ok(`opened tab ${space.active}`);
      }
      case 'switch_tab': {
        const id = requireNumber(a.tabId, 'tabId');
        const pages = space.context.pages();
        if (!pages[id]) return fail(`No tab ${id} (have ${pages.length})`);
        space.active = id;
        await pages[id].bringToFront();
        return ok('switched');
      }
      case 'close_tab': {
        const id = requireNumber(a.tabId, 'tabId');
        const pages = space.context.pages();
        if (!pages[id]) return fail(`No tab ${id} (have ${pages.length})`);
        await pages[id].close();
        space.active = Math.max(0, Math.min(space.active, space.context.pages().length - 1));
        return ok('closed');
      }
      case 'list_tabs': {
        const pages = space.context.pages();
        const tabs = await Promise.all(pages.map(async (p, i) => ({ tabId: i, url: p.url(), title: await p.title().catch(() => ''), active: i === space.active })));
        return ok(JSON.stringify(tabs));
      }

      // ── power ─────────────────────────────────────────────────────────────
      case 'computer':
        return this.runComputer(space, a);
      case 'read_console_messages': {
        const pattern = a.pattern ? new RegExp(String(a.pattern), 'i') : undefined;
        let entries = space.console.get(this.page(space)) ?? [];
        if (a.onlyErrors === true) entries = entries.filter((e) => e.level === 'error');
        if (pattern) entries = entries.filter((e) => pattern.test(e.text));
        const limit = typeof a.limit === 'number' ? a.limit : LOG_LIMIT;
        const slice = entries.slice(-limit);
        if (a.clear === true) space.console.set(this.page(space), []);
        return ok(slice.length ? slice.map((e) => `[${e.level}] ${e.text}${e.url ? ` (${e.url})` : ''}`).join('\n') : 'No console messages.');
      }
      case 'read_network_requests': {
        const pattern = a.urlPattern ? new RegExp(String(a.urlPattern), 'i') : undefined;
        let entries = space.network.get(this.page(space)) ?? [];
        if (pattern) entries = entries.filter((e) => pattern.test(e.url));
        const limit = typeof a.limit === 'number' ? a.limit : LOG_LIMIT;
        const slice = entries.slice(-limit);
        if (a.clear === true) space.network.set(this.page(space), []);
        return ok(slice.length ? slice.map((e) => `${e.method} ${e.status || '...'} ${e.url}${e.type ? ` [${e.type}]` : ''}`).join('\n') : 'No network requests.');
      }
      case 'run_javascript': {
        const code = requireString(a.code ?? a.text, 'code');
        // The extension answers a bare "executed"; returning the value too is strictly more
        // useful to the agent and costs nothing when the expression yields undefined.
        const value = await this.page(space).evaluate<unknown, string>(
          (src) => (0, eval)(src) as unknown,
          code,
        );
        return ok(value === undefined ? 'executed' : `executed: ${safeJson(value)}`);
      }

      // `fill_form` is the extension's credential prompt — it asks the human to type secrets into
      // a native popup. There is no human here, so decline rather than fake it.
      case 'fill_form':
        return fail('fill_form is not available: this browser-control client is headless, so no one can enter credentials. Log the browser in beforehand (rlu-ghl auth login) or use `computer` type actions.');

      default:
        return fail(`Unknown browser tool: ${tool}`);
    }
  }

  /** The `computer` tool: a batch of low-level input actions, then one end screenshot. */
  private async runComputer(space: Workspace, a: Record<string, unknown>): Promise<ToolResult> {
    const actions = Array.isArray(a.actions) ? (a.actions as Array<Record<string, unknown>>) : null;
    if (!actions || actions.length === 0) return fail('computer requires a non-empty `actions` array');
    if (actions.length > MAX_ACTIONS) return fail(`computer accepts at most ${MAX_ACTIONS} actions per call (got ${actions.length})`);

    const played: string[] = [];
    for (let i = 0; i < actions.length; i++) {
      const step = actions[i];
      const name = String(step.action ?? '');
      // The extension paces input with a small jitter so pages see human-ish timing.
      if (i > 0 && name !== 'wait' && name !== 'screenshot') {
        await sleep(ACTION_DELAY_MIN_MS + Math.random() * (ACTION_DELAY_MAX_MS - ACTION_DELAY_MIN_MS));
      }
      let res: ToolResult;
      try {
        res = await this.runComputerAction(space, step);
      } catch (e) {
        res = fail(e instanceof Error ? e.message : String(e));
      }
      if (res.isError) {
        const detail = `Played ${i} of ${actions.length} action(s)${played.length ? ` (${played.join(', ')})` : ''}; step ${i + 1} (${name || 'unknown'}) failed: ${res.errorMessage ?? 'error'}`;
        return this.withEndScreenshot(space, fail(detail));
      }
      if (res.screenshot) return this.withEndScreenshot(space, res);   // explicit screenshot action
      played.push(name);
    }
    return this.withEndScreenshot(space, ok(`played ${played.length} action(s): ${played.join(', ')}`));
  }

  private async runComputerAction(space: Workspace, step: Record<string, unknown>): Promise<ToolResult> {
    const page = this.page(space);
    const action = String(step.action ?? '');
    const [x, y] = coordinate(step.coordinate);
    const modifiers = parseModifiers(step.modifiers);

    switch (action) {
      case 'screenshot': {
        const shot = await this.screenshot(space);
        return shot ? { isError: false, output: 'screenshot', screenshot: shot } : fail('Screenshot failed');
      }
      case 'left_click':
        await withModifiers(page, modifiers, () => page.mouse.click(x, y));
        return ok('clicked');
      case 'right_click':
        await withModifiers(page, modifiers, () => page.mouse.click(x, y, { button: 'right' }));
        return ok('right-clicked');
      case 'double_click':
        await withModifiers(page, modifiers, () => page.mouse.click(x, y, { clickCount: 2 }));
        return ok('double-clicked');
      case 'triple_click':
        await withModifiers(page, modifiers, () => page.mouse.click(x, y, { clickCount: 3 }));
        return ok('triple-clicked');
      case 'hover':
        await page.mouse.move(x, y);
        return ok('hovered');
      case 'wait': {
        const seconds = Math.min(Number(step.duration) || 1, MAX_COMPUTER_WAIT_S);
        await sleep(seconds * 1000);
        return ok(`waited ${seconds}s`);
      }
      case 'type':
        await page.keyboard.insertText(requireString(step.text, 'text'));
        return ok('typed');
      case 'key':
        await page.keyboard.press(toPlaywrightKey(requireString(step.text ?? step.key, 'key'), step.modifiers));
        return ok('pressed');
      case 'scroll': {
        const amount = typeof step.scroll_amount === 'number' ? step.scroll_amount : SCROLL_DEFAULT_AMOUNT;
        const dir = String(step.scroll_direction ?? 'down');
        const dx = dir === 'left' ? -amount * SCROLL_PX_PER_UNIT : dir === 'right' ? amount * SCROLL_PX_PER_UNIT : 0;
        const dy = dir === 'up' ? -amount * SCROLL_PX_PER_UNIT : dir === 'down' ? amount * SCROLL_PX_PER_UNIT : 0;
        await page.mouse.move(x, y);
        await page.mouse.wheel(dx, dy);
        return ok('scrolled');
      }
      case 'drag': {
        const [sx, sy] = coordinate(step.start_coordinate);
        await page.mouse.move(sx, sy);
        await page.mouse.down();
        await page.mouse.move(x, y);
        await page.mouse.up();
        return ok('dragged');
      }
      default:
        return fail(`Unknown computer action: ${action}`);
    }
  }

  private async withEndScreenshot(space: Workspace, result: ToolResult): Promise<ToolResult> {
    if (!result.screenshot) {
      const shot = await this.screenshot(space);
      if (shot) result.screenshot = shot;
    }
    return result;
  }

  private page(space: Workspace): Page {
    const pages = space.context.pages();
    if (!pages.length) throw new Error('No open page in this browser session.');
    return pages[Math.min(space.active, pages.length - 1)];
  }

  /** JPEG data URL at the viewport size the extension downscales to. */
  private async screenshot(space: Workspace): Promise<string | undefined> {
    try {
      const buf = await this.page(space).screenshot({ type: 'jpeg', quality: JPEG_QUALITY });
      return `data:image/jpeg;base64,${buf.toString('base64')}`;
    } catch {
      return undefined;
    }
  }

  /** Let the page finish its work: network quiet, then a short DOM-idle grace. */
  private async settle(space: Workspace, ms = WAIT_DEFAULT_MS): Promise<void> {
    const page = this.page(space);
    await page.waitForLoadState('networkidle', { timeout: ms }).catch(() => {});
    await sleep(DOM_IDLE_MS);
  }
}

/** `page.mouse.click` takes no modifiers, so hold them on the keyboard around the click. */
async function withModifiers(page: Page, modifiers: string[], fn: () => Promise<void>): Promise<void> {
  for (const m of modifiers) await page.keyboard.down(m);
  try {
    await fn();
  } finally {
    for (const m of [...modifiers].reverse()) await page.keyboard.up(m);
  }
}

function safeJson(v: unknown): string {
  try { return JSON.stringify(v) ?? String(v); } catch { return String(v); }
}
