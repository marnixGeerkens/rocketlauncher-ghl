/**
 * Tool Registry — bridges existing tool classes to McpServer.registerTool()
 * 
 * Reads tool definitions from all existing tool classes, infers annotations
 * from tool names and metadata, and registers them with the McpServer API.
 * 
 * This avoids rewriting 38 tool files while getting all the benefits of
 * the new SDK: annotations, Zod validation, structured responses.
 */

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { ToolAnnotations, Tool } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';

import { GHLApiClient } from './clients/ghl-api-client.js';
import { ConfirmGate, appendAudit, isOutgoingTool, redactDeep, shapeError, type AuditTenant, type StructuredError } from './mcp-gate.js';
import { ContactTools } from './tools/contact-tools.js';
import { ConversationTools } from './tools/conversation-tools.js';
import { BlogTools } from './tools/blog-tools.js';
import { OpportunityTools } from './tools/opportunity-tools.js';
import { CalendarTools } from './tools/calendar-tools.js';
import { EmailTools } from './tools/email-tools.js';
import { LocationTools } from './tools/location-tools.js';
import { EmailISVTools } from './tools/email-isv-tools.js';
import { SocialMediaTools } from './tools/social-media-tools.js';
import { MediaTools } from './tools/media-tools.js';
import { ObjectTools } from './tools/object-tools.js';
import { AssociationTools } from './tools/association-tools.js';
import { CustomFieldV2Tools } from './tools/custom-field-v2-tools.js';
import { WorkflowTools } from './tools/workflow-tools.js';
import { SurveyTools } from './tools/survey-tools.js';
import { StoreTools } from './tools/store-tools.js';
import { ProductsTools } from './tools/products-tools.js';
import { AffiliatesTools } from './tools/affiliates-tools.js';
import { BusinessesTools } from './tools/businesses-tools.js';
import { CampaignsTools } from './tools/campaigns-tools.js';
import { CompaniesTools } from './tools/companies-tools.js';
import { CoursesTools } from './tools/courses-tools.js';
import { FormsTools } from './tools/forms-tools.js';
import { FunnelsTools } from './tools/funnels-tools.js';
import { InvoicesTools } from './tools/invoices-tools.js';
import { LinksTools } from './tools/links-tools.js';
import { PaymentsTools } from './tools/payments-tools.js';
import { PhoneTools } from './tools/phone-tools.js';
import { ReportingTools } from './tools/reporting-tools.js';
import { ReputationTools } from './tools/reputation-tools.js';
import { SaasTools } from './tools/saas-tools.js';
import { SmartListsTools } from './tools/smartlists-tools.js';
import { SnapshotsTools } from './tools/snapshots-tools.js';
import { TemplatesTools } from './tools/templates-tools.js';
import { TriggersTools } from './tools/triggers-tools.js';
import { UsersTools } from './tools/users-tools.js';
import { WebhooksTools } from './tools/webhooks-tools.js';
import { WorkflowBuilderTools } from './tools/workflow-builder-tools.js';
import { PhoneSystemTools } from './tools/phone-system-tools.js';
import { VoiceAITools } from './tools/voice-ai-tools.js';
import { ProposalsTools } from './tools/proposals-tools.js';
import { CustomMenusTools } from './tools/custom-menus-tools.js';
import { MarketplaceTools } from './tools/marketplace-tools.js';
import { AgentStudioTools } from './tools/agent-studio-tools.js';
import { NotesTools } from './tools/notes-tools.js';
import { OfficialSpecTools } from './tools/official-spec-tools.js';
import { WorkflowInsightsTools } from './tools/workflow-insights-tools.js';
import { AgentWorkspaceTools } from './tools/agent-workspace-tools.js';
import { RentalsTools } from './tools/rentals-tools.js';
import { CoursesTier2Tools } from './tools/courses-tier2-tools.js';
import { LeadMinerTools } from './tools/leadminer-tools.js';
import { CommunitiesTools } from './tools/communities-tools.js';

// ─── Types ──────────────────────────────────────────────────

interface ToolModule {
  name: string;
  instance: any;
  getTools: () => Tool[];
  executeTool: (name: string, args: Record<string, unknown>) => Promise<unknown>;
}

export interface ToolInventoryItem {
  name: string;
  module: string;
  description: string;
  category: string;
  access: string;
  destructive: boolean;
  readOnly: boolean;
  idempotent: boolean;
  required: string[];
  scopes: string[];
  source: string;
  stability: ToolStability;
  method?: string;
  path?: string;
  operationId?: string;
  deprecated?: boolean;
}

type ToolProfile = 'full' | 'curated' | 'raw' | 'official' | 'stable' | 'meta';
type ToolStability = 'official' | 'live-docs-supplemental' | 'legacy-compatible' | 'private-or-unstable' | 'deprecated';

// ─── Schema Conversion ──────────────────────────────────────

/**
 * Shallow JSON-Schema → ZodRawShape. The SDK's registerTool only accepts zod, and
 * without an inputSchema it strips every argument before the handler runs. Top-level
 * properties only — nested shapes stay permissive (modules re-validate server-side).
 */
