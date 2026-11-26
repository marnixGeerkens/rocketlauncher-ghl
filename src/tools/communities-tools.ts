import { Tool } from '@modelcontextprotocol/sdk/types.js';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { dirname, join } from 'node:path';
import { existsSync } from 'node:fs';

const execFileAsync = promisify(execFile);

/**
 * Communities tools — Tier-2 control of GHL Communities (the Skool-style member portal).
 *
 * Runs on services.leadconnectorhq.com/communities, authed with a FIREBASE portal token
 * (source:PORTAL_USER) — distinct from the admin JWT. This class bridges to the CLI
 * scripts/communities.mjs (--json). The community token lives in a persistent browser
 * profile seeded once by `node scripts/communities.mjs login` (or an $RLU_PORTAL_TOKEN env
 * override). Attaching a course links a Membership product into a group's Learning tab.
 */
const here = __dirname;
function resolveScript(): string | null {
  const candidates = [
    process.env.RLU_COMMUNITIES_SCRIPT,
    join(here, '..', '..', 'scripts', 'communities.mjs'),
    join(here, '..', 'scripts', 'communities.mjs'),
    join(process.cwd(), 'scripts', 'communities.mjs'),
  ].filter(Boolean) as string[];
  return candidates.find((p) => existsSync(p)) ?? null;
}

const loc: Tool['inputSchema']['properties'] = {
  locationId: { type: 'string', description: 'GHL location id. Defaults to $GHL_LOCATION_ID.' },
};

const COMMUNITIES_TOOLS: Tool[] = [
  {
    name: 'communities_groups',
    description: 'List all communities (groups) for a location.',
    inputSchema: { type: 'object', properties: { ...loc } },
    _meta: { labels: { category: 'communities', access: 'read', complexity: 'simple' } },
  },
  {
    name: 'communities_channels',
    description: 'List channels in a community (group).',
    inputSchema: { type: 'object', properties: { groupId: { type: 'string' }, ...loc }, required: ['groupId'] },
    _meta: { labels: { category: 'communities', access: 'read', complexity: 'simple' } },
  },
  {
    name: 'communities_posts',
    description: 'List posts in a channel.',
    inputSchema: { type: 'object', properties: { groupId: { type: 'string' }, channelId: { type: 'string' }, ...loc }, required: ['groupId', 'channelId'] },
    _meta: { labels: { category: 'communities', access: 'read', complexity: 'simple' } },
  },
  {
    name: 'communities_create_post',
    description: 'Create a post in a channel. content is HTML. External image URLs in images[] persist directly as attachments — no upload needed. Good for autopilot / multi-language posting.',
    inputSchema: {
      type: 'object',
      properties: {
        groupId: { type: 'string' }, channelId: { type: 'string' },
        title: { type: 'string' }, content: { type: 'string', description: 'Post body HTML.' },
        images: { type: 'array', items: { type: 'string' }, description: 'Image URLs to attach.' },
        ...loc,
      },
      required: ['groupId', 'channelId', 'title'],
    },
    _meta: { labels: { category: 'communities', access: 'write', complexity: 'simple' } },
  },
  {
    name: 'communities_create_channel',
    description: 'Create a channel in a community. Pass announce=true for an announcement channel.',
    inputSchema: { type: 'object', properties: { groupId: { type: 'string' }, name: { type: 'string' }, description: { type: 'string' }, announce: { type: 'boolean' }, ...loc }, required: ['groupId', 'name'] },
    _meta: { labels: { category: 'communities', access: 'write', complexity: 'simple' } },
  },
  {
    name: 'communities_group_courses',
    description: 'List the courses attached to a community (group) Learning tab.',
    inputSchema: { type: 'object', properties: { groupId: { type: 'string' }, ...loc }, required: ['groupId'] },
    _meta: { labels: { category: 'communities', access: 'read', complexity: 'simple' } },
  },
  {
    name: 'communities_attach_course',
    description: 'Attach a Membership course (product id) to a community so it appears in the group Learning tab.',
    inputSchema: { type: 'object', properties: { groupId: { type: 'string' }, productId: { type: 'string' }, name: { type: 'string' }, ...loc }, required: ['groupId', 'productId'] },
    _meta: { labels: { category: 'communities', access: 'write', complexity: 'simple' } },
  },
  {
    name: 'communities_delete_post',
    description: 'Delete a post by id.',
    inputSchema: { type: 'object', properties: { groupId: { type: 'string' }, postId: { type: 'string' }, ...loc }, required: ['groupId', 'postId'] },
    _meta: { labels: { category: 'communities', access: 'delete', complexity: 'simple' } },
  },
];

export class CommunitiesTools {
  getToolDefinitions(): Tool[] {
    return COMMUNITIES_TOOLS;
  }

  async handleToolCall(toolName: string, args: Record<string, unknown>): Promise<unknown> {
    const script = resolveScript();
    if (!script) throw new Error('communities CLI (scripts/communities.mjs) not found. Set RLU_COMMUNITIES_SCRIPT or run from the repo root.');
    const location = (args.locationId as string) || process.env.GHL_LOCATION_ID;
    if (!location) throw new Error('locationId is required (pass it or set GHL_LOCATION_ID).');
    const base = ['--loc', location, '--json'];
    let argv: string[];

    switch (toolName) {
      case 'communities_groups':
        argv = ['groups', ...base];
        break;
      case 'communities_channels':
        argv = ['channels', this.str(args.groupId, 'groupId'), ...base];
        break;
      case 'communities_posts':
        argv = ['posts', this.str(args.groupId, 'groupId'), this.str(args.channelId, 'channelId'), ...base];
        break;
      case 'communities_create_post':
        argv = ['post', this.str(args.groupId, 'groupId'), this.str(args.channelId, 'channelId'), '--title', this.str(args.title, 'title'), ...base];
        if (args.content) argv.push('--content', String(args.content));
        for (const url of this.arr(args.images)) argv.push('--image', url);
        break;
      case 'communities_create_channel':
        argv = ['channel', this.str(args.groupId, 'groupId'), '--name', this.str(args.name, 'name'), ...base];
        if (args.description) argv.push('--desc', String(args.description));
        if (args.announce) argv.push('--announce');
        break;
      case 'communities_group_courses':
        argv = ['courses', this.str(args.groupId, 'groupId'), ...base];
        break;
      case 'communities_attach_course':
        argv = ['attach-course', this.str(args.groupId, 'groupId'), this.str(args.productId, 'productId'), ...base];
        if (args.name) argv.push('--name', String(args.name));
        break;
      case 'communities_delete_post':
        argv = ['del-post', this.str(args.groupId, 'groupId'), this.str(args.postId, 'postId'), '--yes', ...base];
        break;
      default:
        throw new Error(`Unknown communities tool: ${toolName}`);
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
      throw new Error(`communities CLI failed: ${(e.stderr || e.message || 'unknown error').toString().trim().slice(0, 500)}`);
    }
  }

  private str(v: unknown, field: string): string {
    if (v == null || v === '') throw new Error(`${field} is required`);
    return String(v);
  }

  private arr(v: unknown): string[] {
    if (v == null) return [];
    if (Array.isArray(v)) return v.map(String).filter(Boolean);
    return [String(v)];
  }
}
