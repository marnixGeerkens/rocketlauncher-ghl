# Phase 5 — Client self-serve editing

Clients must update their own values (photos, services, phone) without us.

> **Status 2026-07-29:** the template side of option (b) is BUILT — the master has a
> hidden `/instellingen` page (footer link "Gegevens bijwerken") whose form slot is fed by
> the `form_selfserve_url` custom value, and `template deploy` fills that value per client
> by looking the form up by name. What is still missing is the three GHL forms themselves
> plus the "Update Custom Value" workflow behind them: form creation has no public API and
> the internal endpoint was not captured, so those are created once by hand in the master
> location and then travel in every snapshot. Until they exist the page shows the
> phone/mail fallback instead of a form — nothing breaks.

## Scoring

| Option | Build cost | Beginner-affiliate friendliness | Breakage risk |
|--------|-----------|--------------------------------|---------------|
| (a) Native custom-values UI + how-to doc | ~30 min (doc only) | Medium — native GHL Settings screen, but client sees all ~60 raw fields | Medium — no validation; client can break `phone_href` format or wipe a required field. Deploy verify catches it only on our next touch |
| (b) GHL form + workflow (native "Update Custom Value" action) | 1–2 h, built ONCE into the master template → ships in the snapshot automatically | High — client fills a friendly Dutch form on their own site; affiliate does nothing | Low — form fields constrain input; workflow maps 1:1 to CVs; no external infra to break |
| (c) Magic-link FastAPI/Next.js portal via rlu-ghl | 4–8 h + hosting + auth + per-affiliate config | Low for affiliates — WE must run infra; a beginner affiliate can't self-host it | Medium — best validation, but a new service that can go down; not snapshot-distributable |

## Winner: (b), with (a)'s doc as the long-tail fallback

Rationale: (b) is the only option that travels INSIDE the snapshot — every affiliate
deploy gets it for free, zero infra, zero per-client setup. It covers the frequent edits
(phone, hours, services, photos) with constrained inputs. (a)'s doc covers the rare
full edit (all 60 fields) at zero build cost. (c) documented below as the later option.

## (b) Build spec — part of the one-time template hand build
- Hidden page `/instellingen` (not in nav) on the master template with a GHL form
  "Gegevens bijwerken": telefoon, e-mail, openingsuren (3 fields), dienst-namen die
  gewijzigd mogen worden, foto-upload.
- Workflow "Self-serve: update site" (ships in snapshot): trigger = form submitted →
  one native **Update Custom Value** action per mapped field → notification email to
  the client: "Je site is bijgewerkt."
- Client access: bookmark link we send at onboarding (page URL). Optional: put the
  form behind the GHL client portal login later.
- Colors/logo NOT self-serve (brand decisions, rare — operator handles via
  `template deploy --loc <id>` rerun).

## (a) How-to doc (deliver with every onboarding)
1. Log in → Settings → Custom Values.
2. Zoek het veld (zelfde namen als in je onboarding-sheet, bv. `phone`).
3. Pas ALLEEN de waarde aan, nooit de naam. Formaten: telefoon `+32 …`, kleuren `#rrggbb`.
4. Wijzigingen staan meteen live op de site.

## (c) Runner-up (later option) — magic-link portal
FastAPI + one table (client_id, location_id, magic_token). Client clicks mailed link →
form (pre-filled via `get_location_custom_values`) → POST writes via the same
`upsertCustomValues` primitive (`src/template/deploy.ts`). Build when: >50 clients or
affiliates start reselling to non-technical trades at scale. Est. 6 h.
