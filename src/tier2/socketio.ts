/**
 * A minimal Socket.IO v4 client — websocket transport only, no acks, no binary.
 *
 * Ask AI's browser-control channel is Socket.IO, but we only ever need six event names and a
 * ping, so this speaks the wire format directly over the `ws` dependency we already have
 * instead of pulling in the full client.
 *
 * Wire format (Engine.IO v4 framing, Socket.IO packets inside `4…` messages):
 *   server "0{json}"       Engine.IO OPEN (sid, pingInterval, pingTimeout)
 *   server "2" / client "3"  Engine.IO PING / PONG
 *   client "40{authJson}"  Socket.IO CONNECT to the default namespace, auth as payload
 *   server "40{sid}"       CONNECT ack  → we are joined
 *   either "42[name,arg]"  EVENT
 *   server "44{err}"       CONNECT_ERROR
 */
import { EventEmitter } from 'node:events';

import WebSocket from 'ws';

export interface SocketIoOptions {
  /** Origin, e.g. `https://services.leadconnectorhq.com`. */
  origin: string;
  /** Socket.IO `path`, e.g. `/copilot/ask-ai/ws`. */
  path: string;
  /** Sent as the CONNECT packet payload (Socket.IO's `auth`). */
  auth?: Record<string, unknown>;
  reconnectDelayMs?: number;
  reconnectDelayMaxMs?: number;
  onLog?: (line: string) => void;
}

/** Build the Engine.IO handshake URL for the websocket transport. */
export function engineIoUrl(origin: string, path: string): string {
  const base = new URL(origin);
  base.protocol = base.protocol === 'http:' ? 'ws:' : 'wss:';
  base.pathname = `${path.replace(/\/$/, '')}/`;
  base.search = '?EIO=4&transport=websocket';
  return base.toString();
}

/** Decode one Engine.IO frame into something the client loop can act on. */
export type Frame =
  | { kind: 'open'; data: Record<string, unknown> }
  | { kind: 'ping' }
  | { kind: 'connect' }
  | { kind: 'connect_error'; data: unknown }
  | { kind: 'event'; name: string; args: unknown[] }
  | { kind: 'other' };

export function decodeFrame(raw: string): Frame {
  if (raw.startsWith('0')) {
    try { return { kind: 'open', data: JSON.parse(raw.slice(1)) as Record<string, unknown> }; } catch { return { kind: 'open', data: {} }; }
  }
  if (raw === '2') return { kind: 'ping' };
  if (!raw.startsWith('4')) return { kind: 'other' };
  const body = raw.slice(1);
  if (body.startsWith('0')) return { kind: 'connect' };
  if (body.startsWith('4')) {
    try { return { kind: 'connect_error', data: JSON.parse(body.slice(1)) }; } catch { return { kind: 'connect_error', data: body.slice(1) }; }
  }
  if (body.startsWith('2')) {
    try {
      const arr = JSON.parse(body.slice(1)) as unknown[];
      const [name, ...args] = arr;
      if (typeof name === 'string') return { kind: 'event', name, args };
    } catch { /* malformed EVENT — ignore */ }
  }
  return { kind: 'other' };
}

/** Encode an outbound EVENT packet. */
export function encodeEvent(name: string, payload?: unknown): string {
  return `42${JSON.stringify(payload === undefined ? [name] : [name, payload])}`;
}

/**
 * Emits `connect`, `disconnect`, `error`, and every server event name verbatim.
 * Reconnects forever with capped backoff until `close()`.
 */
export class SocketIoClient extends EventEmitter {
  private ws?: WebSocket;
  private stopped = false;
  private delay: number;
  private timer?: NodeJS.Timeout;

  constructor(private readonly opts: SocketIoOptions) {
    super();
    this.delay = opts.reconnectDelayMs ?? 1000;
  }

  get connected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  open(): void {
    if (this.stopped) return;
    const url = engineIoUrl(this.opts.origin, this.opts.path);
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.on('message', (buf: WebSocket.RawData) => {
      const frame = decodeFrame(buf.toString());
      switch (frame.kind) {
        case 'open':
          // Join the default namespace, handing over auth in the CONNECT payload.
          ws.send(`40${JSON.stringify(this.opts.auth ?? {})}`);
          break;
        case 'ping':
          ws.send('3');
          break;
        case 'connect':
          this.delay = this.opts.reconnectDelayMs ?? 1000;
          this.emit('connect');
          break;
        case 'connect_error':
          this.emit('error', new Error(`socket.io connect_error: ${JSON.stringify(frame.data).slice(0, 300)}`));
          break;
        case 'event':
          this.emit(frame.name, ...frame.args);
          break;
        default:
          break;
      }
    });

    ws.on('error', (err: Error) => this.opts.onLog?.(`socket error: ${err.message}`));
    ws.on('close', () => {
      this.emit('disconnect');
      if (this.stopped) return;
      const wait = this.delay;
      this.delay = Math.min(this.delay * 2, this.opts.reconnectDelayMaxMs ?? 15000);
      this.opts.onLog?.(`disconnected — reconnecting in ${Math.round(wait / 1000)}s`);
      this.timer = setTimeout(() => this.open(), wait);
    });
  }

  /** Emit a Socket.IO event to the server. No-op while disconnected. */
  send(name: string, payload?: unknown): void {
    if (this.connected) this.ws?.send(encodeEvent(name, payload));
  }

  close(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.ws?.close();
  }
}
