#!/usr/bin/env node
/**
 * End-to-end verification of the Hera server API against the Firebase Emulators and
 * the mock Ollama provider in scripts/mock-ollama.mjs.
 *
 * Prerequisites:
 *   1. Firebase Auth + Firestore emulators running (`pnpm emulators`)
 *   2. Mock Ollama running (`node scripts/mock-ollama.mjs`)
 *   3. Hera server running with the emulator env vars (see README / .env.e2e.example)
 *
 *   HERA_E2E_BASE=http://127.0.0.1:3000 node scripts/e2e-emulator.mjs
 *
 * The script creates fresh users with timestamped emails, so it can be re-run
 * against the same emulator instance.
 */
import assert from 'node:assert/strict';
import JSZip from 'jszip';

const BASE = (process.env.HERA_E2E_BASE || 'http://127.0.0.1:3000').replace(/\/+$/, '');
const AUTH_EMULATOR = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
const FIRESTORE_EMULATOR = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
const PROJECT_ID = process.env.FIREBASE_PROJECT_ID || 'hera-ai-local';
const RUN = Date.now().toString(36);

let passed = 0;
const failures = [];

function check(name, condition, detail) {
  if (condition) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failures.push(name);
    console.error(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function section(title) {
  console.log(`\n${title}`);
}

async function api(method, path, token, body, extraHeaders = {}) {
  const headers = { ...extraHeaders };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let payload;

  if (body !== undefined) {
    headers['content-type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  const response = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: payload,
    signal: AbortSignal.timeout(20000),
  });
  const text = await response.text();
  let json = null;

  try {
    json = JSON.parse(text);
  } catch {
    // non-JSON (ZIP, stream, plain text)
  }

  return { status: response.status, headers: response.headers, text, json, response };
}

async function signUp(email, password = 'hera-e2e-pass-123') {
  const request = (method) =>
    fetch(`http://${AUTH_EMULATOR}/identitytoolkit.googleapis.com/v1/accounts:${method}?key=fake-api-key`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    });

  let response = await request('signUp');
  let data = await response.json();

  if (response.status !== 200 && data?.error?.message === 'EMAIL_EXISTS') {
    // Re-runs reuse the fixed admin account; sign in instead of signing up.
    response = await request('signInWithPassword');
    data = await response.json();
  }

  assert.equal(response.status, 200, `auth failed for ${email}: ${JSON.stringify(data)}`);

  return { email, uid: data.localId, idToken: data.idToken };
}

async function firestoreGet(path) {
  const response = await fetch(
    `http://${FIRESTORE_EMULATOR}/v1/projects/${PROJECT_ID}/databases/(default)/documents/${path}`,
    { headers: { Authorization: 'Bearer owner' } },
  );

  return { status: response.status, json: await response.json().catch(() => null) };
}

async function postChat(token, body) {
  const response = await fetch(`${BASE}/api/chat`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });
  const text = await response.text();
  let json = null;

  if (!text.startsWith('0:') && !text.startsWith('d:')) {
    try {
      json = JSON.parse(text);
    } catch {
      // ignore
    }
  }

  return { status: response.status, text, json, response };
}

function parseDataStream(text) {
  let content = '';
  const errors = [];
  let finish = null;

  for (const line of text.split('\n')) {
    if (line.startsWith('0:')) {
      content += JSON.parse(line.slice(2));
    } else if (line.startsWith('3:')) {
      errors.push(JSON.parse(line.slice(2)));
    } else if (line.startsWith('d:')) {
      finish = JSON.parse(line.slice(2));
    }
  }

  return { content, errors, finish };
}

