# Google Maps Lead Sourcing

## When to Use

**Read this BEFORE answering — including when the question sounds conceptual, hypothetical
or like a quick opinion.** It holds account-specific facts and hard-won rules that cannot be
guessed from how the platform looks.

Use this skill when the user wants to:

- Find or scrape local businesses in a niche and a city
- Fill the CRM with new leads from Google Maps
- Enrich leads with phone, email, website, rating and review count
- Understand why a scrape returned fewer leads than expected

## The Tool

Use the **Apify MCP** connector with actor
`lukaskrivka/google-maps-with-contact-details`.

Input that matters:

| Field | Set it to | Why |
|---|---|---|
| `searchStringsArray` | `["{niche} {city}"]` | One niche + one city per run. Two niches in one run makes the results impossible to tag correctly. |
| `maxCrawledPlacesPerSearch` | 50 unless told otherwise | Keeps runs fast and cheap. |
| `maximumLeadsEnrichmentRecords` | **1 or higher — required** | At `0` you get **no email addresses at all**. This is the single most common reason a scrape "works" but is useless. |
| `website` | `withWebsite` by default | Change to `allPlaces` when the user is hunting no-website businesses to pitch a new site. |
| `skipClosedPlaces` | `true` | Permanently closed businesses are noise. |
| `language` | the local language of the city | Better category names and hours. |

**One scrape per request.** Never fan out across several cities in a single run — the tags and
the source field become ambiguous and dedup gets harder.

## Deduplication — In This Exact Order

Before creating any contact, check for an existing one:

1. **GMB Place ID** (custom field `Ay5rfCBawGsEMapOT3Og`) — the only truly unique key. Match here first.
2. **Phone in E.164** (`+32...`, not `0475...`) — same business, re-listed.
3. **Website domain** — strip `www.` and the protocol before comparing.

If any of the three matches, **update** the existing contact instead of creating a second one.
A duplicated lead means the outreach workflows email the same business twice, which burns the
sending domain.

## Field Mapping

Upsert each business in **one call**. Standard fields first, then these custom fields:

| Custom field ID | Value |
|---|---|
| `Ay5rfCBawGsEMapOT3Og` | GMB Place ID |
| `bxPJICgxSxrmtIme8sbb` | Rating |
| `HdreQPZ5UNWhkh2k6dN6` | Review count |
| `O9HkeO3aLN7kiRXJbtUj` | Category |
| `ifjFFDXzotPEqTMDrYB3` | Maps URL |
| `YCDs2z1zCmUio8yz2IWQ` | Latitude |
| `hTGkWHrhNVPhEuYEVKXm` | Longitude |
| `5RxAj72YHAMKKDBnyxHi` | Opening hours |
| `PVZjbdczck3AueGVubkT` | The search query used |

Also set `profilePhoto` from the listing's `imageUrl` in that same upsert call.

**Tags — apply all three:**

- `google-maps-lead` — this is what starts the outreach machine. Without it nothing fires.
- `{niche-slug}` — e.g. `dentist`, `plumber`
- `{city-slug}` — e.g. `antwerp`, `bilzen`

**Source:** `Google Maps – {niche} / {city}`

## Hard Rules

- **Never invent data.** No guessed emails, no constructed `info@domain` addresses, no
  reformatted phone numbers you are not certain about. An empty field is fine; a wrong one
  poisons the CRM and the sending reputation.
- **Phones in E.164.** Convert local formats before saving.
- **Skip** permanently closed businesses, listings with neither phone nor website, and
  aggregator/directory listings that are not a real business.
- **Do not tag `audit-website` or `no-website` yourself** unless the user asks — the router
  decides that. Just set `google-maps-lead` and let the machine route.

## Routing (What Happens Next)

Once `google-maps-lead` lands, workflow **00 Router** creates an opportunity in the
**Website Leads** pipeline at the *New Lead* stage, then splits on whether the contact has a
website:

- website present → tag `audit-website` → workflow **01** audits the site and sends a 3-touch
  cold email sequence
- no website → tag `no-website` → workflow **02** pitches a new site

So the correct answer to "how do I start outreach on these leads?" is: tag them
`google-maps-lead`. Nothing else.

## Reporting a Run

Always finish with:

- how many places the actor returned
- how many were new vs. deduped into existing contacts
- how many had an email, how many had a website
- how many were skipped and why

If the email count is zero, check `maximumLeadsEnrichmentRecords` first — that is almost always
the cause.
