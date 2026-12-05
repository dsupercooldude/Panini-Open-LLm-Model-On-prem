import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertAllowedArtifactMimeType,
  buildPhase3ArtifactUrl,
  decodeAudioBase64OrDataUrl,
  describePhase3JobStatus,
  extractComfyUiArtifactSpec,
  formatPhase3OfflineError,
  inferMimeTypeFromFilename,
  isAllowedReplicaOrigin,
  isValidPhase3JobId,
  sanitizeAudioArtifactPath,
  sanitizeComfyArtifactField,
  submitAndPollPhase3Job,
} from './phase3MultimodalRuntime';

test('isValidPhase3JobId and buildPhase3ArtifactUrl validate job identifiers safely', () => {
  assert.equal(isValidPhase3JobId('ONPREM-1A2B3C4D'), true);
  assert.equal(isValidPhase3JobId('job_1234'), true);
  assert.equal(isValidPhase3JobId('../etc/passwd'), false);
  assert.equal(isValidPhase3JobId('a'), false);
  assert.equal(isValidPhase3JobId('job?foo=bar'), false);

  assert.equal(buildPhase3ArtifactUrl('ONPREM-A1B2C3D4'), '/api/onprem/phase3/artifacts/ONPREM-A1B2C3D4');
  assert.throws(() => buildPhase3ArtifactUrl('../../evil'), /Invalid Phase 3 job ID/);
});

test('sanitizeComfyArtifactField blocks directory traversal and control characters', () => {
  assert.equal(sanitizeComfyArtifactField('panini_flux1_00001_.png', 'filename'), 'panini_flux1_00001_.png');
  assert.equal(sanitizeComfyArtifactField('batch_01/sub', 'subfolder'), 'batch_01/sub');
  assert.equal(sanitizeComfyArtifactField('', 'subfolder'), '');
  assert.equal(sanitizeComfyArtifactField('output', 'type'), 'output');
  assert.equal(sanitizeComfyArtifactField('temp', 'type'), 'temp');

  assert.throws(() => sanitizeComfyArtifactField('../secret.png', 'filename'), /Unsafe ComfyUI/);
  assert.throws(() => sanitizeComfyArtifactField('dir/file.png', 'filename'), /Unsafe ComfyUI/);
  assert.throws(() => sanitizeComfyArtifactField('..', 'subfolder'), /Unsafe ComfyUI/);
  assert.throws(() => sanitizeComfyArtifactField('/abs/path', 'subfolder'), /Unsafe ComfyUI/);
  assert.throws(() => sanitizeComfyArtifactField('evil', 'type'), /Unsupported ComfyUI/);
});

test('inferMimeTypeFromFilename and assertAllowedArtifactMimeType enforce safe media MIME types', () => {
  assert.equal(inferMimeTypeFromFilename('frame.png', 'image/png'), 'image/png');
  assert.equal(inferMimeTypeFromFilename('clip.MP4', 'video/mp4'), 'video/mp4');
  assert.equal(inferMimeTypeFromFilename('song.wav', 'audio/wav'), 'audio/wav');
  assert.equal(inferMimeTypeFromFilename('unknown.bin', 'image/png'), 'image/png');

  assert.equal(assertAllowedArtifactMimeType('image/png; charset=binary', 'image/png'), 'image/png');
  assert.equal(assertAllowedArtifactMimeType('audio/x-wav', 'audio/wav'), 'audio/wav');
  assert.equal(assertAllowedArtifactMimeType(undefined, 'video/mp4'), 'video/mp4');
  assert.throws(
    () => assertAllowedArtifactMimeType('text/html', 'application/javascript'),
    /Blocked unsafe artifact MIME type/
  );
});

test('sanitizeAudioArtifactPath and isAllowedReplicaOrigin prevent SSRF and path escapes', () => {
  assert.equal(sanitizeAudioArtifactPath('/artifacts/music_123.wav'), '/artifacts/music_123.wav');
  assert.equal(sanitizeAudioArtifactPath('/artifacts/../../etc/passwd'), null);
  assert.equal(sanitizeAudioArtifactPath('https://evil.example/a.wav'), null);
  assert.equal(sanitizeAudioArtifactPath('/other/file.wav'), null);

  assert.equal(
    isAllowedReplicaOrigin('http://127.0.0.1:8188', ['http://127.0.0.1:8188/', 'http://comfyui-gpu:8188']),
    true
  );
  assert.equal(isAllowedReplicaOrigin('http://169.254.169.254', ['http://127.0.0.1:8188']), false);
  assert.equal(isAllowedReplicaOrigin('file:///etc/passwd', ['http://127.0.0.1:8188']), false);
});

