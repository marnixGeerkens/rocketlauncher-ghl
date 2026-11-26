/**
 * Id remapping for the kit importer.
 *
 * Every created asset records `sourceId -> newId`. Anything that references other assets (workflow
 * steps, triggers, funnel pages, agent configs) is rewritten with `remapIds` before it is written.
 * Ids are replaced anywhere: as whole values, as substrings (merge tags, URLs) and as object keys.
 */

export type IdMap = Map<string, string>;

const MIN_ID_LEN = 12; // never remap short strings: avoids touching ordinary words

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Compile a remapper once; reuse it for many values. */
export function makeRemapper(map: IdMap): <T>(value: T) => T {
  const keys = [...map.keys()].filter((k) => k.length >= MIN_ID_LEN).sort((a, b) => b.length - a.length);
  if (!keys.length) return (v) => v;
  const re = new RegExp(keys.map(escapeRe).join('|'), 'g');
  const sub = (s: string): string => s.replace(re, (m) => map.get(m) ?? m);
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string') return sub(v);
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') {
      return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, val]) => [sub(k), walk(val)]));
    }
    return v;
  };
  return <T>(value: T): T => walk(value) as T;
}

export function remapIds<T>(value: T, map: IdMap): T {
  return makeRemapper(map)(value);
}

/**
 * Source ids that still appear in `value` after remapping (no mapping available). The importer
 * reports these as unresolved references so the user knows what to wire by hand.
 */
export function unresolvedRefs(value: unknown, sourceIds: Iterable<string>, map: IdMap): string[] {
  const unmapped = [...new Set(sourceIds)].filter((id) => id.length >= MIN_ID_LEN && !map.has(id));
  if (!unmapped.length) return [];
  const re = new RegExp(unmapped.map(escapeRe).join('|'), 'g');
  const found = new Set<string>();
  const walk = (v: unknown): void => {
    if (typeof v === 'string') { for (const m of v.matchAll(re)) found.add(m[0]); }
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') for (const [k, val] of Object.entries(v as Record<string, unknown>)) { walk(k); walk(val); }
  };
  walk(value);
  return [...found];
}

/** Collect `_id` / `id` style identifiers from exported assets (flat list of strings). */
export function collectIds(value: unknown, into: Set<string> = new Set()): Set<string> {
  const walk = (v: unknown): void => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') {
      for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
        if ((k === 'id' || k === '_id') && typeof val === 'string' && val.length >= MIN_ID_LEN) into.add(val);
        walk(val);
      }
    }
  };
  walk(value);
  return into;
}