function jsonSchemaToZodShape(schema: any): z.ZodRawShape {
  const shape: Record<string, z.ZodTypeAny> = {};
  const props = schema?.properties;
  if (!props || typeof props !== 'object') return shape;
  const required: string[] = Array.isArray(schema.required) ? schema.required.map(String) : [];
  for (const [key, prop] of Object.entries<any>(props)) {
    let t: z.ZodTypeAny;
    switch (prop?.type) {
      case 'string': t = z.string(); break;
      case 'number': t = z.number(); break;
      case 'integer': t = z.number().int(); break;
      case 'boolean': t = z.boolean(); break;
      case 'array': t = z.array(z.unknown()); break;
      case 'object': t = z.record(z.string(), z.unknown()); break;
      default: t = z.unknown();
    }
    if (typeof prop?.description === 'string' && prop.description) t = t.describe(prop.description);
    shape[key] = required.includes(key) ? t : t.optional();
  }
  return shape;
}

/**
 * Tools pinned as direct (flat) tools in the `meta` profile, so everyday operations
 * are ONE tool call instead of search -> describe -> execute. Override with
 * GHL_META_PIN (comma-separated tool names); the meta 3 always register.
 */
const DEFAULT_META_PINNED = [
  'search_contacts', 'get_contact', 'create_contact', 'update_contact', 'add_contact_tags',
  'search_opportunities', 'get_pipelines',
  'search_conversations',
  'get_calendars', 'get_calendar_events', 'create_appointment',
];

// ─── Annotation Inference ───────────────────────────────────

/**
 * Infer MCP tool annotations from tool name and metadata.
 * This classifies every tool by its HTTP method semantics.
 */
function inferAnnotations(toolName: string, meta?: any): ToolAnnotations {
  const name = toolName.toLowerCase();
  const access = meta?.labels?.access;

  // Read-only operations
  const isRead = access === 'read' ||
    name.startsWith('get_') ||
    name.startsWith('search_') ||
    name.startsWith('list_') ||
    name.startsWith('check_') ||
    name.startsWith('validate_') ||
    name.startsWith('view_') ||
    name.startsWith('ghl_get_') ||
    name.startsWith('ghl_list_') ||
    name.startsWith('get_csv_') ||
    name.startsWith('get_platform_') ||
    name.startsWith('get_blocked_') ||
    name.startsWith('download_') ||
    name.startsWith('generate_invoice_number') ||
    name.startsWith('generate_estimate_number') ||
    name === 'get_timezones' ||
    name === 'verify_email' ||
    name === 'live_chat_typing';

  // Destructive operations (DELETE)
  const isDestructive = access === 'delete' ||
    name.startsWith('delete_') ||
    name.startsWith('remove_') ||
    name.startsWith('ghl_delete_') ||
    name.startsWith('bulk_delete_') ||
    name === 'void_invoice' ||
    name === 'cancel_scheduled_message' ||
    name === 'cancel_scheduled_email' ||
    name === 'cancel_invoice_schedule';

  // Idempotent operations (GET, PUT, DELETE — same result if repeated)
  const isIdempotent = isRead ||
    name.startsWith('update_') ||
    name.startsWith('upsert_') ||
    name.startsWith('ghl_update_') ||
    name.startsWith('set_') ||
    isDestructive;

  return {
    title: toolName.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
    readOnlyHint: isRead,
    destructiveHint: isDestructive,
    idempotentHint: isIdempotent,
    openWorldHint: true, // All tools interact with GHL API
  };
}

function inferToolInventoryItem(tool: Tool, moduleName: string): ToolInventoryItem {
  const meta = (tool as any)._meta || {};
  const labels = meta.labels || {};
  const official = meta.official || {};
  const stability = inferToolStability(tool);
  const annotations = inferAnnotations(tool.name, meta);
  const schema = (tool as any).inputSchema || {};
  const required = Array.isArray(schema.required) ? schema.required.map(String) : [];

  return {
    name: tool.name,
    module: moduleName,
    description: tool.description || '',
    category: labels.category || moduleName,
    access: annotations.destructiveHint ? 'delete' : annotations.readOnlyHint ? 'read' : labels.access || 'write',
    destructive: Boolean(annotations.destructiveHint),
    readOnly: Boolean(annotations.readOnlyHint),
    idempotent: Boolean(annotations.idempotentHint),
    required,
    scopes: Array.isArray(official.scopes) ? official.scopes : [],
    source: labels.source || (official.operationId ? 'official-ghl-openapi' : 'local-tool-module'),
    stability,
    method: official.method,
    path: official.path,
    operationId: official.operationId,
    deprecated: official.deprecated || stability === 'deprecated' || undefined,
  };
}

