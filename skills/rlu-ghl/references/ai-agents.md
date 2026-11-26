# AI Agents — Agent Studio (Tier 2, internal)

> Discovered from the user's own session. Agent Studio is GHL's visual agent builder. Host:
> `services.leadconnectorhq.com/agent-studio` (NOT the workflow backend). Auth = the same harvested
> User JWT, header `version: 2021-07-28`, `channel: APP`, `source: WEB_USER`, origin `app.gohighlevel.com`.

## What an agent IS
An agent is a **versioned node-graph**. The agent record holds metadata + an `agentMappings`
object; the heavy logic lives in its **version** (`nodes[]` + `edges[]`).

```
agent {
  id, name, description, status, productSlug, productId, folderId, folderName,
  agentMappings: { versionId, voiceAgentId, customLLMid, retellAgentId }   // voice ↔ Retell + custom LLM
}
version {
  versionId, versionName, isPublished, state,
  nodes[], edges[], uiNodes[], uiEdges[],
  globalVariables[], inputVariables[], runtimeVariables[], viewport, scopes[]
}
```

## Node types (`nodeType` / `frontendNodeType`) — the building blocks
| nodeType | frontend | nodeConfig (key fields) |
|---|---|---|
| `triggerNode` | `start-action` | `triggerType` (`chat`/`call`), `triggerId`, `enabled`, `priority` |
| `llmNode` | `llm` | **the brain**: `prompt`, `improvedPrompt`, `llmModel` (e.g. `gpt-4.1`), `llmProvider` (`openai`), `temperature`, `tools:[toolNodeId]`, `conversational`, `humanFallbackAllowed`, `streaming`, `output` |
| `toolNode` | `mcp` | **MCP tool**: `{ type:'mcp', method, mcpTools:[{toolName,toolDescription}], mcpConfig }` |
| `toolNode` | `api` / `web-search` | **webhook / external API tool**: `{ type:'api', method, url, headers, query }` |
| `universalNode` | `ai-router` | intent routing: `{ type:'ai-router', intents:[{<condition>: targetNodeId}], llmModel }` |
| `endNode` | `end` | terminal node |

`edges[]` connect nodes (the flow); the `llmNode.tools` array references `toolNode` ids the brain
may call. This is exactly how **MCPs and webhooks plug into an agent**: add a `toolNode` and list
its id in the llmNode's `tools`.

### Examples decoded live (this account)
- **"Apify mcp"** — llmNode (gpt-4.1) + an MCP toolNode exposing 10 Apify tools
  (`Apify MCP__search-actors`, `…__call-actor`, `…__get-dataset-items`, …) + an ai-router.
- **"Voice Agent"** — triggerType `call`, an `api` toolNode hitting `https://api.tavily.com/search`
  (web search), llmNode (gpt-4.1), ai-router. Maps to a **Retell** voice agent (`retellAgentId`).

## Endpoints (confirmed live, read)
- `GET /agent-studio/agents?locationId={loc}&limit&offset` → `{ agents:[…], pagination }`
- `GET /agent-studio/agents/{id}?locationId={loc}` → `{ agent }` (incl. `agentMappings`)
- `GET /agent-studio/agents/{id}/versions?locationId={loc}` → `{ versions:[{nodes,edges,…}] }`
- (filter by `productId=agent_studio|voice_ai|conversation_ai`)

## CLI (shipped, read-only)
```
rlu-ghl agent list                 # all agents (📞 = voice/Retell, 💬 = chat)
rlu-ghl agent get   <agentId>      # metadata incl. voice mapping
rlu-ghl agent graph <agentId>      # node graph: LLM brain, MCP/API tools, router, triggers
```

## Write endpoints (create/edit/publish) — see internal-api notes; captured separately before use.
Programmatic agent build = create agent → create/update a version with the node graph above →
publish. Never guess these; they're captured from the user's own create/save action.
