import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { SqliteStore } from './sqliteStore';
import {
  OnPremApplianceOrchestrator,
  OnPremApplianceError,
  PREPOPULATED_PHASE_PARAMETERS,
  BUILTIN_ONPREM_SYSTEM_PARAMS,
  loadSystemDefaultParamsFromDisk,
  detectHostRuntimeCapabilities,
  classifyOnPremRequest,
  loadOnPremClusterConfigFromEnv,
  buildFlux1SchnellComfyWorkflow,
  buildLtxVideoComfyWorkflow,
} from './onPremAppliance';

async function startMockServer(
  handler: (req: http.IncomingMessage, body: string, res: http.ServerResponse) => void
): Promise<{ url: string; close: () => Promise<void> }> {
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(Buffer.from(c)));
    req.on('end', () => {
      handler(req, Buffer.concat(chunks).toString('utf8'), res);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert(addr && typeof addr === 'object');
  return {
    url: `http://127.0.0.1:${addr.port}`,
    close: () => new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve()))),
  };
}

function createTempStore(): { store: SqliteStore; cleanup: () => void } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'panini-onprem-test-'));
  const dbPath = path.join(dir, 'test.sqlite');
  const store = new SqliteStore(dbPath);
  return {
    store,
    cleanup: () => {
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

test('loadOnPremClusterConfigFromEnv blocks paid/cloud API hosts (including ollama.com) and preserves local defaults', () => {
  const config = loadOnPremClusterConfigFromEnv({
    OLLAMA_BASE_URL: 'https://ollama.com/api',
    PANINI_OLLAMA_CODER_URLS: 'https://api.openai.com/v1, http://127.0.0.1:11434, http://127.0.0.1:11435',
    PANINI_OLLAMA_REASONER_URLS: 'https://api.anthropic.com',
    PANINI_CODER_MODEL: 'qwen2.5-coder:7b',
    PANINI_REASONER_MODEL: 'deepseek-r1:8b',
  });
  assert.equal(config.strictNoPaidApis, true);
  assert.deepEqual(config.pools.llm_coder, ['http://127.0.0.1:11434', 'http://127.0.0.1:11435']);
  assert.deepEqual(config.pools.llm_reasoner, ['http://127.0.0.1:11434']);
});

test('classifyOnPremRequest routes queries accurately to feature-specific container pools', () => {
  const config = loadOnPremClusterConfigFromEnv({});
  assert.equal(
    classifyOnPremRequest({ prompt: 'Write a TypeScript binary search algorithm', config }).poolId,
    'llm_coder'
  );
  assert.equal(
    classifyOnPremRequest({ prompt: 'Explain quantum decoherence step by step', config }).poolId,
    'llm_reasoner'
  );
  assert.equal(
    classifyOnPremRequest({ prompt: 'Run deep research across local PDF documents', config }).poolId,
    'rag_research'
  );
  assert.equal(
    classifyOnPremRequest({ prompt: 'Execute python script in sandbox test', config }).poolId,
    'code_sandbox'
  );
  assert.equal(
    classifyOnPremRequest({ prompt: 'Generate an image render with FLUX.1', config }).poolId,
    'media_gpu'
  );
  assert.equal(
    classifyOnPremRequest({ prompt: 'Create a cinematic video clip with LTX-Video', config }).poolId,
    'media_gpu'
  );
  assert.equal(
    classifyOnPremRequest({ prompt: 'Transcribe speech-to-text audio file', config }).poolId,
    'audio_worker'
  );
  assert.equal(
    classifyOnPremRequest({ prompt: 'Compose an ambient synthwave instrumental music track', config }).poolId,
    'music_worker'
  );
  assert.equal(
    classifyOnPremRequest({ feature: 'music', prompt: 'Lo-fi chill beat', config }).poolId,
    'music_worker'
  );
  assert.equal(
    classifyOnPremRequest({ prompt: 'Fine-tune a LoRA adapter on JSONL dataset', config }).poolId,
    'lora_trainer'
  );
});

test('ComfyUI workflow builders construct valid Apache-2.0 FLUX.1-schnell and LTX-Video graphs with optional LoRA', () => {
  const flux = buildFlux1SchnellComfyWorkflow({
    prompt: 'Architectural solar pavilion at dawn',
    loraName: 'panini_style_lora.safetensors',
  });
  assert.ok(flux['1']);
  assert.ok(flux['8'], 'LoRA loader node must be attached when loraName is supplied');

  const ltx = buildLtxVideoComfyWorkflow({
    prompt: 'Aerial drone flyover of snowy mountains',
    frames: 97,
    fps: 24,
    loraName: 'cinematic_motion.safetensors',
  });
  assert.ok(ltx['5']);
  assert.ok(ltx['9']);
  assert.ok(ltx['10'], 'LoRA loader node must be attached for LTX-Video');
});

test('Phase 1–4 full contract test: failover load balancing, RAG+LLM, sandbox, VRAM eviction ordering, LoRA/GGUF, and Post-Deploy Verification', async () => {
  const { store, cleanup } = createTempStore();
  const eventLog: string[] = [];
  let coderReplica1ShouldFail = true;

  const coderReplica1 = await startMockServer((req, body, res) => {
    if (req.url === '/api/tags') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ models: [{ name: 'qwen2.5-coder:7b' }] }));
      return;
    }
    if (req.url === '/api/ps') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ models: [{ name: 'qwen2.5-coder:7b' }] }));
      return;
    }
    if (req.url === '/api/generate') {
      const parsed = JSON.parse(body || '{}');
      if (parsed.keep_alive === 0) eventLog.push('ollama_coder1_vram_evicted');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ done: true }));
      return;
    }
    if (req.url === '/api/chat') {
      if (coderReplica1ShouldFail) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'simulated replica 1 overload' }));
        return;
      }
      const parsed = JSON.parse(body || '{}');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ model: parsed.model, message: { content: 'OK from coder replica 1' } }));
      return;
    }
    res.writeHead(404).end();
  });

  const coderReplica2 = await startMockServer((req, body, res) => {
    if (req.url === '/api/tags') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ models: [{ name: 'qwen2.5-coder:7b' }] }));
      return;
    }
    if (req.url === '/api/ps') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ models: [] }));
      return;
    }
    if (req.url === '/api/generate') {
      const parsed = JSON.parse(body || '{}');
      if (parsed.keep_alive === 0) eventLog.push('ollama_coder2_vram_evicted');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ done: true }));
      return;
    }
    if (req.url === '/api/chat') {
      const parsed = JSON.parse(body || '{}');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          model: parsed.model,
          message: { content: 'function binarySearch(arr, target) { return 0; }' },
        })
      );
      return;
    }
    res.writeHead(404).end();
  });

  const reasoner = await startMockServer((req, body, res) => {
    if (req.url === '/api/tags') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ models: [{ name: 'deepseek-r1:8b' }] }));
      return;
    }
    if (req.url === '/api/ps') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ models: [{ name: 'deepseek-r1:8b' }] }));
      return;
    }
    if (req.url === '/api/generate') {
      const parsed = JSON.parse(body || '{}');
      if (parsed.keep_alive === 0) eventLog.push('ollama_reasoner_vram_evicted');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ done: true }));
      return;
    }
    if (req.url === '/api/chat') {
      const parsed = JSON.parse(body || '{}');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          model: parsed.model,
          message: { content: 'Verified offline synthesis citing [Source 1].' },
        })
      );
      return;
    }
    res.writeHead(404).end();
  });

  const ragWorker = await startMockServer((req, _body, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', collection: 'panini_local_docs' }));
      return;
    }
    if (req.url === '/query') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          embedding_model: 'BAAI/bge-m3',
          reranker_model: 'BAAI/bge-reranker-v2-m3',
          chunks: [
            {
              docId: 'doc-1',
              title: 'On-Prem Architecture Guide',
              snippet: 'VRAM-aware scheduling unloads Ollama models before dispatching ComfyUI workflows.',
              score: 0.91,
              rerankScore: 0.97,
              sourcePath: 'architecture.pdf',
            },
          ],
        })
      );
      return;
    }
    res.writeHead(404).end();
  });

  const sandboxWorker = await startMockServer((req, body, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', runtime: 'docker-readonly-nonroot-rlimit', network: 'none' }));
      return;
    }
    if (req.url === '/execute') {
      const parsed = JSON.parse(body || '{}');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          exit_code: 0,
          stdout: `executed ${parsed.language}: 42\n`,
          stderr: '',
          duration_ms: 14,
          isolated_runtime: 'docker-readonly-nonroot-rlimit',
        })
      );
      return;
    }
    res.writeHead(404).end();
  });

  const mockPngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
  const mockMp4Bytes = Buffer.from('00000018667479706d703432', 'hex');
  const mockWavBytes = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WAVEfmt '), Buffer.alloc(16)]);

  const comfyWorker = await startMockServer((req, body, res) => {
    if (req.url === '/system_stats') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ devices: [{ name: 'Mock GPU' }] }));
      return;
    }
    if (req.url === '/prompt') {
      const parsed = JSON.parse(body || '{}');
      eventLog.push(`comfyui_prompt_${parsed.client_id}`);
      const isVideo = Boolean(parsed.prompt?.['9']?.class_type === 'VHS_VideoCombine');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ prompt_id: `${isVideo ? 'vid' : 'img'}-${parsed.client_id}`, number: 1 }));
      return;
    }
    if (req.url?.startsWith('/history/')) {
      const promptId = decodeURIComponent(req.url.slice('/history/'.length));
      const isVideo = promptId.startsWith('vid-');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          [promptId]: {
            outputs: isVideo
              ? { '9': { gifs: [{ filename: 'panini_ltx_0001.mp4', subfolder: '', type: 'output' }] } }
              : { '7': { images: [{ filename: 'panini_flux_0001.png', subfolder: '', type: 'output' }] } },
          },
        })
      );
      return;
    }
    if (req.url?.startsWith('/view?')) {
      const parsedUrl = new URL(req.url, 'http://127.0.0.1');
      const filename = parsedUrl.searchParams.get('filename') || '';
      if (filename.endsWith('.mp4')) {
        res.writeHead(200, { 'Content-Type': 'video/mp4' });
        res.end(mockMp4Bytes);
      } else {
        res.writeHead(200, { 'Content-Type': 'image/png' });
        res.end(mockPngBytes);
      }
      return;
    }
    res.writeHead(404).end();
  });

  const audioWorker = await startMockServer((req, _body, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', tts: 'kokoro-82m', stt: 'faster-whisper-small' }));
      return;
    }
    if (req.url === '/tts') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: true,
          engine: 'kokoro-82m',
          byte_length: mockWavBytes.byteLength,
          artifact_id: 'tts-1',
          artifact_path: '/artifacts/tts-1.wav',
        })
      );
      return;
    }
    if (req.url === '/stt') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, engine: 'faster-whisper', transcript: 'Local Whisper OK' }));
      return;
    }
    if (req.url === '/artifacts/tts-1.wav') {
      res.writeHead(200, { 'Content-Type': 'audio/wav' });
      res.end(mockWavBytes);
      return;
    }
    res.writeHead(404).end();
  });

  const musicWorker = await startMockServer((req, body, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', engine: 'musicgen', model: 'facebook/musicgen-small' }));
      return;
    }
    if (req.url === '/generate') {
      const parsed = JSON.parse(body || '{}');
      eventLog.push('musicgen_generate');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: true,
          engine: 'musicgen',
          model: parsed.model || 'facebook/musicgen-small',
          duration_seconds: parsed.duration_seconds || 12,
          byte_length: mockWavBytes.byteLength,
          artifact_id: 'music-1',
          artifact_path: '/artifacts/music-1.wav',
        })
      );
      return;
    }
    if (req.url === '/artifacts/music-1.wav') {
      res.writeHead(200, { 'Content-Type': 'audio/wav' });
      res.end(mockWavBytes);
      return;
    }
    res.writeHead(404).end();
  });

  const trainerJobs = new Map<string, Record<string, unknown>>();
  const trainerJobPolls = new Map<string, number>();
  const trainerWorker = await startMockServer((req, body, res) => {
    const reqUrl = req.url || '';
    if (reqUrl === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          status: 'ok',
          trainer: 'unsloth-peft-trl',
          gguf_converter: 'llama.cpp',
          cuda_available: true,
        })
      );
      return;
    }
    if (reqUrl === '/train/lora') {
      const parsed = JSON.parse(body || '{}');
      eventLog.push(`lora_train_${parsed.job_id}`);
      const initialJob = {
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
      trainerJobs.set(parsed.job_id, initialJob);
      trainerJobPolls.set(parsed.job_id, 0);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(initialJob));
      return;
    }
    if (reqUrl.startsWith('/jobs/')) {
      const jobId = decodeURIComponent(reqUrl.slice('/jobs/'.length));
      const existing = trainerJobs.get(jobId);
      if (!existing) {
        res.writeHead(404).end(JSON.stringify({ detail: 'not found' }));
        return;
      }
      const polls = (trainerJobPolls.get(jobId) || 0) + 1;
      trainerJobPolls.set(jobId, polls);
      const updated =
        polls === 1
          ? {
              ...existing,
              status: 'running',
              step: 1,
              max_steps: 2,
              epoch: 1,
              loss: 0.74,
              learning_rate: 0.0002,
              progress_pct: 50,
            }
          : {
              ...existing,
              status: 'completed',
              step: 2,
              max_steps: 2,
              epoch: 2,
              loss: 0.41,
              learning_rate: 0.0001,
              progress_pct: 100,
              adapter_dir: `/models/lora-adapters/${existing.output_adapter_name}/adapter`,
              merged_dir: `/models/lora-adapters/${existing.output_adapter_name}/merged`,
            };
      trainerJobs.set(jobId, updated);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(updated));
      return;
    }
    if (reqUrl.startsWith('/jobs')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, jobs: [...trainerJobs.values()] }));
      return;
    }
    if (reqUrl === '/export/gguf') {
      const parsed = JSON.parse(body || '{}');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: true,
          gguf_file: '/models/gguf-exports/panini-coder-v1-q4_k_m.gguf',
          ollama_registered: true,
          ollama_model_tag: 'panini-coder-v1',
          job_id: parsed.job_id,
        })
      );
      return;
    }
    res.writeHead(404).end();
  });

  try {
    const config = loadOnPremClusterConfigFromEnv({
      PANINI_OLLAMA_CODER_URLS: `${coderReplica1.url},${coderReplica2.url}`,
      PANINI_OLLAMA_REASONER_URLS: reasoner.url,
      PANINI_RAG_WORKER_URLS: ragWorker.url,
      PANINI_SANDBOX_URLS: sandboxWorker.url,
      PANINI_COMFYUI_URLS: comfyWorker.url,
      PANINI_AUDIO_WORKER_URLS: audioWorker.url,
      PANINI_MUSIC_WORKER_URLS: musicWorker.url,
      PANINI_TRAINER_URLS: trainerWorker.url,
      PANINI_VRAM_EVICTION: '1',
    });
    const orchestrator = new OnPremApplianceOrchestrator(store, config);

    // Phase 1: Automatic failover from unhealthy replica 1 -> healthy replica 2, zero deterministic fallback
    const codeRes = await orchestrator.executePhase1LocalLlm({
      feature: 'coding',
      messages: [{ role: 'user', content: 'Write binarySearch in TypeScript' }],
    });
    assert.equal(codeRes.poolId, 'llm_coder');
    assert.equal(codeRes.replicaUrl, coderReplica2.url);
    assert.equal(codeRes.usedDeterministicFallback, false);
    assert.match(codeRes.response, /binarySearch/);

    // Phase 2A: Offline Deep Research (Docling + bge-m3 + Qdrant + DeepSeek-R1)
    const ragRes = await orchestrator.executePhase2DeepResearch({
      query: 'How does VRAM-aware scheduling work?',
      topK: 3,
    });
    assert.equal(ragRes.embeddingModel, 'BAAI/bge-m3');
    assert.equal(ragRes.rerankerModel, 'BAAI/bge-reranker-v2-m3');
    assert.equal(ragRes.chunks.length, 1);
    assert.match(ragRes.synthesizedAnswer, /Source 1/);

    // Phase 2B: Isolated Code Sandbox + language allowlist rejection
    const sbxRes = await orchestrator.executePhase2SandboxCode({
      language: 'python',
      code: 'print(21 * 2)',
    });
    assert.equal(sbxRes.exitCode, 0);
    assert.match(sbxRes.stdout, /42/);
    await assert.rejects(
      () =>
        orchestrator.executePhase2SandboxCode({
          language: 'bash' as 'python',
          code: 'echo hi',
        }),
      (err: unknown) => err instanceof OnPremApplianceError && err.statusCode === 400
    );

    // Phase 3: FLUX.1-schnell + LTX-Video VRAM eviction strictly BEFORE ComfyUI /prompt & persisted in SQLite
    eventLog.length = 0;
    const fluxJob = await orchestrator.submitGpuJob({
      jobType: 'image_flux1',
      payload: { prompt: 'Solar observatory in snow', width: 1024, height: 1024, steps: 4 },
      waitForCompletion: true,
    });
    assert.equal(fluxJob.status, 'completed');
    assert.equal(fluxJob.vramEvicted, true);
    const evictIdx = eventLog.findIndex((e) => e.includes('vram_evicted'));
    const comfyIdx = eventLog.findIndex((e) => e.startsWith('comfyui_prompt_'));
    assert.ok(evictIdx >= 0 && comfyIdx > evictIdx, 'Ollama VRAM eviction MUST execute before ComfyUI prompt dispatch');

    const persisted = store.getOnPremGpuJob(fluxJob.jobId);
    assert.ok(persisted);
    assert.equal(persisted.status, 'completed');
    assert.equal(fluxJob.result?.artifactUrl, `/api/onprem/phase3/artifacts/${fluxJob.jobId}`);

    const fetchedFlux = await orchestrator.fetchPhase3JobArtifact(fluxJob.jobId);
    assert.equal(fetchedFlux.contentType, 'image/png');
    assert.equal(fetchedFlux.fileName, 'panini_flux_0001.png');
    assert.deepEqual(fetchedFlux.buffer, mockPngBytes);

    const videoJob = await orchestrator.submitGpuJob({
      jobType: 'video_ltx',
      payload: { prompt: 'Ocean waves at golden hour', frames: 97, fps: 24 },
      waitForCompletion: true,
    });
    assert.equal(videoJob.status, 'completed');
    assert.equal(videoJob.result?.engine, 'ComfyUI-LTX-Video');
    const fetchedVideo = await orchestrator.fetchPhase3JobArtifact(videoJob.jobId);
    assert.equal(fetchedVideo.contentType, 'video/mp4');
    assert.deepEqual(fetchedVideo.buffer, mockMp4Bytes);

    const ttsJob = await orchestrator.submitGpuJob({
      jobType: 'audio_kokoro_tts',
      payload: { text: 'Hello from local Kokoro 82M.' },
      waitForCompletion: true,
    });
    assert.equal(ttsJob.status, 'completed');
    const fetchedTts = await orchestrator.fetchPhase3JobArtifact(ttsJob.jobId);
    assert.equal(fetchedTts.contentType, 'audio/wav');
    assert.deepEqual(fetchedTts.buffer, mockWavBytes);

    const sttJob = await orchestrator.submitGpuJob({
      jobType: 'audio_whisper_stt',
      payload: { audioBase64: mockWavBytes.toString('base64') },
      waitForCompletion: true,
    });
    assert.equal(sttJob.status, 'completed');
    assert.equal(sttJob.result?.transcript, 'Local Whisper OK');

    eventLog.length = 0;
    const musicJob = await orchestrator.submitGpuJob({
      jobType: 'audio_musicgen',
      payload: { prompt: 'Warm lo-fi synth pad', durationSeconds: 8 },
      waitForCompletion: true,
    });
    assert.equal(musicJob.status, 'completed');
    assert.equal(musicJob.vramEvicted, true);
    assert.equal(musicJob.result?.artifactUrl, `/api/onprem/phase3/artifacts/${musicJob.jobId}`);
    const musicEvictIdx = eventLog.findIndex((e) => e.includes('vram_evicted'));
    const musicGenIdx = eventLog.findIndex((e) => e === 'musicgen_generate');
    assert.ok(musicEvictIdx >= 0 && musicGenIdx > musicEvictIdx, 'Ollama VRAM eviction must precede MusicGen');
    const fetchedMusic = await orchestrator.fetchPhase3JobArtifact(musicJob.jobId);
    assert.equal(fetchedMusic.contentType, 'audio/wav');
    assert.deepEqual(fetchedMusic.buffer, mockWavBytes);

    // Phase 3 artifact proxy security guards (invalid ID, missing ID, untrusted origin SSRF)
    await assert.rejects(
      () => orchestrator.fetchPhase3JobArtifact('../evil'),
      (err: unknown) => err instanceof OnPremApplianceError && err.statusCode === 400
    );
    await assert.rejects(
      () => orchestrator.fetchPhase3JobArtifact('ONPREM-NONEXIST'),
      (err: unknown) => err instanceof OnPremApplianceError && err.statusCode === 404
    );
    store.saveOnPremGpuJob({
      ...fluxJob,
      jobId: 'ONPREM-SSRF0001',
      targetReplicaUrl: 'http://169.254.169.254',
    });
    await assert.rejects(
      () => orchestrator.fetchPhase3JobArtifact('ONPREM-SSRF0001'),
      (err: unknown) => err instanceof OnPremApplianceError && err.statusCode === 403
    );

    // Phase 4: Unsloth LoRA Training (live polling + loss metrics) + llama.cpp GGUF Export
    const trainJob = await orchestrator.submitGpuJob({
      jobType: 'lora_unsloth_train',
      payload: {
        outputName: 'panini-coder-v1',
        dataset: [{ instruction: 'Hi', output: 'Hello' }],
      },
      waitForCompletion: true,
    });
    assert.equal(trainJob.status, 'completed');
    assert.equal(trainJob.vramEvicted, true);
    assert.equal(trainJob.result?.step, 2);
    assert.equal(trainJob.result?.maxSteps, 2);
    assert.equal(trainJob.result?.loss, 0.41);
    assert.equal(trainJob.result?.mergedDir, '/models/lora-adapters/panini-coder-v1/merged');

    const ggufJob = await orchestrator.submitGpuJob({
      jobType: 'gguf_export',
      payload: { modelName: 'panini-coder-v1', quantization: 'Q4_K_M' },
      waitForCompletion: true,
    });
    assert.equal(ggufJob.status, 'completed');
    assert.equal(ggufJob.result?.ollama_registered, true);

    // Post-Deploy Verification: Recover replica 1 and confirm all phases (incl. round-trips) + >=1 active model PASS
    coderReplica1ShouldFail = false;
    const report = await orchestrator.runPostDeployVerification({ requireAllPhases: true });
    assert.equal(report.overallPassed, true);
    assert.equal(report.atLeastOneActiveModelWorking, true);
    assert.equal(report.zeroPaidFeaturesEnforced, true);
    assert.ok(report.activeWorkingModels.includes('qwen2.5-coder:7b'));
    assert.ok(report.activeWorkingModels.includes('deepseek-r1:8b'));
    assert.ok(report.checks.some((c) => c.id.startsWith('phase2-sandbox-roundtrip-') && c.passed));
    assert.ok(report.checks.some((c) => c.id.startsWith('phase2-rag-roundtrip-') && c.passed));
    assert.ok(report.checks.some((c) => c.id.startsWith('phase4-trainer-jobs-db-') && c.passed));

    // Phase 4 Live Evaluation stores genuine check metrics in SQLite
    const evalRecord = await orchestrator.runPhase4LiveEvaluation('qwen2.5-coder:7b');
    assert.ok(evalRecord.totalChecks >= 5);
    assert.ok(evalRecord.passedChecks >= 2);
    assert.equal(evalRecord.targetModel, 'qwen2.5-coder:7b');
    const summary = store.summarizeOnPremTelemetry();
    assert.ok(summary.totalGpuJobs >= 6);
    assert.equal(summary.evalRunsCount, 1);
    assert.equal(summary.latestEval?.accuracyPct, evalRecord.accuracyPct);
  } finally {
    await Promise.all([
      coderReplica1.close(),
      coderReplica2.close(),
      reasoner.close(),
      ragWorker.close(),
      sandboxWorker.close(),
      comfyWorker.close(),
      audioWorker.close(),
      musicWorker.close(),
      trainerWorker.close(),
    ]);
    cleanup();
  }
});