function inferToolStability(tool: Tool): ToolStability {
  const meta = (tool as any)._meta || {};
  const labels = meta.labels || {};
  const official = meta.official || {};
  const labeledStability = labels.stability;
  const source = String(labels.source || '');
  const category = String(labels.category || '');
  const description = `${tool.description || ''} ${official.operationId || ''}`.toLowerCase();
  const path = String(official.path || '');

  if (isKnownStability(labeledStability)) return labeledStability;
  if (category === 'agent-workspace' || source === 'curated-agent-workspace') return 'legacy-compatible';
  if (official.deprecated || description.includes('deprecated')) return 'deprecated';
  if (source === 'live-ghl-docs' || path.startsWith('/emails/public/v2/')) return 'live-docs-supplemental';
  if (official.operationId || source === 'official-ghl-openapi') return 'official';
  if (isDeprecatedOrCompatibilityPath(path, tool.name)) return 'deprecated';
  if (isPrivateOrInternalPath(path, category, tool.name, description)) return 'private-or-unstable';
  return 'legacy-compatible';
}

function isKnownStability(value: unknown): value is ToolStability {
  return value === 'official' ||
    value === 'live-docs-supplemental' ||
    value === 'legacy-compatible' ||
    value === 'private-or-unstable' ||
    value === 'deprecated';
}

function isDeprecatedOrCompatibilityPath(path: string, toolName: string): boolean {
  return /\/campaigns|\/emails\/schedule|\/emails\/builder|\/contacts\/[^/]+\/campaigns|scheduled-messages/i.test(path) ||
    /deprecated|legacy|scheduled_message|campaign/.test(toolName.toLowerCase());
}

function isPrivateOrInternalPath(path: string, category: string, toolName: string, description: string): boolean {
  const value = `${path} ${category} ${toolName} ${description}`;
  return /oauth|login|firebase|integrations|internal|marketplace|social-media-posting|saas|snapshots|phone|voice-ai|proposals|custom-menus|workflowbuilder/i.test(value);
}

// ─── Tool Registry ──────────────────────────────────────────

export interface ToolRegistryOptions {
  /**
   * Enforce the confirm-token gate for destructive operations (MCP/HTTP surfaces,
   * where no human --yes/--force flag exists). The CLI leaves this off — its own
   * safe-mode gates run first. GHL_SAFE_MODE=strict extends the gate to all writes.
   */
  confirmGate?: boolean;
  /** Which surface this registry serves — recorded in the audit log. */
  surface?: 'mcp' | 'http' | 'cli';
  /**
   * Hosted tenant (Botchi Business Pro). Implies `restricted`: agency-only, Tier-2/3 and
   * bulk tools are hidden, outgoing tools are confirm-gated, list sizes are capped and
   * results slimmed. The label + location land in every audit line.
   */
  tenant?: AuditTenant;
}

/**
 * Modules a tenant never sees: agency-scoped (locations, snapshots, SaaS, company, marketplace,
 * users, custom menus, webhooks), and Tier-2/3 bridges that read GHL_LOCATION_ID / a browser
 * session from the process env instead of the per-request client.
 */
const RESTRICTED_MODULES = new Set([
  'location', 'saas', 'snapshots', 'companies', 'marketplace', 'users', 'customMenus', 'webhooks',
  'phoneSystem', 'workflowBuilder', 'rentals', 'coursesTier2', 'leadminer', 'communities',
]);
const RESTRICTED_NAME_RE = /^bulk_|location/i;
/** Tenants get at most this many rows per list/search call (§0c: 100 rows = 190 k chars). */
export const TENANT_PAGE_LIMIT = 20;
/** Serialized result size cap for tenants, in characters. */
export const TENANT_RESULT_CHARS = 24_000;

/** Drop null/empty values recursively; the LLM does not need 40 empty fields per contact. */
export function slimResult(value: unknown, depth = 0): unknown {
  if (Array.isArray(value)) return value.map((v) => slimResult(v, depth + 1));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v === null || v === undefined || v === '') continue;
      if (Array.isArray(v) && v.length === 0) continue;
      out[k] = slimResult(v, depth + 1);
    }
    return out;
  }
  return value;
}

export function capResult(value: unknown): unknown {
  const slim = slimResult(value);
  const text = JSON.stringify(slim);
  if (text.length <= TENANT_RESULT_CHARS) return slim;
  return {
    truncated: true,
    note: `Result exceeded ${TENANT_RESULT_CHARS} characters; ask for fewer rows or a narrower query.`,
    partial: text.slice(0, TENANT_RESULT_CHARS),
  };
}

function clampListArgs(name: string, args: Record<string, unknown>): Record<string, unknown> {
  if (!/^(search_|list_|get_)/.test(name)) return args;
  const out = { ...args };
  for (const key of ['limit', 'pageLimit', 'page_limit', 'per_page', 'perPage']) {
    const v = out[key];
    if (typeof v === 'number' && v > TENANT_PAGE_LIMIT) out[key] = TENANT_PAGE_LIMIT;
    if (typeof v === 'string' && Number(v) > TENANT_PAGE_LIMIT) out[key] = String(TENANT_PAGE_LIMIT);
  }
  return out;
}

