import { once } from 'node:events';

const url = process.env.NMEM_URL || 'http://127.0.0.1:14242/mcp';
const headers = {
  'Content-Type': 'application/json',
  Accept: 'application/json, text/event-stream',
  APP: process.env.NMEM_APP || 'Amazon Quick',
  'x-nmem-space-protocol': 'exact-v1',
  'X-Nmem-Tool-Set': 'external-agent',
  'X-Nowledge-Tool-Schema-Profile': process.env.NMEM_TOOL_PROFILE || 'slim',
};
if (process.env.NMEM_API_KEY?.trim()) {
  headers.Authorization = 'Bearer ' + process.env.NMEM_API_KEY.trim();
}

let sessionId;
let protocolVersion;

async function* readFrames(input) {
  let buffer = Buffer.alloc(0);
  let length = null;
  for await (const chunk of input) {
    buffer = Buffer.concat([buffer, chunk]);
    while (buffer.length) {
      if (length !== null) {
        if (buffer.length < length) break;
        yield buffer.subarray(0, length).toString('utf8');
        buffer = buffer.subarray(length);
        length = null;
        continue;
      }
      const newline = buffer.indexOf(10);
      if (newline < 0) break;
      const line = buffer.subarray(0, newline).toString('utf8').trim();
      if (/^(?:content-length|content-type):/i.test(line)) {
        const headerText = buffer.toString('latin1');
        const boundary = /\r?\n\r?\n/.exec(headerText);
        if (!boundary) break;
        const headerLines = headerText.slice(0, boundary.index).split(/\r?\n/);
        buffer = buffer.subarray(boundary.index + boundary[0].length);
        const lengthHeaders = headerLines.filter(entry => /^content-length:/i.test(entry.trim()));
        const match = lengthHeaders.length === 1
          ? /^content-length:\s*(\d+)$/i.exec(lengthHeaders[0].trim())
          : null;
        length = match ? Number(match[1]) : NaN;
        if (!Number.isSafeInteger(length) || length <= 0) {
          yield '';
          length = null;
        }
      } else {
        buffer = buffer.subarray(newline + 1);
        if (line) yield line;
      }
    }
  }
  if (length !== null || /^(?:content-length|content-type):/i.test(buffer.toString())) yield '';
  else if (buffer.toString().trim()) yield buffer.toString();
}

async function readSse(body, requestId) {
  const reader = body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = '';
  let data = [];
  function takeLine(line) {
    if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
    if (line !== '' || !data.length) return null;
    const payload = data.join('\n');
    data = [];
    if (!payload.trim()) return null;
    const message = JSON.parse(payload);
    return message?.id === requestId ? message : null;
  }
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        const message = takeLine(pending.replace(/\r$/, '')) ?? takeLine('');
        if (message) return message;
        throw new Error('No matching SSE response');
      }
      pending += value;
      let newline;
      while ((newline = pending.indexOf('\n')) !== -1) {
        const line = pending.slice(0, newline).replace(/\r$/, '');
        pending = pending.slice(newline + 1);
        const message = takeLine(line);
        if (message) return message;
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

function error(id, code, message) {
  return { jsonrpc: '2.0', id, error: { code, message } };
}

async function forward(frame) {
  let message;
  try {
    message = JSON.parse(frame);
  } catch {
    return error(null, -32700, 'Parse error');
  }
  const id = message?.id ?? null;
  const hasId = Boolean(message && Object.hasOwn(message, 'id'));
  const hasMethod = typeof message?.method === 'string';
  const isResponse = hasId && (Object.hasOwn(message, 'result') || Object.hasOwn(message, 'error'));
  if (message?.jsonrpc !== '2.0' || (!hasMethod && !isResponse)
    || (hasId && id !== null && !['string', 'number'].includes(typeof id))) {
    return error(null, -32600, 'Invalid Request');
  }

  const expectsResponse = hasId && hasMethod;
  try {
    const requestHeaders = { ...headers };
    if (sessionId) requestHeaders['Mcp-Session-Id'] = sessionId;
    if (protocolVersion) requestHeaders['MCP-Protocol-Version'] = protocolVersion;
    const response = await fetch(url, {
      method: 'POST',
      headers: requestHeaders,
      body: JSON.stringify(message),
      signal: AbortSignal.timeout(20_000),
      redirect: 'error',
    });
    if (!response.ok) {
      await response.body?.cancel();
      return expectsResponse ? error(id, -32000, 'Nowledge Mem HTTP ' + response.status) : null;
    }
    sessionId = response.headers.get('Mcp-Session-Id') || sessionId;
    if (!expectsResponse) {
      await response.body?.cancel();
      return null;
    }
    const type = (response.headers.get('content-type') ?? '').toLowerCase();
    const reply = type.includes('text/event-stream')
      ? await readSse(response.body, id)
      : await response.json();
    if (reply?.jsonrpc !== '2.0' || reply.id !== id
      || Object.hasOwn(reply, 'result') === Object.hasOwn(reply, 'error')) {
      throw new Error('Invalid upstream response');
    }
    if (message.method === 'initialize' && typeof reply.result?.protocolVersion === 'string') {
      protocolVersion = reply.result.protocolVersion;
    }
    return reply;
  } catch {
    return expectsResponse ? error(id, -32000, 'Nowledge Mem transport or response error') : null;
  }
}

for await (const frame of readFrames(process.stdin)) {
  const reply = await forward(frame);
  if (reply && !process.stdout.write(JSON.stringify(reply) + '\n')) await once(process.stdout, 'drain');
}
