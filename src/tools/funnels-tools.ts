/**
 * GoHighLevel Funnels Tools
 * Tools for managing funnels and funnel pages
 */

import { GHLApiClient } from '../clients/ghl-api-client.js';

export class FunnelsTools {
  constructor(private ghlClient: GHLApiClient) {}

  getToolDefinitions() {
    return [
      {
        name: 'get_funnels',
        description: 'Get all funnels for a location. Funnels are multi-page sales/marketing flows.',
        inputSchema: {
          type: 'object',
          properties: {
            locationId: {
              type: 'string',
              description: 'Location ID (uses default if not provided)'
            },
            skip: {
              type: 'number',
              description: 'Number of records to skip for pagination'
            },
            limit: {
              type: 'number',
              description: 'Maximum number of funnels to return (default: 10)'
            },
            name: {
              type: 'string',
              description: 'Filter by funnel name (partial match)'
            },
            category: {
              type: 'string',
              description: 'Filter by category'
            },
            parentId: {
              type: 'string',
              description: 'Filter by parent folder ID'
            },
            type: {
              type: 'string',
              enum: ['funnel', 'website'],
              description: 'Filter by type (funnel or website)'
            }
          }
        },
        _meta: {
          labels: {
            category: "funnels",
            access: "read",
            complexity: "simple"
          }
        }
      },
      {
        name: 'get_funnel',
        description: 'Get a specific funnel by ID. The public API has no single-funnel endpoint, so this lists funnels for the location and filters client-side by funnelId.',
        inputSchema: {
          type: 'object',
          properties: {
            funnelId: {
              type: 'string',
              description: 'The funnel ID to retrieve'
            },
            locationId: {
              type: 'string',
              description: 'Location ID (uses default if not provided)'
            },
          },
          required: ['funnelId']
        },
        _meta: {
          labels: {
            category: "funnels",
            access: "read",
            complexity: "simple"
          }
        }
      },
      {
        name: 'get_funnel_pages',
        description: 'Get all pages for a specific funnel',
        inputSchema: {
          type: 'object',
          properties: {
            funnelId: {
              type: 'string',
              description: 'The funnel ID to get pages for'
            },
            locationId: {
              type: 'string',
              description: 'Location ID (uses default if not provided)'
            },
            skip: {
              type: 'number',
              description: 'Number of records to skip'
            },
            limit: {
              type: 'number',
              description: 'Maximum number of pages to return (default: 20)'
            },
            name: {
              type: 'string',
              description: 'Filter by page name'
            },
          },
          required: ['funnelId']
        },
        _meta: {
          labels: {
            category: "funnels",
            access: "read",
            complexity: "simple"
          }
        }
      },
      {
        name: 'count_funnel_pages',
        description: 'Get the total count of pages for a funnel',
        inputSchema: {
          type: 'object',
          properties: {
            funnelId: {
              type: 'string',
              description: 'The funnel ID'
            },
            locationId: {
              type: 'string',
              description: 'Location ID (uses default if not provided)'
            },
            name: {
              type: 'string',
              description: 'Filter by page name'
            },
          },
          required: ['funnelId']
        },
        _meta: {
          labels: {
            category: "funnels",
            access: "read",
            complexity: "simple"
          }
        }
      },
      {
        name: 'create_funnel_redirect',
        description: 'Create a URL redirect (domain + path to target) for the location',
        inputSchema: {
          type: 'object',
          properties: {
            locationId: {
              type: 'string',
              description: 'Location ID (uses default if not provided)'
            },
            domain: {
              type: 'string',
              description: 'Domain the redirect applies to (e.g. example.com)'
            },
            path: {
              type: 'string',
              description: 'Source path for the redirect (e.g. /old-page)'
            },
            pathName: {
              type: 'string',
              description: 'Alias for path'
            },
            target: {
              type: 'string',
              description: 'Target URL to redirect to'
            },
            action: {
              type: 'string',
              enum: ['funnel', 'website', 'url', 'all'],
              description: 'Redirect action type'
            },
          },
          required: ['domain', 'path', 'target', 'action']
        },
        _meta: {
          labels: {
            category: "funnels",
            access: "write",
            complexity: "simple"
          }
        }
      },
      {
        name: 'update_funnel_redirect',
        description: 'Update an existing redirect (target + action)',
        inputSchema: {
          type: 'object',
          properties: {
            redirectId: {
              type: 'string',
              description: 'The redirect ID to update'
            },
            locationId: {
              type: 'string',
              description: 'Location ID (uses default if not provided)'
            },
            target: {
              type: 'string',
              description: 'Target URL to redirect to'
            },
            action: {
              type: 'string',
              enum: ['funnel', 'website', 'url', 'all'],
              description: 'Redirect action type'
            },
          },
          required: ['redirectId', 'target', 'action']
        },
        _meta: {
          labels: {
            category: "funnels",
            access: "write",
            complexity: "simple"
          }
        }
      },
      {
        name: 'delete_funnel_redirect',
        description: 'Delete a redirect',
        inputSchema: {
          type: 'object',
          properties: {
            redirectId: {
              type: 'string',
              description: 'The redirect ID to delete'
            },
            locationId: {
              type: 'string',
              description: 'Location ID (uses default if not provided)'
            },
          },
          required: ['redirectId']
        },
        _meta: {
          labels: {
            category: "funnels",
            access: "delete",
            complexity: "simple"
          }
        }
      },
      {
        name: 'get_funnel_redirects',
        description: 'List redirects for the location (redirects are location-scoped, not per funnel)',
        inputSchema: {
          type: 'object',
          properties: {
            funnelId: {
              type: 'string',
              description: 'Ignored (kept for backward compatibility; redirects are location-scoped)'
            },
            locationId: {
              type: 'string',
              description: 'Location ID (uses default if not provided)'
            },
            skip: {
              type: 'number',
              description: 'Number of records to skip (default: 0)'
            },
            limit: {
              type: 'number',
              description: 'Maximum number of redirects to return (default: 20)'
            },
            search: {
              type: 'string',
              description: 'Search string to filter redirects'
            },
          }
        },
        _meta: {
          labels: {
            category: "funnels",
            access: "read",
            complexity: "simple"
          }
        }
      }
    ];
  }

