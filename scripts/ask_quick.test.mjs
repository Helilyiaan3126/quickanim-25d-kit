import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { parseCliArgs, runQuick, searchMemories } from './ask_quick.mjs';

const exec = promisify(execFile);
const script = fileURLToPath(new URL('./ask_quick.mjs', import.meta.url));
const root = fileURLToPath(new URL('../', import.meta.url));

async function mockServer(t, handler) {
  const requests = [];
  const server = createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req.setEncoding('utf8')) raw += chunk;
    const request = { path: req.url, body: JSON.parse(raw), headers: req.headers };
    requests.push(request);
    handler(request, res);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port;
  t.after(() => {
    if (server.listening) {
      server.close();
      server.closeAllConnections();
    }
  });
  return { url, requests, server };
}

function sendJson(res, value, headers = {}) {
  res.writeHead(200, { 'Content-Type': 'application/json', ...headers }).end(JSON.stringify(value));
}

function memoryHandler(useSse) {
  return ({ body }, res) => {
    const { id, method } = body;
    if (method === 'initialize') {
      sendJson(res, { jsonrpc: '2.0', id, result: { protocolVersion: '2025-03-26' } }, { 'Mcp-Session-Id': 'quick-session' });
    } else if (method === 'notifications/initialized') {
      res.writeHead(202).end();
    } else {
      const results = [{ title: '镜头参考', content_preview: '先交代远景，再拉焦到主体。' }];
      const result = useSse
        ? { structuredContent: { results } }
        : { content: [{ type: 'text', text: JSON.stringify({ results }) }] };
      const reply = { jsonrpc: '2.0', id, result };
      if (useSse) {
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        res.write('data:\r\nid: event-start\r\nretry: 1000\r\n\r\n');
        res.write('event: message\r\ndata: {"jsonrpc":"2.0","method":"notifications/progress"}\r\n\r\n');
        res.write('event: message\r\ndata: {"jsonrpc":"2.0",\r\ndata: ' + JSON.stringify(reply).slice('{"jsonrpc":"2.0",'.length) + '\r\n\r\n');
        // The stream remains open after the reply.
      } else {
        sendJson(res, reply);
      }
    }
  };
}

test('CLI handles help, validation, defaults and model shorthands', async () => {
  const help = await exec(process.execPath, [script, '--help']);
  assert.match(help.stdout, /用法 \/ Usage/);
  assert.equal(help.stderr, '');
  await assert.rejects(exec(process.execPath, [script]), { code: 1, stderr: /必须提供 --prompt/ });
  assert.throws(() => parseCliArgs(['--prompt', '测试', '--mode', 'other']), /--mode/);
  assert.throws(() => parseCliArgs(['--prompt', '测试', '--timeout-ms', '0']), /--timeout-ms/);
  assert.throws(() => parseCliArgs(['--prompt', '测试', '--out', '   ']), /--out/);
  assert.equal(parseCliArgs(['--prompt', '测试', '--query', '   ']).query, '测试');
  const defaults = parseCliArgs(['--prompt', '测试']);
  assert.equal(defaults.query, '测试');
  assert.equal(defaults.mode, 'science');
  assert.equal(defaults.model, 'aws-quick/smart');
  assert.equal(defaults.timeoutMs, 120000);
  for (const model of ['fast', 'balanced', 'smart', 'advanced']) {
    assert.equal(parseCliArgs(['--prompt', '测试', '--model', model]).model, 'aws-quick/' + model);
  }
  assert.equal(parseCliArgs(['--prompt', '测试', '--model', 'other/custom']).model, 'other/custom');
});

for (const useSse of [false, true]) {
  test('Nowledge Mem handles ' + (useSse ? 'streaming SSE' : 'JSON') + ' and reuses the session', async t => {
    const { url, requests } = await mockServer(t, memoryHandler(useSse));
    const memory = await searchMemories({ nmemUrl: url + '/mcp', query: '景深', timeoutMs: 3000 });
    assert.deepEqual(memory, ['镜头参考 — 先交代远景，再拉焦到主体。']);
    assert.deepEqual(requests.map(({ body }) => body.method), ['initialize', 'notifications/initialized', 'tools/call']);
    assert.equal(requests[0].headers['mcp-session-id'], undefined);
    assert.equal(Object.hasOwn(requests[1].body, 'id'), false);
    assert.deepEqual(requests[2].body.params, { name: 'memory_search', arguments: { query: '景深', limit: 5 } });
    for (const { headers } of requests) {
      assert.equal(headers.app, 'Obj011-QuickAnim');
      assert.equal(headers['x-nmem-space-protocol'], 'exact-v1');
      assert.equal(headers['x-nmem-tool-set'], 'external-agent');
      assert.equal(headers['x-nowledge-tool-schema-profile'], 'slim');
      assert.equal(headers.accept, 'application/json, text/event-stream');
    }
    for (const { headers } of requests.slice(1)) {
      assert.equal(headers['mcp-session-id'], 'quick-session');
      assert.equal(headers['mcp-protocol-version'], '2025-03-26');
    }
  });
}

