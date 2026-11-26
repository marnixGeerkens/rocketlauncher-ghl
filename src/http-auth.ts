import { timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';

/** Single-workspace HTTP authentication; tenant mode has its own bearer resolver. */
export const requireHttpAuth: RequestHandler = (req, res, next) => {
  if (req.method === 'GET' && req.path === '/health') return next();
  const expected = process.env.MCP_HTTP_TOKEN;
  const header = req.headers.authorization;
  if (!expected) {
    res.status(503).json({ error: 'MCP_HTTP_TOKEN is required for HTTP access' });
    return;
  }
  const actual = Buffer.from(header ?? '');
  const wanted = Buffer.from(`Bearer ${expected}`);
  if (actual.length !== wanted.length || !timingSafeEqual(actual, wanted)) {
    res.setHeader('WWW-Authenticate', 'Bearer');
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  // A caller authenticates to this workspace; headers cannot replace its authority.
  if (req.headers['x-ghl-access-token'] !== undefined || req.headers['x-ghl-location-id'] !== undefined) {
    res.status(400).json({ error: 'Request workspace overrides are not supported' });
    return;
  }
  next();
};
