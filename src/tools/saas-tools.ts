/**
 * GoHighLevel SaaS/Agency Tools
 * Tools for agency-level operations (company/agency management)
 *
 * Routes follow the current V2 spec (apps/saas-api.json): `/saas/*`.
 * The old `/saas-api/public-api/*` paths are deprecated and 404 live.
 * Scope: saas/company.read, saas/company.write, saas/location.read, saas/location.write.
 */

import { GHLApiClient } from '../clients/ghl-api-client.js';

const companyIdProp = {
  type: 'string',
  description: 'Company/Agency ID (falls back to GHL_COMPANY_ID env)'
};

export class SaasTools {
  constructor(private ghlClient: GHLApiClient) {}

  getToolDefinitions() {
    return [
      {
        name: 'get_saas_locations',
        description: 'Get SaaS locations by Stripe customer ID and subscription ID for a company. Requires agency-level access.',
        inputSchema: {
          type: 'object',
          properties: {
            companyId: companyIdProp,
            customerId: { type: 'string', description: 'Stripe customer ID' },
            subscriptionId: { type: 'string', description: 'Stripe subscription ID' },
          },
          required: ['customerId', 'subscriptionId']
        },
        _meta: { labels: { category: 'saas', access: 'read', complexity: 'simple' } }
      },
      {
        name: 'get_saas_location',
        description: 'Get a specific SaaS location by ID. No direct V2 endpoint exists: lists /saas/saas-locations/{companyId} (page 1 by default) and filters client-side by location ID.',
        inputSchema: {
          type: 'object',
          properties: {
            companyId: companyIdProp,
            locationId: { type: 'string', description: 'Location ID to retrieve' },
            page: { type: 'number', description: 'Page of the company location list to search (default 1)' },
          },
          required: ['locationId']
        },
        _meta: { labels: { category: 'saas', access: 'read', complexity: 'simple' } }
      },
      {
        name: 'update_saas_subscription',
        description: 'Update the Stripe subscription linked to a SaaS location',
        inputSchema: {
          type: 'object',
          properties: {
            companyId: companyIdProp,
            locationId: { type: 'string', description: 'Location ID' },
            subscriptionId: { type: 'string', description: 'Stripe subscription ID' },
            customerId: { type: 'string', description: 'Stripe customer ID' },
          },
          required: ['locationId', 'subscriptionId', 'customerId']
        },
        _meta: { labels: { category: 'saas', access: 'write', complexity: 'simple' } }
      },
      {
        name: 'pause_saas_location',
        description: 'Pause or unpause a SaaS sub-account/location',
        inputSchema: {
          type: 'object',
          properties: {
            companyId: companyIdProp,
            locationId: { type: 'string', description: 'Location ID to pause' },
            paused: { type: 'boolean', description: 'Whether to pause (true) or unpause (false)' },
          },
          required: ['locationId', 'paused']
        },
        _meta: { labels: { category: 'saas', access: 'write', complexity: 'simple' } }
      },
      {
        name: 'enable_saas_location',
        description: 'Enable SaaS for a location. Extra args are passed through to the request body.',
        inputSchema: {
          type: 'object',
          properties: {
            companyId: companyIdProp,
            locationId: { type: 'string', description: 'Location ID' },
            isSaaSV2: { type: 'boolean', description: 'Use SaaS V2 (default true)' },
            stripeAccountId: { type: 'string', description: 'Stripe account ID' },
            name: { type: 'string', description: 'Customer name' },
            email: { type: 'string', description: 'Customer email' },
            stripeCustomerId: { type: 'string', description: 'Stripe customer ID' },
            contactId: { type: 'string', description: 'Contact ID' },
            providerLocationId: { type: 'string', description: 'Provider location ID' },
            description: { type: 'string', description: 'Description' },
            saasPlanId: { type: 'string', description: 'SaaS plan ID' },
            priceId: { type: 'string', description: 'Price ID' },
          },
          required: ['locationId']
        },
        _meta: { labels: { category: 'saas', access: 'write', complexity: 'moderate' } }
      },
      {
        name: 'rebilling_update',
        description: 'Update rebilling configuration for a product across locations',
        inputSchema: {
          type: 'object',
          properties: {
            companyId: companyIdProp,
            product: {
              type: 'string',
              enum: ['contentAI', 'workflow_premium_actions', 'workflow_ai', 'conversationAI', 'EmailNotification', 'whatsApp', 'reviewsAI', 'VERIFIED_CALLER_ID', 'WALLET_SALES_TAX', 'NOTIFICATION_SMS', 'EmailSmtp', 'EmailVerification', 'autoCompleteAddress', 'funnelAI', 'domainPurchase', 'Phone', 'Email'],
              description: 'Product to configure rebilling for'
            },
            locationIds: { type: 'array', items: { type: 'string' }, description: 'Location IDs to apply the config to' },
            config: {
              type: 'object',
              properties: {
                optIn: { type: 'boolean' },
                enabled: { type: 'boolean' },
                markup: { type: 'number', description: 'Markup percentage' },
              },
              description: 'Rebilling config'
            },
          },
          required: ['product', 'locationIds', 'config']
        },
        _meta: { labels: { category: 'saas', access: 'write', complexity: 'simple' } }
      },
      {
        name: 'get_saas_agency_plans',
        description: 'Get all SaaS plans available for the agency',
        _meta: { labels: { category: 'saas', access: 'read', complexity: 'simple' } },
        inputSchema: { type: 'object', properties: { companyId: companyIdProp }, required: [] }
      },
      {
        name: 'bulk_disable_saas',
        description: 'Disable SaaS for multiple locations in bulk',
        _meta: { labels: { category: 'saas', access: 'write', complexity: 'moderate' } },
        inputSchema: {
          type: 'object',
          properties: {
            companyId: companyIdProp,
            locationIds: { type: 'array', items: { type: 'string' }, description: 'Location IDs to disable SaaS for' }
          },
          required: ['locationIds']
        }
      },
      {
        name: 'bulk_enable_saas',
        description: 'Enable SaaS for multiple locations in bulk',
        _meta: { labels: { category: 'saas', access: 'write', complexity: 'moderate' } },
        inputSchema: {
          type: 'object',
          properties: {
            companyId: companyIdProp,
            locationIds: { type: 'array', items: { type: 'string' }, description: 'Location IDs to enable SaaS for' },
            isSaaSV2: { type: 'boolean', description: 'Use SaaS V2 (default true)' },
            saasPlanId: { type: 'string', description: 'SaaS plan ID to assign' },
            priceId: { type: 'string', description: 'Price ID for the SaaS plan' },
            stripeAccountId: { type: 'string', description: 'Stripe account ID' },
            providerLocationId: { type: 'string', description: 'Provider location ID' },
          },
          required: ['locationIds', 'saasPlanId']
        }
      },
      {
        name: 'get_saas_subscription',
        description: 'Get the SaaS subscription details for a specific location',
        _meta: { labels: { category: 'saas', access: 'read', complexity: 'simple' } },
        inputSchema: {
          type: 'object',
          properties: {
            companyId: companyIdProp,
            locationId: { type: 'string', description: 'Location ID to retrieve subscription for' }
          },
          required: ['locationId']
        }
      },
      {
        name: 'list_saas_locations_by_company',
        description: 'List all SaaS-enabled locations under a company (paginated)',
        _meta: { labels: { category: 'saas', access: 'read', complexity: 'simple' } },
        inputSchema: {
          type: 'object',
          properties: {
            companyId: companyIdProp,
            page: { type: 'number', description: 'Page number (default 1)' }
          },
          required: []
        }
      },
      {
        name: 'get_saas_plan',
        description: 'Get details of a specific SaaS plan by plan ID',
        _meta: { labels: { category: 'saas', access: 'read', complexity: 'simple' } },
        inputSchema: {
          type: 'object',
          properties: {
            companyId: companyIdProp,
            planId: { type: 'string', description: 'SaaS plan ID to retrieve' }
          },
          required: ['planId']
        }
      }
    ];
  }