test('unreachable Nowledge Mem warns on stderr and continues to Magpie', async t => {
  const { url: offline, server } = await mockServer(t, () => {});
  server.close();
  await once(server, 'close');
  const { url } = await mockServer(t, (_request, res) => {
    sendJson(res, { choices: [{ message: { content: '仍然收到回答。' } }] });
  });
  const { stdout, stderr } = await exec(process.execPath, [
    script, '--prompt', '测试', '--nmem-url', offline, '--magpie-url', url, '--timeout-ms', '3000', '--json',
  ]);
  assert.match(stderr, /Nowledge Mem 暂不可用/);
  assert.equal(JSON.parse(stdout).memoryCount, 0);
  assert.equal(JSON.parse(stdout).content, '仍然收到回答。');
});

test('Magpie receives only chat fields, mode prompts, and recalled notes', async t => {
  const notes = await mockServer(t, memoryHandler(false));
  const { url, requests } = await mockServer(t, (_request, res) => {
    sendJson(res, { choices: [{ message: { content: '第一行\n第二行' } }] });
  });
  const cwd = await mkdtemp(join(root, 'scripts', '.ask-quick-test-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const relativeOut = join('子目录', '回答.txt');
  const { stdout, stderr } = await exec(process.execPath, [
    script, '--magpie-url', url + '/v1/chat/completions', '--nmem-url', notes.url + '/mcp',
    '--timeout-ms', '3000', '--prompt', '测试', '--query', '单独检索词', '--out', relativeOut, '--json',
  ], { cwd });
  assert.equal(stderr, '');
  const out = join(cwd, relativeOut);
  assert.deepEqual(JSON.parse(stdout), {
    model: 'aws-quick/smart', mode: 'science', dryRun: false, content: '第一行\n第二行', out, memoryCount: 1,
  });
  assert.equal(await readFile(out, 'utf8'), '第一行\n第二行');
  assert.deepEqual(notes.requests[2].body.params.arguments, { query: '单独检索词', limit: 5 });
  const science = requests[0].body.messages[0].content;
  assert.match(science, /开场钩子.*HyperFrames 1920×1080/);
  assert.match(science, /镜头参考 — 先交代远景/);
  assert.equal(requests[0].path, '/v1/chat/completions');

  for (const [mode, expected] of [['25d', /fg\/mid\/bg.*applyRackFocus.*updateLineBoil/], ['chat', /通用中文协作/]]) {
    const options = parseCliArgs(['--prompt', '测试', '--mode', mode, '--magpie-url', url, '--no-mem', '--timeout-ms', '3000']);
    await runQuick(options);
    assert.match(requests.at(-1).body.messages[0].content, expected);
  }
  for (const { body } of requests) {
    assert.deepEqual(Object.keys(body).sort(), ['messages', 'model', 'stream']);
    assert.equal(body.model, 'aws-quick/smart');
    assert.equal(body.stream, false);
    assert.deepEqual(body.messages.map(({ role }) => role), ['system', 'user']);
    assert.equal(body.messages[1].content, '测试');
  }

  const dry = await exec(process.execPath, [
    script, '--magpie-url', url, '--nmem-url', notes.url, '--timeout-ms', '3000',
    '--prompt', '测试', '--mode', '25d', '--dry-run', '--json',
  ]);
  assert.equal(requests.length, 3);
  assert.equal(notes.requests.length, 6);
  assert.deepEqual(JSON.parse(dry.stdout), {
    model: 'aws-quick/smart', mode: '25d', dryRun: true,
    memories: ['镜头参考 — 先交代远景，再拉焦到主体。'],
    payload: { keys: ['model', 'messages', 'stream'], roles: ['system', 'user'], stream: false },
  });
});
