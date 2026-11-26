import { Tool } from '@modelcontextprotocol/sdk/types.js';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { dirname, join } from 'node:path';
import { existsSync } from 'node:fs';

const execFileAsync = promisify(execFile);

/**
 * Rentals / Services tools — Tier-2 control of GHL "Calendars → Services / Rentals".
 *
 * These do NOT use the official GHL API (Bearer PIT). Rentals live on an internal
 * endpoint (services.leadconnectorhq.com) that only accepts the live in-session
 * `token-id`, harvested from the user's own logged-in browser via Playwright.
 *
 * Rather than re-implement the browser-session harvest in the server, this class
 * bridges to the proven CLI `scripts/rentals.mjs` (same repo) and parses its
 * `--json` output. That keeps ONE source of truth for the reverse-engineered API.
 *
 * Requires, on the machine running the server:
 *   - a valid GHL browser session at ~/.rlu-ghl/sessions/default/storageState.json
 *     (created once by the CLI login), and
 *   - Playwright (already a dependency).
 * If no session exists the tool returns a clear, actionable error.
 */

// Repo root, resolved from this file's location (dist/tools/rentals-tools.js, CommonJS) or an override.
const here = __dirname;
function resolveScript(): string | null {
  const candidates = [
    process.env.RLU_RENTALS_SCRIPT,
    join(here, '..', '..', 'scripts', 'rentals.mjs'), // dist/tools -> repo root
    join(here, '..', 'scripts', 'rentals.mjs'),
    join(process.cwd(), 'scripts', 'rentals.mjs'),
  ].filter(Boolean) as string[];
  return candidates.find((p) => existsSync(p)) ?? null;
}

const industryType: Tool['inputSchema']['properties'] = {
  type: { type: 'string', enum: ['rental', 'service'], description: 'Which tab: "rental" (Rentals) or "service" (Services). Default rental.' },
  locationId: { type: 'string', description: 'GHL location id. Defaults to $GHL_LOCATION_ID.' },
};

const RENTALS_TOOLS: Tool[] = [
  {
    name: 'rentals_list',
    description: 'List all rental/service listings for a location (Calendars → Services/Rentals). Returns the raw listing objects.',
    inputSchema: { type: 'object', properties: { ...industryType } },
    _meta: { labels: { category: 'rentals', access: 'read', complexity: 'simple' } },
  },
  {
    name: 'rentals_get',
    description: 'Get one rental/service listing by id (full object incl. images, pricing, description HTML).',
    inputSchema: { type: 'object', properties: { id: { type: 'string', description: 'Listing id.' }, ...industryType }, required: ['id'] },
    _meta: { labels: { category: 'rentals', access: 'read', complexity: 'simple' } },
  },
  {
    name: 'rentals_categories',
    description: 'List rental/service categories for a location.',
    inputSchema: { type: 'object', properties: { ...industryType } },
    _meta: { labels: { category: 'rentals', access: 'read', complexity: 'simple' } },
  },
  {
    name: 'rentals_create',
    description: 'Create a rental/service listing. External web image URLs (Unsplash, booking CDN) persist directly — no upload needed. Description accepts inline-styled HTML for rich public booking pages.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Listing name.' },
        price: { type: 'number', description: 'Base price. Default 0.' },
        unit: { type: 'string', description: 'Pricing/booking unit: hour, day, night, week, month. Default day.' },
        description: { type: 'string', description: 'Description; supports inline-styled HTML.' },
        images: { type: 'array', items: { type: 'string' }, description: 'Image URLs; first becomes the cover.' },
        quantity: { type: 'number', description: 'Stock/units. >1 enables the Stock counter. Default 1.' },
        ...industryType,
      },
      required: ['name'],
    },
    _meta: { labels: { category: 'rentals', access: 'write', complexity: 'moderate' } },
  },
  {
    name: 'rentals_update',
    description: 'Update a rental/service listing by id. Only pass fields to change.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Listing id.' },
        name: { type: 'string' },
        price: { type: 'number' },
        unit: { type: 'string', description: 'hour, day, night, week, month.' },
        status: { type: 'string', enum: ['active', 'inactive'], description: 'Publish state.' },
        images: { type: 'array', items: { type: 'string' }, description: 'Replace the image set with these URLs.' },
        ...industryType,
      },
      required: ['id'],
    },
    _meta: { labels: { category: 'rentals', access: 'write', complexity: 'moderate' } },
  },
  {
    name: 'rentals_add_image',
    description: 'Append one or more image URLs to an existing listing (keeps current images).',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Listing id.' },
        images: { type: 'array', items: { type: 'string' }, description: 'Image URLs to append.' },
        ...industryType,
      },
      required: ['id', 'images'],
    },
    _meta: { labels: { category: 'rentals', access: 'write', complexity: 'simple' } },
  },
  {
    name: 'rentals_delete',
    description: 'Delete a rental/service listing by id.',
    inputSchema: { type: 'object', properties: { id: { type: 'string', description: 'Listing id.' }, ...industryType }, required: ['id'] },
    _meta: { labels: { category: 'rentals', access: 'delete', complexity: 'simple' } },
  },
];