export class ToolRegistry {
  private modules: ToolModule[] = [];
  private toolToModule = new Map<string, ToolModule>();
  private allToolDefs: Tool[] = [];
  private toolDefByName = new Map<string, Tool>();
  private profile: ToolProfile = readToolProfile();
  private readonly gate = new ConfirmGate();
  private readonly gated: boolean;
  private readonly surface: 'mcp' | 'http' | 'cli';
  private readonly tenant?: AuditTenant;
  private readonly restricted: boolean;

  constructor(ghlClient: GHLApiClient, opts: ToolRegistryOptions = {}) {
    this.gated = Boolean(opts.confirmGate) || Boolean(opts.tenant);
    this.surface = opts.surface ?? 'cli';
    this.tenant = opts.tenant;
    this.restricted = Boolean(opts.tenant);
    this.initModules(ghlClient);
  }

  private initModules(ghl: GHLApiClient): void {
    // Legacy modules (use getToolDefinitions/getTools + executeTool)
    const contactTools = new ContactTools(ghl);
    const conversationTools = new ConversationTools(ghl);
    const blogTools = new BlogTools(ghl);
    const opportunityTools = new OpportunityTools(ghl);
    const calendarTools = new CalendarTools(ghl);
    const emailTools = new EmailTools(ghl);
    const locationTools = new LocationTools(ghl);
    const emailISVTools = new EmailISVTools(ghl);
    const socialMediaTools = new SocialMediaTools(ghl);
    const mediaTools = new MediaTools(ghl);
    const objectTools = new ObjectTools(ghl);

    // Modules with getTools/executeXxxTool pattern
    const associationTools = new AssociationTools(ghl);
    const customFieldV2Tools = new CustomFieldV2Tools(ghl);
    const workflowTools = new WorkflowTools(ghl);
    const surveyTools = new SurveyTools(ghl);
    const storeTools = new StoreTools(ghl);
    const productsTools = new ProductsTools(ghl);

    // Dynamic modules (use getToolDefinitions + handleToolCall)
    const affiliatesTools = new AffiliatesTools(ghl);
    const businessesTools = new BusinessesTools(ghl);
    const campaignsTools = new CampaignsTools(ghl);
    const companiesTools = new CompaniesTools(ghl);
    const coursesTools = new CoursesTools(ghl);
    const formsTools = new FormsTools(ghl);
    const funnelsTools = new FunnelsTools(ghl);
    const invoicesTools = new InvoicesTools(ghl);
    const linksTools = new LinksTools(ghl);
    const paymentsTools = new PaymentsTools(ghl);
    const phoneTools = new PhoneTools(ghl);
    const reportingTools = new ReportingTools(ghl);
    const reputationTools = new ReputationTools(ghl);
    const saasTools = new SaasTools(ghl);
    const smartListsTools = new SmartListsTools(ghl);
    const snapshotsTools = new SnapshotsTools(ghl);
    const templatesTools = new TemplatesTools(ghl);
    const triggersTools = new TriggersTools(ghl);
    const usersTools = new UsersTools(ghl);
    const webhooksTools = new WebhooksTools(ghl);
    const phoneSystemTools = new PhoneSystemTools(ghl);
    const voiceAITools = new VoiceAITools(ghl);
    const proposalsTools = new ProposalsTools(ghl);
    const customMenusTools = new CustomMenusTools(ghl);
    const marketplaceTools = new MarketplaceTools(ghl);
    const agentStudioTools = new AgentStudioTools(ghl);
    const notesTools = new NotesTools(ghl);
    const officialSpecTools = new OfficialSpecTools(ghl);
    const workflowInsightsTools = new WorkflowInsightsTools(ghl);
    const agentWorkspaceTools = new AgentWorkspaceTools(ghl);

    // Register legacy modules (executeTool pattern)
    this.addModule('contact', contactTools, 'getToolDefinitions', 'executeTool');
    this.addModule('conversation', conversationTools, 'getToolDefinitions', 'executeTool');
    this.addModule('blog', blogTools, 'getToolDefinitions', 'executeTool');
    this.addModule('opportunity', opportunityTools, 'getToolDefinitions', 'executeTool');
    this.addModule('calendar', calendarTools, 'getToolDefinitions', 'executeTool');
    this.addModule('email', emailTools, 'getToolDefinitions', 'executeTool');
    this.addModule('location', locationTools, 'getToolDefinitions', 'executeTool');
    this.addModule('emailISV', emailISVTools, 'getToolDefinitions', 'executeTool');
    this.addModule('socialMedia', socialMediaTools, 'getTools', 'executeTool');
    this.addModule('media', mediaTools, 'getToolDefinitions', 'executeTool');
    this.addModule('objects', objectTools, 'getToolDefinitions', 'executeTool');

    // Modules with specialized execute methods
    this.addModule('associations', associationTools, 'getTools', 'executeAssociationTool');
    this.addModule('customFieldsV2', customFieldV2Tools, 'getTools', 'executeCustomFieldV2Tool');
    this.addModule('workflows', workflowTools, 'getTools', 'executeWorkflowTool');
    this.addModule('surveys', surveyTools, 'getTools', 'executeSurveyTool');
    this.addModule('store', storeTools, 'getTools', 'executeStoreTool');
    this.addModule('products', productsTools, 'getTools', 'executeProductsTool');

    // Dynamic modules (handleToolCall pattern)
    this.addModule('affiliates', affiliatesTools, 'getToolDefinitions', 'handleToolCall');
    this.addModule('businesses', businessesTools, 'getToolDefinitions', 'handleToolCall');
    this.addModule('campaigns', campaignsTools, 'getToolDefinitions', 'handleToolCall');
    this.addModule('companies', companiesTools, 'getToolDefinitions', 'handleToolCall');
    this.addModule('courses', coursesTools, 'getToolDefinitions', 'handleToolCall');
    this.addModule('forms', formsTools, 'getToolDefinitions', 'handleToolCall');
    this.addModule('funnels', funnelsTools, 'getToolDefinitions', 'handleToolCall');
    this.addModule('invoices', invoicesTools, 'getTools', 'handleToolCall');
    this.addModule('links', linksTools, 'getToolDefinitions', 'handleToolCall');
    this.addModule('payments', paymentsTools, 'getTools', 'handleToolCall');
    this.addModule('phone', phoneTools, 'getToolDefinitions', 'handleToolCall');
    this.addModule('reporting', reportingTools, 'getToolDefinitions', 'handleToolCall');
    this.addModule('reputation', reputationTools, 'getToolDefinitions', 'handleToolCall');
    this.addModule('saas', saasTools, 'getToolDefinitions', 'handleToolCall');
    this.addModule('smartLists', smartListsTools, 'getToolDefinitions', 'handleToolCall');
    this.addModule('snapshots', snapshotsTools, 'getToolDefinitions', 'handleToolCall');
    this.addModule('templates', templatesTools, 'getToolDefinitions', 'handleToolCall');
    this.addModule('triggers', triggersTools, 'getToolDefinitions', 'handleToolCall');
    this.addModule('users', usersTools, 'getToolDefinitions', 'handleToolCall');
    this.addModule('webhooks', webhooksTools, 'getToolDefinitions', 'handleToolCall');
    this.addModule('phoneSystem', phoneSystemTools, 'getToolDefinitions', 'handleToolCall');
    this.addModule('voiceAI', voiceAITools, 'getToolDefinitions', 'handleToolCall');
    this.addModule('proposals', proposalsTools, 'getToolDefinitions', 'handleToolCall');
    this.addModule('customMenus', customMenusTools, 'getToolDefinitions', 'handleToolCall');
    this.addModule('marketplace', marketplaceTools, 'getToolDefinitions', 'handleToolCall');
    this.addModule('agentStudio', agentStudioTools, 'getToolDefinitions', 'handleToolCall');
    this.addModule('notes', notesTools, 'getToolDefinitions', 'handleToolCall');
    this.addModule('officialSpec', officialSpecTools, 'getToolDefinitions', 'handleToolCall');
    this.addModule('workflowInsights', workflowInsightsTools, 'getToolDefinitions', 'handleToolCall');
    this.addModule('agentWorkspace', agentWorkspaceTools, 'getToolDefinitions', 'handleToolCall');

    // Workflow Builder — internal API with Firebase auth (no GHL API client dependency)
    const workflowBuilderTools = new WorkflowBuilderTools();
    this.addModule('workflowBuilder', workflowBuilderTools, 'getTools', 'executeWorkflowBuilderTool');

    // Rentals / Services — Tier-2 internal endpoint (in-session token-id, no GHL API client).
    // Bridges to scripts/rentals.mjs which harvests the live browser session.
    const rentalsTools = new RentalsTools();
    this.addModule('rentals', rentalsTools, 'getToolDefinitions', 'handleToolCall');

    // Courses (Memberships) — Tier-2 internal endpoint (admin JWT as Bearer), builds
    // products/modules/lessons. Bridges to scripts/courses.mjs.
    this.addModule('coursesTier2', new CoursesTier2Tools(), 'getToolDefinitions', 'handleToolCall');
    this.addModule('leadminer', new LeadMinerTools(), 'getToolDefinitions', 'handleToolCall');

    // Communities — Tier-2 firebase portal token (source:PORTAL_USER). Groups, channels,
    // posts, and attaching courses. Bridges to scripts/communities.mjs.
    this.addModule('communities', new CommunitiesTools(), 'getToolDefinitions', 'handleToolCall');
  }

