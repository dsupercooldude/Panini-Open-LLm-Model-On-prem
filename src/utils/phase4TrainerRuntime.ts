export const ALLOWED_PHASE4_QUANTS = ['F16', 'Q8_0', 'Q6_K', 'Q5_K_M', 'Q4_K_M', 'Q4_0'] as const;
export type Phase4Quantization = (typeof ALLOWED_PHASE4_QUANTS)[number];

export interface Phase4DatasetExample {
  messages?: Array<{ role: string; content: string }>;
  instruction?: string;
  input?: string;
  output?: string;
  text?: string;
}

export interface Phase4NormalizedTrainPayload {
  baseModel: string;
  outputName: string;
  dataset: Phase4DatasetExample[];
  loraRank: number;
  epochs: number;
  quantization: Phase4Quantization;
}

export interface Phase4NormalizedExportPayload {
  modelName: string;
  adapterPath: string;
  quantization: Phase4Quantization;
  registerInOllama: boolean;
}

export interface Phase4LiveTrainingProgress {
  step: number;
  maxSteps: number;
  epoch: number;
  totalEpochs: number;
  loss: number | null;
  learningRate: number | null;
  progressPct: number;
  adapterDir?: string;
  mergedDir?: string;
  ggufFile?: string;
  ollamaRegistered?: boolean;
  ollamaModelTag?: string;
  phaseStatus?: string;
}

export interface Phase4OfflineErrorInfo {
  title: string;
  summary: string;
  isCudaMissing: boolean;
  isServiceOffline: boolean;
  remediationHints: string[];
}

export interface Phase4TelemetrySummary {
  totalGpuJobs: number;
  completedGpuJobs: number;
  failedGpuJobs: number;
  runningGpuJobs: number;
  loraTrainJobsCount: number;
  ggufExportJobsCount: number;
  avgJobDurationMs: number;
  lastEvalAccuracyPct: number | null;
  lastEvalPassedChecks: number;
  lastEvalTotalChecks: number;
}

const SAFE_ADAPTER_NAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{1,80}$/;
const SAFE_MODEL_NAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9._:/-]{1,160}$/;

export function normalizePhase4Quantization(raw: unknown): Phase4Quantization {
  const upper = String(raw || 'Q4_K_M').trim().toUpperCase();
  if ((ALLOWED_PHASE4_QUANTS as readonly string[]).includes(upper)) {
    return upper as Phase4Quantization;
  }
  throw new Error(
    `Unsupported quantization "${String(raw || '')}". Allowed: ${ALLOWED_PHASE4_QUANTS.join(', ')}.`
  );
}

export function isValidTrainingExample(item: unknown): item is Phase4DatasetExample {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
  const obj = item as Record<string, unknown>;
  if (Array.isArray(obj.messages) && obj.messages.length > 0) {
    return obj.messages.every(
      (m) =>
        m &&
        typeof m === 'object' &&
        typeof (m as Record<string, unknown>).role === 'string' &&
        typeof (m as Record<string, unknown>).content === 'string' &&
        String((m as Record<string, unknown>).content).trim().length > 0
    );
  }
  if (typeof obj.instruction === 'string' && obj.instruction.trim().length > 0 && typeof obj.output === 'string' && obj.output.trim().length > 0) {
    return true;
  }
  if (typeof obj.text === 'string' && obj.text.trim().length > 0) {
    return true;
  }
  return false;
}

