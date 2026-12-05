export type Phase3GpuJobType =
  | 'image_flux1'
  | 'video_ltx'
  | 'audio_kokoro_tts'
  | 'audio_whisper_stt'
  | 'audio_musicgen';

export type Phase3ModalityLabel = 'Image' | 'Video' | 'Music' | 'TTS' | 'STT';

export interface Phase3OfflineErrorInfo {
  modality: Phase3ModalityLabel;
  jobType?: Phase3GpuJobType;
  message: string;
  endpointHint?: string;
  remedialCommand: string;
}

export interface Phase3JobRecord {
  jobId: string;
  jobType: Phase3GpuJobType | 'lora_unsloth_train' | 'gguf_export';
  status: 'queued' | 'evicting_vram' | 'running' | 'completed' | 'failed';
  targetPool: string;
  targetReplicaUrl: string;
  modelName: string;
  vramEvicted: boolean;
  payload: Record<string, unknown>;
  result?: Record<string, unknown>;
  error?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ComfyArtifactSpec {
  filename: string;
  subfolder: string;
  type: 'output' | 'temp' | 'input';
  mimeType: string;
}

const ALLOWED_ARTIFACT_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/mpeg',
  'audio/ogg',
  'audio/flac',
]);

export function isValidPhase3JobId(jobId: string): boolean {
  return /^[A-Za-z0-9_-]{4,64}$/.test(jobId.trim());
}

export function buildPhase3ArtifactUrl(jobId: string): string {
  const clean = jobId.trim();
  if (!isValidPhase3JobId(clean)) {
    throw new Error('Invalid Phase 3 job ID for artifact URL construction.');
  }
  return `/api/onprem/phase3/artifacts/${encodeURIComponent(clean)}`;
}