export class RentalsTools {
  getToolDefinitions(): Tool[] {
    return RENTALS_TOOLS;
  }

  async handleToolCall(toolName: string, args: Record<string, unknown>): Promise<unknown> {
    const script = resolveScript();
    if (!script) {
      throw new Error('rentals CLI (scripts/rentals.mjs) not found. Set RLU_RENTALS_SCRIPT or run from the repo root.');
    }

    const loc = (args.locationId as string) || process.env.GHL_LOCATION_ID;
    if (!loc) throw new Error('locationId is required (pass it or set GHL_LOCATION_ID).');
    const type = (args.type as string) === 'service' ? 'service' : 'rental';

    const base = ['--loc', loc, '--type', type, '--json'];
    let argv: string[];

    switch (toolName) {
      case 'rentals_list':
        argv = ['list', ...base];
        break;
      case 'rentals_get':
        argv = ['get', this.id(args), ...base];
        break;
      case 'rentals_categories':
        argv = ['cats', ...base];
        break;
      case 'rentals_create': {
        argv = ['create', '--name', this.str(args.name, 'name'), ...base];
        if (args.price != null) argv.push('--price', String(args.price));
        if (args.unit) argv.push('--unit', String(args.unit));
        if (args.description) argv.push('--desc', String(args.description));
        if (args.quantity != null) argv.push('--qty', String(args.quantity));
        for (const url of this.images(args.images)) argv.push('--image', url);
        break;
      }
      case 'rentals_update': {
        argv = ['update', this.id(args), ...base];
        if (args.name) argv.push('--name', String(args.name));
        if (args.price != null) argv.push('--price', String(args.price));
        if (args.unit) argv.push('--unit', String(args.unit));
        if (args.status) argv.push('--status', String(args.status));
        for (const url of this.images(args.images)) argv.push('--image', url);
        break;
      }
      case 'rentals_add_image': {
        const urls = this.images(args.images);
        if (!urls.length) throw new Error('images is required');
        // add-image takes positional <id> <URL...>; keep flags after.
        argv = ['add-image', this.id(args), ...urls, ...base];
        break;
      }
      case 'rentals_delete':
        argv = ['delete', this.id(args), '--yes', ...base];
        break;
      default:
        throw new Error(`Unknown rentals tool: ${toolName}`);
    }

    return this.run(script, argv);
  }

  private async run(script: string, argv: string[]): Promise<unknown> {
    try {
      const { stdout } = await execFileAsync(process.execPath, [script, ...argv], {
        cwd: dirname(dirname(script)), // repo root
        maxBuffer: 16 * 1024 * 1024,
        timeout: 120_000,
      });
      const text = stdout.trim();
      try {
        return JSON.parse(text);
      } catch {
        return { output: text };
      }
    } catch (err: unknown) {
      const e = err as { stderr?: string; message?: string };
      const detail = (e.stderr || e.message || 'unknown error').toString().trim();
      throw new Error(`rentals CLI failed: ${detail.slice(0, 500)}`);
    }
  }

  private id(args: Record<string, unknown>): string {
    return this.str(args.id, 'id');
  }

  private str(v: unknown, field: string): string {
    if (v == null || v === '') throw new Error(`${field} is required`);
    return String(v);
  }

  private images(v: unknown): string[] {
    if (v == null) return [];
    if (Array.isArray(v)) return v.map(String).filter(Boolean);
    return [String(v)];
  }
}
