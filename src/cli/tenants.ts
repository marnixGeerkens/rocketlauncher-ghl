/**
 * `rlu-ghl tenants add|rm|list` — ops surface for the hosted multi-tenant `/mcp`.
 *
 * Works directly on RLU_TENANTS_DB (sqlite). `add` prints the bearer exactly once;
 * `list` never prints tokens or hashes. The running server picks the change up on the
 * next request (lookup is per request, nothing is cached about unknown tokens).
 */
import type { Command } from 'commander';
import { TenantStore } from '../tenants.js';

function openStore(): TenantStore {
  const path = process.env.RLU_TENANTS_DB;
  if (!path) throw new Error('RLU_TENANTS_DB is not set');
  return new TenantStore(path);
}

export function registerTenantCommands(program: Command): void {
  const tenants = program.command('tenants').description('hosted multi-tenant /mcp: bearer per GHL location');

  tenants
    .command('add')
    .description('create a tenant; prints the bearer token ONCE (only the hash is stored)')
    .requiredOption('--location <id>', 'GHL location id the tenant may use')
    .requiredOption('--label <text>', 'human label for the audit log (customer name)')
    .option('--company <id>', 'GHL company id (default GHL_COMPANY_ID)')
    .action((opts: { location: string; label: string; company?: string }) => {
      const company = opts.company || process.env.GHL_COMPANY_ID || '';
      if (!company) throw new Error('--company or GHL_COMPANY_ID is required');
      const store = openStore();
      try {
        const { token, tenant } = store.add({ location_id: opts.location, company_id: company, label: opts.label });
        const asJson = (program.opts() as { json?: boolean }).json;
        if (asJson) {
          process.stdout.write(JSON.stringify({ token, tenant }) + '\n');
        } else {
          process.stdout.write(`tenant #${tenant.id} ${tenant.label} location ${tenant.location_id}\n`);
          process.stdout.write(`bearer (shown once): ${token}\n`);
        }
      } finally {
        store.close();
      }
    });

  tenants
    .command('rm')
    .description('disable every active tenant for a location (token stops working immediately)')
    .requiredOption('--location <id>', 'GHL location id')
    .action((opts: { location: string }) => {
      const store = openStore();
      try {
        const n = store.disable(opts.location);
        process.stdout.write(`disabled ${n} tenant(s) for ${opts.location}\n`);
      } finally {
        store.close();
      }
    });

  tenants
    .command('list')
    .description('list tenants (never tokens)')
    .action(() => {
      const store = openStore();
      try {
        const rows = store.list();
        const asJson = (program.opts() as { json?: boolean }).json;
        if (asJson) {
          process.stdout.write(JSON.stringify({ tenants: rows }) + '\n');
          return;
        }
        if (rows.length === 0) {
          process.stdout.write('no tenants\n');
          return;
        }
        for (const t of rows) {
          const state = t.disabled_at ? `disabled ${t.disabled_at}` : 'active';
          process.stdout.write(`#${t.id}\t${t.location_id}\t${t.label}\t${state}\n`);
        }
      } finally {
        store.close();
      }
    });
}
