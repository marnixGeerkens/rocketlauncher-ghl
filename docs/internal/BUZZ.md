# Buzz integration — GHL Specialist agent

How rlu-ghl plugs into [Buzz](https://github.com/block/buzz) so any agent in a channel can run GoHighLevel operations.

## Architecture

```
Buzz channel @mention
  → buzz-acp (harness, pool)
    → claude-agent-acp (runtime)
      → rlu-ghl MCP server (stdio, GHL_TOOL_PROFILE=meta: 3 tools / 968 operations)
        → GoHighLevel API (Tier 1) · rlu-ghl CLI via shell (Tier 2 workflows)
```

- **Credential isolation:** GHL credentials live only in `~/.rlu-ghl/.env`, loaded by the MCP server process itself. Nothing GHL-related is stored in Buzz config; other agents never see the keys.
- **Safety:** destructive operations return a preview + one-time `confirm_token` instead of executing (server-side — holds even under Buzz's `bypass-permissions`). Every mutation lands in `~/.rlu-ghl/audit.jsonl`. `GHL_SAFE_MODE=strict` extends the gate to all writes.
- **One prompt in-flight per channel** (Buzz design). Parallelism = the agent's pool (default 10) across channels.

## Setup (per machine)

1. Build the engine: `npm run build` in the rlu-ghl repo. Credentials in `~/.rlu-ghl/.env` (`GHL_API_KEY`, `GHL_LOCATION_ID`).
2. Wrapper script (Buzz's `mcp_command` takes a bare binary, no args) — `~/.rlu-ghl/rlu-ghl-mcp.cmd`:
   ```cmd
   @echo off
   if not defined GHL_TOOL_PROFILE set "GHL_TOOL_PROFILE=meta"
   "C:\Program Files\nodejs\node.exe" "C:\path\to\rlu-ghl\dist\server.js"
   ```
   (macOS/Linux: an executable shell script doing the same.)
3. Agent record: in Buzz Desktop create/duplicate an agent — runtime `claude`, **MCP command** = the wrapper path, system prompt from `~/.rlu-ghl/ghl-specialist-prompt.md`. Or add it to `managed-agents.json` while the desktop is closed.
4. Start the agent in Buzz Desktop, add it to the channel(s) where GHL work happens.

## Model selection — clone recipe

Every task deserves the right model. The agent record's `model` field is per-agent and hot-reloads (`auto_restart_on_config_change`):

- Duplicate "GHL Specialist" in Buzz Desktop, rename ("GHL Fast" / "GHL Heavy"), set model `haiku` / `sonnet` / `opus`.
- All clones share the same wrapper + credentials + audit log. Mention the one that fits the task.

## Smoke test

```bash
node scripts/buzz-ghl-smoke.mjs                          # local chain: MCP → GHL API
BUZZ_PRIVATE_KEY=nsec... BUZZ_RELAY_URL=https://relay \
node scripts/buzz-ghl-smoke.mjs --channel ghl-ops        # full: mention → reply in channel
```

## Known constraints

- Buzz workflow approval gates (WF-08) are broken upstream — approvals are implemented in the MCP layer here, never rely on Buzz workflows for them.
- Persona-pack `.mcp.json` env interpolation (`${VAR}`) is not implemented in Buzz — never put credentials there.
- `mcp_command` is a single binary path (no args) — hence the wrapper.
- Tier-2 operations (workflow create/inject) are CLI-only: the agent shells out to `rlu-ghl` (own `--yes`/`--force` gates apply).
