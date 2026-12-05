import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

async function listen(handler: (request: IncomingMessage, response: ServerResponse) => void | Promise<void>) {
  const server = createServer((request, response) => void handler(request, response));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  return {
    server,
    port: address.port,
    close: () => new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    ),
  };
}

async function readBody(request: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}

async function reservePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const port = address.port;
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve()))
  );
  return port;
}

async function startServer(env: NodeJS.ProcessEnv, port: number): Promise<ChildProcess> {
  const child = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
    cwd: process.cwd(),
    env: { ...process.env, ...env, PORT: String(port), PANINI_BIND_HOST: '127.0.0.1' },
    stdio: 'ignore',
  });
  const url = `http://127.0.0.1:${port}/api/auth/session`;
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (child.exitCode !== null) throw new Error(`Server exited during startup with code ${child.exitCode}.`);
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(500) });
      if (response.ok) return child;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  child.kill();
  await once(child, 'exit');
  throw new Error('Server did not become ready within 10 seconds.');
}

async function stopServer(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, 'exit');
  child.kill();
  await exited;
}

test('production API serves online chat and restores authenticated sessions after restart', async (t) => {
  const directory = mkdtempSync(path.join(tmpdir(), 'panini-server-'));
  const port = await reservePort();
  const mockProvider = await listen(async (request, response) => {
    if (request.url === '/v1/chat/completions') {
      response.setHeader('Content-Type', 'application/json');
      response.end(JSON.stringify({
        model: 'test-chat-model',
        choices: [{ message: { content: 'Integrated provider response' } }],
      }));
      return;
    }
    if (request.url === '/v1/files') {
      response.setHeader('Content-Type', 'application/json');
      response.end(JSON.stringify({ id: 'file-integrated' }));
      return;
    }
    if (request.url === '/v1/fine_tuning/jobs') {
      response.setHeader('Content-Type', 'application/json');
      response.end(JSON.stringify({ id: 'ftjob-integrated', status: 'queued', model: 'test-chat-model' }));
      return;
    }
    if (request.url === '/v1/fine_tuning/jobs/ftjob-integrated') {
      response.setHeader('Content-Type', 'application/json');
      response.end(JSON.stringify({ id: 'ftjob-integrated', status: 'succeeded', model: 'test-chat-model' }));
      return;
    }
    if (request.url === '/v1/audio/speech') {
      const wav = Buffer.alloc(64);
      wav.write('RIFF', 0);
      wav.write('WAVE', 8);
      response.setHeader('Content-Type', 'audio/wav');
      response.end(wav);
      return;
    }
    if (request.url === '/v1/audio/transcriptions') {
      response.setHeader('Content-Type', 'application/json');
      response.end(JSON.stringify({ text: 'Integrated transcription result' }));
      return;
    }
    response.statusCode = 404;
    response.end('not found');
  });
  const mockOllama = await listen(async (request, response) => {
    const body = await readBody(request);
    response.setHeader('Content-Type', 'application/json');
    if (request.url === '/api/version') {
      response.end(JSON.stringify({ version: '0.5.0' }));
      return;
    }
    if (request.url === '/api/tags') {
      response.end(JSON.stringify({
        models: [{ name: 'qwen3:8b', model: 'qwen3:8b', size: 1000, digest: 'abc' }],
      }));
      return;
    }
    if (request.url === '/api/chat') {
      const requestBody = JSON.parse(body.toString());
      const isPresentation = requestBody.messages.some(
        (message: { content?: string }) => message.content?.includes('Return only valid JSON')
      );
      const content = isPresentation
        ? JSON.stringify({
            title: 'Model-authored presentation',
            subtitle: 'Integration test',
            slides: [1, 2, 3].map((number) => ({
              title: `Slide ${number}`,
              subtitle: '',
              bullets: [`Provider-authored content ${number}`],
              citation: '',
              table: { headers: [], rows: [] },
            })),
          })
        : '# Model-authored document\n\nA real local inference response.';
      response.end(JSON.stringify({
        model: 'qwen3:8b',
        message: { content },
        done: true,
      }));
      return;
    }
    response.statusCode = 404;
    response.end('not found');
  });
  const env = {
    NODE_ENV: 'production',
    PANINI_ADMIN_USERNAME: 'integration-admin',
    PANINI_ADMIN_PASSWORD: 'integration-test-password-long-enough',
    PANINI_TRUST_PROXY: '1',
    PANINI_DB_PATH: path.join(directory, 'panini.sqlite'),
    PANINI_JSON_DB_PATH: path.join(directory, 'legacy.json'),
    OPENAI_API_KEY: 'integration-test-key',
    OPENAI_CHAT_MODEL: 'test-chat-model',
    OPENAI_API_BASE_URL: `http://127.0.0.1:${mockProvider.port}/v1`,
    OLLAMA_BASE_URL: `http://127.0.0.1:${mockOllama.port}`,
    PANINI_OLLAMA_MODEL: 'qwen3:8b',
  };

  let child: ChildProcess | undefined;
  t.after(async () => {
    if (child) await stopServer(child);
    await mockProvider.close();
    await mockOllama.close();
    rmSync(directory, { recursive: true, force: true });
  });

  const baseUrl = `http://127.0.0.1:${port}`;
  child = await startServer(env, port);
  const loginResponse = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: baseUrl,
      'X-Forwarded-Proto': 'https',
    },
    body: JSON.stringify({
      username: 'integration-admin',
      password: 'integration-test-password-long-enough',
    }),
  });
  assert.equal(loginResponse.status, 200);
  const cookie = loginResponse.headers.get('set-cookie')?.split(';', 1)[0];
  assert.ok(cookie);

  const chatResponse = await fetch(`${baseUrl}/api/llm/online/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: baseUrl },
    body: JSON.stringify({
      model: 'test-chat-model',
      messages: [{ role: 'user', content: 'Hello' }],
    }),
  });
  assert.equal(chatResponse.status, 200);
  assert.equal((await chatResponse.json()).response, 'Integrated provider response');

  const documentResults = await Promise.all(
    (['docx', 'pptx'] as const).map(async (format) => {
      const response = await fetch(`${baseUrl}/api/documents/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: baseUrl },
        body: JSON.stringify({
          format,
          prompt: format === 'pptx' ? 'Create a short presentation about SQLite' : 'Create a short document about SQLite',
          isOnline: false,
        }),
      });
      return { response, result: await response.json() };
    })
  );
  assert.deepEqual(documentResults.map(({ response }) => response.status), [200, 200]);
  const docxBytes = Buffer.from(documentResults[0].result.binaryBase64, 'base64');
  const pptxBytes = Buffer.from(documentResults[1].result.binaryBase64, 'base64');
  assert.equal(docxBytes.subarray(0, 4).toString('hex'), '504b0304');
  assert.equal(pptxBytes.subarray(0, 4).toString('hex'), '504b0304');
  assert.equal(documentResults[0].result.model, 'qwen3:8b');
  assert.equal(documentResults[1].result.slidesPreview.length, 3);

  const removedMultimodal = await Promise.all([
    fetch(`${baseUrl}/api/multimodal/video`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: baseUrl },
      body: JSON.stringify({ prompt: 'A cinematic skyline' }),
    }),
    fetch(`${baseUrl}/api/multimodal/music`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: baseUrl },
      body: JSON.stringify({ prompt: 'Ambient orchestral music' }),
    }),
    fetch(`${baseUrl}/api/multimodal/image`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: baseUrl },
      body: JSON.stringify({ prompt: 'A botanical illustration', isOnline: false }),
    }),
    fetch(`${baseUrl}/api/v65/image/8k-3d`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: baseUrl },
      body: JSON.stringify({ prompt: 'A volumetric city' }),
    }),
  ]);
  assert.deepEqual(removedMultimodal.map((response) => response.status), [404, 404, 404, 404]);

  const evidenceResponse = await fetch(`${baseUrl}/api/research/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: baseUrl },
    body: JSON.stringify({
      query: 'SQLite persistence',
      answer: 'SQLite stores persistent production sessions using a durable local database.',
      sources: [
        {
          title: 'Source one',
          url: 'https://one.example/persistence',
          snippet: 'SQLite stores persistent production sessions using a durable local database.',
        },
        {
          title: 'Source two',
          url: 'https://two.example/persistence',
          snippet: 'A durable local SQLite database stores persistent production sessions.',
        },
      ],
    }),
  });
  const evidenceResult = await evidenceResponse.json();
  assert.equal(evidenceResponse.status, 200);
  assert.equal(evidenceResult.claimChecks[0].status, 'unverified');
  assert.match(evidenceResult.limitation, /0 of 2 submitted sources matched the stored records/);
  assert.match(evidenceResult.limitation, /not proof of truth/i);
  const retrievalResponse = await fetch(`${baseUrl}/api/research/retrieve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: baseUrl },
    body: JSON.stringify({ query: 'SQLite persistent production sessions', limit: 5 }),
  });
  const retrievalResult = await retrievalResponse.json();
  assert.equal(retrievalResponse.status, 200);
  assert.equal(retrievalResult.provider, 'SQLite FTS5 BM25');
  assert.equal(retrievalResult.sources.length, 0);

  const storedEvidenceResponse = await fetch(`${baseUrl}/api/research/validation/recent`, {
    headers: { Cookie: cookie, Origin: baseUrl },
  });
  const storedEvidence = await storedEvidenceResponse.json();
  assert.equal(storedEvidence.records[0].claimChecks[0].status, 'unverified');

  const examples = Array.from({ length: 10 }, (_, index) => ({
    messages: [
      { role: 'user', content: `Question ${index}` },
      { role: 'assistant', content: `Answer ${index}` },
    ],
  }));
  const trainingResponse = await fetch(`${baseUrl}/api/llm/train`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: baseUrl },
    body: JSON.stringify({ model: 'test-chat-model', examples }),
  });
  assert.equal(trainingResponse.status, 202);
  assert.equal((await trainingResponse.json()).job.id, 'ftjob-integrated');
  const trainingStatusResponse = await fetch(
    `${baseUrl}/api/llm/train/jobs/ftjob-integrated`,
    { headers: { Cookie: cookie, Origin: baseUrl } }
  );
  assert.equal((await trainingStatusResponse.json()).job.status, 'succeeded');
  const savedJobs = await fetch(`${baseUrl}/api/llm/train/jobs`, {
    headers: { Cookie: cookie, Origin: baseUrl },
  });
  assert.equal((await savedJobs.json()).jobs[0].status, 'succeeded');

  const voicesResponse = await fetch(`${baseUrl}/api/v63/tts/voices`, {
    headers: { Cookie: cookie, Origin: baseUrl },
  });
  const voicesResult = await voicesResponse.json();
  assert.equal(voicesResponse.status, 200);
  assert.equal(voicesResult.ok, true);
  assert.ok(voicesResult.voices.some((v: { id: string; engine: string }) => v.id === 'af_heart' && v.engine === 'kokoro-82m'));

  const legacyTtsAndStt = await Promise.all([
    fetch(`${baseUrl}/api/v63/tts/synthesize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: baseUrl },
      body: JSON.stringify({ text: 'Speak this test sentence.', voiceId: 'alloy' }),
    }),
    fetch(`${baseUrl}/api/multimodal/transcribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: baseUrl },
      body: JSON.stringify({
        audioBase64: Buffer.alloc(64).toString('base64'),
        filename: 'recording.wav',
        contentType: 'audio/wav',
      }),
    }),
  ]);
  assert.deepEqual(legacyTtsAndStt.map((r) => r.status), [404, 404]);

  await stopServer(child);
  child = await startServer(env, port);
  const restoredSession = await fetch(`${baseUrl}/api/auth/session`, {
    headers: { Cookie: cookie },
  });
  assert.deepEqual(await restoredSession.json(), { authRequired: true, authenticated: true });

  const logoutResponse = await fetch(`${baseUrl}/api/auth/logout`, {
    method: 'POST',
    headers: { Cookie: cookie, Origin: baseUrl },
  });
  assert.equal(logoutResponse.status, 200);
  const revokedSession = await fetch(`${baseUrl}/api/auth/session`, {
    headers: { Cookie: cookie },
  });
  assert.deepEqual(await revokedSession.json(), { authRequired: true, authenticated: false });
});