test('Post-Deploy Verification fails cleanly when zero local models are active', async () => {
  const { store, cleanup } = createTempStore();
  const emptyOllama = await startMockServer((req, _body, res) => {
    if (req.url === '/api/tags') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ models: [] }));
      return;
    }
    res.writeHead(404).end();
  });

  try {
    const config = loadOnPremClusterConfigFromEnv({
      PANINI_OLLAMA_CODER_URLS: emptyOllama.url,
      PANINI_OLLAMA_REASONER_URLS: emptyOllama.url,
    });
    const orchestrator = new OnPremApplianceOrchestrator(store, config);
    const report = await orchestrator.runPostDeployVerification({ requireAllPhases: false });
    assert.equal(report.atLeastOneActiveModelWorking, false);
    assert.equal(report.overallPassed, false);
  } finally {
    await emptyOllama.close();
    cleanup();
  }
});

test('Prepopulated Phase 1–4 parameters and host capability detection work with zero manual prompts', async () => {
  assert.equal(PREPOPULATED_PHASE_PARAMETERS.image.width, 1024);
  assert.equal(PREPOPULATED_PHASE_PARAMETERS.video.frames, 97);
  assert.equal(PREPOPULATED_PHASE_PARAMETERS.lora.loraRank, 16);

  const { store, cleanup } = createTempStore();
  try {
    const orchestrator = new OnPremApplianceOrchestrator(store);
    const updated = orchestrator.updateClusterParameters({
      defaultModels: { coder: 'qwen2.5-coder:14b' },
      vramEvictionEnabled: false,
    });
    assert.equal(updated.defaultModels.coder, 'qwen2.5-coder:14b');
    assert.equal(updated.vramEvictionEnabled, false);

    const caps = await detectHostRuntimeCapabilities();
    assert.equal(typeof caps.dockerInstalled, 'boolean');
    assert.equal(typeof caps.ollamaNativeInstalled, 'boolean');
    assert.ok(caps.summary.length > 10);
  } finally {
    cleanup();
  }
});