  private addModule(
    name: string,
    instance: any,
    listMethod: string,
    executeMethod: string
  ): void {
    const getTools = () => instance[listMethod]() as Tool[];
    const executeTool = (toolName: string, args: Record<string, unknown>) =>
      instance[executeMethod](toolName, args);

    const mod: ToolModule = { name, instance, getTools, executeTool };
    this.modules.push(mod);

    // Index tools by name
    try {
      const tools = getTools();
      for (const tool of tools) {
        this.toolToModule.set(tool.name, mod);
        this.allToolDefs.push(tool);
        this.toolDefByName.set(tool.name, tool);
      }
    } catch (err: any) {
      process.stderr.write(`[Registry] Warning: Failed to load tools from ${name}: ${err.message}\n`);
    }
  }

  /**
   * Register all tools with a McpServer instance
   */
  registerAll(server: McpServer): number {
    // `meta` profile mirrors HighLevel's own /mcp/anthropic/v2: instead of exposing ~968 flat
    // tools (which blows up an LLM's context), expose 3 discovery tools and let the model
    // search -> describe -> execute. All operations remain reachable via execute_operation.
    if (this.profile === 'meta') return this.registerMetaTools(server);

    let count = 0;

    for (const tool of this.visibleToolDefs()) {
      const mod = this.toolToModule.get(tool.name);
      if (!mod) continue;

      const meta = (tool as any)._meta;
      const annotations = inferAnnotations(tool.name, meta);

      try {
        server.registerTool(
          tool.name,
          {
            title: annotations.title,
            description: tool.description || '',
            // Without an inputSchema the SDK strips every argument before the handler.
            inputSchema: jsonSchemaToZodShape((tool as any).inputSchema),
            annotations,
            _meta: meta,
          },
          async (args: any) => {
            try {
              // Route through callTool so the confirm gate + mutation audit apply.
              const result = await this.callTool(tool.name, args || {});
              // Normalize result to MCP format
              const text = typeof result === 'string' ? result : JSON.stringify(result, null, 2);
              return {
                content: [{ type: 'text' as const, text }],
              };
            } catch (err: any) {
              const shaped: StructuredError = err?.structured ?? shapeError(err);
              return {
                content: [{ type: 'text' as const, text: JSON.stringify(shaped) }],
                isError: true,
              };
            }
          }
        );
        count++;
      } catch (err: any) {
        process.stderr.write(`[Registry] Failed to register tool ${tool.name}: ${err.message}\n`);
      }
    }

    return count;
  }

