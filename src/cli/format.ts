/**
 * Short, token-efficient output formatting for the rlu-ghl CLI.
 * Default output is compact + human/agent-readable; --json emits raw.
 */
import type { ToolInventoryItem } from '../tool-registry.js';
import type { DispatchResult } from './dispatcher.js';

export function formatToolList(items: ToolInventoryItem[], limit?: number): string {
  const shown = typeof limit === 'number' ? items.slice(0, limit) : items;
  const lines = shown.map((t) => {
    const flags = [t.category, t.access, t.destructive ? 'destructive' : '', t.stability]
      .filter(Boolean)
      .join('; ');
    return `${t.name}  [${flags}]`;
  });
  const footer =
    typeof limit === 'number' && items.length > shown.length
      ? `\n… ${items.length - shown.length} more (raise --limit or filter with -s/-c/-a)`
      : '';
  return `${items.length} tool(s)\n${lines.join('\n')}${footer}`;
}

export function formatDispatch(result: DispatchResult): string {
  const header = `✓ ${result.tool} — served by Tier ${result.tier} (${result.servedBy})`;
  const fell = result.attempts
    .filter((a) => a.outcome === 'unsupported')
    .map((a) => `  · Tier ${a.tier} skipped: ${a.note}`)
    .join('\n');
  const body = summarize(result.data);
  return [header, fell, body].filter(Boolean).join('\n');
}

/** Produce a compact summary of an arbitrary API result. */
export function summarize(data: unknown, maxItems = 10): string {
  if (data == null) return '(no data)';
  if (typeof data === 'string') return data;

  // MCP tool results often look like { content: [{ type:'text', text:'...' }] }
  const asAny = data as Record<string, unknown>;
  if (Array.isArray(asAny.content)) {
    const texts = (asAny.content as Array<Record<string, unknown>>)
      .filter((c) => c && c.type === 'text' && typeof c.text === 'string')
      .map((c) => c.text as string);
    if (texts.length) return texts.join('\n');
  }

  // Find the first array property (contacts, opportunities, …) and count it.
  for (const [key, val] of Object.entries(asAny)) {
    if (Array.isArray(val)) {
      const rows = val.slice(0, maxItems).map((r, i) => `  ${i + 1}. ${oneLine(r)}`);
      const more = val.length > rows.length ? `\n  … ${val.length - rows.length} more` : '';
      return `${val.length} ${key}:\n${rows.join('\n')}${more}`;
    }
  }
  return oneLine(data);
}

function oneLine(row: unknown): string {
  if (row == null) return '';
  if (typeof row !== 'object') return String(row);
  const r = row as Record<string, unknown>;
  const id = r.id ?? r._id ?? r.contactId ?? '';
  const label =
    r.name ?? r.contactName ?? r.title ?? r.email ?? r.fullName ?? r.firstName ?? r.locationId ?? '';
  const extra = r.email && label !== r.email ? ` <${r.email}>` : '';
  const compact = [label, extra].filter(Boolean).join('');
  return [compact, id ? `(${id})` : ''].filter(Boolean).join(' ').trim() || JSON.stringify(r).slice(0, 120);
}

export function json(value: unknown): string {
  return JSON.stringify(value, null, 2);
}
