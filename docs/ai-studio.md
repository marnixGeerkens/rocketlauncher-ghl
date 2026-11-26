# AI Studio from the CLI (`rlu-ghl studio` = `rlu-ghl vibe`)

Status 2026-09-11: the full AI Studio surface is scriptable and was verified live end-to-end on a
fresh TanStack Start project (create → prompt → secret → publish → curl → rollback → delete).
Endpoint map: [ai-studio-api.md](ai-studio-api.md). UNOFFICIAL internal API; version pin in
`src/tier2/vibe.verified.ts`.

## Setup

```sh
rlu-ghl studio login          # browser login once; saves the session + Tier-2 token (~/.rlu-ghl/, never in git)
rlu-ghl auth refresh          # when the ~1h token expires (no re-login)
export GHL_LOCATION_ID=...    # the sub-account that owns the projects (required, no default)
```

Every write previews under `--dry-run` and refuses without `--yes`; `delete` also needs `--force`.
`--json` gives raw output everywhere.

## Build a full-stack app in one flow

```sh
# 1. create (empty TanStack project) + first prompt, wait for the build
P=$(rlu-ghl studio create "..." --name "My App" --yes --json | node -pe 'JSON.parse(require("fs").readFileSync(0)).projectId')
rlu-ghl studio prompt $P --file prompt.md --secret STRIPE_KEY=sk_live_... --yes
#    → the agent may stop with an "Add secret" question; --secret answers it and resumes.
#      Without it the command exits 2 and prints:  studio answer $P --secret NAME=value --wait --yes

# 2. inspect what it built
rlu-ghl studio functions $P        # /api routes + server functions derived from the source
rlu-ghl studio routes $P           # pages
rlu-ghl studio secrets list $P     # names only; values are write-only
rlu-ghl studio preview $P          # sandbox URL (+ live URL once published)

# 3. iterate — AI or zero-credit direct edits
rlu-ghl studio prompt $P "add a /pricing page" --yes
rlu-ghl studio pull $P ./app && $EDITOR ./app/src/routes/index.tsx && rlu-ghl studio push $P ./app --yes

# 4. ship
rlu-ghl studio slug $P my-app --yes
rlu-ghl studio publish $P --yes    # latest version; live at https://my-app.vibepreview.app in ~20 s
curl https://my-app.vibepreview.app/api/hello
rlu-ghl studio domain add $P www.example.com --yes    # after DNS: A 162.159.140.166 or CNAME vibe.ludicrous.cloud

# 5. operate
rlu-ghl studio versions $P                    # newest first
rlu-ghl studio rollback $P <versionId> --yes  # restore source, then `publish` again
rlu-ghl studio logs $P --tail 20              # agent/build stream + sandbox state
rlu-ghl studio export $P app.zip              # zip of a version
rlu-ghl studio duplicate $P --name Copy --yes # remix (optionally --to <otherLocationId>)
rlu-ghl studio unpublish $P --yes
rlu-ghl studio delete $P --yes --force
```

Other commands: `list`, `get`, `status`, `chat` (fire-and-forget prompt), `files`, `file`, `edit`,
`sandbox`, `rebuild`, `settings [--set k=v]`, `rename`, `usage`, `answer`.

## Verified live run (2026-09-11, sandbox sub-account)

| Step | Result |
|---|---|
| `create` → `prompt` "2-page SSR site, GET /api/hello, server function reading a secret" | agent asked for `VERIFY_KEY`; `answer --secret … --wait` set it and resumed; version ready in ~4 min |
| `publish` | live in ~20 s; `/` rendered the secret **length** (30) via the server function, `/about` 200, `/api/hello` → `{"ok":true,"msg":"hello"}` |
| secret exposure | 0 hits for the secret value in the HTML and every JS bundle |
| `edit` + `rollback` | second version created with zero credits; restore removed the edit |
| `export`, `unpublish`, `settings --set prerender_enabled=true`, `duplicate`, `delete` | all OK; live URL → 404 after unpublish |

## Prompt patterns that work

1. **Name the routes and shapes.** `Pages: /, /about. API: GET /api/hello → {ok:true,msg:"hello"}`.
   The agent creates `src/routes/api/hello.ts` with `createFileRoute("/api/hello")({ server: { handlers: { GET } } })`.
2. **Name the secrets up front** and say "return only derived data, never the value". The agent
   registers the name, stops with an `Add secret` question, and puts the read in a
   `createServerFn` handler (`process.env.NAME`). Pass the value with `--secret` so the run never
   blocks.
3. **Ask for a health route** (`GET /api/health → {ok:true}`): cheapest post-publish smoke test.
4. **Iterate in small diffs**; a rewrite prompt costs a full generation. For deterministic changes
   use `pull`/`push` or `edit` (0 credits, new version each time).
5. **One paragraph of intent + explicit constraints** beats a long spec; the agent plans tasks
   itself (visible in `logs`).

## Known limits

- Internal, unversioned API: on breakage re-capture with `scripts/studio-capture.mjs`, re-run
  `scripts/har-map.mjs`, fix `src/tier2/vibe.ts`, bump the pin.
- No runtime logs of the deployed app; `logs` shows the agent/build stream only.
- Versions, build progress and questions come from Firestore; the CLI polls every 4 s.
- A new secret needs a publish (production) or `rebuild` (preview) to take effect; the sandbox
  sleeps when the editor is closed (`preview` shows `building` until `rebuild`).
- `domain add` was not exercised live (needs a real DNS-verified domain); the request shape is
  from the editor bundle and the CLI reports the backend answer verbatim.
- One custom domain primary per project; `publish` needs at least one finished build.
- Occasional transient 403 on `files`; retry.