async function main() {
  console.log(`Hera E2E against ${BASE} (run ${RUN})`);

  /* ------------------------------------------------------------------ */
  section('Auth & unauthenticated access');

  const userA = await signUp(`user-a-${RUN}@example.com`);
  const userB = await signUp(`user-b-${RUN}@example.com`);

  // Must match HERA_ADMIN_EMAILS on the server.
  const admin = await signUp('admin@example.com');

  const unauth = await api('GET', '/api/projects');
  check(
    'GET /api/projects without token → 401',
    unauth.status === 401 && unauth.json?.ok === false,
    `got ${unauth.status}`,
  );

  const badToken = await api('GET', '/api/projects', 'not-a-real-token');
  check('GET /api/projects with bogus token → 401', badToken.status === 401, `got ${badToken.status}`);

  const meA = await api('GET', '/api/me', userA.idToken);
  check(
    'GET /api/me creates/returns profile',
    meA.status === 200 && meA.json?.profile?.email === userA.email,
    JSON.stringify(meA.json),
  );
  check('normal user is not admin', meA.json?.profile?.isAdmin === false);

  const meAdmin = await api('GET', '/api/me', admin.idToken);
  check(
    'HERA_ADMIN_EMAILS user is admin',
    meAdmin.status === 200 && meAdmin.json?.profile?.isAdmin === true && meAdmin.json?.profile?.role === 'admin',
    JSON.stringify(meAdmin.json),
  );

  /* ------------------------------------------------------------------ */
  section('BYOK providers');

  const listBefore = await api('GET', '/api/providers', userA.idToken);
  check(
    'GET /api/providers starts empty and reports encryption configured',
    listBefore.status === 200 &&
      Array.isArray(listBefore.json?.providers) &&
      listBefore.json.providers.length === 0 &&
      listBefore.json.encryptionConfigured === true,
    JSON.stringify(listBefore.json),
  );

  const openaiNoKey = await api('POST', '/api/providers', userA.idToken, {
    intent: 'save',
    provider: 'openai',
    apiKey: '',
  });
  check(
    'saving OpenAI without a key → 400',
    openaiNoKey.status === 400,
    `got ${openaiNoKey.status}: ${openaiNoKey.text}`,
  );

  const MOCK_SECRET = 'sk-hera-mock-secret-key-1234567890';
  const saveOllama = await api('POST', '/api/providers', userA.idToken, {
    intent: 'save',
    provider: 'ollama',
    label: 'Mock Ollama',
    baseUrl: 'http://127.0.0.1:11434',
    apiKey: MOCK_SECRET,
  });
  check(
    'save Ollama provider validates against mock and lists models',
    saveOllama.status === 200 &&
      saveOllama.json?.provider?.provider === 'ollama' &&
      saveOllama.json?.models?.includes('mock-model') &&
      saveOllama.json?.models?.includes('mock-error'),
    JSON.stringify(saveOllama.json),
  );

  const providerId = saveOllama.json?.provider?.id;
  const providerResponseText = saveOllama.text;
  check(
    'provider save response never contains the API key or ciphertext',
    !providerResponseText.includes(MOCK_SECRET) &&
      !providerResponseText.includes('apiKeyCiphertext') &&
      !providerResponseText.includes('apiKey'),
  );

  const storedProvider = await firestoreGet(`users/${userA.uid}/providers/${providerId}`);
  const ciphertext = storedProvider.json?.fields?.apiKeyCiphertext?.stringValue || '';
  check(
    'Firestore stores provider key encrypted with v1 AES-GCM format',
    ciphertext.startsWith('v1.') && ciphertext.split('.').length === 4,
    ciphertext.slice(0, 24),
  );
  check(
    'Firestore document does not contain the plaintext key',
    !JSON.stringify(storedProvider.json).includes(MOCK_SECRET),
  );
  check(
    'only last4 of key is stored in plaintext',
    storedProvider.json?.fields?.last4?.stringValue === MOCK_SECRET.slice(-4),
  );

  const disallowedOllama = await api('POST', '/api/providers', userA.idToken, {
    intent: 'save',
    provider: 'ollama',
    label: 'Evil',
    baseUrl: 'http://169.254.169.254:11434',
  });
  check(
    'Ollama SSRF guard rejects non-allowlisted hosts',
    disallowedOllama.status === 400 && /not allowed/i.test(disallowedOllama.text || ''),
    `${disallowedOllama.status}: ${disallowedOllama.text}`,
  );

  const fetchModels = await api('POST', '/api/providers', userA.idToken, { intent: 'fetchModels', providerId });
  check(
    'fetchModels returns models from mock Ollama',
    fetchModels.status === 200 && fetchModels.json?.models?.includes('mock-model'),
    JSON.stringify(fetchModels.json),
  );

  const setDefault = await api('POST', '/api/providers', userA.idToken, {
    intent: 'setDefault',
    providerId,
    model: 'mock-model',
  });
  check('setDefault updates account defaults', setDefault.status === 200 && setDefault.json?.model === 'mock-model');

  const listAfter = await api('GET', '/api/providers', userA.idToken);
  check(
    'GET /api/providers lists provider without secrets',
    listAfter.status === 200 &&
      listAfter.json?.providers?.length === 1 &&
      !listAfter.text.includes(MOCK_SECRET) &&
      !listAfter.text.includes('apiKeyCiphertext'),
  );
  check(
    'GET /api/providers exposes defaults',
    listAfter.json?.defaults?.providerId === providerId && listAfter.json?.defaults?.model === 'mock-model',
  );

  const listB = await api('GET', '/api/providers', userB.idToken);
  check('providers are isolated per user', listB.status === 200 && listB.json?.providers?.length === 0);

  /* ------------------------------------------------------------------ */
  section('Projects, files, messages & export');

  const created = await api('POST', '/api/projects', userA.idToken, {
    name: 'E2E Project',
    description: 'Created by e2e',
  });
  check(
    'POST /api/projects creates project (201)',
    created.status === 201 && created.json?.project?.name === 'E2E Project',
    created.text,
  );

  const projectId = created.json?.project?.id;

  const listA = await api('GET', '/api/projects', userA.idToken);
  check(
    'GET /api/projects lists the project',
    listA.status === 200 && listA.json?.projects?.some((p) => p.id === projectId),
  );

  const patchProject = await api('PATCH', `/api/projects/${projectId}`, userA.idToken, {
    name: 'E2E Project Renamed',
    providerId,
    model: 'mock-model',
  });
  check(
    'PATCH /api/projects/:id updates name/provider/model',
    patchProject.status === 200 &&
      patchProject.json?.project?.name === 'E2E Project Renamed' &&
      patchProject.json?.project?.providerId === providerId &&
      patchProject.json?.project?.model === 'mock-model',
    patchProject.text,
  );

  const otherUserProject = await api('GET', `/api/projects/${projectId}`, userB.idToken);
  check(
    'another user cannot read the project (404)',
    otherUserProject.status === 404,
    `got ${otherUserProject.status}`,
  );

  const otherUserPatch = await api('PATCH', `/api/projects/${projectId}`, userB.idToken, { name: 'Hacked' });
  check('another user cannot modify the project (404)', otherUserPatch.status === 404, `got ${otherUserPatch.status}`);

  const putFiles = await api('PUT', `/api/projects/${projectId}/files`, userA.idToken, {
    files: [
      { path: 'src/index.js', content: 'console.log("hello hera");\n' },
      { path: 'README.md', content: '# E2E Project\n' },
      { path: 'node_modules/pkg/index.js', content: 'ignored' },
      { path: '.git/config', content: 'ignored' },
    ],
  });
  check(
    'PUT files stores files and ignores node_modules/.git',
    putFiles.status === 200 && putFiles.json?.fileCount === 2,
    putFiles.text,
  );

  const getFiles = await api('GET', `/api/projects/${projectId}/files`, userA.idToken);
  check(
    'GET files returns saved files sorted by path',
    getFiles.status === 200 &&
      getFiles.json?.files?.length === 2 &&
      getFiles.json.files[0].path === 'README.md' &&
      getFiles.json.files[1].content.includes('hello hera'),
    getFiles.text,
  );

  const putFiles2 = await api('PUT', `/api/projects/${projectId}/files`, userA.idToken, {
    files: [{ path: 'src/index.js', content: 'console.log("updated");\n' }],
  });
  check(
    'PUT files removes files missing from payload',
    putFiles2.status === 200 && putFiles2.json?.fileCount === 1,
    putFiles2.text,
  );

  const getFiles2 = await api('GET', `/api/projects/${projectId}/files`, userA.idToken);
  check(
    'project now has only src/index.js',
    getFiles2.json?.files?.length === 1 && getFiles2.json.files[0].content.includes('updated'),
  );

  const messages = [
    { role: 'user', content: 'Build me a landing page' },
    {
      role: 'assistant',
      content:
        'Sure! <heraArtifact title="Landing" id="a1"><heraAction type="file" filePath="index.html">hi</heraAction></heraArtifact>',
    },
    { role: 'user', content: '[HERA_AGENT_FEEDBACK]\nAll good' },
    { role: 'user', content: 'Thanks, change the title' },
  ];
  const putMessages = await api('PUT', `/api/projects/${projectId}/messages`, userA.idToken, { messages });
  check(
    'PUT messages saves conversation',
    putMessages.status === 200 && putMessages.json?.count === 4,
    putMessages.text,
  );

  const getMessages = await api('GET', `/api/projects/${projectId}/messages`, userA.idToken);
  check(
    'GET messages returns messages in order',
    getMessages.status === 200 &&
      getMessages.json?.messages?.length === 4 &&
      getMessages.json.messages[0].content === messages[0].content &&
      getMessages.json.messages[3].content === messages[3].content,
    getMessages.text,
  );

  const exportRes = await fetch(`${BASE}/api/projects/${projectId}/export`, {
    headers: { Authorization: `Bearer ${userA.idToken}` },
  });
  const zipBytes = await exportRes.arrayBuffer();
  let zipPaths = [];
  let zipContent = '';

  if (exportRes.status === 200) {
    const zip = await JSZip.loadAsync(zipBytes);
    zipPaths = Object.keys(zip.files);
    zipContent = zipPaths.includes('src/index.js') ? await zip.file('src/index.js').async('string') : '';
  }

  check(
    'GET export returns a real ZIP with project files',
    exportRes.status === 200 &&
      exportRes.headers.get('content-type') === 'application/zip' &&
      zipPaths.includes('src/index.js') &&
      zipContent.includes('updated'),
    `status=${exportRes.status} files=${zipPaths.join(',')}`,
  );

  const exportAnon = await fetch(`${BASE}/api/projects/${projectId}/export`);
  check('export without token → 401', exportAnon.status === 401, `got ${exportAnon.status}`);

  /* ------------------------------------------------------------------ */
  section('Chat streaming & usage logging (mock Ollama)');

  const projectB = await api('POST', '/api/projects', userB.idToken, { name: 'User B project' });
  const noProviderChat = await api('POST', '/api/chat', userB.idToken, {
    projectId: projectB.json?.project?.id,
    messages: [{ role: 'user', content: 'hi' }],
  });
  check(
    'chat without a configured provider → 400 with helpful error',
    noProviderChat.status === 400 && /provider/i.test(noProviderChat.json?.error || ''),
    `${noProviderChat.status}: ${noProviderChat.text}`,
  );

  const chatInvalid = await api('POST', '/api/chat', userA.idToken, { projectId, messages: [] });
  check('chat with empty messages → 400', chatInvalid.status === 400, `${chatInvalid.status}: ${chatInvalid.text}`);

  const chat1 = await postChat(userA.idToken, {
    projectId,
    providerId,
    model: 'mock-model',
    manifest: ['src/index.js'],
    messages: [{ role: 'user', content: 'Build me a landing page' }],
  });
  const stream1 = parseDataStream(chat1.text);
  check(
    'POST /api/chat streams 200 data-stream',
    chat1.status === 200 && (chat1.response.headers.get('content-type') || '').includes('text/plain'),
    `status=${chat1.status}`,
  );
  check(
    'streamed text reconstructs the Hera artifact across chunks',
    stream1.content.includes('<heraArtifact title="Mock landing page" id="artifact-mock-1">') &&
      stream1.content.includes('<heraAction type="shell">') &&
      stream1.content.includes('Open `index.html`'),
    stream1.content.slice(0, 120),
  );
  check(
    'stream ends with finish part carrying usage',
    stream1.finish?.finishReason === 'stop' &&
      stream1.finish?.usage?.promptTokens === 123 &&
      stream1.finish?.usage?.completionTokens === 45,
    JSON.stringify(stream1.finish),
  );
  check('no error parts in successful stream', stream1.errors.length === 0);

  const chatFeedback = await postChat(userA.idToken, {
    projectId,
    providerId,
    model: 'mock-model',
    messages: [
      { role: 'user', content: 'Build me a landing page' },
      { role: 'assistant', content: stream1.content },
      { role: 'user', content: '[HERA_AGENT_FEEDBACK]\nExecution results...' },
    ],
  });
  const streamFeedback = parseDataStream(chatFeedback.text);
  check(
    'follow-up feedback turn streams normally',
    chatFeedback.status === 200 && streamFeedback.content.includes('All requested changes are in place'),
    `${chatFeedback.status}: ${chatFeedback.text.slice(0, 200)}`,
  );

  const chatProviderError = await postChat(userA.idToken, {
    projectId,
    providerId,
    model: 'mock-error',
    messages: [{ role: 'user', content: 'hi' }],
  });
  check(
    'upstream auth error before stream returns clean HTTP 401 + JSON error',
    chatProviderError.status === 401 &&
      chatProviderError.json?.ok === false &&
      /Ollama rejected the API key/i.test(chatProviderError.json?.error || ''),
    `${chatProviderError.status}: ${chatProviderError.text}`,
  );
  check('error response does not leak provider body or key', !chatProviderError.text.includes(MOCK_SECRET));

  const chatStreamError = await postChat(userA.idToken, {
    projectId,
    providerId,
    model: 'mock-stream-error',
    messages: [{ role: 'user', content: 'hi' }],
  });
  const streamError = parseDataStream(chatStreamError.text);
  check(
    'upstream error mid-stream emits text then data-stream error part',
    chatStreamError.status === 200 &&
      streamError.content.includes('Partial answer') &&
      streamError.errors.length === 1 &&
      /mock mid-stream failure/i.test(streamError.errors[0]),
    chatStreamError.text.slice(0, 200),
  );

  const enhancer = await api('POST', '/api/enhancer', userA.idToken, {
    message: 'ENHANCE_TEST build a task manager',
    projectId,
    providerId,
    model: 'mock-model',
  });
  check(
    'POST /api/enhancer streams improved prompt via provider',
    enhancer.status === 200 && enhancer.text.includes('A polished, detailed prompt'),
    `${enhancer.status}: ${enhancer.text.slice(0, 120)}`,
  );

  const usage = await api('GET', '/api/usage', userA.idToken);
  const logs = usage.json?.logs || [];
  const chatOk = logs.find((log) => log.kind === 'chat' && log.status === 'ok' && log.model === 'mock-model');
  const chatErr = logs.find((log) => log.kind === 'chat' && log.status === 'error');
  const enhancerLog = logs.find((log) => log.kind === 'enhancer' && log.status === 'ok');
  check(
    'usage log records successful chat with token counts',
    usage.status === 200 && chatOk && chatOk.totalTokens === 168 && chatOk.provider === 'ollama',
    JSON.stringify(chatOk),
  );
  check(
    'usage log records failed chat/stream errors',
    Boolean(chatErr),
    JSON.stringify(logs.map((l) => [l.kind, l.status])),
  );
  check('usage log records enhancer requests', Boolean(enhancerLog));
  check('usage response contains no secrets', !usage.text.includes(MOCK_SECRET));

  /* ------------------------------------------------------------------ */
  section('Profile, admin & deletion');

  const profilePatch = await api('PATCH', '/api/me', userA.idToken, {
    displayName: 'Ada Lovelace',
    defaultModel: 'mock-model',
  });
  check(
    'PATCH /api/me updates display name and default model',
    profilePatch.status === 200 &&
      profilePatch.json?.profile?.displayName === 'Ada Lovelace' &&
      profilePatch.json?.profile?.defaultModel === 'mock-model',
    profilePatch.text,
  );

  const adminForbidden = await api('GET', '/api/admin', userA.idToken);
  check('non-admin cannot list users (403)', adminForbidden.status === 403, `got ${adminForbidden.status}`);

  const adminUsers = await api('GET', '/api/admin', admin.idToken);
  const listedA = adminUsers.json?.users?.find((u) => u.uid === userA.uid);
  check(
    'admin lists users with project counts',
    adminUsers.status === 200 && listedA && listedA.projectCount === 1 && listedA.email === userA.email,
    adminUsers.text,
  );

  const promote = await api('POST', '/api/admin', admin.idToken, { uid: userA.uid, role: 'admin' });
  const meAfterPromote = await api('GET', '/api/me', userA.idToken);
  check(
    'admin can promote a user to admin',
    promote.status === 200 &&
      meAfterPromote.json?.profile?.isAdmin === true &&
      meAfterPromote.json?.profile?.role === 'admin',
    meAfterPromote.text,
  );

  const selfDemote = await api('PATCH', '/api/admin', admin.idToken, { uid: admin.uid, role: 'user' });
  check(
    'admin cannot remove their own admin role',
    selfDemote.status === 400,
    `${selfDemote.status}: ${selfDemote.text}`,
  );

  const demote = await api('POST', '/api/admin', admin.idToken, { uid: userA.uid, role: 'user' });
  const meAfterDemote = await api('GET', '/api/me', userA.idToken);
  check(
    'admin can demote a user',
    demote.status === 200 && meAfterDemote.json?.profile?.isAdmin === false,
    meAfterDemote.text,
  );

  const deleteProviderRes = await api('POST', '/api/providers', userA.idToken, { intent: 'delete', providerId });
  const projectAfterProviderDelete = await api('GET', `/api/projects/${projectId}`, userA.idToken);
  check(
    'deleting a provider clears project overrides',
    deleteProviderRes.status === 200 &&
      projectAfterProviderDelete.json?.project?.providerId === null &&
      projectAfterProviderDelete.json?.project?.model === null,
    projectAfterProviderDelete.text,
  );

  const deleteProject = await api('DELETE', `/api/projects/${projectId}`, userA.idToken);
  const getDeleted = await api('GET', `/api/projects/${projectId}`, userA.idToken);
  const filesAfterDelete = await api('GET', `/api/projects/${projectId}/files`, userA.idToken);
  check(
    'DELETE /api/projects/:id removes project and subcollections',
    deleteProject.status === 200 && getDeleted.status === 404 && filesAfterDelete.status === 404,
    `${deleteProject.status}/${getDeleted.status}/${filesAfterDelete.status}`,
  );

  /* ------------------------------------------------------------------ */
  section('Server-rendered pages');

  for (const path of ['/', '/login', '/signup', '/dashboard', '/providers', '/account', '/usage', '/admin']) {
    const res = await fetch(`${BASE}${path}`, { redirect: 'manual', signal: AbortSignal.timeout(15000) });
    const html = await res.text();
    check(
      `GET ${path} responds without server error`,
      res.status < 500 && html.includes('id="root"') && html.includes('<title>'),
      `status=${res.status}`,
    );
  }

  console.log(`\n${failures.length === 0 ? 'ALL PASSED' : 'FAILURES'}: ${passed} passed, ${failures.length} failed`);

  if (failures.length > 0) {
    console.error(failures.map((name) => ` - ${name}`).join('\n'));
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
