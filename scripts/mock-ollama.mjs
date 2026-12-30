#!/usr/bin/env node
/**
 * Minimal mock of the Ollama HTTP API used to verify Hera's provider layer end-to-end
 * without needing real API keys or network access to a provider.
 *
 *   node scripts/mock-ollama.mjs            # listens on http://127.0.0.1:11434
 *
 * Supported models:
 *   mock-model          streams a Hera artifact (file + shell action) split across many SSE chunks
 *   mock-stream-error   starts streaming, then emits an error event mid-stream
 *   mock-error          rejects the request with HTTP 401
 */
import http from 'node:http';

const PORT = Number(process.env.MOCK_OLLAMA_PORT || 11434);
const LOG = process.env.MOCK_OLLAMA_LOG || '';

const ARTIFACT_RESPONSE = `Sure — creating the app now.

<heraArtifact title="Mock landing page" id="artifact-mock-1">
<heraAction type="file" filePath="index.html">
<!doctype html>
<html>
  <body>
    <h1>Hello from Hera mock</h1>
  </body>
</html>
</heraAction>
<heraAction type="shell">
echo mock-command-ok
</heraAction>
</heraArtifact>

Open \`index.html\` to see the page.`;

function readBody(req) {
  return new Promise((resolve, reject) => {
    /*
     * Collect raw bytes and decode once: concatenating Buffer chunks as strings can split
     * multi-byte UTF-8 characters across chunk boundaries and corrupt the JSON body.
     */
    const chunks = [];
    req.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function chunkText(text, size) {
  const out = [];

  for (let i = 0; i < text.length; i += size) {
    out.push(text.slice(i, i + size));
  }

  return out;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);

  if (LOG) {
    console.log(JSON.stringify({ request: `${req.method} ${url.pathname}`, length: req.headers['content-length'] }));
  }

  if (req.method === 'GET' && url.pathname === '/api/tags') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(
      JSON.stringify({
        models: [{ name: 'mock-model' }, { name: 'mock-stream-error' }, { name: 'mock-error' }],
      }),
    );

    return;
  }

  if (req.method === 'GET' && url.pathname === '/v1/models') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(
      JSON.stringify({
        object: 'list',
        data: [{ id: 'mock-model' }, { id: 'mock-stream-error' }, { id: 'mock-error' }],
      }),
    );

    return;
  }

  if (req.method === 'POST' && url.pathname === '/v1/chat/completions') {
    const raw = await readBody(req);
    let body = {};

    try {
      body = JSON.parse(raw);
    } catch (error) {
      if (LOG) {
        console.log(JSON.stringify({ invalidJson: String(error), bytes: raw.length, preview: raw.slice(0, 120) }));
      }

      res.writeHead(400, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'Invalid JSON' } }));

      return;
    }

    const messages = Array.isArray(body.messages) ? body.messages : [];
    const lastUser = [...messages].reverse().find((message) => message.role === 'user');
    const lastUserContent = typeof lastUser?.content === 'string' ? lastUser.content : '';

    if (LOG) {
      console.log(
        JSON.stringify({
          model: body.model,
          stream: body.stream,
          hasAuth: Boolean(req.headers.authorization),
          lastUser: lastUserContent.slice(0, 80),
        }),
      );
    }

    if (body.model === 'mock-error') {
      res.writeHead(401, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'mock provider rejected the credentials' } }));

      return;
    }

    res.writeHead(200, {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache',
      connection: 'keep-alive',
    });

    const send = (payload) => res.write(`data: ${JSON.stringify(payload)}\n\n`);

    if (body.model === 'mock-stream-error') {
      send({
        id: 'mock',
        object: 'chat.completion.chunk',
        choices: [{ index: 0, delta: { content: 'Partial answer...' } }],
      });
      send({ error: { message: 'mock mid-stream failure' } });
      res.write('data: [DONE]\n\n');
      res.end();

      return;
    }

    let responseText = ARTIFACT_RESPONSE;

    if (lastUserContent.includes('ENHANCE_TEST')) {
      responseText = 'A polished, detailed prompt for a task manager app with projects, due dates and labels.';
    } else if (lastUserContent.startsWith('[HERA_AGENT_FEEDBACK]')) {
      responseText = 'All requested changes are in place and verified.';
    }

    for (const piece of chunkText(responseText, 9)) {
      send({ id: 'mock', object: 'chat.completion.chunk', choices: [{ index: 0, delta: { content: piece } }] });
      await new Promise((resolve) => setTimeout(resolve, 2));
    }

    send({
      id: 'mock',
      object: 'chat.completion.chunk',
      choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
      usage: { prompt_tokens: 123, completion_tokens: 45, total_tokens: 168 },
    });
    res.write('data: [DONE]\n\n');
    res.end();

    return;
  }

  res.writeHead(404, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ error: { message: `Not found: ${req.method} ${url.pathname}` } }));
});

server.on('clientError', (error, socket) => {
  if (LOG) {
    console.log(JSON.stringify({ clientError: error.code || error.message }));
  }

  socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Mock Ollama listening on http://127.0.0.1:${PORT}`);
});
