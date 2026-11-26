/**
 * GoHighLevel MCP Server — stdio transport.
 *
 * Uses the high-level McpServer + ToolRegistry.registerAll so tool profiles work
 * here exactly as on the HTTP surface — including GHL_TOOL_PROFILE=meta (3 tools).
 * The registry is constructed with the confirm-token gate: destructive operations
 * preview first and require a confirm_token; every mutation is audited to
 * ~/.rlu-ghl/audit.jsonl.
 *
 * Startup never blocks on the network: the connectivity probe runs after the
 * transport is connected and only logs its result.
 */

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import * as dotenv from 'dotenv';
import { homedir } from 'node:os';
import { join } from 'node:path';

import { GHLApiClient } from './clients/ghl-api-client.js';
import { ToolRegistry } from './tool-registry.js';
import { GHLConfig } from './types/ghl-types.js';

// cwd .env wins (dev), then the canonical per-user store (works from any cwd, e.g. bundled plugin).
dotenv.config();
dotenv.config({ path: join(homedir(), '.rlu-ghl', '.env') });

function setupGracefulShutdown(): void {
  const shutdown = (signal: string) => {
    process.stderr.write(`\n[GHL MCP] Received ${signal}, shutting down...\n`);
    process.exit(0);
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

async function main(): Promise<void> {
  setupGracefulShutdown();

  const config: GHLConfig = {
    accessToken: process.env.GHL_API_KEY || '',
    baseUrl: process.env.GHL_BASE_URL || 'https://services.leadconnectorhq.com',
    version: process.env.GHL_API_VERSION || '2023-02-21',
    locationId: process.env.GHL_LOCATION_ID || ''
  };
  if (!config.accessToken) throw new Error('GHL_API_KEY environment variable is required');
  if (!config.locationId) throw new Error('GHL_LOCATION_ID environment variable is required');

  const ghlClient = new GHLApiClient(config);
  const registry = new ToolRegistry(ghlClient, { confirmGate: true, surface: 'mcp' });
  const server = new McpServer({ name: 'ghl-mcp-server', version: '2.0.0' });
  const count = registry.registerAll(server);

  const transport = new StdioServerTransport();
  await server.connect(transport);
  process.stderr.write(
    `GoHighLevel MCP Server started: ${count} tools (profile=${registry.getToolProfile()}, location=${config.locationId})\n`
  );

  // Fire-and-forget connectivity probe — informational only, never gates startup.
  ghlClient.testConnection()
    .then(() => process.stderr.write('[GHL MCP] GHL API connection OK\n'))
    .catch((err: Error) => process.stderr.write(`[GHL MCP] GHL API connection check failed: ${err.message}\n`));
}

main().catch((error) => {
  console.error('Fatal error:', error);
  process.exit(1);
});
