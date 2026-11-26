/**
 * GoHighLevel MCP HTTP Server.
 *
 * Two transports on one process:
 *  - `/mcp`  — Streamable HTTP (stateless). This is what modern remote-MCP clients speak,
 *              including GHL Ask AI's "Add custom MCP" connector (see docs/ask-ai-platform.md).
 *  - `/sse`  — legacy SSE transport, kept for older clients.
 *
 * `MCP_HTTP_TOKEN` is required for every route except GET /health.
 * This endpoint fronts the whole write-capable registry; never use a GHL token as its bearer.
 */

import express from 'express';
import cors from 'cors';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { SSEServerTransport } from '@modelcontextprotocol/sdk/server/sse.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import {
  CallToolRequestSchema,
  ErrorCode,
  ListToolsRequestSchema,
  McpError
} from '@modelcontextprotocol/sdk/types.js';
import { GHLApiClient } from './clients/ghl-api-client.js';
import { ToolRegistry } from './tool-registry.js';
import { GHLConfig } from './types/ghl-types.js';
import { loadEnvFiles } from './cli/config.js';
import { requireHttpAuth } from './http-auth.js';

// Same precedence as the CLI: shell > ./.env > ~/.rlu-ghl/.env. Without this a hosted
// connector would only see shell env and miss the user's saved credentials.
loadEnvFiles();

class GHLMCPHttpServer {
  private app: express.Application;
  private ghlClient: GHLApiClient;
  private registry: ToolRegistry;
  private port: number;

  constructor() {
    this.port = parseInt(process.env.PORT || process.env.MCP_SERVER_PORT || '8000', 10);
    this.app = express();
    this.setupExpress();
    this.ghlClient = this.initializeGHLClient();
    this.registry = new ToolRegistry(this.ghlClient, { confirmGate: true, surface: 'http' });
    this.setupRoutes();
  }

  private setupExpress(): void {
    this.app.use(cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (/^https?:\/\/localhost(:\d+)?$/.test(origin) ||
            origin === 'https://chatgpt.com' ||
            origin === 'https://chat.openai.com') {
          return callback(null, true);
        }
        callback(new Error('CORS not allowed'));
      },
      methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'Accept', 'mcp-session-id', 'mcp-protocol-version'],
      exposedHeaders: ['mcp-session-id'],
      credentials: true
    }));
    this.app.use(requireHttpAuth);
    this.app.use(express.json());
  }

  private initializeGHLClient(): GHLApiClient {
    const config: GHLConfig = {
      accessToken: process.env.GHL_API_KEY || '',
      baseUrl: process.env.GHL_BASE_URL || 'https://services.leadconnectorhq.com',
      version: process.env.GHL_API_VERSION || '2023-02-21',
      locationId: process.env.GHL_LOCATION_ID || ''
    };

    if (!config.accessToken) throw new Error('GHL_API_KEY environment variable is required');
    if (!config.locationId) throw new Error('GHL_LOCATION_ID environment variable is required');
    return new GHLApiClient(config);
  }

  private createServer(): Server {
    const server = new Server(
      { name: 'ghl-mcp-server', version: '2.0.0' },
      { capabilities: { tools: {} } }
    );
    const allTools = this.registry.getAllToolDefinitions();

    server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: allTools }));
    server.setRequestHandler(CallToolRequestSchema, async (request) => {
      const { name, arguments: args } = request.params;
      try {
        const result = await this.registry.callTool(name, args || {});
        if (result === undefined) throw new McpError(ErrorCode.MethodNotFound, `Unknown tool: ${name}`);
        return {
          content: [{
            type: 'text',
            text: typeof result === 'string' ? result : JSON.stringify(result, null, 2)
          }]
        };
      } catch (error) {
        if (error instanceof McpError) throw error;
        const msg = error instanceof Error ? error.message : String(error);
        throw new McpError(ErrorCode.InternalError, `Tool execution failed: ${msg}`);
      }
    });

    return server;
  }

  private setupRoutes(): void {
    this.app.get('/health', (_req, res) => {
      res.json({
        status: 'healthy',
        server: 'ghl-mcp-server',
        version: '2.0.0',
        transport: ['streamable-http', 'sse'],
        timestamp: new Date().toISOString(),
        tools: this.registry.getToolCount()
      });
    });

    this.app.get('/capabilities', (_req, res) => {
      res.json({
        capabilities: { tools: {} },
        server: { name: 'ghl-mcp-server', version: '2.0.0' }
      });
    });

    this.app.get('/tools', (_req, res) => {
      res.json({ tools: this.registry.getAllToolDefinitions(), count: this.registry.getToolCount() });
    });

    this.app.post('/tools/call', async (req, res) => {
      const { name, arguments: args } = req.body;
      if (!name) {
        res.status(400).json({ error: 'Missing tool name' });
        return;
      }

      try {
        const result = await this.registry.callTool(name, args || {});
        if (result === undefined) {
          res.status(404).json({ error: `Unknown tool: ${name}` });
          return;
        }
        res.json({ result });
      } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : String(error);
        res.status(500).json({ error: `Tool execution failed: ${msg}` });
      }
    });

    // Streamable HTTP, stateless: a fresh Server+transport per request. No session store to keep
    // in sync, which is what a remote connector like GHL Ask AI actually needs.
    // ponytail: stateless; add a sessionId->transport map only if a client needs resumable streams.
    this.app.post('/mcp', async (req, res) => {
      const server = this.createServer();
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
      res.on('close', () => {
        transport.close().catch(() => {});
        server.close().catch(() => {});
      });
      try {
        await server.connect(transport);
        await transport.handleRequest(req, res, req.body);
      } catch {
        if (!res.headersSent) {
          res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal server error' }, id: null });
        }
      }
    });

    // Stateless mode has no server-initiated stream and no session to delete.
    const notAllowed = (_req: express.Request, res: express.Response): void => {
      res.status(405).json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed' }, id: null });
    };
    this.app.get('/mcp', notAllowed);
    this.app.delete('/mcp', notAllowed);

    const handleSSE = async (req: express.Request, res: express.Response) => {
      try {
        const server = this.createServer();
        const transport = new SSEServerTransport('/sse', res);
        await server.connect(transport);
        req.on('close', () => {
          server.close().catch(() => {});
        });
      } catch {
        if (!res.headersSent) res.status(500).json({ error: 'Failed to establish SSE connection' });
        else res.end();
      }
    };

    this.app.get('/sse', handleSSE);
    this.app.post('/sse', handleSSE);

    this.app.get('/', (_req, res) => {
      res.json({
        name: 'GoHighLevel MCP Server',
        version: '2.0.0',
        status: 'running',
        endpoints: {
          health: '/health',
          capabilities: '/capabilities',
          tools: '/tools',
          mcp: '/mcp',
          sse: '/sse'
        },
        tools: this.registry.getToolCount()
      });
    });
  }

  async start(): Promise<void> {
    await this.ghlClient.testConnection();
    this.app.listen(this.port, '0.0.0.0', () => {
      console.log(`GoHighLevel MCP legacy SSE server listening on ${this.port}`);
    });
  }
}

process.on('SIGINT', () => process.exit(0));
process.on('SIGTERM', () => process.exit(0));

async function main(): Promise<void> {
  const server = new GHLMCPHttpServer();
  await server.start();
}

main().catch((error) => {
  console.error('Fatal error:', error);
  process.exit(1);
});
