# Security policy

## Reporting a vulnerability

Please **do not open a public issue** for a security problem. Use GitHub's private reporting instead:
**Security tab, Report a vulnerability** on https://github.com/marnixGeerkens/rocketlauncher-ghl/security/advisories/new

Include what you found, how to reproduce it and the version (`rlu-ghl --version`). You will get a reply as soon as
possible, and credit in the fix if you want it.

## Never share secrets

When you report a bug, ask for help or paste logs, **remove or redact**:

- Private Integration Tokens (`pit-...`), OAuth tokens, JWTs, `Bearer ...` values
- the contents of `~/.rlu-ghl/.env` and anything under `~/.rlu-ghl/sessions/` (saved browser logins)
- Location IDs, company IDs, customer names, e-mail addresses, phone numbers

`rlu-ghl` redacts tokens in its own output, but check before you paste. If a token was exposed, revoke it right away in
GoHighLevel (Settings, Private Integrations) and create a new one.

## Scope

In scope: this repository's code (CLI, MCP server, installers, kit import/export). Out of scope: GoHighLevel itself
(report that to GoHighLevel) and the upstream project this repo extends.