  private companyId(args: Record<string, unknown>): string {
    const id = (args.companyId as string | undefined) || process.env.GHL_COMPANY_ID;
    if (!id) throw new Error('companyId is required (pass companyId or set GHL_COMPANY_ID)');
    return id;
  }

  async handleToolCall(toolName: string, args: Record<string, unknown>): Promise<unknown> {
    const companyId = this.companyId(args);
    const locationId = args.locationId as string;

    switch (toolName) {
      case 'get_saas_locations': {
        const params = new URLSearchParams({
          companyId,
          customerId: String(args.customerId ?? ''),
          subscriptionId: String(args.subscriptionId ?? ''),
        });
        return this.ghlClient.makeRequest('GET', `/saas/locations?${params.toString()}`);
      }

      case 'get_saas_location': {
        // ponytail: no per-location V2 endpoint; list one page and filter. Response shape unverified in spec.
        const res = await this.ghlClient.makeRequest('GET', `/saas/saas-locations/${companyId}?page=${args.page ?? 1}`) as any;
        const list: any[] = Array.isArray(res) ? res : res?.data?.locations ?? res?.locations ?? res?.data ?? [];
        return Array.isArray(list) ? list.find((l) => l?._id === locationId || l?.id === locationId || l?.locationId === locationId) ?? null : res;
      }

      case 'update_saas_subscription':
        return this.ghlClient.makeRequest('PUT', `/saas/update-saas-subscription/${locationId}`, {
          subscriptionId: args.subscriptionId,
          customerId: args.customerId,
          companyId,
        });

      case 'pause_saas_location':
        return this.ghlClient.makeRequest('POST', `/saas/pause/${locationId}`, { paused: args.paused, companyId });

      case 'enable_saas_location': {
        const { locationId: _l, companyId: _c, ...rest } = args;
        return this.ghlClient.makeRequest('POST', `/saas/enable-saas/${locationId}`, {
          isSaaSV2: true,
          ...rest,
          companyId,
        });
      }

      case 'rebilling_update':
        return this.ghlClient.makeRequest('POST', `/saas/update-rebilling/${companyId}`, {
          product: args.product,
          locationIds: args.locationIds,
          config: args.config,
        });

      case 'get_saas_agency_plans':
        return this.ghlClient.makeRequest('GET', `/saas/agency-plans/${companyId}`);

      case 'bulk_disable_saas':
        return this.ghlClient.makeRequest('POST', `/saas/bulk-disable-saas/${companyId}`, { locationIds: args.locationIds });

      case 'bulk_enable_saas': {
        const actionPayload: Record<string, unknown> = { saasPlanId: args.saasPlanId };
        for (const k of ['priceId', 'stripeAccountId', 'providerLocationId']) if (args[k] !== undefined) actionPayload[k] = args[k];
        return this.ghlClient.makeRequest('POST', `/saas/bulk-enable-saas/${companyId}`, {
          locationIds: args.locationIds,
          isSaaSV2: args.isSaaSV2 ?? true,
          actionPayload,
        });
      }

      case 'get_saas_subscription':
        return this.ghlClient.makeRequest('GET', `/saas/get-saas-subscription/${locationId}?companyId=${companyId}`);

      case 'list_saas_locations_by_company':
        return this.ghlClient.makeRequest('GET', `/saas/saas-locations/${companyId}?page=${args.page ?? 1}`);

      case 'get_saas_plan':
        return this.ghlClient.makeRequest('GET', `/saas/saas-plan/${args.planId}?companyId=${companyId}`);

      default:
        throw new Error(`Unknown tool: ${toolName}`);
    }
  }
}