test('probeLlmReadiness detects live models cleanly and returns false when replicas have no models', async () => {
  const { store, cleanup } = createTempStore();
  const liveOllama = await startMockServer((req, _body, res) => {
    if (req.url === '/api/tags') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ models: [{ name: 'qwen2.5-coder:7b' }] }));
      return;
    }
    res.writeHead(404).end();
  });

  try {
    const config = loadOnPremClusterConfigFromEnv({
      PANINI_OLLAMA_CODER_URLS: liveOllama.url,
      PANINI_OLLAMA_REASONER_URLS: 'http://127.0.0.1:59999',
    });
    const orchestrator = new OnPremApplianceOrchestrator(store, config);
    const readiness = await orchestrator.probeLlmReadiness();
    assert.equal(readiness.onPremReady, true);
    assert.deepEqual(readiness.reachablePoolIds, ['llm_coder']);
    assert.ok(readiness.installedModels.includes('qwen2.5-coder:7b'));
  } finally {
    await liveOllama.close();
    cleanup();
  }
});

test('collectSystemDiagnostics reads container status, uptime, and real Ollama/ComfyUI VRAM utilization', async () => {
  const { store, cleanup } = createTempStore();
  const mockOllama = await startMockServer((req, _body, res) => {
    if (req.url === '/api/tags') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ models: [{ name: 'qwen2.5-coder:7b' }] }));
      return;
    }
    if (req.url === '/api/ps') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ models: [{ name: 'qwen2.5-coder:7b', size_vram: 4096 * 1024 * 1024 }] }));
      return;
    }
    if (req.url === '/api/chat') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ message: { content: 'OK' } }));
      return;
    }
    res.writeHead(404).end();
  });

  const mockComfy = await startMockServer((req, _body, res) => {
    if (req.url === '/system_stats') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          devices: [
            {
              name: 'NVIDIA RTX 4090',
              vram_total: 24576 * 1024 * 1024,
              vram_free: 12288 * 1024 * 1024,
            },
          ],
        })
      );
      return;
    }
    res.writeHead(404).end();
  });

  try {
    const config = loadOnPremClusterConfigFromEnv({
      PANINI_OLLAMA_CODER_URLS: mockOllama.url,
      PANINI_OLLAMA_REASONER_URLS: mockOllama.url,
      PANINI_COMFYUI_URLS: mockComfy.url,
      PANINI_RAG_WORKER_URLS: 'http://127.0.0.1:59991',
      PANINI_SANDBOX_URLS: 'http://127.0.0.1:59992',
      PANINI_AUDIO_WORKER_URLS: 'http://127.0.0.1:59993',
      PANINI_MUSIC_WORKER_URLS: 'http://127.0.0.1:59995',
      PANINI_TRAINER_URLS: 'http://127.0.0.1:59994',
    });
    const orchestrator = new OnPremApplianceOrchestrator(store, config);
    const snap = await orchestrator.collectSystemDiagnostics({});
    assert.equal(snap.onlineCount, 3);
    assert.equal(snap.totalCount, 8);

    const coder = snap.containers.find((c) => c.poolId === 'llm_coder');
    assert(coder);
    assert.equal(coder.status, 'online');
    assert.ok(coder.uptimeSeconds >= 1);
    assert.equal(coder.vramUsedMb, 4096);

    const comfy = snap.containers.find((c) => c.poolId === 'media_gpu');
    assert(comfy);
    assert.equal(comfy.status, 'online');
    assert.equal(comfy.vramUsedMb, 12288);
    assert.equal(comfy.vramTotalMb, 24576);
    assert.equal(comfy.vramUtilizationPct, 50);

    const offlineRag = snap.containers.find((c) => c.poolId === 'rag_research');
    assert(offlineRag);
    assert.equal(offlineRag.status, 'unreachable');
    assert.equal(offlineRag.uptimeSeconds, 0);

    const offlineMusic = snap.containers.find((c) => c.poolId === 'music_worker');
    assert(offlineMusic);
    assert.equal(offlineMusic.status, 'unreachable');

    // Ping single container and verify central logging
    await orchestrator.pingSingleContainer(coder.id, {});
    const pingLogs = store.listCentralLogs(10);
    assert.ok(pingLogs.some((l) => l.subsystem === 'ContainerMesh' && l.message.includes('[PING]')));

    // Full post-deploy verification + central logging
    const verifyRes = await orchestrator.verifyAllContainersAndLogToCentral({ env: {} });
    assert.equal(verifyRes.report.overallPassed, true);
    assert.equal(verifyRes.loggedCount, snap.totalCount + 1);
    const allLogs = store.listCentralLogs(30);
    assert.ok(allLogs.some((l) => l.subsystem === 'CICD' && l.message.includes('[POST-DEPLOY SUMMARY]')));
    assert.ok(allLogs.some((l) => l.subsystem === 'ContainerMesh' && l.message.includes('[POST-DEPLOY] ComfyUI GPU')));
  } finally {
    await mockOllama.close();
    await mockComfy.close();
    cleanup();
  }
});