export function sanitizeComfyArtifactField(
  value: unknown,
  field: 'filename' | 'subfolder' | 'type'
): string {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (field === 'type') {
    if (!raw || raw === 'output') return 'output';
    if (raw === 'temp' || raw === 'input') return raw;
    throw new Error(`Unsupported ComfyUI artifact folder type: ${raw}`);
  }
  if (field === 'subfolder') {
    if (!raw) return '';
    if (
      raw.includes('..') ||
      raw.includes('\\') ||
      raw.startsWith('/') ||
      /[\x00-\x1f\x7f?#&]/.test(raw) ||
      !/^[A-Za-z0-9._/-]{1,160}$/.test(raw)
    ) {
      throw new Error(`Unsafe ComfyUI artifact subfolder: ${raw}`);
    }
    return raw;
  }
  if (
    !raw ||
    raw.includes('..') ||
    raw.includes('/') ||
    raw.includes('\\') ||
    /[\x00-\x1f\x7f?#&]/.test(raw) ||
    !/^[A-Za-z0-9._-]{1,180}$/.test(raw)
  ) {
    throw new Error(`Unsafe ComfyUI artifact filename: ${raw || '(empty)'}`);
  }
  return raw;
}

export function inferMimeTypeFromFilename(
  filename: string,
  fallback: 'image/png' | 'video/mp4' | 'audio/wav'
): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.mp4')) return 'video/mp4';
  if (lower.endsWith('.webm')) return 'video/webm';
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.ogg')) return 'audio/ogg';
  if (lower.endsWith('.flac')) return 'audio/flac';
  return fallback;
}

export function assertAllowedArtifactMimeType(
  contentType: string | null | undefined,
  fallbackMimeType: string
): string {
  const base = (contentType || '').split(';')[0].trim().toLowerCase();
  if (base && ALLOWED_ARTIFACT_MIME_TYPES.has(base)) {
    return base === 'audio/x-wav' || base === 'audio/wave' ? 'audio/wav' : base;
  }
  const fallbackBase = fallbackMimeType.split(';')[0].trim().toLowerCase();
  if (ALLOWED_ARTIFACT_MIME_TYPES.has(fallbackBase)) {
    return fallbackBase;
  }
  throw new Error(`Blocked unsafe artifact MIME type: ${contentType || fallbackMimeType}`);
}

export function sanitizeAudioArtifactPath(artifactPath: unknown): string | null {
  if (typeof artifactPath !== 'string') return null;
  const trimmed = artifactPath.trim();
  if (!/^\/artifacts\/[A-Za-z0-9_.-]{4,100}$/.test(trimmed) || trimmed.includes('..')) {
    return null;
  }
  return trimmed;
}

export function isAllowedReplicaOrigin(
  candidateUrl: string,
  allowlistedReplicaUrls: string[]
): boolean {
  let candidateOrigin: string;
  try {
    const parsed = new URL(candidateUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    candidateOrigin = parsed.origin;
  } catch {
    return false;
  }
  return allowlistedReplicaUrls.some((allowed) => {
    try {
      const parsedAllowed = new URL(allowed);
      return parsedAllowed.origin === candidateOrigin;
    } catch {
      return false;
    }
  });
}

export function extractComfyUiArtifactSpec(
  historyPayload: unknown,
  promptId: string,
  jobType: 'image_flux1' | 'video_ltx'
): ComfyArtifactSpec | null {
  if (!historyPayload || typeof historyPayload !== 'object') return null;
  const root = historyPayload as Record<string, unknown>;
  const entryRaw =
    root[promptId] && typeof root[promptId] === 'object'
      ? (root[promptId] as Record<string, unknown>)
      : root.outputs && typeof root.outputs === 'object'
      ? root
      : null;

  if (!entryRaw) return null;

  const statusObj =
    entryRaw.status && typeof entryRaw.status === 'object'
      ? (entryRaw.status as Record<string, unknown>)
      : null;
  if (statusObj?.status_str === 'error') {
    throw new Error(
      `ComfyUI execution failed for prompt ${promptId}: ${JSON.stringify(statusObj.messages || 'execution error')}`
    );
  }

  const outputs =
    entryRaw.outputs && typeof entryRaw.outputs === 'object'
      ? (entryRaw.outputs as Record<string, unknown>)
      : null;
  if (!outputs) return null;

  const fallbackMime = jobType === 'video_ltx' ? 'video/mp4' : 'image/png';
  const candidateKeys =
    jobType === 'video_ltx' ? (['gifs', 'videos', 'images'] as const) : (['images'] as const);

  for (const nodeOut of Object.values(outputs)) {
    if (!nodeOut || typeof nodeOut !== 'object') continue;
    const nodeObj = nodeOut as Record<string, unknown>;
    for (const key of candidateKeys) {
      const list = nodeObj[key];
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        if (typeof rec.filename !== 'string' || !rec.filename.trim()) continue;
        const filename = sanitizeComfyArtifactField(rec.filename, 'filename');
        const subfolder = sanitizeComfyArtifactField(rec.subfolder ?? '', 'subfolder');
        const type = sanitizeComfyArtifactField(rec.type ?? 'output', 'type') as
          | 'output'
          | 'temp'
          | 'input';
        return {
          filename,
          subfolder,
          type,
          mimeType: inferMimeTypeFromFilename(filename, fallbackMime),
        };
      }
    }
  }
  return null;
}

export function decodeAudioBase64OrDataUrl(input: string): Uint8Array | null {
  const trimmed = (input || '').trim();
  if (!trimmed) return null;
  const b64 = trimmed.startsWith('data:') ? trimmed.split(',', 2)[1] || '' : trimmed;
  if (!b64 || !/^[A-Za-z0-9+/=\r\n]+$/.test(b64)) return null;
  const cleanB64 = b64.replace(/\s+/g, '');
  const binary = atob(cleanB64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function formatPhase3OfflineError(
  modality: Phase3ModalityLabel,
  rawError: string,
  jobType?: Phase3GpuJobType
): Phase3OfflineErrorInfo {
  const clean = (rawError || '').trim() || `Local ${modality} worker is unreachable.`;
  const workerLabel =
    modality === 'Image' || modality === 'Video'
      ? 'ComfyUI GPU worker (FLUX.1-schnell / LTX-Video)'
      : modality === 'Music'
      ? 'Local MusicGen worker container (facebook/musicgen-small)'
      : 'Local Audio worker (Kokoro-82M TTS / faster-whisper STT)';

  return {
    modality,
    jobType,
    message: `${workerLabel} unavailable: ${clean}`,
    remedialCommand:
      modality === 'Music'
        ? './scripts/bootstrap-models.sh && docker compose up -d music-worker'
        : modality === 'Image' || modality === 'Video'
        ? './scripts/bootstrap-models.sh && docker compose up -d comfyui-gpu'
        : './scripts/bootstrap-models.sh && docker compose up -d audio-worker',
  };
}

export function describePhase3JobStatus(
  status: Phase3JobRecord['status'],
  jobType: Phase3GpuJobType
): string {
  const targetName =
    jobType === 'image_flux1'
      ? 'FLUX.1-schnell (ComfyUI)'
      : jobType === 'video_ltx'
      ? 'LTX-Video (ComfyUI)'
      : jobType === 'audio_musicgen'
      ? 'MusicGen-Small (Audio)'
      : jobType === 'audio_kokoro_tts'
      ? 'Kokoro-82M TTS'
      : 'faster-whisper STT';

  switch (status) {
    case 'queued':
      return `Queued for ${targetName}…`;
    case 'evicting_vram':
      return `Evicting LLM VRAM cleanly before running ${targetName}…`;
    case 'running':
      return `Executing on ${targetName}…`;
    case 'completed':
      return `${targetName} completed.`;
    case 'failed':
      return `${targetName} failed.`;
  }
}

export async function submitAndPollPhase3Job(input: {
  jobType: Phase3GpuJobType;
  payload: Record<string, unknown>;
  waitForCompletion?: boolean;
  pollIntervalMs?: number;
  timeoutMs?: number;
  onStatus?: (job: Phase3JobRecord) => void;
  fetchImpl?: typeof fetch;
}): Promise<Phase3JobRecord> {
  const fetchFn = input.fetchImpl || fetch;
  const pollIntervalMs = Math.max(25, input.pollIntervalMs ?? 350);
  const timeoutMs = Math.max(1000, input.timeoutMs ?? 180_000);
  const startedAt = Date.now();

  const submitRes = await fetchFn('/api/onprem/phase3/jobs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jobType: input.jobType,
      payload: input.payload,
      waitForCompletion: input.waitForCompletion === true,
    }),
  });

  const submitJson = (await submitRes.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    job?: Phase3JobRecord;
  };

  if (!submitRes.ok || !submitJson.ok || !submitJson.job) {
    throw new Error(submitJson.error || `Phase 3 job submission returned HTTP ${submitRes.status}.`);
  }

  let currentJob = submitJson.job;
  input.onStatus?.(currentJob);

  while (
    currentJob.status !== 'completed' &&
    currentJob.status !== 'failed'
  ) {
    if (Date.now() - startedAt > timeoutMs) {
      throw new Error(`Timed out waiting for Phase 3 job ${currentJob.jobId} (${input.jobType}).`);
    }
    await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
    const pollRes = await fetchFn(`/api/onprem/phase3/jobs/${encodeURIComponent(currentJob.jobId)}`);
    const pollJson = (await pollRes.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
      job?: Phase3JobRecord;
    };
    if (!pollRes.ok || !pollJson.ok || !pollJson.job) {
      throw new Error(
        pollJson.error || `Failed to poll Phase 3 job ${currentJob.jobId} (HTTP ${pollRes.status}).`
      );
    }
    currentJob = pollJson.job;
    input.onStatus?.(currentJob);
  }

  if (currentJob.status === 'failed') {
    throw new Error(currentJob.error || `Phase 3 job ${currentJob.jobId} failed.`);
  }

  return currentJob;
}
