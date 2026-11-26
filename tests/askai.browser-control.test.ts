/**
 * Offline checks for the browser-control client: the Socket.IO wire format and the argument
 * translation the tool executor does. No network, no browser.
 */
import { BROWSER_TOOLS, toPlaywrightKey } from '../src/tier2/browser-control';
import { decodeFrame, encodeEvent, engineIoUrl } from '../src/tier2/socketio';

describe('socket.io wire format', () => {
  it('builds the websocket handshake URL from origin + path', () => {
    expect(engineIoUrl('https://services.leadconnectorhq.com', '/copilot/ask-ai/ws'))
      .toBe('wss://services.leadconnectorhq.com/copilot/ask-ai/ws/?EIO=4&transport=websocket');
  });

  it('decodes the frames the server actually sends', () => {
    expect(decodeFrame('0{"sid":"abc","pingInterval":25000}')).toEqual({ kind: 'open', data: { sid: 'abc', pingInterval: 25000 } });
    expect(decodeFrame('2')).toEqual({ kind: 'ping' });
    expect(decodeFrame('40{"sid":"xyz"}')).toEqual({ kind: 'connect' });
    expect(decodeFrame('44{"message":"nope"}')).toEqual({ kind: 'connect_error', data: { message: 'nope' } });
  });

  it('decodes a browser.tool.execute event', () => {
    const frame = decodeFrame('42["browser.tool.execute",{"sessionId":"s1","toolCallId":"t1","toolName":"navigate","args":{"url":"https://x.dev"}}]');
    expect(frame.kind).toBe('event');
    if (frame.kind !== 'event') throw new Error('expected event');
    expect(frame.name).toBe('browser.tool.execute');
    expect(frame.args[0]).toMatchObject({ toolName: 'navigate', sessionId: 's1' });
  });

  it('encodes an event the way the server expects', () => {
    expect(encodeEvent('client.ping')).toBe('42["client.ping"]');
    expect(encodeEvent('browser.tool.result', { payload: { toolCallId: 't1', isError: false } }))
      .toBe('42["browser.tool.result",{"payload":{"toolCallId":"t1","isError":false}}]');
  });

  it('ignores malformed and unknown frames instead of throwing', () => {
    expect(decodeFrame('42[not json').kind).toBe('other');
    expect(decodeFrame('6').kind).toBe('other');
  });
});

describe('tool surface', () => {
  // The extension's three buckets hold 16 tools (an earlier note said 15 — miscounted);
  // `fill_form` is a 17th, routed separately and deliberately declined here.
  it('implements every tool in the extension\'s three buckets', () => {
    expect(BROWSER_TOOLS).toEqual([
      'get_page_text', 'ping', 'wait', 'cursor',
      'navigate', 'go_back', 'go_forward', 'reload', 'open_tab', 'switch_tab', 'list_tabs', 'close_tab',
      'computer', 'read_console_messages', 'read_network_requests', 'run_javascript',
    ]);
  });

  it('translates key names and modifiers to Playwright syntax', () => {
    expect(toPlaywrightKey('enter')).toBe('Enter');
    expect(toPlaywrightKey('ctrl+a')).toBe('Control+a');
    expect(toPlaywrightKey('a', 'ctrl,shift')).toBe('Control+Shift+a');
    expect(toPlaywrightKey('cmd+shift+p')).toBe('Meta+Shift+p');
    expect(toPlaywrightKey('pagedown')).toBe('PageDown');
  });
});