test('Phase 3 multimodal jobs, binary artifact proxy, and offline failures work end-to-end', async (t) => {
  const directory = mkdtempSync(path.join(tmpdir(), 'panini-phase3-'));
  const port = await reservePort();
  const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0xde, 0xad]);
  const mp4Bytes = Buffer.from('00000018667479706d703432', 'hex');
  const wavBytes = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WAVEfmt '), Buffer.alloc(16)]);

  const mockOllama = await listen(async (req, res) => {
    await readBody(req);
    res.setHeader('Content-Type', 'application/json');
    if (req.url === '/api/tags') {
      res.end(JSON.stringify({ models: [{ name: 'qwen2.5-coder:7b' }] }));
      return;
    }
    if (req.url === '/api/ps') {
      res.end(JSON.stringify({ models: [] }));
      return;
    }
    if (req.url === '/api/generate') {
      res.end(JSON.stringify({ done: true }));
      return;
    }
    res.statusCode = 404;
    res.end();
  });

  const mockComfy = await listen(async (req, res) => {
    const body = await readBody(req);
    if (req.url === '/system_stats') {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ devices: [{ name: 'Mock GPU' }] }));
      return;
    }
    if (req.url === '/prompt') {
      const parsed = JSON.parse(body.toString() || '{}');
      const isVideo = Boolean(parsed.prompt?.['9']?.class_type === 'VHS_VideoCombine');
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ prompt_id: `${isVideo ? 'vid' : 'img'}-${parsed.client_id}`, number: 1 }));
      return;
    }
    if (req.url?.startsWith('/history/')) {
      const promptId = decodeURIComponent(req.url.slice('/history/'.length));
      const isVideo = promptId.startsWith('vid-');
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          [promptId]: {
            outputs: isVideo
              ? { '9': { gifs: [{ filename: 'ltx_clip.mp4', subfolder: '', type: 'output' }] } }
              : { '7': { images: [{ filename: 'flux_plate.png', subfolder: '', type: 'output' }] } },
          },
        })
      );
      return;
    }
    if (req.url?.startsWith('/view?')) {
      const u = new URL(req.url, 'http://127.0.0.1');
      const file = u.searchParams.get('filename') || '';
      if (file.endsWith('.mp4')) {
        res.setHeader('Content-Type', 'video/mp4');
        res.end(mp4Bytes);
      } else {
        res.setHeader('Content-Type', 'image/png');
        res.end(pngBytes);
      }
      return;
    }
    res.statusCode = 404;
    res.end();
  });

  const mockAudio = await listen(async (req, res) => {
    await readBody(req);
    if (req.url === '/health') {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ status: 'ok', tts: 'kokoro-82m', stt: 'faster-whisper' }));
      return;
    }
    if (req.url === '/tts') {
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          ok: true,
          engine: 'kokoro-82m',
          artifact_id: 'tts-int-1',
          artifact_path: '/artifacts/tts-int-1.wav',
        })
      );
      return;
    }
    if (req.url === '/stt') {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ok: true, engine: 'faster-whisper', transcript: 'Voice prompt captured' }));
      return;
    }
    if (req.url === '/artifacts/tts-int-1.wav') {
      res.setHeader('Content-Type', 'audio/wav');
      res.end(wavBytes);
      return;
    }
    res.statusCode = 404;
    res.end();
  });

  const mockMusic = await listen(async (req, res) => {
    await readBody(req);
    if (req.url === '/health') {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ status: 'ok', engine: 'musicgen', model: 'facebook/musicgen-small' }));
      return;
    }
    if (req.url === '/generate') {
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          ok: true,
          engine: 'musicgen',
          model: 'facebook/musicgen-small',
          duration_seconds: 10,
          artifact_id: 'music-int-1',
          artifact_path: '/artifacts/music-int-1.wav',
        })
      );
      return;
    }
    if (req.url === '/artifacts/music-int-1.wav') {
      res.setHeader('Content-Type', 'audio/wav');
      res.end(wavBytes);
      return;
    }
    res.statusCode = 404;
    res.end();
  });

  const env = {
    NODE_ENV: 'production',
    PANINI_ADMIN_USERNAME: 'phase3-admin',
    PANINI_ADMIN_PASSWORD: 'phase3-test-password-long-enough',
    PANINI_TRUST_PROXY: '1',
    PANINI_DB_PATH: path.join(directory, 'panini-phase3.sqlite'),
    PANINI_JSON_DB_PATH: path.join(directory, 'legacy-phase3.json'),
    PANINI_OLLAMA_CODER_URLS: `http://127.0.0.1:${mockOllama.port}`,
    PANINI_OLLAMA_REASONER_URLS: `http://127.0.0.1:${mockOllama.port}`,
    PANINI_COMFYUI_URLS: `http://127.0.0.1:${mockComfy.port}`,
    PANINI_AUDIO_WORKER_URLS: `http://127.0.0.1:${mockAudio.port}`,
    PANINI_MUSIC_WORKER_URLS: `http://127.0.0.1:${mockMusic.port}`,
  };

  let child: ChildProcess | undefined;
  let comfyClosed = false;
  let musicClosed = false;
  t.after(async () => {
    if (child) await stopServer(child);
    await Promise.all([
      mockOllama.close(),
      comfyClosed ? Promise.resolve() : mockComfy.close(),
      mockAudio.close(),
      musicClosed ? Promise.resolve() : mockMusic.close(),
    ]);
    rmSync(directory, { recursive: true, force: true });
  });

  const baseUrl = `http://127.0.0.1:${port}`;
  child = await startServer(env, port);

  const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: baseUrl, 'X-Forwarded-Proto': 'https' },
    body: JSON.stringify({
      username: 'phase3-admin',
      password: 'phase3-test-password-long-enough',
    }),
  });
  assert.equal(loginRes.status, 200);
  const cookie = loginRes.headers.get('set-cookie')?.split(';', 1)[0] || '';
  assert.ok(cookie);

  const runJob = async (jobType: string, payload: Record<string, unknown>) => {
    const submitRes = await fetch(`${baseUrl}/api/onprem/phase3/jobs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: baseUrl },
      body: JSON.stringify({ jobType, payload, waitForCompletion: true }),
    });
    assert.equal(submitRes.status, 200);
    const submitJson = await submitRes.json();
    assert.equal(submitJson.ok, true);
    return submitJson.job as { jobId: string; status: string; error?: string; result?: Record<string, unknown> };
  };

  // Image, Video, Music, TTS, STT via real HTTP API + Artifact Proxy
  const imgJob = await runJob('image_flux1', { prompt: 'A brutalist observatory' });
  assert.equal(imgJob.status, 'completed');
  const imgArtifactRes = await fetch(`${baseUrl}/api/onprem/phase3/artifacts/${imgJob.jobId}`, {
    headers: { Cookie: cookie },
  });
  assert.equal(imgArtifactRes.status, 200);
  assert.equal(imgArtifactRes.headers.get('content-type'), 'image/png');
  assert.equal(imgArtifactRes.headers.get('x-content-type-options'), 'nosniff');
  assert.deepEqual(Buffer.from(await imgArtifactRes.arrayBuffer()), pngBytes);

  const vidJob = await runJob('video_ltx', { prompt: 'Ocean flyover', frames: 49 });
  assert.equal(vidJob.status, 'completed');
  const vidArtifactRes = await fetch(`${baseUrl}/api/onprem/phase3/artifacts/${vidJob.jobId}`, {
    headers: { Cookie: cookie },
  });
  assert.equal(vidArtifactRes.status, 200);
  assert.equal(vidArtifactRes.headers.get('content-type'), 'video/mp4');
  assert.deepEqual(Buffer.from(await vidArtifactRes.arrayBuffer()), mp4Bytes);

  const musicJob = await runJob('audio_musicgen', { prompt: 'Warm ambient pad', durationSeconds: 10 });
  assert.equal(musicJob.status, 'completed');
  const musicArtifactRes = await fetch(`${baseUrl}/api/onprem/phase3/artifacts/${musicJob.jobId}`, {
    headers: { Cookie: cookie },
  });
  assert.equal(musicArtifactRes.status, 200);
  assert.equal(musicArtifactRes.headers.get('content-type'), 'audio/wav');
  assert.deepEqual(Buffer.from(await musicArtifactRes.arrayBuffer()), wavBytes);

  const ttsJob = await runJob('audio_kokoro_tts', { text: 'Testing Kokoro audio proxy' });
  assert.equal(ttsJob.status, 'completed');
  const ttsArtifactRes = await fetch(`${baseUrl}/api/onprem/phase3/artifacts/${ttsJob.jobId}`, {
    headers: { Cookie: cookie },
  });
  assert.equal(ttsArtifactRes.status, 200);
  assert.equal(ttsArtifactRes.headers.get('content-type'), 'audio/wav');
  assert.deepEqual(Buffer.from(await ttsArtifactRes.arrayBuffer()), wavBytes);

  const sttJob = await runJob('audio_whisper_stt', { audioBase64: wavBytes.toString('base64') });
  assert.equal(sttJob.status, 'completed');
  assert.equal(sttJob.result?.transcript, 'Voice prompt captured');

  // Contract checks: invalid jobType, invalid artifact jobId, missing jobId
  const badTypeRes = await fetch(`${baseUrl}/api/onprem/phase3/jobs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: baseUrl },
    body: JSON.stringify({ jobType: 'unknown_type', payload: {} }),
  });
  assert.equal(badTypeRes.status, 400);

  const missingArtifactRes = await fetch(`${baseUrl}/api/onprem/phase3/artifacts/ONPREM-00000000`, {
    headers: { Cookie: cookie },
  });
  assert.equal(missingArtifactRes.status, 404);

  // Offline behavior: shutting down ComfyUI & MusicGen produces clean failed jobs (zero fake fallback)
  await mockComfy.close();
  comfyClosed = true;
  await mockMusic.close();
  musicClosed = true;

  const failedImg = await runJob('image_flux1', { prompt: 'Offline Comfy test' });
  assert.equal(failedImg.status, 'failed');
  assert.match(failedImg.error || '', /failed|fetch|ECONNREFUSED/i);

  const failedMusic = await runJob('audio_musicgen', { prompt: 'Offline MusicGen test' });
  assert.equal(failedMusic.status, 'failed');
  assert.match(failedMusic.error || '', /failed|fetch|ECONNREFUSED/i);
});

