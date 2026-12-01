import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { connect } from 'node:net';
import { createInterface } from 'node:readline';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const bridge = fileURLToPath(new URL('./nmem-stdio-bridge.mjs', import.meta.url));
const initialize = { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'bridge-test', version: '1' } };
const rpc = (method, id, params) => ({ jsonrpc: '2.0', method, id, params });

function client(t, url, overrides = {}) {
  const child = spawn(process.execPath, [bridge], {
    env: { ...process.env, NMEM_URL: url, NMEM_APP: 'Amazon Quick', NMEM_TOOL_PROFILE: 'slim', NMEM_API_KEY: '', ...overrides },
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  const closed = once(child, 'close');
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  t.after(() => child.kill());
  return {
    send: payload => child.stdin.write(typeof payload === 'string' ? payload : JSON.stringify(payload) + '\n'),
    async receive() {
      const { value, done } = await lines.next();
      assert.equal(done, false, 'bridge stdout ended before the response');
      return JSON.parse(value);
    },
    async close() {
      child.stdin.end();
      assert.deepEqual(await closed, [0, null]);
    },
  };
}

test('bridge supports mixed input, session reuse, streaming SSE and structured failures', { timeout: 10000 }, async t => {
  const requests = [];
  const server = createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req.setEncoding('utf8')) raw += chunk;
    const request = JSON.parse(raw);
    requests.push({ request, headers: req.headers });
    const { id, method } = request;
    if (method === 'initialize') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Mcp-Session-Id': 'session-test' });
      res.end(JSON.stringify({ jsonrpc: '2.0', id, result: { protocolVersion: '2025-03-26' } }));
    } else if (method === 'notifications/initialized') {
      res.writeHead(202).end();
    } else if (method === 'tools/list') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.write('event: message\r\ndata: {"jsonrpc":"2.0","method":"notifications/progress"}\r\n\r\n');
      res.write('event: message\r\ndata: {"jsonrpc":"2.0",\r\ndata: "id":2,"result":{"tools":[]}}\r\n\r\n');
      // A stream may stay open after the requested response.
    } else if (method === 'bad-json') {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end('broken');
    } else {
      res.writeHead(503).end('unavailable');
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const connection = client(t, 'http://127.0.0.1:' + server.address().port + '/mcp', { NMEM_API_KEY: 'fake-test-key' });
  const first = JSON.stringify(rpc('initialize', '你好', initialize));
  connection.send('Content-Length: ' + Buffer.byteLength(first) + '\r\nContent-Type: application/json\r\n\r\n');
  connection.send(first + '\n');
  assert.equal((await connection.receive()).id, '你好');
  connection.send(rpc('notifications/initialized'));
  const second = JSON.stringify(rpc('tools/list', 2));
  connection.send('Content-Type: application/vscode-jsonrpc; charset=utf-8\r\nContent-Length: ' + Buffer.byteLength(second) + '\r\n\r\n' + second);
  assert.deepEqual(await connection.receive(), { jsonrpc: '2.0', id: 2, result: { tools: [] } });
  connection.send('\nnot json\n{}\n');
  assert.equal((await connection.receive()).error.code, -32700);
  assert.equal((await connection.receive()).error.code, -32600);
  connection.send(rpc('unknown', 3));
  assert.deepEqual(await connection.receive(), {
    jsonrpc: '2.0', id: 3, error: { code: -32000, message: 'Nowledge Mem HTTP 503' },
  });
  connection.send(rpc('bad-json', 4));
  assert.equal((await connection.receive()).error.code, -32000);
  await connection.close();
  assert.equal(requests[0].headers['mcp-session-id'], undefined);
  assert.equal(requests.length, 5);
  for (const { headers } of requests) {
    assert.equal(headers.app, 'Amazon Quick');
    assert.equal(headers.authorization, 'Bearer fake-test-key');
    assert.equal(headers['x-nmem-space-protocol'], 'exact-v1');
    assert.equal(headers['x-nmem-tool-set'], 'external-agent');
    assert.equal(headers['x-nowledge-tool-schema-profile'], 'slim');
  }
  for (const { headers } of requests.slice(1)) {
    assert.equal(headers['mcp-session-id'], 'session-test');
    assert.equal(headers['mcp-protocol-version'], '2025-03-26');
  }
});

function reachable() {
  return new Promise(resolve => {
    const socket = connect({ port: 14242, host: '127.0.0.1' });
    socket.once('connect', () => { socket.destroy(); resolve(true); });
    socket.once('error', () => resolve(false));
    socket.setTimeout(1000, () => { socket.destroy(); resolve(false); });
  });
}

test('live Nowledge Mem initialization, tool listing and memory search', { timeout: 30000 }, async t => {
  if (!(await reachable())) return t.skip('Nowledge Mem port 14242 is unreachable');
  const connection = client(t, 'http://127.0.0.1:14242/mcp');
  connection.send(rpc('initialize', 1, initialize));
  assert.equal(typeof (await connection.receive()).result?.protocolVersion, 'string');
  connection.send(rpc('notifications/initialized'));
  connection.send(rpc('tools/list', 2));
  const listing = await connection.receive();
  assert.equal(listing.id, 2);
  assert.ok(Array.isArray(listing.result?.tools) && listing.result.tools.some(tool => tool.name === 'memory_search'));
  connection.send(rpc('tools/call', 3, { name: 'memory_search', arguments: { query: '2.5D', limit: 2 } }));
  const search = await connection.receive();
  assert.equal(search.id, 3);
  assert.ok(search.result && search.result.isError !== true, 'memory_search did not succeed');
  assert.ok(Array.isArray(search.result.content) && search.result.content.length > 0, 'memory_search returned no result content');
  await connection.close();
});