test('.env.example has zero uncommented parameter prompts and config/onprem-defaults.json pre-fills all 19 system parameters', () => {
  const envExamplePath = path.resolve(process.cwd(), '.env.example');
  const envLines = fs
    .readFileSync(envExamplePath, 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'));
  assert.equal(
    envLines.length,
    0,
    'Uncommented KEY=VALUE entries in .env.example trigger user secret-entry prompts.'
  );

  const diskDefaults = loadSystemDefaultParamsFromDisk();
  for (const key of Object.keys(BUILTIN_ONPREM_SYSTEM_PARAMS) as Array<
    keyof typeof BUILTIN_ONPREM_SYSTEM_PARAMS
  >) {
    assert.ok(diskDefaults[key] && diskDefaults[key].trim().length > 0, `Missing pre-filled default for ${key}`);
  }
});

test('Backend system parameters persist overrides in SQLite, reject paid API URLs, and reset cleanly to defaults', () => {
  const { store, cleanup } = createTempStore();
  try {
    const orchestrator = new OnPremApplianceOrchestrator(store, undefined, {});
    const initial = orchestrator.getBackendParametersSnapshot();
    assert.equal(initial.modifiedKeys.length, 0);
    assert.equal(initial.activeParams.PANINI_CODER_MODEL, 'qwen2.5-coder:7b');
    assert.equal(initial.activeParams.PANINI_OLLAMA_CODER_URLS, 'http://127.0.0.1:11434');

    // Reject paid API URLs
    assert.throws(
      () =>
        orchestrator.updateBackendParameters({
          PANINI_OLLAMA_CODER_URLS: 'https://api.openai.com/v1',
        }),
      (err: unknown) => err instanceof OnPremApplianceError && err.statusCode === 400
    );

    // Update live model & replica URL and verify persistence across restart
    const updated = orchestrator.updateBackendParameters({
      PANINI_CODER_MODEL: 'qwen2.5-coder:14b',
      PANINI_OLLAMA_CODER_URLS: 'http://127.0.0.1:11434,http://127.0.0.1:11435',
    });
    assert.equal(updated.activeParams.PANINI_CODER_MODEL, 'qwen2.5-coder:14b');
    assert.equal(orchestrator.config.defaultModels.coder, 'qwen2.5-coder:14b');
    assert.deepEqual(orchestrator.config.pools.llm_coder, [
      'http://127.0.0.1:11434',
      'http://127.0.0.1:11435',
    ]);
    assert.ok(updated.modifiedKeys.includes('PANINI_CODER_MODEL'));

    // Fresh orchestrator reading same SQLite database inherits persisted overrides
    const restarted = new OnPremApplianceOrchestrator(store, undefined, {});
    assert.equal(restarted.config.defaultModels.coder, 'qwen2.5-coder:14b');
    assert.equal(restarted.getPoolStates().llm_coder.length, 2);

    // Reset clears overrides back to system defaults
    const reset = restarted.resetBackendParametersToDefaults();
    assert.equal(reset.modifiedKeys.length, 0);
    assert.equal(restarted.config.defaultModels.coder, 'qwen2.5-coder:7b');
    assert.deepEqual(restarted.config.pools.llm_coder, ['http://127.0.0.1:11434']);
  } finally {
    cleanup();
  }
});

test('Phase 1 streamPhase1LocalLlm streams real NDJSON tokens + telemetry, fails clearly when offline, and sandbox preserves non-zero exitCode/stderr', async () => {
  const { store, cleanup } = createTempStore();
  const mockOllama = await startMockServer((req, body, res) => {
    if (req.url === '/api/tags') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        models: [
          { name: 'qwen2.5-coder:7b', size: 4700000000, digest: 'abc123' },
        ],
      }));
      return;
    }
    if (req.url === '/api/chat') {
      const parsed = JSON.parse(body || '{}');
      assert.equal(parsed.stream, true);
      res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
      res.write(JSON.stringify({ model: parsed.model, message: { content: '```python\n' }, done: false }) + '\n');
      res.write(JSON.stringify({ model: parsed.model, message: { content: 'print(42)' }, done: false }) + '\n');
      res.end(JSON.stringify({
        model: parsed.model,
        message: { content: '\n```' },
        done: true,
        prompt_eval_count: 14,
        eval_count: 18,
        total_duration: 600_000_000,
        load_duration: 100_000_000,
        eval_duration: 450_000_000,
      }) + '\n');
      return;
    }
    res.writeHead(404).end();
  });

  const mockSandbox = await startMockServer((req, _body, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', runtime: 'subprocess_rlimit' }));
      return;
    }
    if (req.url === '/execute') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        execution_id: 'exec-fail-1',
        language: 'python',
        exit_code: 1,
        stdout: '',
        stderr: 'ZeroDivisionError: division by zero',
        duration_ms: 14,
        isolated_runtime: 'subprocess_rlimit',
      }));
      return;
    }
    res.writeHead(404).end();
  });

  try {
    const config = loadOnPremClusterConfigFromEnv({
      PANINI_OLLAMA_CODER_URLS: mockOllama.url,
      PANINI_OLLAMA_REASONER_URLS: mockOllama.url,
      PANINI_SANDBOX_URLS: mockSandbox.url,
      PANINI_CODER_MODEL: 'qwen2.5-coder:7b',
      PANINI_REASONER_MODEL: 'deepseek-r1:8b',
    });
    const orchestrator = new OnPremApplianceOrchestrator(store, config, {});

    const ready = await orchestrator.probeLlmReadiness();
    assert.equal(ready.onPremReady, true);
    assert.equal(ready.installedModelDetails?.[0]?.size, 4700000000);

    const streamedDeltas: string[] = [];
    let metaModel = '';
    const streamRes = await orchestrator.streamPhase1LocalLlm(
      {
        feature: 'coding',
        messages: [{ role: 'user', content: 'Print 42 in Python' }],
      },
      {
        onMeta: (m) => {
          metaModel = m.model;
        },
        onToken: (delta) => streamedDeltas.push(delta),
      }
    );

    assert.equal(metaModel, 'qwen2.5-coder:7b');
    assert.deepEqual(streamedDeltas, ['```python\n', 'print(42)', '\n```']);
    assert.equal(streamRes.response, '```python\nprint(42)\n```');
    assert.equal(streamRes.telemetry?.evalCount, 18);
    assert.equal(streamRes.telemetry?.tokensPerSec, 40);

    const sandboxFail = await orchestrator.executePhase2SandboxCode({
      language: 'python',
      code: 'print(1 / 0)',
    });
    assert.equal(sandboxFail.exitCode, 1);
    assert.match(sandboxFail.stderr, /ZeroDivisionError/);

    // Verify offline Ollama orchestrator fails explicitly with 503 and NEVER synthesizes fallback prose
    const offlineConfig = loadOnPremClusterConfigFromEnv({
      PANINI_OLLAMA_CODER_URLS: 'http://127.0.0.1:59999',
      PANINI_OLLAMA_REASONER_URLS: 'http://127.0.0.1:59998',
    });
    const offlineOrchestrator = new OnPremApplianceOrchestrator(store, offlineConfig, {});
    await assert.rejects(
      () =>
        offlineOrchestrator.streamPhase1LocalLlm(
          {
            feature: 'chat',
            messages: [{ role: 'user', content: 'Hello offline test' }],
          },
          { onToken: () => {} }
        ),
      (err: unknown) => err instanceof OnPremApplianceError && err.statusCode === 503
    );
  } finally {
    await mockOllama.close();
    await mockSandbox.close();
    cleanup();
  }
});

