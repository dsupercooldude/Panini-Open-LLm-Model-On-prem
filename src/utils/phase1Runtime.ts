export interface LiveOllamaModel {
  name: string;
  model?: string;
  size?: number;
  digest?: string;
  modified_at?: string;
  poolIds?: string[];
  replicaUrls?: string[];
}

export interface Phase1StreamTelemetry {
  provider: 'ollama' | 'openai_compatible_local';
  poolId: string;
  replicaUrl: string;
  model: string;
  latencyMs: number;
  firstTokenMs?: number;
  promptTokens?: number;
  evalTokens?: number;
  tokensPerSec?: number;
  totalDurationMs?: number;
  loadDurationMs?: number;
  streamed: boolean;
}

export interface Phase1OfflineErrorInfo {
  code: string;
  message: string;
  endpointHint: string;
  setupCommands: string[];
  retryable: boolean;
}

export interface SandboxExecOutcome {
  executionId: string;
  language: 'python' | 'javascript';
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
  isolatedRuntime: string;
  replicaUrl: string;
  ranAtUtc: string;
  codeSnippet: string;
}

export interface ExtractedCodeBlock {
  id: string;
  index: number;
  languageLabel: string;
  sandboxLanguage: 'python' | 'javascript' | null;
  code: string;
}

export type ParsedSseEvent =
  | {
      type: 'meta';
      provider: 'ollama' | 'openai_compatible_local';
      poolId: string;
      replicaUrl: string;
      model: string;
    }
  | {
      type: 'token';
      delta: string;
    }
  | {
      type: 'done';
      result: {
        provider: 'ollama' | 'openai_compatible_local';
        poolId: string;
        replicaUrl: string;
        model: string;
        response: string;
        latencyMs: number;
        usedDeterministicFallback: false;
        telemetry?: {
          promptEvalCount?: number;
          evalCount?: number;
          totalDurationMs?: number;
          loadDurationMs?: number;
          evalDurationMs?: number;
          tokensPerSec?: number;
          firstTokenMs?: number;
        };
      };
    }
  | {
      type: 'error';
      code?: string;
      statusCode?: number;
      error: string;
    };