  /**
   * Call a tool directly (MCP handlers, REST endpoint, CLI dispatcher).
   * Single choke point: confirm-token gate (when enabled) + mutation audit + error shaping.
   */
  async callTool(name: string, args: Record<string, unknown>): Promise<unknown> {
    const mod = this.toolToModule.get(name);
    if (!mod) return undefined;
    if (!this.isToolNameVisible(name)) return undefined;

    const ann = inferAnnotations(name, (this.toolDefByName.get(name) as any)?._meta);
    const isRead = Boolean(ann.readOnlyHint);
    const isDestructive = Boolean(ann.destructiveHint);
    const isOutgoing = this.restricted && !isRead && isOutgoingTool(name);
    const access: 'write' | 'delete' | 'send' = isDestructive ? 'delete' : isOutgoing ? 'send' : 'write';
    const strict = (process.env.GHL_SAFE_MODE || '').toLowerCase() === 'strict';
    const needsConfirm = this.gated && (isDestructive || isOutgoing || (strict && !isRead));

    const { confirm_token, ...rest } = args as Record<string, unknown> & { confirm_token?: unknown };
    let cleanArgs = 'confirm_token' in args ? rest : args;
    if (this.restricted) cleanArgs = clampListArgs(name, cleanArgs);

    if (needsConfirm && !(typeof confirm_token === 'string' && this.gate.consume(confirm_token, name, cleanArgs))) {
      const issued = this.gate.issue(name, cleanArgs);
      this.audit(name, access, cleanArgs, 'confirmation_required', undefined, 0);
      return {
        confirmation_required: true,
        tool: name,
        access,
        preview: redactDeep(cleanArgs),
        note: 'No mutation has been performed. Show this preview to the requester; once they approve, '
          + 're-call the SAME operation with the SAME arguments plus this confirm_token to execute.',
        ...issued,
      };
    }

    const started = Date.now();
    try {
      const result = await mod.executeTool(name, cleanArgs);
      if (!isRead) this.audit(name, access, cleanArgs, 'ok', undefined, Date.now() - started);
      return this.restricted ? capResult(result) : result;
    } catch (err) {
      const shaped = shapeError(err);
      if (!isRead) this.audit(name, access, cleanArgs, 'error', shaped.error, Date.now() - started);
      (err as { structured?: StructuredError }).structured = shaped;
      throw err;
    }
  }

  private audit(
    tool: string,
    access: 'write' | 'delete' | 'send',
    params: unknown,
    outcome: 'ok' | 'error' | 'confirmation_required',
    error: string | undefined,
    duration_ms: number,
  ): void {
    appendAudit({
      ts: new Date().toISOString(),
      surface: this.surface,
      tool,
      access,
      params: redactDeep(params),
      outcome,
      error,
      duration_ms,
      ...(this.tenant ? { tenant: this.tenant } : {}),
    });
  }

  /**
   * Get tool counts by category (for REST /)
   */
  getToolCounts(): Record<string, number | Record<string, number>> {
    const counts: Record<string, number> = {};
    for (const mod of this.modules) {
      try {
        counts[mod.name] = mod.getTools().filter((tool) => this.isToolVisible(tool)).length;
      } catch {
        counts[mod.name] = 0;
      }
    }

    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    return {
      ...counts,
      total,
      sections: Object.keys(counts).length,
    };
  }

