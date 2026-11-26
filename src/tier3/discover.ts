/**
 * STAGE 6 — Workflow Builder Intelligence (Tier 3).
 *
 * Drives the GHL workflow builder with the user's saved session and records ALL Fetch/XHR to the
 * internal backend + Firebase, so we can learn the complete trigger/action/AI-agent surface.
 * Auth headers are redacted in the saved capture. Captures are gitignored secrets.
 */
import type { Browser, Page, Request, Response } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launchBrowser, newContext } from './browser.js';
import { ensureSessionDir, hasStorageState } from './session.js';

const CAPTURE_HOSTS = [
  'backend.leadconnectorhq.com',
  'services.leadconnectorhq.com',
  'firebasestorage.googleapis.com',
];

const REDACT_HEADERS = new Set(['authorization', 'token-id', 'cookie', 'x-sso-session']);

export interface CapturedCall {
  method: string;
  url: string;
  resourceType: string;
  requestHeaders: Record<string, string>;
  requestBody?: string;
  status?: number;
  responseBody?: string;
}

function redactHeaders(h: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(h)) {
    out[k] = REDACT_HEADERS.has(k.toLowerCase()) ? '«redacted»' : v;
  }
  return out;
}

function relevant(url: string): boolean {
  return CAPTURE_HOSTS.some((h) => url.includes(h));
}

export interface DiscoverOptions {
  account: string;
  /** URL to open (default: the app's automation/workflows area). */
  url?: string;
  /** Seconds to keep capturing while the builder is driven/clicked. */
  durationSec?: number;
  /** Headful so the user can watch and click sections too (recommended for discovery). */
  headless?: boolean;
  locationId: string;
  nowIso: string;
  /** Try to programmatically open the trigger/action pickers. */
  autoEnumerate?: boolean;
}

export interface DiscoverResult {
  account: string;
  capturePath: string;
  totalCalls: number;
  domSnapshots: number;
  endpoints: string[];
  triggersSeen: string[];
  actionsSeen: string[];
}

/** Attach request/response capture to a page. Returns the growing array + a flush of pending. */
function attachCapture(page: Page): CapturedCall[] {
  const calls: CapturedCall[] = [];
  const pending = new Map<Request, CapturedCall>();

  page.on('request', (req: Request) => {
    const url = req.url();
    if (!relevant(url)) return;
    const call: CapturedCall = {
      method: req.method(),
      url,
      resourceType: req.resourceType(),
      requestHeaders: redactHeaders(req.headers()),
      requestBody: req.postData() ?? undefined,
    };
    pending.set(req, call);
    calls.push(call);
  });

  page.on('response', async (res: Response) => {
    const req = res.request();
    const call = pending.get(req);
    if (!call) return;
    call.status = res.status();
    try {
      const ct = res.headers()['content-type'] ?? '';
      if (ct.includes('json') || ct.includes('text')) {
        const body = await res.text();
        call.responseBody = body.length > 20000 ? body.slice(0, 20000) + '…«truncated»' : body;
      }
    } catch {
      /* body unavailable */
    } finally {
      pending.delete(req);
    }
  });

  return calls;
}

/** Heuristically pull trigger/action type names out of captured JSON responses. */
function extractCatalog(calls: CapturedCall[]): { triggers: string[]; actions: string[] } {
  const triggers = new Set<string>();
  const actions = new Set<string>();
  for (const c of calls) {
    if (!c.responseBody) continue;
    let data: unknown;
    try {
      data = JSON.parse(c.responseBody);
    } catch {
      continue;
    }
    const walk = (node: unknown): void => {
      if (Array.isArray(node)) return node.forEach(walk);
      if (node && typeof node === 'object') {
        const o = node as Record<string, unknown>;
        const key = String(o.key ?? o.type ?? o.value ?? '');
        const cat = String(o.category ?? o.group ?? '').toLowerCase();
        if (key && /trigger/i.test(c.url + cat)) triggers.add(key);
        if (key && /action|step/i.test(c.url + cat)) actions.add(key);
        Object.values(o).forEach(walk);
      }
    };
    walk(data);
  }
  return { triggers: [...triggers].sort(), actions: [...actions].sort() };
}

