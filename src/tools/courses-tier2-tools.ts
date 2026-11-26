import { Tool } from '@modelcontextprotocol/sdk/types.js';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { dirname, join } from 'node:path';
import { existsSync } from 'node:fs';

const execFileAsync = promisify(execFile);

/**
 * Courses (Memberships) tools — Tier-2 control of GHL "Memberships → Courses".
 *
 * The public API only imports/exports courses; BUILDING them (products, modules, lessons)
 * runs on the internal endpoint services.leadconnectorhq.com/membership, authed with the
 * live admin JWT harvested from the user's own logged-in browser (Bearer). This class bridges
 * to the proven CLI scripts/courses.mjs (--json), keeping ONE source of truth for the API.
 * A course = a "product"; modules = "categories"; lessons = "posts".
 *
 * Requires a valid GHL session at ~/.rlu-ghl/sessions/default (created by the CLI login).
 */
const here = __dirname;
function resolveScript(): string | null {
  const candidates = [
    process.env.RLU_COURSES_SCRIPT,
    join(here, '..', '..', 'scripts', 'courses.mjs'),
    join(here, '..', 'scripts', 'courses.mjs'),
    join(process.cwd(), 'scripts', 'courses.mjs'),
  ].filter(Boolean) as string[];
  return candidates.find((p) => existsSync(p)) ?? null;
}

const loc: Tool['inputSchema']['properties'] = {
  locationId: { type: 'string', description: 'GHL location id. Defaults to $GHL_LOCATION_ID.' },
};

const COURSES_TOOLS: Tool[] = [
  {
    name: 'courses_list',
    description: 'List all courses (Membership products) for a location.',
    inputSchema: { type: 'object', properties: { ...loc } },
    _meta: { labels: { category: 'courses', access: 'read', complexity: 'simple' } },
  },
  {
    name: 'courses_get',
    description: 'Get one course by product id. Pass tree=true to include its modules/categories.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' }, tree: { type: 'boolean' }, ...loc }, required: ['id'] },
    _meta: { labels: { category: 'courses', access: 'read', complexity: 'simple' } },
  },
  {
    name: 'courses_create',
    description: 'Create an empty course (product). Returns { id }. Use courses_add_module / courses_add_lesson to fill it, or courses_build for a whole tree at once.',
    inputSchema: { type: 'object', properties: { title: { type: 'string' }, description: { type: 'string' }, ...loc }, required: ['title'] },
    _meta: { labels: { category: 'courses', access: 'write', complexity: 'simple' } },
  },
  {
    name: 'courses_add_module',
    description: 'Add a module (category) to a course.',
    inputSchema: { type: 'object', properties: { productId: { type: 'string' }, title: { type: 'string' }, description: { type: 'string' }, ...loc }, required: ['productId', 'title'] },
    _meta: { labels: { category: 'courses', access: 'write', complexity: 'simple' } },
  },
  {
    name: 'courses_add_lesson',
    description: 'Add a lesson (post) to a module. description accepts rich HTML for the lesson body.',
    inputSchema: {
      type: 'object',
      properties: {
        productId: { type: 'string' }, categoryId: { type: 'string' },
        title: { type: 'string' }, description: { type: 'string', description: 'Lesson body HTML.' },
        ...loc,
      },
      required: ['productId', 'categoryId', 'title'],
    },
    _meta: { labels: { category: 'courses', access: 'write', complexity: 'simple' } },
  },
  {
    name: 'courses_build',
    description: 'Build a whole course in one call from a spec object: { title, description, modules:[{ title, lessons:[{ title, description }] }] }. Ideal for programmatic / multi-language course generation.',
    inputSchema: {
      type: 'object',
      properties: {
        spec: { type: 'object', description: 'Course spec: { title, description, modules:[{title, lessons:[{title, description(HTML)}]}] }.' },
        ...loc,
      },
      required: ['spec'],
    },
    _meta: { labels: { category: 'courses', access: 'write', complexity: 'moderate' } },
  },
  {
    name: 'courses_delete',
    description: 'Delete a course (product) by id.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' }, ...loc }, required: ['id'] },
    _meta: { labels: { category: 'courses', access: 'delete', complexity: 'simple' } },
  },
];

export class CoursesTier2Tools {
  getToolDefinitions(): Tool[] {
    return COURSES_TOOLS;
  }

  async handleToolCall(toolName: string, args: Record<string, unknown>): Promise<unknown> {
    const script = resolveScript();
    if (!script) throw new Error('courses CLI (scripts/courses.mjs) not found. Set RLU_COURSES_SCRIPT or run from the repo root.');
    const location = (args.locationId as string) || process.env.GHL_LOCATION_ID;
    if (!location) throw new Error('locationId is required (pass it or set GHL_LOCATION_ID).');
    const base = ['--loc', location, '--json'];
    let argv: string[];

    switch (toolName) {
      case 'courses_list':
        argv = ['list', ...base];
        break;
      case 'courses_get':
        argv = ['get', this.str(args.id, 'id'), ...(args.tree ? ['--tree'] : []), ...base];
        break;
      case 'courses_create':
        argv = ['create', '--title', this.str(args.title, 'title'), ...base];
        if (args.description) argv.push('--desc', String(args.description));
        break;
      case 'courses_add_module':
        argv = ['module', this.str(args.productId, 'productId'), '--title', this.str(args.title, 'title'), ...base];
        if (args.description) argv.push('--desc', String(args.description));
        break;
      case 'courses_add_lesson':
        argv = ['lesson', this.str(args.productId, 'productId'), this.str(args.categoryId, 'categoryId'), '--title', this.str(args.title, 'title'), ...base];
        if (args.description) argv.push('--desc', String(args.description));
        break;
      case 'courses_build': {
        const spec = args.spec;
        if (spec == null || typeof spec !== 'object') throw new Error('spec (object) is required');
        // Pass the spec via a temp file to avoid arg-length / quoting limits.
        const tmp = join(dirname(dirname(script)), 'scripts', '.discover', `build-${Date.now()}.json`);
        const { writeFileSync, mkdirSync, rmSync } = await import('node:fs');
        mkdirSync(dirname(tmp), { recursive: true });
        writeFileSync(tmp, JSON.stringify(spec));
        try { return await this.run(script, ['build', '--file', tmp, ...base]); }
        finally { try { rmSync(tmp); } catch { /* ignore */ } }
      }
      case 'courses_delete':
        argv = ['delete', this.str(args.id, 'id'), '--yes', ...base];
        break;
      default:
        throw new Error(`Unknown courses tool: ${toolName}`);
    }
    return this.run(script, argv);
  }

  private async run(script: string, argv: string[]): Promise<unknown> {
    try {
      const { stdout } = await execFileAsync(process.execPath, [script, ...argv], {
        cwd: dirname(dirname(script)),
        maxBuffer: 16 * 1024 * 1024,
        timeout: 180_000,
      });
      const text = stdout.trim();
      try { return JSON.parse(text); } catch { return { output: text }; }
    } catch (err: unknown) {
      const e = err as { stderr?: string; message?: string };
      throw new Error(`courses CLI failed: ${(e.stderr || e.message || 'unknown error').toString().trim().slice(0, 500)}`);
    }
  }

  private str(v: unknown, field: string): string {
    if (v == null || v === '') throw new Error(`${field} is required`);
    return String(v);
  }
}