  /**
   * Get all tool definitions (for REST /tools endpoint)
   */
  getAllToolDefinitions(): Tool[] {
    // Add annotations to existing tool defs for the REST endpoint
    return this.visibleToolDefs().map(tool => {
      const meta = (tool as any)._meta;
      const annotations = inferAnnotations(tool.name, meta);
      return {
        ...tool,
        annotations,
      };
    });
  }

  /**
   * Register the 3-tool meta layer (search_operations / describe_operation / execute_operation).
   * Backed by the same registry, so every one of the ~968 operations stays reachable.
   */
  registerMetaTools(server: McpServer): number {
    const inventory = this.getToolInventory();
    const invByName = new Map(inventory.map((item) => [item.name, item]));

    // inputSchema is required: without it the SDK types the callback as (extra) => ... and the
    // caller's arguments never reach `run`.
    const metaTools: Array<{ name: string; description: string; inputSchema: z.ZodRawShape; run: (args: any) => unknown }> = [
      {
        name: 'search_operations',
        description:
          'Discover GoHighLevel operations by intent before calling them. Args: { query: string, limit?: number = 25 }. '
          + 'Returns matching operations (name, category, method, path, access, summary). '
          + 'Workflow: search_operations -> describe_operation -> execute_operation. Start here so you never load the full tool catalog.',
        inputSchema: {
          query: z.string().describe('Free-text intent, e.g. "create contact" or "list opportunities"'),
          limit: z.number().int().min(1).max(100).optional().describe('Max results (default 25)'),
        },
        run: (args) => {
          const query = String(args?.query ?? '').toLowerCase().trim();
          const limit = Math.max(1, Math.min(Number(args?.limit) || 25, 100));
          const ranked = inventory
            .map((item) => ({ item, score: scoreOperationMatch(query, item) }))
            .filter((x) => query === '' || x.score > 0)
            .sort((a, b) => b.score - a.score)
            .slice(0, limit)
            .map(({ item }) => ({
              name: item.name,
              category: item.category,
              method: item.method,
              path: item.path,
              access: item.access,
              summary: (item.description || '').slice(0, 160),
            }));
          return { query, total: inventory.length, matched: ranked.length, operations: ranked };
        },
      },
      {
        name: 'describe_operation',
        description:
          'Inspect one operation before calling it. Args: { name: string }. '
          + 'Returns its input schema, required fields, HTTP method/path, access level and OAuth scopes.',
        inputSchema: {
          name: z.string().describe('Operation name from search_operations, e.g. "create_contact"'),
        },
        run: (args) => {
          const name = String(args?.name ?? '');
          const tool = this.toolDefByName.get(name);
          if (!tool) return { error: `Unknown operation "${name}". Use search_operations to find one.` };
          const item = invByName.get(name);
          return {
            name,
            description: tool.description || '',
            method: item?.method,
            path: item?.path,
            access: item?.access,
            destructive: item?.destructive ?? false,
            scopes: item?.scopes ?? [],
            required: item?.required ?? [],
            inputSchema: (tool as any).inputSchema ?? (tool as any).input_schema ?? {},
          };
        },
      },
      {
        name: 'execute_operation',
        description:
          'Execute an operation discovered via search_operations. Args: { name: string, arguments?: object, confirm_token?: string }. '
          + 'Destructive operations (delete/bulk/void/cancel) do NOT run on the first call: they return a preview plus a one-time '
          + 'confirm_token. Show the preview to the requester, then re-call with the same name/arguments plus confirm_token to execute.',
        inputSchema: {
          name: z.string().describe('Operation name from search_operations'),
          arguments: z.record(z.string(), z.unknown()).optional().describe('Arguments for the operation (see describe_operation)'),
          confirm_token: z.string().optional().describe('Token returned by a destructive operation\'s preview call'),
        },
        run: (args) => {
          const name = String(args?.name ?? '');
          if (!this.toolDefByName.has(name)) return { error: `Unknown operation "${name}". Use search_operations to find one.` };
          const toolArgs = { ...(args?.arguments ?? args?.args ?? {}) } as Record<string, unknown>;
          if (typeof args?.confirm_token === 'string' && !('confirm_token' in toolArgs)) {
            toolArgs.confirm_token = args.confirm_token;
          }
          return this.callTool(name, toolArgs);
        },
      },
    ];

    let count = 0;
    for (const mt of metaTools) {
      try {
        server.registerTool(
          mt.name,
          {
            title: mt.name.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
            description: mt.description,
            inputSchema: mt.inputSchema,
            annotations: { title: mt.name, readOnlyHint: mt.name !== 'execute_operation', openWorldHint: true },
          },
          async (args: any) => {
            try {
              const result = await mt.run(args || {});
              const text = typeof result === 'string' ? result : JSON.stringify(result, null, 2);
              return { content: [{ type: 'text' as const, text }] };
            } catch (err: any) {
              const shaped: StructuredError = err?.structured ?? shapeError(err);
              return { content: [{ type: 'text' as const, text: JSON.stringify(shaped) }], isError: true };
            }
          }
        );
        count++;
      } catch (err: any) {
        process.stderr.write(`[Registry] Failed to register meta tool ${mt.name}: ${err.message}\n`);
      }
    }

    // Hot path: pin everyday tools as direct (flat) tools next to the meta 3, so common
    // asks ("show contacts") are ONE tool call instead of search -> describe -> execute.
    const pinned = (process.env.GHL_META_PIN || DEFAULT_META_PINNED.join(','))
      .split(',').map((s) => s.trim()).filter(Boolean);
    for (const name of pinned) {
      const tool = this.toolDefByName.get(name);
      if (tool && !this.isToolVisible(tool)) continue;
      if (!tool || !this.toolToModule.has(name)) {
        process.stderr.write(`[Registry] GHL_META_PIN: unknown tool "${name}" skipped\n`);
        continue;
      }
      const meta = (tool as any)._meta;
      const annotations = inferAnnotations(name, meta);
      try {
        server.registerTool(
          name,
          {
            title: annotations.title,
            description: tool.description || '',
            inputSchema: jsonSchemaToZodShape((tool as any).inputSchema),
            annotations,
            _meta: meta,
          },
          async (args: any) => {
            try {
              const result = await this.callTool(name, args || {});
              const text = typeof result === 'string' ? result : JSON.stringify(result, null, 2);
              return { content: [{ type: 'text' as const, text }] };
            } catch (err: any) {
              const shaped: StructuredError = err?.structured ?? shapeError(err);
              return { content: [{ type: 'text' as const, text: JSON.stringify(shaped) }], isError: true };
            }
          }
        );
        count++;
      } catch (err: any) {
        process.stderr.write(`[Registry] Failed to register pinned tool ${name}: ${err.message}\n`);
      }
    }
    return count;
  }

