/**
 * rlu-ghl 3-tier dispatcher (skeleton).
 *
 * Tier 1 — Public v2 API (forked ToolRegistry). Functional.
 * Tier 2 — Internal API (backend.leadconnectorhq.com). Stub until STAGE 4.
 * Tier 3 — Playwright browser driver. Stub until STAGE 3.
 *
 * The dispatcher tries the preferred tier, falls through on "unsupported", and
 * REPORTS which tier served each call. Writes are never executed here without an
 * explicit allowWrite flag from the gated CLI layer.
 */
import { EnhancedGHLClient } from '../enhanced-ghl-client.js';
import { appendAudit, redactDeep, shapeError } from '../mcp-gate.js';
import { ToolRegistry, type ToolInventoryItem } from '../tool-registry.js';
import { redactText, type ResolvedConfig } from './config.js';
import { Tier2AuthError } from '../tier2/client.js';
import { createWorkflow, listWorkflows, deleteWorkflow, type CreateWorkflowInput } from '../tier2/workflows.js';
import { injectWorkflow, updateWorkflow, type InjectWorkflowInput, type UpdateWorkflowInput } from '../tier2/inject.js';
import { createFolder, deleteFolder } from '../tier2/folders.js';

export type Tier = 1 | 2 | 3;

/**
 * Virtual capabilities that the public API can't serve — routed to Tier 2 (internal) with a
 * Tier-3 fallback. `write` drives the safe-mode gate; `destructive` adds the second gate.
 */
const VIRTUAL_TOOLS: Record<string, { write: boolean; destructive?: boolean; tier: Tier; summary: string }> = {
  create_workflow: { write: true, tier: 2, summary: 'create a workflow (internal API)' },
  inject_workflow: { write: true, tier: 2, summary: 'create a workflow WITH steps + triggers (internal API)' },
  update_workflow: { write: true, tier: 2, summary: 'replace an existing workflow\'s steps (internal API)' },
  list_workflows: { write: false, tier: 2, summary: 'list workflows (internal API)' },
  delete_workflow: { write: true, destructive: true, tier: 2, summary: 'delete a workflow (internal API)' },
  create_folder: { write: true, tier: 2, summary: 'create a workflow folder (internal API)' },
  delete_folder: { write: true, destructive: true, tier: 2, summary: 'delete a workflow folder (internal API)' },
};

/**
 * Workflow CRUD reached the public API on 2026-10-19 (private beta: 403 WORKFLOW_API_NOT_ENABLED_FOR_LOCATION
 * for locations that are not enrolled). These virtual tools try that Tier-1 endpoint first and fall through to
 * the Tier-2 engine on that error. `inject_workflow`/`update_workflow` stay Tier-2: their step format differs.
 */
const TIER1_WORKFLOW: Record<string, { tool: string; args: (locationId: string, a: Record<string, unknown>) => Record<string, unknown> }> = {
  list_workflows: {
    tool: 'official_workflows_searchworkflows',
    args: (locationId, a) => ({ locationId, body: { limit: Number(a.limit) || 100 } }),
  },
  create_workflow: {
    tool: 'official_workflows_createworkflow',
    args: (locationId, a) => ({
      locationId,
      body: { name: String(a.name ?? ''), source: { system: 'rlu-ghl' }, triggers: [], actions: [] },
    }),
  },
};

export function isWorkflowApiNotEnabled(err: unknown): boolean {
  return /WORKFLOW_API_NOT_ENABLED|workflow API is not enabled/i.test((err as Error)?.message ?? String(err));
}

export class TierUnsupported extends Error {
  constructor(public readonly tier: Tier, message: string) {
    super(message);
  }
}
export class WriteBlocked extends Error {
  // Stable discriminant so callers can detect this without a value import of the class
  // (which would force the whole tool registry to load). See cli/index.ts runCall.
  readonly code = 'WRITE_BLOCKED' as const;
}

export interface DispatchResult {
  tier: Tier;
  servedBy: string;
  tool: string;
  data: unknown;
  /** Tiers that were attempted and fell through, in order. */
  attempts: Array<{ tier: Tier; outcome: 'served' | 'unsupported' | 'error'; note?: string }>;
}

export interface DispatchOptions {
  /** Force a specific tier; skip fall-through. */
  tier?: Tier;
  /** Allow execution of write/destructive tools (the CLI safe-mode gate sets this). */
  allowWrite?: boolean;
  /** Which saved account's Tier-2/3 session to use (agency multi-account routing). */
  account?: string;
  /** Bypass the RLU_TEST_LOCATION sandbox guard for writes to another location (--confirm). */
  confirm?: boolean;
}