export function parsePhase4DatasetInput(raw: string): Phase4DatasetExample[] {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error('Dataset JSON / JSONL is empty. Provide at least one valid training example.');
  }

  let parsedItems: unknown[];
  if (trimmed.startsWith('[')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch (err) {
      throw new Error(`Invalid JSON array: ${err instanceof Error ? err.message : String(err)}`);
    }
    if (!Array.isArray(parsed)) {
      throw new Error('Dataset must be a JSON array of examples or JSONL lines.');
    }
    parsedItems = parsed;
  } else {
    const lines = trimmed
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    parsedItems = lines.map((line, index) => {
      try {
        return JSON.parse(line);
      } catch (err) {
        throw new Error(
          `Invalid JSONL on line ${index + 1}: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    });
  }

  if (parsedItems.length === 0) {
    throw new Error('Dataset contains zero examples. Provide at least one example.');
  }
  if (parsedItems.length > 50000) {
    throw new Error('Dataset exceeds 50,000 examples limit.');
  }

  const invalidIdx = parsedItems.findIndex((item) => !isValidTrainingExample(item));
  if (invalidIdx >= 0) {
    throw new Error(
      `Example #${invalidIdx + 1} is invalid. Each item must contain non-empty "messages", "instruction"+"output", or "text".`
    );
  }

  return parsedItems as Phase4DatasetExample[];
}

export function validatePhase4TrainPayload(
  input: Record<string, unknown>,
  fallbackBaseModel = 'qwen2.5-coder:7b'
): Phase4NormalizedTrainPayload {
  const baseModel = String(input.baseModel || input.model || fallbackBaseModel).trim();
  if (!SAFE_MODEL_NAME_RE.test(baseModel) || baseModel.includes('..')) {
    throw new Error('Invalid baseModel identifier for LoRA fine-tuning.');
  }

  const rawOutput = String(input.outputName || input.outputAdapterName || 'panini-lora-adapter')
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, '-');
  if (!SAFE_ADAPTER_NAME_RE.test(rawOutput) || rawOutput.includes('..')) {
    throw new Error('Invalid output adapter name. Use 2-81 alphanumeric, dot, underscore, or hyphen characters.');
  }

  const rawDataset = input.dataset;
  if (!Array.isArray(rawDataset) || rawDataset.length === 0) {
    throw new Error('Provide a non-empty dataset array of valid training examples.');
  }
  if (rawDataset.length > 50000) {
    throw new Error('Dataset exceeds 50,000 examples limit.');
  }
  const invalidIdx = rawDataset.findIndex((item) => !isValidTrainingExample(item));
  if (invalidIdx >= 0) {
    throw new Error(
      `Training example #${invalidIdx + 1} is malformed. Expected "messages", "instruction"+"output", or "text".`
    );
  }

  const loraRank = Number(input.loraRank ?? 16);
  if (!Number.isInteger(loraRank) || loraRank < 4 || loraRank > 128) {
    throw new Error('loraRank must be an integer between 4 and 128.');
  }

  const epochs = Number(input.epochs ?? 2);
  if (!Number.isInteger(epochs) || epochs < 1 || epochs > 20) {
    throw new Error('epochs must be an integer between 1 and 20.');
  }

  const quantization = normalizePhase4Quantization(input.quantization ?? 'Q4_K_M');

  return {
    baseModel,
    outputName: rawOutput,
    dataset: rawDataset as Phase4DatasetExample[],
    loraRank,
    epochs,
    quantization,
  };
}

export function validatePhase4ExportGgufPayload(
  input: Record<string, unknown>,
  fallbackModelName = 'panini-lora-adapter'
): Phase4NormalizedExportPayload {
  const modelName = String(input.modelName || input.model || fallbackModelName).trim();
  if (!SAFE_MODEL_NAME_RE.test(modelName) || modelName.includes('..')) {
    throw new Error('Invalid modelName for GGUF export.');
  }

  const adapterPath = String(input.adapterPath || '').trim();
  if (adapterPath) {
    if (
      adapterPath.startsWith('/') ||
      adapterPath.includes('..') ||
      adapterPath.includes('\\') ||
      /[\0-\x1f]/.test(adapterPath)
    ) {
      throw new Error('Invalid adapterPath: must be a safe relative folder inside LORA_ADAPTER_DIR.');
    }
  }

  const quantization = normalizePhase4Quantization(input.quantization ?? 'Q4_K_M');
  const registerInOllama = input.registerInOllama !== false;

  return {
    modelName,
    adapterPath,
    quantization,
    registerInOllama,
  };
}

export function extractTrainerProgressFromJobResult(
  result?: Record<string, unknown>
): Phase4LiveTrainingProgress {
  if (!result) {
    return {
      step: 0,
      maxSteps: 0,
      epoch: 0,
      totalEpochs: 0,
      loss: null,
      learningRate: null,
      progressPct: 0,
    };
  }

  const num = (v: unknown, fallback = 0): number =>
    typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  const nullableNum = (v: unknown): number | null =>
    typeof v === 'number' && Number.isFinite(v) ? v : null;

  const step = Math.max(0, Math.round(num(result.step ?? result.current_step, 0)));
  const maxSteps = Math.max(0, Math.round(num(result.maxSteps ?? result.max_steps, 0)));
  const epoch = Math.max(0, Number(num(result.epoch ?? result.current_epoch, 0).toFixed(2)));
  const totalEpochs = Math.max(0, Math.round(num(result.totalEpochs ?? result.epochs, 0)));
  const loss = nullableNum(result.loss);
  const learningRate = nullableNum(result.learningRate ?? result.learning_rate);

  let progressPct = nullableNum(result.progressPct ?? result.progress_pct);
  if (progressPct === null) {
    if (String(result.status || '') === 'completed') {
      progressPct = 100;
    } else if (maxSteps > 0) {
      progressPct = Math.min(100, Math.round((step / maxSteps) * 100));
    } else {
      progressPct = 0;
    }
  }

  return {
    step,
    maxSteps,
    epoch,
    totalEpochs,
    loss,
    learningRate,
    progressPct: Math.max(0, Math.min(100, progressPct)),
    adapterDir: typeof result.adapterDir === 'string'
      ? result.adapterDir
      : typeof result.adapter_dir === 'string'
      ? result.adapter_dir
      : undefined,
    mergedDir: typeof result.mergedDir === 'string'
      ? result.mergedDir
      : typeof result.merged_dir === 'string'
      ? result.merged_dir
      : undefined,
    ggufFile: typeof result.ggufFile === 'string'
      ? result.ggufFile
      : typeof result.gguf_file === 'string'
      ? result.gguf_file
      : undefined,
    ollamaRegistered: typeof result.ollamaRegistered === 'boolean'
      ? result.ollamaRegistered
      : typeof result.ollama_registered === 'boolean'
      ? result.ollama_registered
      : undefined,
    ollamaModelTag: typeof result.ollamaModelTag === 'string'
      ? result.ollamaModelTag
      : typeof result.ollama_model_tag === 'string'
      ? result.ollama_model_tag
      : undefined,
    phaseStatus: typeof result.status === 'string' ? result.status : undefined,
  };
}

export function formatPhase4OfflineError(
  rawMessage: string,
  kind: 'train' | 'export' = 'train'
): Phase4OfflineErrorInfo {
  const clean = String(rawMessage || '').trim() || 'Phase 4 trainer service did not respond.';
  const lower = clean.toLowerCase();
  const isCudaMissing =
    lower.includes('cuda') ||
    lower.includes('gpu') ||
    lower.includes('torch.cuda.is_available') ||
    lower.includes('nvidia');
  const isServiceOffline =
    lower.includes('econnrefused') ||
    lower.includes('fetch failed') ||
    lower.includes('timed out') ||
    lower.includes('unreachable') ||
    lower.includes('all replicas') ||
    lower.includes('http 503');

  if (isCudaMissing) {
    return {
      title: 'CUDA GPU Required for Real LoRA Fine-Tuning',
      summary: clean,
      isCudaMissing: true,
      isServiceOffline: false,
      remediationHints: [
        'Run the lora-trainer container on a host with an NVIDIA CUDA GPU (--gpus all / NVIDIA Container Toolkit).',
        'Training does not fall back to fake loss curves when CUDA is unavailable; dataset validation and staging remain intact.',
      ],
    };
  }

  if (isServiceOffline) {
    return {
      title:
        kind === 'train'
          ? 'LoRA Trainer Container Unreachable (port 8004)'
          : 'GGUF Exporter Container Unreachable (port 8004)',
      summary: clean,
      isCudaMissing: false,
      isServiceOffline: true,
      remediationHints: [
        'Start the lora-trainer service via docker compose up -d lora-trainer.',
        'Verify PANINI_TRAINER_URLS (default http://127.0.0.1:8004) in Admin Console -> System Diagnostics.',
      ],
    };
  }

  return {
    title: kind === 'train' ? 'LoRA Training Failed' : 'GGUF Export Failed',
    summary: clean,
    isCudaMissing: false,
    isServiceOffline: false,
    remediationHints: [
      kind === 'export'
        ? 'Ensure a completed LoRA run produced a merged/ or adapter/ directory inside LORA_ADAPTER_DIR and /opt/llama.cpp is built.'
        : 'Confirm the HuggingFace base model tag is reachable/cached and dataset JSONL formatting is valid.',
    ],
  };
}