  async handleToolCall(toolName: string, args: Record<string, unknown>): Promise<unknown> {
    const config = this.ghlClient.getConfig();
    const locationId = (args.locationId as string) || config.locationId;

    // Paths follow the official HighLevel V2 spec (apps/funnels.json).
    const num = (v: unknown, dflt: number) => (v === undefined || v === null ? dflt : Number(v));

    switch (toolName) {
      case 'get_funnels': {
        const params = new URLSearchParams({ locationId });
        if (args.limit !== undefined) params.append('limit', String(args.limit));
        if (args.skip !== undefined) params.append('offset', String(args.skip));
        if (args.name) params.append('name', String(args.name));
        if (args.type) params.append('type', String(args.type));
        if (args.category) params.append('category', String(args.category));
        if (args.parentId) params.append('parentId', String(args.parentId));
        return this.ghlClient.makeRequest('GET', `/funnels/funnel/list?${params.toString()}`);
      }

      case 'get_funnel': {
        // ponytail: no single-funnel GET in the public spec; list + client-side filter.
        const funnelId = args.funnelId as string;
        const res = await this.ghlClient.makeRequest<{ funnels?: Array<{ _id?: string; id?: string }> }>(
          'GET', `/funnels/funnel/list?locationId=${locationId}`
        );
        const funnel = (res.data?.funnels ?? []).find(f => f._id === funnelId || f.id === funnelId);
        if (!funnel) throw new Error(`Funnel ${funnelId} not found in location ${locationId}`);
        return { funnel };
      }

      case 'get_funnel_pages': {
        const params = new URLSearchParams({
          locationId,
          funnelId: String(args.funnelId),
          limit: String(num(args.limit, 20)),
          offset: String(num(args.skip, 0))
        });
        if (args.name) params.append('name', String(args.name));
        return this.ghlClient.makeRequest('GET', `/funnels/page?${params.toString()}`);
      }

      case 'count_funnel_pages': {
        const params = new URLSearchParams({ locationId, funnelId: String(args.funnelId) });
        if (args.name) params.append('name', String(args.name));
        return this.ghlClient.makeRequest('GET', `/funnels/page/count?${params.toString()}`);
      }

      case 'create_funnel_redirect': {
        const body = {
          locationId,
          domain: args.domain,
          path: args.path ?? args.pathName,
          target: args.target,
          action: args.action
        };
        return this.ghlClient.makeRequest('POST', '/funnels/lookup/redirect', body);
      }

      case 'update_funnel_redirect': {
        const body = { target: args.target, action: args.action, locationId };
        return this.ghlClient.makeRequest('PATCH', `/funnels/lookup/redirect/${args.redirectId}`, body);
      }

      case 'delete_funnel_redirect': {
        return this.ghlClient.makeRequest('DELETE', `/funnels/lookup/redirect/${args.redirectId}?locationId=${locationId}`);
      }

      case 'get_funnel_redirects': {
        const params = new URLSearchParams({
          locationId,
          limit: String(num(args.limit, 20)),
          offset: String(num(args.skip, 0))
        });
        if (args.search) params.append('search', String(args.search));
        return this.ghlClient.makeRequest('GET', `/funnels/lookup/redirect/list?${params.toString()}`);
      }

      default:
        throw new Error(`Unknown tool: ${toolName}`);
    }
  }
}