test('extractComfyUiArtifactSpec resolves FLUX images, LTX videos, and ComfyUI execution errors', () => {
  const fluxSpec = extractComfyUiArtifactSpec(
    {
      'prompt-1': {
        outputs: {
          '7': {
            images: [{ filename: 'panini_flux1_00001_.png', subfolder: '', type: 'output' }],
          },
        },
      },
    },
    'prompt-1',
    'image_flux1'
  );
  assert.deepEqual(fluxSpec, {
    filename: 'panini_flux1_00001_.png',
    subfolder: '',
    type: 'output',
    mimeType: 'image/png',
  });

  const videoSpec = extractComfyUiArtifactSpec(
    {
      'prompt-2': {
        outputs: {
          '9': {
            gifs: [{ filename: 'panini_ltx_00001.mp4', subfolder: 'video', type: 'output' }],
          },
        },
      },
    },
    'prompt-2',
    'video_ltx'
  );
  assert.deepEqual(videoSpec, {
    filename: 'panini_ltx_00001.mp4',
    subfolder: 'video',
    type: 'output',
    mimeType: 'video/mp4',
  });

  assert.equal(extractComfyUiArtifactSpec({}, 'missing', 'image_flux1'), null);
  assert.throws(
    () =>
      extractComfyUiArtifactSpec(
        { 'prompt-err': { status: { status_str: 'error', messages: ['OOM'] } } },
        'prompt-err',
        'image_flux1'
      ),
    /ComfyUI execution failed/
  );
});

test('decodeAudioBase64OrDataUrl, describePhase3JobStatus, and formatPhase3OfflineError behave deterministically', () => {
  const bytes = decodeAudioBase64OrDataUrl('data:audio/wav;base64,UklGRg==');
  assert.ok(bytes);
  assert.equal(String.fromCharCode(...bytes), 'RIFF');
  assert.equal(decodeAudioBase64OrDataUrl('not valid base64!!'), null);

  assert.match(describePhase3JobStatus('evicting_vram', 'image_flux1'), /Evicting LLM VRAM/);
  assert.match(describePhase3JobStatus('running', 'audio_musicgen'), /MusicGen-Small/);

  const offline = formatPhase3OfflineError('Music', 'ECONNREFUSED 127.0.0.1:8005', 'audio_musicgen');
  assert.match(offline.message, /MusicGen worker container/);
  assert.match(offline.remedialCommand, /docker compose up -d music-worker/);
});

test('submitAndPollPhase3Job polls async Phase 3 statuses through completion and surfaces job failures', async () => {
  let pollStep = 0;
  const seenStatuses: string[] = [];
  const mockFetch: typeof fetch = async (input) => {
    const url = String(input);
    if (url === '/api/onprem/phase3/jobs') {
      return new Response(
        JSON.stringify({
          ok: true,
          job: {
            jobId: 'ONPREM-POLL1',
            jobType: 'image_flux1',
            status: 'queued',
            targetPool: 'media_gpu',
            targetReplicaUrl: 'http://127.0.0.1:8188',
            modelName: 'flux1-schnell-fp8.safetensors',
            vramEvicted: false,
            payload: {},
            createdAt: '2026-01-01T00:00:00Z',
            updatedAt: '2026-01-01T00:00:00Z',
          },
        }),
        { status: 202, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url === '/api/onprem/phase3/jobs/ONPREM-POLL1') {
      pollStep += 1;
      const status: 'queued' | 'evicting_vram' | 'running' | 'completed' =
        pollStep === 1 ? 'evicting_vram' : pollStep === 2 ? 'running' : 'completed';
      return new Response(
        JSON.stringify({
          ok: true,
          job: {
            jobId: 'ONPREM-POLL1',
            jobType: 'image_flux1',
            status,
            targetPool: 'media_gpu',
            targetReplicaUrl: 'http://127.0.0.1:8188',
            modelName: 'flux1-schnell-fp8.safetensors',
            vramEvicted: true,
            payload: {},
            result: status === 'completed' ? { artifactUrl: '/api/onprem/phase3/artifacts/ONPREM-POLL1' } : undefined,
            createdAt: '2026-01-01T00:00:00Z',
            updatedAt: '2026-01-01T00:00:01Z',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(JSON.stringify({ ok: false, error: 'unexpected url' }), { status: 404 });
  };

  const completed = await submitAndPollPhase3Job({
    jobType: 'image_flux1',
    payload: { prompt: 'Observatory dome' },
    pollIntervalMs: 25,
    onStatus: (job) => seenStatuses.push(job.status),
    fetchImpl: mockFetch,
  });

  assert.equal(completed.status, 'completed');
  assert.deepEqual(seenStatuses, ['queued', 'evicting_vram', 'running', 'completed']);

  await assert.rejects(
    () =>
      submitAndPollPhase3Job({
        jobType: 'audio_musicgen',
        payload: { prompt: 'Synth' },
        pollIntervalMs: 25,
        fetchImpl: async () =>
          new Response(
            JSON.stringify({
              ok: true,
              job: {
                jobId: 'ONPREM-FAIL1',
                jobType: 'audio_musicgen',
                status: 'failed',
                targetPool: 'music_worker',
                targetReplicaUrl: 'http://127.0.0.1:8005',
                modelName: 'facebook/musicgen-small',
                vramEvicted: true,
                payload: {},
                error: 'MusicGen worker offline',
                createdAt: '2026-01-01T00:00:00Z',
                updatedAt: '2026-01-01T00:00:00Z',
              },
            }),
            { status: 202 }
          ),
      }),
    /MusicGen worker offline/
  );
});