export function formatModelSizeBytes(bytes?: number): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) {
    return 'local weights';
  }
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val.toFixed(idx > 0 ? 1 : 0)} ${units[idx]}`;
}

export function parseLiveOllamaModelsPayload(input: {
  readyPayload?: {
    installedModels?: unknown;
    installedModelDetails?: unknown;
  } | null;
  llmModelsPayload?: {
    models?: unknown;
  } | null;
}): LiveOllamaModel[] {
  const byName = new Map<string, LiveOllamaModel>();

  const upsert = (entry: LiveOllamaModel) => {
    const cleanName = (entry.name || '').trim();
    if (!cleanName || /:cloud$/i.test(cleanName)) return;
    const prev = byName.get(cleanName);
    if (!prev) {
      byName.set(cleanName, {
        ...entry,
        name: cleanName,
        poolIds: entry.poolIds ? [...new Set(entry.poolIds)] : undefined,
        replicaUrls: entry.replicaUrls ? [...new Set(entry.replicaUrls)] : undefined,
      });
      return;
    }
    byName.set(cleanName, {
      ...prev,
      model: entry.model || prev.model,
      size: typeof entry.size === 'number' && entry.size > 0 ? entry.size : prev.size,
      digest: entry.digest || prev.digest,
      modified_at: entry.modified_at || prev.modified_at,
      poolIds:
        prev.poolIds || entry.poolIds
          ? [...new Set([...(prev.poolIds || []), ...(entry.poolIds || [])])]
          : undefined,
      replicaUrls:
        prev.replicaUrls || entry.replicaUrls
          ? [...new Set([...(prev.replicaUrls || []), ...(entry.replicaUrls || [])])]
          : undefined,
    });
  };

  if (Array.isArray(input.llmModelsPayload?.models)) {
    for (const raw of input.llmModelsPayload.models) {
      if (!raw || typeof raw !== 'object') continue;
      const obj = raw as Record<string, unknown>;
      const name = typeof obj.name === 'string' ? obj.name : typeof obj.model === 'string' ? obj.model : '';
      if (!name) continue;
      upsert({
        name,
        model: typeof obj.model === 'string' ? obj.model : name,
        size: typeof obj.size === 'number' ? obj.size : undefined,
        digest: typeof obj.digest === 'string' ? obj.digest : undefined,
        modified_at: typeof obj.modified_at === 'string' ? obj.modified_at : undefined,
      });
    }
  }

  if (Array.isArray(input.readyPayload?.installedModelDetails)) {
    for (const raw of input.readyPayload.installedModelDetails) {
      if (!raw || typeof raw !== 'object') continue;
      const obj = raw as Record<string, unknown>;
      const name = typeof obj.name === 'string' ? obj.name : '';
      if (!name) continue;
      upsert({
        name,
        model: typeof obj.model === 'string' ? obj.model : name,
        size: typeof obj.size === 'number' ? obj.size : undefined,
        digest: typeof obj.digest === 'string' ? obj.digest : undefined,
        modified_at: typeof obj.modified_at === 'string' ? obj.modified_at : undefined,
        poolIds: Array.isArray(obj.poolIds) ? obj.poolIds.map(String) : undefined,
        replicaUrls: Array.isArray(obj.replicaUrls) ? obj.replicaUrls.map(String) : undefined,
      });
    }
  }

  if (Array.isArray(input.readyPayload?.installedModels)) {
    for (const raw of input.readyPayload.installedModels) {
      if (typeof raw === 'string' && raw.trim()) {
        upsert({ name: raw.trim(), model: raw.trim() });
      }
    }
  }

  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function selectPreferredLiveModel(
  models: LiveOllamaModel[],
  feature: 'chat' | 'coding',
  preferredOrSaved?: string,
  configuredDefaults?: { coder?: string; reasoner?: string }
): string {
  if (models.length === 0) return '';
  if (preferredOrSaved) {
    const exact = models.find((m) => m.name === preferredOrSaved);
    if (exact) return exact.name;
  }
  const targetDefault =
    feature === 'coding' ? configuredDefaults?.coder : configuredDefaults?.reasoner;
  if (targetDefault) {
    const exactDefault = models.find((m) => m.name === targetDefault);
    if (exactDefault) return exactDefault.name;
  }
  if (feature === 'coding') {
    const coderMatch = models.find((m) => /qwen|coder|codellama/i.test(m.name));
    if (coderMatch) return coderMatch.name;
  } else {
    const reasonerMatch = models.find((m) => /deepseek|r1/i.test(m.name));
    if (reasonerMatch) return reasonerMatch.name;
  }
  return models[0].name;
}

export function parseSseEventStreamChunk(rawBuffer: string): {
  events: ParsedSseEvent[];
  remainder: string;
} {
  const normalized = rawBuffer.replace(/\r\n/g, '\n');
  const frames = normalized.split('\n\n');
  const remainder = frames.pop() ?? '';
  const events: ParsedSseEvent[] = [];

  for (const frame of frames) {
    const trimmed = frame.trim();
    if (!trimmed) continue;
    const dataLines = trimmed
      .split('\n')
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trim());
    if (dataLines.length === 0) continue;
    const jsonText = dataLines.join('\n');
    try {
      const parsed = JSON.parse(jsonText) as ParsedSseEvent;
      if (parsed && typeof parsed === 'object' && 'type' in parsed) {
        events.push(parsed);
      }
    } catch {
      // Ignore malformed SSE comment/heartbeat frames
    }
  }

  return { events, remainder };
}

export function formatPhase1OfflineError(
  status: number,
  body?: { code?: string; error?: string },
  requestedModel?: string
): Phase1OfflineErrorInfo {
  const code = body?.code || (status === 0 ? 'NETWORK_UNREACHABLE' : `HTTP_${status}`);
  const rawMessage = (body?.error || '').trim();
  const message =
    rawMessage ||
    (status === 0
      ? 'Could not reach the Panini backend server.'
      : `Local Ollama runtime is unreachable or has no loaded model (HTTP ${status}).`);

  const targetModelHint = requestedModel || 'qwen2.5-coder:7b';
  return {
    code,
    message,
    endpointHint:
      'Deterministic fallback responses are disabled in Phase 1. Chat & Coding require a live local Ollama / vLLM container.',
    setupCommands: [
      './scripts/deploy-onprem.sh   # Starts Docker stack + pulls Qwen2.5-Coder & DeepSeek-R1',
      `ollama serve && ollama pull ${targetModelHint} && ollama pull deepseek-r1:8b`,
    ],
    retryable: true,
  };
}

export function mapFenceToSandboxLanguage(
  fenceLang: string,
  preferredHint?: string
): 'python' | 'javascript' | null {
  const norm = fenceLang.trim().toLowerCase();
  if (norm === 'python' || norm === 'py' || norm === 'python3') {
    return 'python';
  }
  if (norm === 'javascript' || norm === 'js' || norm === 'mjs' || norm === 'node') {
    return 'javascript';
  }
  if (!norm && preferredHint) {
    const hint = preferredHint.trim().toLowerCase();
    if (hint.includes('python')) return 'python';
    if (hint.includes('javascript') || hint === 'js') return 'javascript';
  }
  return null;
}

export function extractExecutableCodeBlocks(
  markdown: string,
  preferredLanguageHint?: string
): ExtractedCodeBlock[] {
  const blocks: ExtractedCodeBlock[] = [];
  const regex = /```([a-zA-Z0-9_+-]*)\s*\r?\n([\s\S]*?)```/g;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = regex.exec(markdown)) !== null) {
    const rawLang = (match[1] || '').trim();
    const code = (match[2] || '').trim();
    if (!code) continue;
    const sandboxLanguage = mapFenceToSandboxLanguage(rawLang, preferredLanguageHint);
    blocks.push({
      id: `code-block-${idx}`,
      index: idx,
      languageLabel: rawLang || preferredLanguageHint || 'code',
      sandboxLanguage,
      code,
    });
    idx += 1;
  }

  return blocks;
}

export function buildSandboxFixPrompt(params: {
  originalPrompt?: string;
  language: 'python' | 'javascript';
  code: string;
  stderr: string;
  stdout?: string;
  exitCode: number;
}): string {
  const original = params.originalPrompt?.trim()
    ? `Original task:\n${params.originalPrompt.trim()}\n\n`
    : '';
  const stderrBlock = params.stderr.trim() || '(no stderr recorded)';
  const stdoutBlock = params.stdout?.trim() ? `\nStdout:\n\`\`\`\n${params.stdout.trim()}\n\`\`\`\n` : '';
  return `${original}The following ${params.language} snippet failed in the isolated container sandbox (exit code ${params.exitCode}). Identify the root cause and return a corrected, runnable \`${params.language}\` code block.\n\nCode:\n\`\`\`${params.language}\n${params.code}\n\`\`\`\n\nStderr:\n\`\`\`\n${stderrBlock}\n\`\`\`${stdoutBlock}`;
}