test('Phase 4 HTTP integration retires simulated endpoints and executes real LoRA polling, GGUF export, telemetry, and live evals', async (t) => {
  const directory = mkdtempSync(path.join(tmpdir(), 'panini-phase4-server-'));
  const port = await reservePort();

  const mockOllama = await listen(async (req, res) => {
    const body = await readBody(req);
    if (req.url === '/api/tags') {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ models: [{ name: 'qwen2.5-coder:7b' }] }));
      return;
    }
    if (req.url === '/api/ps') {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ models: [] }));
      return;
    }
    if (req.url === '/api/chat') {
      const parsed = JSON.parse(body.toString('utf8') || '{}');
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          model: parsed.model || 'qwen2.5-coder:7b',
          message: { content: 'PANINI_EVAL_PASS' },
          eval_count: 6,
        })
      );
      return;
    }
    res.statusCode = 404;
    res.end();
  });

  const jobsState = new Map<string, Record<string, unknown>>();
  const pollCounts = new Map<string, number>();
  let failNextWithNoCuda = false;

  const mockTrainer = await listen(async (req, res) => {
    const bodyText = (await readBody(req)).toString('utf8');
    const url = req.url || '';
    if (url === '/health') {
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          status: 'ok',
          trainer: 'unsloth-peft-trl',
          gguf_converter: 'llama.cpp',
          cuda_available: !failNextWithNoCuda,
        })
      );
      return;
    }
    if (url === '/train/lora') {
      const parsed = JSON.parse(bodyText || '{}');
      if (failNextWithNoCuda) {
        const failed = {
          job_id: parsed.job_id,
          status: 'failed',
          error: 'CUDA GPU is required for real Unsloth/PEFT LoRA training, but torch.cuda.is_available() is False.',
        };
        jobsState.set(parsed.job_id, failed);
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(failed));
        return;
      }
      const queued = {
        job_id: parsed.job_id,
        status: 'queued',
        output_adapter_name: parsed.output_adapter_name,
        step: 0,
        max_steps: 2,
        epoch: 0,
        epochs: parsed.epochs || 2,
        loss: null,
        progress_pct: 0,
      };
      jobsState.set(parsed.job_id, queued);
      pollCounts.set(parsed.job_id, 0);
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(queued));
      return;
    }
    if (url.startsWith('/jobs/')) {
      const jobId = decodeURIComponent(url.slice('/jobs/'.length));
      const existing = jobsState.get(jobId);
      if (!existing) {
        res.statusCode = 404;
        res.end(JSON.stringify({ detail: 'Job not found' }));
        return;
      }
      const n = (pollCounts.get(jobId) || 0) + 1;
      pollCounts.set(jobId, n);
      const next =
        n === 1
          ? {
              ...existing,
              status: 'running',
              step: 1,
              max_steps: 2,
              epoch: 1,
              loss: 0.65,
              learning_rate: 0.0002,
              progress_pct: 50,
            }
          : {
              ...existing,
              status: 'completed',
              step: 2,
              max_steps: 2,
              epoch: 2,
              loss: 0.31,
              learning_rate: 0.0001,
              progress_pct: 100,
              adapter_dir: `/models/lora-adapters/${existing.output_adapter_name}/adapter`,
              merged_dir: `/models/lora-adapters/${existing.output_adapter_name}/merged`,
            };
      jobsState.set(jobId, next);
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(next));
      return;
    }
    if (url.startsWith('/jobs')) {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ok: true, jobs: [...jobsState.values()] }));
      return;
    }
    if (url === '/export/gguf') {
      const parsed = JSON.parse(bodyText || '{}');
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          ok: true,
          gguf_file: `/models/gguf-exports/${parsed.model_name}-${String(parsed.quantization || 'Q4_K_M').toLowerCase()}.gguf`,
          ollama_registered: true,
          ollama_model_tag: parsed.model_name,
        })
      );
      return;
    }
    res.statusCode = 404;
    res.end();
  });

  const env: NodeJS.ProcessEnv = {
    NODE_ENV: 'production',
    PANINI_ADMIN_USERNAME: 'phase4-admin',
    PANINI_ADMIN_PASSWORD: 'phase4-test-password-long-enough',
    PANINI_TRUST_PROXY: '1',
    PANINI_LORA_POLL_MS: '25',
    PANINI_DB_PATH: path.join(directory, 'panini-phase4.sqlite'),
    PANINI_JSON_DB_PATH: path.join(directory, 'legacy-phase4.json'),
    PANINI_OLLAMA_CODER_URLS: `http://127.0.0.1:${mockOllama.port}`,
    PANINI_OLLAMA_REASONER_URLS: `http://127.0.0.1:${mockOllama.port}`,
    PANINI_TRAINER_URLS: `http://127.0.0.1:${mockTrainer.port}`,
  };

  let child: ChildProcess | undefined;
  t.after(async () => {
    if (child) await stopServer(child);
    await Promise.all([mockOllama.close(), mockTrainer.close()]);
    rmSync(directory, { recursive: true, force: true });
  });

  const baseUrl = `http://127.0.0.1:${port}`;
  child = await startServer(env, port);

  const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: baseUrl, 'X-Forwarded-Proto': 'https' },
    body: JSON.stringify({
      username: 'phase4-admin',
      password: 'phase4-test-password-long-enough',
    }),
  });
  assert.equal(loginRes.status, 200);
  const cookie = loginRes.headers.get('set-cookie')?.split(';', 1)[0] || '';
  assert.ok(cookie);

  // 1. All retired simulated endpoints MUST return 404 ENDPOINT_RETIRED
  const retiredChecks = [
    ['GET', '/api/v64/models/self-learn-tune'],
    ['POST', '/api/v64/models/self-learn-tune'],
    ['POST', '/api/v63/gguf/terminal-exec'],
    ['GET', '/api/v57/evals-and-random-tests'],
    ['POST', '/api/v57/reground'],
    ['POST', '/api/jobs/submit'],
    ['POST', '/api/jobs/JOB-90001/advance'],
  ] as const;

  for (const [method, routePath] of retiredChecks) {
    const res = await fetch(`${baseUrl}${routePath}`, {
      method,
      headers: { Cookie: cookie, Origin: baseUrl, 'Content-Type': 'application/json' },
      body: method === 'POST' ? '{}' : undefined,
    });
    assert.equal(res.status, 404, `Expected 404 for retired ${method} ${routePath}`);
    const payload = (await res.json()) as { code?: string };
    assert.equal(payload.code, 'ENDPOINT_RETIRED');
  }

  // 2. Async LoRA training + polling via GET /api/onprem/phase4/jobs/:jobId
  const trainRes = await fetch(`${baseUrl}/api/onprem/phase4/train`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: baseUrl },
    body: JSON.stringify({
      baseModel: 'qwen2.5-coder:7b',
      outputName: 'panini-phase4-int',
      dataset: [{ instruction: 'Ping', output: 'Pong' }],
      loraRank: 16,
      epochs: 2,
      quantization: 'Q4_K_M',
      waitForCompletion: false,
    }),
  });
  assert.equal(trainRes.status, 202);
  const trainJson = (await trainRes.json()) as { ok: boolean; job: { jobId: string } };
  assert.equal(trainJson.ok, true);

  let finalTrainJob: { status: string; result?: Record<string, unknown> } | undefined;
  for (let i = 0; i < 40; i += 1) {
    await new Promise((r) => setTimeout(r, 50));
    const pollRes = await fetch(`${baseUrl}/api/onprem/phase4/jobs/${trainJson.job.jobId}`, {
      headers: { Cookie: cookie },
    });
    assert.equal(pollRes.status, 200);
    const pollJson = (await pollRes.json()) as {
      ok: boolean;
      job: { status: string; result?: Record<string, unknown> };
    };
    finalTrainJob = pollJson.job;
    if (finalTrainJob.status === 'completed' || finalTrainJob.status === 'failed') {
      break;
    }
  }
  assert.equal(finalTrainJob?.status, 'completed');
  assert.equal(finalTrainJob?.result?.step, 2);
  assert.equal(finalTrainJob?.result?.loss, 0.31);
  assert.equal(finalTrainJob?.result?.mergedDir, '/models/lora-adapters/panini-phase4-int/merged');

  // 3. Export GGUF & register in Ollama
  const exportRes = await fetch(`${baseUrl}/api/onprem/phase4/export-gguf`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: baseUrl },
    body: JSON.stringify({
      modelName: 'panini-phase4-int',
      adapterPath: 'panini-phase4-int/merged',
      quantization: 'Q4_K_M',
      registerInOllama: true,
    }),
  });
  assert.equal(exportRes.status, 200);
  const exportJson = (await exportRes.json()) as {
    ok: boolean;
    job: { status: string; result?: { ollama_registered?: boolean; gguf_file?: string } };
  };
  assert.equal(exportJson.ok, true);
  assert.equal(exportJson.job.status, 'completed');
  assert.equal(exportJson.job.result?.ollama_registered, true);
  assert.match(exportJson.job.result?.gguf_file || '', /panini-phase4-int-q4_k_m\.gguf/);

  // 4. CUDA GPU missing fails cleanly instead of faking training
  failNextWithNoCuda = true;
  const cudaFailRes = await fetch(`${baseUrl}/api/onprem/phase4/train`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: baseUrl },
    body: JSON.stringify({
      baseModel: 'qwen2.5-coder:7b',
      outputName: 'panini-no-cuda',
      dataset: [{ instruction: 'Ping', output: 'Pong' }],
      waitForCompletion: true,
    }),
  });
  assert.equal(cudaFailRes.status, 200);
  const cudaFailJson = (await cudaFailRes.json()) as { job: { status: string; error?: string } };
  assert.equal(cudaFailJson.job.status, 'failed');
  assert.match(cudaFailJson.job.error || '', /CUDA GPU is required/i);

  // 5. Live Evaluation + Real SQLite Telemetry & /api/jobs
  const evalRes = await fetch(`${baseUrl}/api/onprem/phase4/eval`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: baseUrl },
    body: JSON.stringify({ targetModel: 'qwen2.5-coder:7b' }),
  });
  assert.equal(evalRes.status, 200);
  const evalJson = (await evalRes.json()) as {
    ok: boolean;
    evalRun: { evalId: string; totalChecks: number; accuracyPct: number };
  };
  assert.equal(evalJson.ok, true);
  assert.ok(evalJson.evalRun.totalChecks >= 2);

  const telemetryRes = await fetch(`${baseUrl}/api/onprem/phase4/telemetry`, {
    headers: { Cookie: cookie },
  });
  assert.equal(telemetryRes.status, 200);
  const telemetryJson = (await telemetryRes.json()) as {
    ok: boolean;
    summary: { totalGpuJobs: number; failedGpuJobs: number; completedGpuJobs: number };
    evalRuns: Array<{ evalId: string }>;
  };
  assert.equal(telemetryJson.ok, true);
  assert.ok(telemetryJson.summary.totalGpuJobs >= 3);
  assert.equal(telemetryJson.summary.failedGpuJobs, 1);
  assert.equal(telemetryJson.summary.completedGpuJobs, 2);
  assert.ok(telemetryJson.evalRuns.some((r) => r.evalId === evalJson.evalRun.evalId));

  const jobsRes = await fetch(`${baseUrl}/api/jobs`, { headers: { Cookie: cookie } });
  assert.equal(jobsRes.status, 200);
  const jobsJson = (await jobsRes.json()) as { ok: boolean; jobs: Array<{ jobId: string }> };
  assert.ok(jobsJson.jobs.some((j) => j.jobId === trainJson.job.jobId));
});