export async function discoverWorkflowBuilder(opts: DiscoverOptions): Promise<DiscoverResult> {
  if (!hasStorageState(opts.account)) {
    throw new Error(`No saved session for "${opts.account}". Run: rlu-ghl auth login --account ${opts.account}`);
  }
  const url =
    opts.url ?? `https://app.gohighlevel.com/v2/location/${opts.locationId}/automation/workflows`;
  const durationMs = (opts.durationSec ?? 90) * 1000;

  let browser: Browser | undefined;
  try {
    browser = await launchBrowser({ headless: opts.headless ?? false });
    const context = await newContext(browser, opts.account);
    const page = await context.newPage();
    const calls = attachCapture(page);

    await page.goto(url, { waitUntil: 'domcontentloaded' }).catch(() => undefined);
    await page.waitForLoadState('networkidle').catch(() => undefined);

    if (opts.autoEnumerate) {
      await tryEnumeratePickers(page).catch(() => undefined);
    }

    // Poll the DOM of EVERY frame (the builder runs in a cross-origin iframe) while the user
    // clicks around. Trigger/action lists are bundled in the UI, so the picker text is the only
    // reliable source. We keep unique snapshots of visible panel text.
    const domSnapshots: Array<{ frame: string; text: string }> = [];
    const seen = new Set<string>();
    const started = Date.now();
    while (Date.now() - started < durationMs) {
      for (const frame of page.frames()) {
        const text = await frame
          .evaluate(() => {
            // Capture text from open dialogs/panels/lists if present, else the whole body.
            const sel = '[role="dialog"], .modal, aside, .n8n-node-creator, [class*="picker"], [class*="panel"], [class*="action-list"], [class*="trigger"]';
            const nodes = Array.from(document.querySelectorAll(sel)).filter(
              (el) => (el as HTMLElement).offsetParent !== null,
            );
            const src = nodes.length ? nodes : [document.body];
            return src.map((el) => (el as HTMLElement).innerText || '').join('\n---\n');
          })
          .catch(() => '');
        if (text && text.trim().length > 20) {
          const key = `${frame.url()}::${text.length}::${text.slice(0, 60)}`;
          if (!seen.has(key)) {
            seen.add(key);
            domSnapshots.push({ frame: frame.url(), text: text.slice(0, 60000) });
          }
        }
      }
      await page.waitForTimeout(3000);
    }

    const dir = join(ensureSessionDir(opts.account), 'captures');
    mkdirSync(dir, { recursive: true });
    const capturePath = join(dir, `builder-${opts.nowIso.replace(/[:.]/g, '-')}.json`);
    const { triggers, actions } = extractCatalog(calls);
    writeFileSync(
      capturePath,
      JSON.stringify({ capturedAt: opts.nowIso, url, calls, domSnapshots }, null, 2),
      'utf8',
    );

    const endpoints = [...new Set(calls.map((c) => `${c.method} ${new URL(c.url).pathname}`))].sort();
    return {
      account: opts.account,
      capturePath,
      totalCalls: calls.length,
      domSnapshots: domSnapshots.length,
      endpoints,
      triggersSeen: triggers,
      actionsSeen: actions,
    };
  } finally {
    await browser?.close().catch(() => undefined);
  }
}

/** Best-effort: open the "add trigger" and "add action" pickers to trigger catalog loads. */
async function tryEnumeratePickers(page: Page): Promise<void> {
  const clickIfPresent = async (selectors: string[]): Promise<void> => {
    for (const sel of selectors) {
      const el = page.locator(sel).first();
      if ((await el.count().catch(() => 0)) > 0) {
        await el.click({ timeout: 3000 }).catch(() => undefined);
        await page.waitForTimeout(1500);
        return;
      }
    }
  };
  // These are best-effort anchors; the network capture is the source of truth regardless.
  await clickIfPresent(['text=Add New Trigger', 'text=Add Trigger', '[data-testid*="trigger"]']);
  await clickIfPresent(['text=Add New Action', 'text=Add Action', '[data-testid*="action"]', '.add-action']);
}