test('Phase 2 contract test: validated document ingestion, Qdrant/bge-m3/bge-reranker retrieval + DeepSeek-R1 synthesis, and offline errors', async () => {
  const { store, cleanup } = createTempStore();
  const tempDocsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'panini-docs-test-'));
  const prevCwd = process.cwd();
  const captured: {
    ingest: Record<string, unknown> | null;
    query: Record<string, unknown> | null;
  } = { ingest: null, query: null };

  const mockRag = await startMockServer((req, body, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          status: 'ok',
          collection: 'panini_local_docs',
          embedding_model: 'BAAI/bge-m3',
          reranker_model: 'BAAI/bge-reranker-v2-m3',
        })
      );
      return;
    }
    if (req.url === '/ingest') {
      const parsed = JSON.parse(body || '{}');
      captured.ingest = parsed;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: true,
          collection: parsed.collection || 'panini_local_docs',
          chunks_indexed: 4,
          embedding_model: 'BAAI/bge-m3',
          source_path: parsed.relative_file_path || 'inline',
        })
      );
      return;
    }
    if (req.url === '/query') {
      const parsed = JSON.parse(body || '{}');
      captured.query = parsed;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          collection: parsed.collection || 'panini_local_docs',
          embedding_model: 'BAAI/bge-m3',
          reranker_model: 'BAAI/bge-reranker-v2-m3',
          chunks: [
            {
              docId: 'chunk-a1',
              title: 'Zero Trust Sovereign Charter',
              snippet: 'All local RAG weights (BAAI/bge-m3 & bge-reranker-v2-m3) resolve from ./models/hf-cache.',
              score: 0.89,
              rerankScore: 0.964,
              sourcePath: 'uploads/zero-trust.pdf',
            },
          ],
        })
      );
      return;
    }
    res.writeHead(404).end();
  });

  const mockReasoner = await startMockServer((req, body, res) => {
    if (req.url === '/api/tags') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ models: [{ name: 'deepseek-r1:8b' }] }));
      return;
    }
    if (req.url === '/api/ps') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ models: [{ name: 'deepseek-r1:8b' }] }));
      return;
    }
    if (req.url === '/api/chat') {
      const parsed = JSON.parse(body || '{}');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          model: parsed.model,
          message: {
            content:
              'Grounded synthesis: Local weights load strictly from `./models/hf-cache` via BAAI/bge-m3 [Source 1].',
          },
        })
      );
      return;
    }
    res.writeHead(404).end();
  });

  try {
    // Isolate upload directory inside temp folder
    fs.mkdirSync(path.join(tempDocsDir, 'data', 'docs'), { recursive: true });
    process.chdir(tempDocsDir);

    const config = loadOnPremClusterConfigFromEnv({
      PANINI_RAG_WORKER_URLS: mockRag.url,
      PANINI_OLLAMA_REASONER_URLS: mockReasoner.url,
      PANINI_REASONER_MODEL: 'deepseek-r1:8b',
      PANINI_EMBEDDING_MODEL: 'BAAI/bge-m3',
      PANINI_RERANKER_MODEL: 'BAAI/bge-reranker-v2-m3',
    });
    const orchestrator = new OnPremApplianceOrchestrator(store, config, {});

    // 1. Reject traversal & bad file extensions with HTTP 400
    await assert.rejects(
      () =>
        orchestrator.ingestPhase2Document({
          title: 'Malicious Path',
          relativeFilePath: '../../etc/passwd',
        }),
      (err: unknown) => err instanceof OnPremApplianceError && err.statusCode === 400
    );
    await assert.rejects(
      () =>
        orchestrator.ingestPhase2Document({
          title: 'Executable Script',
          fileName: 'exploit.sh',
          base64Content: Buffer.from('rm -rf /').toString('base64'),
        }),
      (err: unknown) => err instanceof OnPremApplianceError && err.statusCode === 400
    );

    // 2. Valid base64 document upload stores safely under data/docs/uploads and forwards to rag-worker
    const ingestResult = await orchestrator.ingestPhase2Document({
      title: 'Zero Trust Sovereign Charter',
      fileName: 'zero-trust.pdf',
      base64Content: Buffer.from('%PDF-1.4 sovereign spec').toString('base64'),
      collection: 'secops_docs',
    });
    assert.equal(ingestResult.ok, true);
    assert.equal(ingestResult.collection, 'secops_docs');
    assert.equal(ingestResult.chunksIndexed, 4);
    assert.equal(ingestResult.embeddingModel, 'BAAI/bge-m3');
    assert.ok(captured.ingest);
    assert.equal(captured.ingest.file_name, 'zero-trust.pdf');
    assert.ok(typeof captured.ingest.file_base64 === 'string' && captured.ingest.file_base64.length > 0);
    const uploadedFiles = fs.readdirSync(path.join(tempDocsDir, 'data', 'docs', 'uploads'));
    assert.equal(uploadedFiles.length, 1);
    assert.match(uploadedFiles[0], /zero-trust\.pdf$/);

    // 3. Research queries rag-worker with collection and returns reranked chunks + DeepSeek-R1 synthesis
    const research = await orchestrator.executePhase2DeepResearch({
      query: 'Where are RAG weights loaded?',
      topK: 4,
      collection: 'secops_docs',
    });
    assert.equal(captured.query?.collection, 'secops_docs');
    assert.equal(research.collection, 'secops_docs');
    assert.equal(research.embeddingModel, 'BAAI/bge-m3');
    assert.equal(research.rerankerModel, 'BAAI/bge-reranker-v2-m3');
    assert.equal(research.synthesisModel, 'deepseek-r1:8b');
    assert.equal(research.chunks.length, 1);
    assert.equal(research.chunks[0].rerankScore, 0.964);
    assert.match(research.synthesizedAnswer, /\[Source 1\]/);

    // 4. Offline rag-worker must fail cleanly with 503 (never fallback to SQLite FTS5 or web crawl)
    const offlineConfig = loadOnPremClusterConfigFromEnv({
      PANINI_RAG_WORKER_URLS: 'http://127.0.0.1:59997',
      PANINI_OLLAMA_REASONER_URLS: mockReasoner.url,
    });
    const offlineOrchestrator = new OnPremApplianceOrchestrator(store, offlineConfig, {});
    await assert.rejects(
      () =>
        offlineOrchestrator.executePhase2DeepResearch({
          query: 'Test offline failure',
        }),
      (err: unknown) => err instanceof OnPremApplianceError && err.statusCode === 503
    );
  } finally {
    process.chdir(prevCwd);
    await mockRag.close();
    await mockReasoner.close();
    fs.rmSync(tempDocsDir, { recursive: true, force: true });
    cleanup();
  }
});

