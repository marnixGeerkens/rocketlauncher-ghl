# Contributing

Thanks for helping. Keep it small and boring.

1. Fork, branch, `npm ci`.
2. Make the change. One command = one API endpoint group: add the function in `src/capabilities/`
   (or `src/tier2/`), wire it in `src/cli/`, add `--help` text (note the required scopes) and one test in `tests/`.
3. Before opening a PR: `npm run typecheck && npm run lint && npx jest` must pass.
4. Conventional commits (`feat:`, `fix:`, `docs:`), small and atomic. LF line endings only.

Rules that are not negotiable:

- **Never commit secrets or personal data**: tokens, session files, HAR captures, location/company IDs,
  client names or emails. Tests use obvious fakes (`pit-0123abcd-...`, `loc_test`).
- **Never hardcode a location ID or token.** If `GHL_LOCATION_ID` is unset, error out.
- **Every write is gated** by `--dry-run` and safe mode (`--yes`).
- Tier 2/3 endpoints are undocumented: do not fabricate them, capture them from your own session.
- Keep `LICENSE` and `NOTICE` (upstream attribution) intact.