  getToolInventory(): ToolInventoryItem[] {
    return this.visibleToolDefs().map((tool) => {
      const mod = this.toolToModule.get(tool.name);
      return inferToolInventoryItem(tool, mod?.name || 'unknown');
    });
  }

  /**
   * Get count of registered GHL tools (excluding apps)
   */
  getToolCount(): number {
    return this.visibleToolDefs().length;
  }

  /**
   * Get all registered tool names
   */
  getAllToolNames(): string[] {
    return this.visibleToolDefs().map(t => t.name);
  }

  getToolProfile(): ToolProfile {
    return this.profile;
  }

  private visibleToolDefs(): Tool[] {
    return this.allToolDefs.filter((tool) => this.isToolVisible(tool));
  }

  private isToolNameVisible(name: string): boolean {
    const tool = this.toolDefByName.get(name);
    return tool ? this.isToolVisible(tool) : false;
  }

  private isToolVisible(tool: Tool): boolean {
    if (!tool) return false;
    if (this.restricted) {
      const mod = this.toolToModule.get(tool.name);
      if (!mod || RESTRICTED_MODULES.has(mod.name)) return false;
      if (RESTRICTED_NAME_RE.test(tool.name)) return false;
    }
    const category = ((tool as any)._meta?.labels?.category || '').toString();
    const source = ((tool as any)._meta?.labels?.source || '').toString();
    const isCurated = category === 'agent-workspace' || source === 'curated-agent-workspace';
    const stability = inferToolStability(tool);
    if (this.profile === 'curated') return isCurated;
    if (this.profile === 'raw') return !isCurated;
    if (this.profile === 'official') return stability === 'official' || stability === 'live-docs-supplemental';
    if (this.profile === 'stable') return isCurated || stability === 'official' || stability === 'live-docs-supplemental' || stability === 'legacy-compatible';
    return true;
  }
}

// All tool registration is handled via the ToolRegistry class above.

// Rank an operation against a free-text query for search_operations. Higher = better match.
function scoreOperationMatch(query: string, item: ToolInventoryItem): number {
  if (!query) return 0;
  const tokens = query.split(/\s+/).filter(Boolean);
  const name = item.name.toLowerCase();
  const category = (item.category || '').toLowerCase();
  const description = (item.description || '').toLowerCase();
  const path = (item.path || '').toLowerCase();
  let score = 0;
  for (const token of tokens) {
    if (name === token) score += 20;
    else if (name.includes(token)) score += 8;
    if (category.includes(token)) score += 5;
    if (path.includes(token)) score += 4;
    if (description.includes(token)) score += 2;
  }
  return score;
}

function readToolProfile(): ToolProfile {
  const value = (process.env.GHL_TOOL_PROFILE || 'full').toLowerCase();
  if (value === 'curated' || value === 'raw' || value === 'full' || value === 'official' || value === 'stable' || value === 'meta') return value;
  process.stderr.write(`[Registry] Unknown GHL_TOOL_PROFILE=${value}; using full.\n`);
  return 'full';
}