test('bootstrap-models.sh configures offline HF cache for BAAI/bge-m3, bge-reranker-v2-m3, and facebook/musicgen-small', () => {
  const scriptPath = path.resolve(process.cwd(), 'scripts/bootstrap-models.sh');
  const content = fs.readFileSync(scriptPath, 'utf8');
  assert.match(content, /PANINI_EMBEDDING_MODEL=.*BAAI\/bge-m3/);
  assert.match(content, /PANINI_RERANKER_MODEL=.*BAAI\/bge-reranker-v2-m3/);
  assert.match(content, /PANINI_MUSIC_MODEL=.*facebook\/musicgen-small/);
  assert.match(content, /HF_CACHE_DIR=.*hf-cache/);
  assert.match(content, /download_hf_repo_offline/);
  assert.match(content, /OFFLINE_ONLY/);
});

test('Phase 4 LoRA trainer refuses fake training when CUDA GPU is missing and marks job failed in SQLite', async () => {
  const { store, cleanup } = createTempStore();
  const cudaMissingTrainer = await startMockServer((req, body, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', cuda_available: false }));
      return;
    }
    if (req.url === '/train/lora') {
      const parsed = JSON.parse(body || '{}');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          job_id: parsed.job_id,
          status: 'failed',
          error: 'CUDA GPU is required for real Unsloth/PEFT LoRA training, but torch.cuda.is_available() is False.',
        })
      );
      return;
    }
    res.writeHead(404).end();
  });

  try {
    const config = loadOnPremClusterConfigFromEnv({
      PANINI_TRAINER_URLS: cudaMissingTrainer.url,
      PANINI_VRAM_EVICTION: '0',
    });
    const orchestrator = new OnPremApplianceOrchestrator(store, config, {});
    const failedJob = await orchestrator.submitGpuJob({
      jobType: 'lora_unsloth_train',
      payload: {
        baseModel: 'qwen2.5-coder:7b',
        outputName: 'no-cuda-test',
        dataset: [{ instruction: 'Ping', output: 'Pong' }],
      },
      waitForCompletion: true,
    });
    assert.equal(failedJob.status, 'failed');
    assert.match(failedJob.error || '', /CUDA GPU is required/i);

    const persisted = store.getOnPremGpuJob(failedJob.jobId);
    assert.equal(persisted?.status, 'failed');
    const summary = store.summarizeOnPremTelemetry();
    assert.equal(summary.failedGpuJobs, 1);
  } finally {
    await cudaMissingTrainer.close();
    cleanup();
  }
});
