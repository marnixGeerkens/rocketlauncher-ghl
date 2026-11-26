# INTEGRATION — KBO pipeline → copy engine input contract

Contract only; the KBO side is a separate project. The KBO new-company pipeline emits
one JSON per prospect that `rlu-ghl template copy` (Phase 3) accepts directly.

## Input contract (what the KBO side must emit)

```json
{
  "bedrijfsnaam": "string — KBO denominatie (maatschappelijke naam), verplicht",
  "trade": "string — Dutch trade term OR raw NACE-BEL 2025 code, verplicht",
  "gemeente": "string — vestigings-gemeente, verplicht",
  "notes": "string — optioneel; anything extra the copywriter should weave in"
}
```

Invocation: `rlu-ghl template copy --bedrijf <bedrijfsnaam> --trade <trade> --gemeente <gemeente> [--notes <notes>] --out client-<slug>.json`
(or programmatic: `generateClientValues()` in src/template/copy.ts).

## Field mapping KBO → input

| KBO source field | Contract field | Transform |
|------------------|---------------|-----------|
| Denominatie (maatschappelijke naam, NL voorkeur) | `bedrijfsnaam` | strip legal suffix for display? NO — keep as registered; copy engine handles naturally |
| NACE-BEL hoofdactiviteit code | `trade` | pass raw code (e.g. `43.221`) — the copy engine interprets NACE; or pre-map via the table below for determinism |
| Zetel / vestigingseenheid gemeente | `gemeente` | plain gemeente name, no postcode |
| Oprichtingsdatum | `notes` | `"opgericht in YYYY"` → copy engine derives years_experience |
| Ondernemingsnummer | `notes` | `"BTW BE0xxx.xxx.xxx"` → lands verbatim in the btw_number field instead of a placeholder |
| Contact (indien publiek) | `notes` | `"tel +32…, email …"` → replaces placeholder phone/email |

## Recommended NACE → trade pre-map (deterministic, v1 niche)

| NACE-BEL | trade |
|----------|-------|
| 41.2x / 43.99 | bouw en renovatie |
| 43.21x | elektriciteitswerken |
| 43.22x | loodgieterij en sanitair |
| 43.34x | schilderwerken |
| 43.91x | dakwerken |
| 81.30 / 43.12 | tuinaanleg |

Unlisted NACE: pass raw code; copy engine interprets (validated output guarantees the
site is coherent either way).

## Post-copy operator step (before deploy)
The copy engine invents PLAUSIBLE placeholders for facts it can't know (phone, email,
address, BTW if not in notes). Operator (or the KBO pipeline, if it has the data)
overwrites those fields in the output JSON, then:
`rlu-ghl template deploy --input client-<slug>.json --snapshot <master> --yes`.
Schema validation on deploy blocks malformed edits.
