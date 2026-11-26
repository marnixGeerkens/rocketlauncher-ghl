import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createKnowledgeMcpServer } from './mcp.js';

async function main(): Promise<void> {
  const server = createKnowledgeMcpServer();
  await server.connect(new StdioServerTransport());
}

main().catch(() => {
  // stdout belongs exclusively to MCP; avoid leaking local input or paths in startup errors.
  process.stderr.write('Local intelligence MCP could not start. Verify the bundled knowledge catalog.\n');
  process.exitCode = 1;
});