export class Dispatcher {
  private readonly client: EnhancedGHLClient;
  readonly registry: ToolRegistry;
  private inventoryCache?: ToolInventoryItem[];

  constructor(private readonly config: ResolvedConfig) {
    this.client = new EnhancedGHLClient({
      accessToken: config.accessToken,
      baseUrl: config.baseUrl,
      version: config.version,
      locationId: config.locationId,
    });
    this.registry = new ToolRegistry(this.client);
  }

  get locationId(): string {
    return this.config.locationId;
  }

  inventory(): ToolInventoryItem[] {
    if (!this.inventoryCache) this.inventoryCache = this.registry.getToolInventory();
    return this.inventoryCache;
  }

  findTool(name: string): ToolInventoryItem | undefined {
    return this.inventory().find((t) => t.name === name);
  }

  /** True when a tool mutates state (write or destructive) and must be safe-mode gated. */
  isWrite(name: string): boolean {
    if (name in VIRTUAL_TOOLS) return VIRTUAL_TOOLS[name].write;
    const t = this.findTool(name);
    if (!t) return false;
    return t.destructive || t.access === 'write' || t.access === 'delete' || !t.readOnly;
  }

  /** True for destructive tools (delete/remove) — these require the second --force gate. */
  isDestructive(name: string): boolean {
    if (name in VIRTUAL_TOOLS) return Boolean(VIRTUAL_TOOLS[name].destructive);
    const t = this.findTool(name);
    return Boolean(t?.destructive || t?.access === 'delete');
  }

  /**
   * Dispatch a tool call across tiers. Tier 1 is the only live tier today; Tier 2/3
   * report as unavailable until their stages land, but the fall-through + reporting
   * machinery is wired now so later stages drop in without CLI changes.
   */
  async dispatch(
    name: string,
    args: Record<string, unknown>,
    opts: DispatchOptions = {},
  ): Promise<DispatchResult> {
    const attempts: DispatchResult['attempts'] = [];

    if (this.isWrite(name) && !opts.allowWrite) {
      throw new WriteBlocked(
        `"${name}" is a write/destructive tool. Re-run with --dry-run to preview or --yes to execute.`,
      );
    }

    // Sandbox guard: with RLU_TEST_LOCATION set, writes to any other location need --confirm.
    const sandbox = process.env.RLU_TEST_LOCATION;
    if (this.isWrite(name) && sandbox && !opts.confirm) {
      const target = String(args.locationId ?? this.config.locationId);
      if (target !== sandbox) {
        throw new WriteBlocked(
          `"${name}" targets location ${target}, not the sandbox RLU_TEST_LOCATION. Re-run with --confirm to write there.`,
        );
      }
    }

    // Virtual tools (workflow create/edit) have no Tier-1 endpoint — start at their tier.
    const virtual = VIRTUAL_TOOLS[name];
    const order: Tier[] = opts.tier
      ? [opts.tier]
      : virtual
        ? (virtual.tier === 2 ? (name in TIER1_WORKFLOW ? [1, 2, 3] : [2, 3]) : [virtual.tier])
        : [1, 2, 3];

    // Tier-1 writes are audited inside ToolRegistry.callTool; virtual (Tier-2) writes
    // bypass the registry, so audit them here.
    const auditVirtualWrite = name in VIRTUAL_TOOLS && VIRTUAL_TOOLS[name].write;
    const started = Date.now();

    let lastErr: unknown;
    for (const tier of order) {
      try {
        const { servedBy, data } = await this.callTier(tier, name, args, opts);
        attempts.push({ tier, outcome: 'served' });
        if (auditVirtualWrite) {
          appendAudit({
            ts: new Date().toISOString(),
            surface: 'cli',
            tool: name,
            access: VIRTUAL_TOOLS[name].destructive ? 'delete' : 'write',
            params: redactDeep(args),
            outcome: 'ok',
            duration_ms: Date.now() - started,
          });
        }
        return { tier, servedBy, tool: name, data, attempts };
      } catch (err) {
        if (err instanceof TierUnsupported) {
          attempts.push({ tier, outcome: 'unsupported', note: err.message });
          lastErr = err;
          continue; // fall through to the next tier
        }
        attempts.push({ tier, outcome: 'error', note: redactText((err as Error)?.message ?? String(err)) });
        if (auditVirtualWrite) {
          appendAudit({
            ts: new Date().toISOString(),
            surface: 'cli',
            tool: name,
            access: VIRTUAL_TOOLS[name].destructive ? 'delete' : 'write',
            params: redactDeep(args),
            outcome: 'error',
            error: shapeError(err).error,
            duration_ms: Date.now() - started,
          });
        }
        throw err; // real error — surface it
      }
    }
    throw lastErr ?? new Error(`No tier could serve "${name}".`);
  }

