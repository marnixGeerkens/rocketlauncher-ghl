/**
 * Tier-2 AI Agents (Agent Studio) client.
 *
 * Discovered from the user's own session. Agent Studio agents are visual node-graphs:
 *   agent { agentMappings:{versionId, voiceAgentId, customLLMid, retellAgentId} }
 *   version { nodes[], edges[], globalVariables, inputVariables, viewport, ... }
 * Node types (nodeType / frontendNodeType):
 *   - triggerNode (start-action): { triggerType:'chat'|'call', triggerId, enabled, priority }
 *   - llmNode (llm): the brain — { prompt, improvedPrompt, llmModel, llmProvider, temperature,
 *       tools:[toolNodeId], conversational, humanFallbackAllowed, streaming }
 *   - toolNode (mcp): { type:'mcp', method, mcpTools:[{toolName,toolDescription}], mcpConfig }
 *   - toolNode (api): { type:'api', method, url, headers, query }   ← webhooks / external tools
 *   - universalNode (ai-router): intent-based routing { intents:[{condition:targetNodeId}] }
 *   - endNode (end)
 * Voice agents map to Retell (retellAgentId) + a custom LLM (customLLMid).
 *
 * Host: services.leadconnectorhq.com (distinct from the workflow backend). Auth = the same
 * harvested User JWT. Read-only today; write endpoints are captured separately before use.
 */
import { decodeJwt, isExpired, resolveInternalToken, Tier2AuthError } from './client.js';

export const SERVICES_BASE = 'https://services.leadconnectorhq.com';
const APP_ORIGIN = 'https://app.gohighlevel.com';

export interface AgentsCtx {
  account?: string;
  token?: string;
  nowMs: number;
  /** GHL API version header (Agent Studio uses 2021-07-28). */
  version?: string;
}

function requireToken(ctx: AgentsCtx): string {
  const token = ctx.token || resolveInternalToken(ctx.account);
  if (!token) throw new Error('No Tier-2 token. Run `rlu-ghl auth login`/`auth refresh`, or set GHL_INTERNAL_TOKEN.');
  if (isExpired(token, ctx.nowMs)) throw new Tier2AuthError('Tier-2 token expired — run `rlu-ghl auth refresh`.');
  return token;
}

export function agentHeaders(token: string, version = '2021-07-28'): Record<string, string> {
  return {
    accept: 'application/json, text/plain, */*',
    authorization: `Bearer ${token}`,
    channel: 'APP',
    source: 'WEB_USER',
    version,
    origin: APP_ORIGIN,
    referer: `${APP_ORIGIN}/`,
  };
}

