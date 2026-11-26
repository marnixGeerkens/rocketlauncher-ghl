# Tool Profiles

- `curated`: best default for agents. High-level workflows and confirmation queues.
- `stable`: best for production. Hides deprecated and private/unstable surfaces.
- `full`: all tools.
- `official`: official OpenAPI and live-docs supplemental tools.
- `raw`: endpoint-level tools only.
- `meta`: just 3 discovery tools (`search_operations` → `describe_operation` → `execute_operation`) over
  the full registry. Mirrors HighLevel's own `/mcp/anthropic/v2`. Use when a flat catalog of ~968 tools
  would blow up the model's context — the model searches for what it needs, then executes it.

Examples:

```bash
GHL_TOOL_PROFILE=curated npm run tools:list
GHL_TOOL_PROFILE=stable npm run start:stdio
node scripts/ghl-mcp.mjs configure codex --profile curated
node scripts/ghl-mcp.mjs configure codex --profile stable
```

Use `curated` until you know you need raw endpoint access.