  private async callTier(
    tier: Tier,
    name: string,
    args: Record<string, unknown>,
    opts: DispatchOptions = {},
  ): Promise<{ servedBy: string; data: unknown }> {
    switch (tier) {
      case 1: {
        const v3 = TIER1_WORKFLOW[name];
        if (v3) {
          try {
            const data = await this.registry.callTool(v3.tool, v3.args(this.config.locationId, args));
            if (data === undefined) throw new TierUnsupported(1, `Tier 1 tool "${v3.tool}" is not visible in this tool profile.`);
            return { servedBy: 'public-v3-api', data };
          } catch (err) {
            if (isWorkflowApiNotEnabled(err)) {
              throw new TierUnsupported(1, 'Workflow public API not enabled for this location; using the internal engine.');
            }
            throw err;
          }
        }
        if (!this.findTool(name)) {
          throw new TierUnsupported(1, `Tier 1 has no tool "${name}".`);
        }
        const data = await this.registry.callTool(name, args);
        return { servedBy: 'public-v2-api', data };
      }
      case 2: {
        const nowMs = Date.now();
        try {
          if (name === 'list_workflows') {
            const data = await listWorkflows(this.config.locationId, { nowMs, account: opts.account });
            return { servedBy: 'internal-api', data };
          }
          if (name === 'create_workflow') {
            const data = await createWorkflow(
              this.config.locationId,
              args as unknown as CreateWorkflowInput,
              { nowMs, account: opts.account },
            );
            return { servedBy: 'internal-api', data };
          }
          if (name === 'inject_workflow') {
            const data = await injectWorkflow(
              this.config.locationId,
              args as unknown as InjectWorkflowInput,
              { nowMs, account: opts.account },
            );
            return { servedBy: 'internal-api', data };
          }
          if (name === 'update_workflow') {
            const a = args as Record<string, unknown>;
            const data = await updateWorkflow(
              this.config.locationId,
              String(a.workflowId ?? a.id ?? ''),
              a as unknown as UpdateWorkflowInput,
              { nowMs, account: opts.account },
            );
            return { servedBy: 'internal-api', data };
          }
          if (name === 'delete_workflow') {
            const data = await deleteWorkflow(
              this.config.locationId,
              String((args as Record<string, unknown>).workflowId ?? (args as Record<string, unknown>).id ?? ''),
              { nowMs, account: opts.account },
            );
            return { servedBy: 'internal-api', data };
          }
          if (name === 'create_folder') {
            const a = args as Record<string, unknown>;
            const data = await createFolder(
              this.config.locationId,
              String(a.name ?? ''),
              { nowMs, account: opts.account },
              (a.parentId as string) ?? null,
            );
            return { servedBy: 'internal-api', data };
          }
          if (name === 'delete_folder') {
            const a = args as Record<string, unknown>;
            const data = await deleteFolder(
              this.config.locationId,
              String(a.folderId ?? a.id ?? ''),
              { nowMs, account: opts.account },
            );
            return { servedBy: 'internal-api', data };
          }
        } catch (err) {
          // Token missing/expired/401 → fall through to Tier 3 (per "fall through on breakage").
          if (err instanceof Tier2AuthError || /no tier-2 token/i.test((err as Error).message)) {
            throw new TierUnsupported(2, (err as Error).message);
          }
          throw err; // genuine API error (e.g. 400 bad body) — surface it
        }
        throw new TierUnsupported(2, `Tier 2 has no handler for "${name}".`);
      }
      case 3:
        // Tier 2 (internal API) is the live path for workflow create/inject. When its token is
        // dead, the fix is a token refresh — not a separate Tier-3 automation. Point there.
        if (name === 'create_workflow' || name === 'inject_workflow') {
          throw new TierUnsupported(
            3,
            'Tier 2 token unavailable. Run `rlu-ghl auth refresh` (headless) or `rlu-ghl auth login`, ' +
              'then retry. For natural-language workflows use `rlu-ghl workflow build-ai "<prompt>"`.',
          );
        }
        throw new TierUnsupported(3, `Tier 3 has no handler for "${name}".`);
      default:
        throw new Error(`Unknown tier ${tier}`);
    }
  }
}