/** Raw Agent Studio request. Throws Tier2AuthError on 401/403 so callers can fall through. */
export async function agentRequest(
  method: string,
  path: string,
  body: unknown,
  ctx: AgentsCtx,
): Promise<unknown> {
  const token = requireToken(ctx);
  const headers = agentHeaders(token, ctx.version);
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(`${SERVICES_BASE}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (res.status === 401 || res.status === 403) {
    throw new Tier2AuthError(`Agent Studio auth rejected (HTTP ${res.status}). Re-login/refresh.`);
  }
  if (!res.ok) throw new Error(`Agent Studio ${method} ${path} → HTTP ${res.status}: ${text.slice(0, 300)}`);
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return { raw: text };
  }
}

export interface AgentSummary {
  id: string;
  name: string;
  description?: string;
  status?: string;
  productSlug?: string;
  folderName?: string;
  isVoice: boolean;
  updatedAt?: string;
}

/** List Agent Studio agents for the location. */
export async function listAgents(locationId: string, ctx: AgentsCtx): Promise<AgentSummary[]> {
  const data = (await agentRequest(
    'GET',
    `/agent-studio/agents?locationId=${encodeURIComponent(locationId)}&limit=100&offset=0`,
    undefined,
    ctx,
  )) as { agents?: Array<Record<string, unknown>> };
  const agents = data.agents ?? [];
  return agents.map((a) => ({
    id: String(a.id ?? a.agentId ?? ''),
    name: String(a.name ?? ''),
    description: a.description ? String(a.description) : undefined,
    status: a.status ? String(a.status) : undefined,
    productSlug: a.productSlug ? String(a.productSlug) : undefined,
    folderName: a.folderName ? String(a.folderName) : undefined,
    isVoice: Boolean((a.agentMappings as Record<string, unknown>)?.retellAgentId),
    updatedAt: a.updatedAt ? String(a.updatedAt) : undefined,
  }));
}

/** Get one agent's metadata (incl. agentMappings → voice/Retell linkage). */
export async function getAgent(locationId: string, agentId: string, ctx: AgentsCtx): Promise<unknown> {
  return agentRequest(
    'GET',
    `/agent-studio/agents/${encodeURIComponent(agentId)}?locationId=${encodeURIComponent(locationId)}`,
    undefined,
    ctx,
  );
}

export interface AgentNodeSummary {
  nodeType: string;
  frontendNodeType?: string;
  name?: string;
  /** Highlights pulled from nodeConfig: prompt/model for llm, url for api tools, mcpTools for mcp. */
  summary: Record<string, unknown>;
}

export interface AgentGraph {
  versionId: string;
  versionName?: string;
  isPublished?: boolean;
  nodeCount: number;
  edgeCount: number;
  nodes: AgentNodeSummary[];
  /** The raw version object (full graph) for callers that need everything. */
  raw: Record<string, unknown>;
}

function summarizeNode(node: Record<string, unknown>): AgentNodeSummary {
  const cfg = (node.nodeConfig as Record<string, unknown>) ?? {};
  const nodeType = String(node.nodeType ?? node.frontendNodeType ?? 'unknown');
  const summary: Record<string, unknown> = {};
  if (nodeType === 'llmNode') {
    summary.llmModel = cfg.llmModel;
    summary.llmProvider = cfg.llmProvider;
    summary.temperature = cfg.temperature;
    summary.toolCount = Array.isArray(cfg.tools) ? cfg.tools.length : 0;
    summary.promptPreview = String(cfg.prompt ?? '').slice(0, 120);
  } else if (nodeType === 'toolNode') {
    summary.toolType = cfg.type;
    if (cfg.type === 'mcp') summary.mcpTools = (cfg.mcpTools as Array<{ toolName?: string }>)?.map((t) => t.toolName);
    if (cfg.type === 'api') {
      summary.url = cfg.url;
      summary.method = cfg.method;
    }
  } else if (nodeType === 'triggerNode') {
    summary.triggerType = cfg.triggerType;
    summary.enabled = cfg.enabled;
  } else if (nodeType === 'universalNode') {
    summary.router = cfg.displayName ?? cfg.type;
    summary.intents = (cfg.intents as unknown[])?.length ?? 0;
  }
  return { nodeType, frontendNodeType: node.frontendNodeType as string, name: node.nodeName as string, summary };
}

/** Get an agent's latest version graph (nodes/edges), summarized + raw. */
export async function getAgentGraph(locationId: string, agentId: string, ctx: AgentsCtx): Promise<AgentGraph> {
  const data = (await agentRequest(
    'GET',
    `/agent-studio/agents/${encodeURIComponent(agentId)}/versions?locationId=${encodeURIComponent(locationId)}`,
    undefined,
    ctx,
  )) as { versions?: Array<Record<string, unknown>> };
  const v = (data.versions ?? [])[0];
  if (!v) throw new Error(`Agent ${agentId} has no versions.`);
  const nodes = (v.nodes as Array<Record<string, unknown>>) ?? [];
  return {
    versionId: String(v.versionId ?? v.id ?? ''),
    versionName: v.versionName ? String(v.versionName) : undefined,
    isPublished: Boolean(v.isPublished),
    nodeCount: nodes.length,
    edgeCount: ((v.edges as unknown[]) ?? []).length,
    nodes: nodes.map(summarizeNode),
    raw: v,
  };
}

// Decoded for reference (used by the JWT to confirm the acting user when writes are added).
export function actingUserId(ctx: AgentsCtx): string | undefined {
  const token = ctx.token || resolveInternalToken(ctx.account);
  return token ? (decodeJwt(token)?.authClassId as string) : undefined;
}
