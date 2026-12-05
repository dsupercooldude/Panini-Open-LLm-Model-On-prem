import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  HardDriveDownload,
  Loader2,
  Play,
  RefreshCw,
} from 'lucide-react';
import {
  ALLOWED_PHASE4_QUANTS,
  extractTrainerProgressFromJobResult,
  formatPhase4OfflineError,
  parsePhase4DatasetInput,
  type Phase4OfflineErrorInfo,
  type Phase4Quantization,
} from '../utils/phase4TrainerRuntime';

interface RuntimeStatus {
  connected: boolean;
  version?: string;
  modelCount?: number;
  configuredDefaultModel?: string | null;
  error?: string;
}

interface RuntimeModel {
  name: string;
  model: string;
  size: number;
  digest: string;
  modified_at: string;
}

export interface Phase4PersistedJob {
  jobId: string;
  jobType: 'lora_unsloth_train' | 'gguf_export' | string;
  status: 'queued' | 'evicting_vram' | 'running' | 'completed' | 'failed' | string;
  targetReplicaUrl?: string;
  payload?: Record<string, unknown>;
  result?: Record<string, unknown>;
  error?: string;
  vramEvicted?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

const DEFAULT_TRAINING_DATASET = JSON.stringify(
  [
    {
      messages: [
        { role: 'user', content: 'Write a TypeScript binary search function.' },
        {
          role: 'assistant',
          content:
            'export function binarySearch(nums: number[], target: number): number { let l = 0, r = nums.length - 1; while (l <= r) { const m = (l + r) >> 1; if (nums[m] === target) return m; if (nums[m] < target) l = m + 1; else r = m - 1; } return -1; }',
        },
      ],
    },
    {
      messages: [
        { role: 'user', content: 'Explain VRAM-aware scheduling before multimodal jobs.' },
        {
          role: 'assistant',
          content:
            'Before dispatching ComfyUI or LoRA training jobs, unload Ollama models with keep_alive: 0 so single-GPU VRAM is freed cleanly.',
        },
      ],
    },
  ],
  null,
  2
);

async function responseError(response: Response): Promise<string> {
  const body = (await response.json().catch(() => ({}))) as { error?: string; message?: string };
  return body.error || body.message || `Request failed (${response.status}).`;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return 'size unavailable';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value.toFixed(unitIndex ? 1 : 0)} ${units[unitIndex]}`;
}

function formatStatusLabel(status: string): string {
  switch (status) {
    case 'queued':
      return 'Queued';
    case 'evicting_vram':
      return 'Evicting VRAM';
    case 'running':
      return 'Training';
    case 'completed':
      return 'Completed';
    case 'failed':
      return 'Failed';
    default:
      return status;
  }
}

export default function ModelRuntimePanel() {
  const [status, setStatus] = useState<RuntimeStatus>({ connected: false });
  const [models, setModels] = useState<RuntimeModel[]>([]);
  const [selectedModel, setSelectedModel] = useState('');
  const [downloadName, setDownloadName] = useState('qwen2.5-coder:7b');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Phase 4 Local LoRA & Merged GGUF Export state
  const [baseModel, setBaseModel] = useState('Qwen/Qwen2.5-Coder-7B-Instruct');
  const [outputName, setOutputName] = useState('panini-coder-lora-v1');
  const [loraRank, setLoraRank] = useState<number>(16);
  const [epochs, setEpochs] = useState<number>(2);
  const [quantization, setQuantization] = useState<Phase4Quantization>('Q4_K_M');
  const [datasetText, setDatasetText] = useState<string>(DEFAULT_TRAINING_DATASET);
  const [registerInOllama, setRegisterInOllama] = useState<boolean>(true);

  const [phase4Jobs, setPhase4Jobs] = useState<Phase4PersistedJob[]>([]);
  const [activeJob, setActiveJob] = useState<Phase4PersistedJob | null>(null);
  const [isSubmittingTrain, setIsSubmittingTrain] = useState(false);
  const [isExportingGguf, setIsExportingGguf] = useState(false);
  const [phase4Notice, setPhase4Notice] = useState('');
  const [phase4Error, setPhase4Error] = useState<Phase4OfflineErrorInfo | null>(null);

  const datasetValidation = useMemo(() => {
    try {
      const items = parsePhase4DatasetInput(datasetText);
      return { valid: true as const, count: items.length, error: '' };
    } catch (err) {
      return {
        valid: false as const,
        count: 0,
        error: err instanceof Error ? err.message : 'Invalid dataset format.',
      };
    }
  }, [datasetText]);

  const refreshPhase4Jobs = useCallback(async () => {
    try {
      const response = await fetch('/api/onprem/phase4/jobs?limit=25');
      if (!response.ok) return;
      const result = (await response.json()) as { jobs?: Phase4PersistedJob[] };
      if (Array.isArray(result.jobs)) {
        setPhase4Jobs(result.jobs);
        setActiveJob((current) => {
          if (!current) return result.jobs?.[0] ?? null;
          return result.jobs?.find((j) => j.jobId === current.jobId) ?? current;
        });
      }
    } catch {
      // Keep existing jobs if transient poll fails
    }
  }, []);

  const refreshOllama = useCallback(async () => {
    setError('');
    try {
      const response = await fetch('/api/llm/status');
      if (!response.ok) throw new Error(await responseError(response));
      const result = (await response.json()) as RuntimeStatus;
      setStatus(result);
      if (!result.connected) {
        setModels([]);
        setNotice(result.error || 'Ollama is not connected.');
        return;
      }
      const modelResponse = await fetch('/api/llm/models');
      if (!modelResponse.ok) throw new Error(await responseError(modelResponse));
      const modelResult = (await modelResponse.json()) as { models: RuntimeModel[] };
      setModels(modelResult.models);
      const saved = localStorage.getItem('panini-ollama-model') || '';
      setSelectedModel((previous) =>
        modelResult.models.some((model) => model.name === previous)
          ? previous
          : modelResult.models.some((model) => model.name === saved)
            ? saved
            : modelResult.models.find(
                (model) => model.name === result.configuredDefaultModel && !/:cloud$/i.test(model.name)
              )?.name ||
              modelResult.models.find((model) => !/:cloud$/i.test(model.name))?.name ||
              result.configuredDefaultModel ||
              modelResult.models[0]?.name ||
              ''
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to load model runtime status.');
      setStatus({ connected: false });
    }
  }, []);

  useEffect(() => {
    void refreshOllama();
    void refreshPhase4Jobs();
  }, [refreshOllama, refreshPhase4Jobs]);

  // Live polling loop while a Phase 4 LoRA training or GGUF export job is active
  const activeJobId = activeJob?.jobId;
  const activeJobStatus = activeJob?.status;
  useEffect(() => {
    if (
      !activeJobId ||
      (activeJobStatus !== 'queued' &&
        activeJobStatus !== 'evicting_vram' &&
        activeJobStatus !== 'running')
    ) {
      return;
    }

    const timer = window.setInterval(async () => {
      try {
        const res = await fetch(`/api/onprem/phase4/jobs/${encodeURIComponent(activeJobId)}`);
        if (!res.ok) return;
        const data = (await res.json()) as { ok?: boolean; job?: Phase4PersistedJob };
        if (!data.job) return;
        setActiveJob(data.job);
        setPhase4Jobs((prev) => {
          const exists = prev.some((j) => j.jobId === data.job!.jobId);
          return exists
            ? prev.map((j) => (j.jobId === data.job!.jobId ? data.job! : j))
            : [data.job!, ...prev];
        });
        if (data.job.status === 'failed') {
          setPhase4Error(
            formatPhase4OfflineError(
              data.job.error || 'LoRA trainer job failed on worker.',
              data.job.jobType === 'gguf_export' ? 'export' : 'train'
            )
          );
        } else if (data.job.status === 'completed') {
          const p = extractTrainerProgressFromJobResult(data.job.result);
          if (data.job.jobType === 'gguf_export') {
            setPhase4Notice(
              `Exported ${p.ggufFile || 'GGUF archive'}${
                p.ollamaRegistered ? ` and registered in Ollama as ${p.ollamaModelTag || outputName}` : ''
              }.`
            );
          } else {
            setPhase4Notice(
              `LoRA fine-tuning completed (${p.step}/${p.maxSteps || p.step} steps · Merged weights ready${
                p.mergedDir ? `: ${p.mergedDir}` : ''
              }).`
            );
          }
        }
      } catch {
        // Ignore transient poll glitches
      }
    }, 1200);

    return () => window.clearInterval(timer);
  }, [activeJobId, activeJobStatus, outputName]);

  function chooseModel(model: string) {
    setSelectedModel(model);
    if (model) localStorage.setItem('panini-ollama-model', model);
  }

  async function pullModel() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/llm/models/pull', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: downloadName }),
      });
      if (!response.ok) throw new Error(await responseError(response));
      const result = (await response.json()) as { model: string; status: string };
      setNotice(`Downloaded ${result.model} from the configured Ollama registry.`);
      setDownloadName('');
      await refreshOllama();
      chooseModel(result.model);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Model download failed.');
    } finally {
      setBusy(false);
    }
  }

  async function downloadModelfile() {
    if (!selectedModel) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch(
        `/api/llm/export/modelfile?model=${encodeURIComponent(selectedModel)}`
      );
      if (!response.ok) throw new Error(await responseError(response));
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `${selectedModel.replace(/[^a-zA-Z0-9._-]/g, '_')}.Modelfile`;
      anchor.click();
      URL.revokeObjectURL(url);
      setNotice(`Exported Ollama Modelfile for ${selectedModel}.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Modelfile export failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleStartLoraTraining(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPhase4Error(null);
    setPhase4Notice('');

    let parsedDataset;
    try {
      parsedDataset = parsePhase4DatasetInput(datasetText);
    } catch (cause) {
      setPhase4Error(
        formatPhase4OfflineError(
          cause instanceof Error ? cause.message : 'Invalid training dataset.',
          'train'
        )
      );
      return;
    }

    setIsSubmittingTrain(true);
    try {
      const response = await fetch('/api/onprem/phase4/train', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          baseModel: baseModel.trim(),
          outputName: outputName.trim(),
          dataset: parsedDataset,
          loraRank,
          epochs,
          quantization,
          waitForCompletion: false,
        }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        job?: Phase4PersistedJob;
        error?: string;
      };
      if (!response.ok || !body.ok || !body.job) {
        throw new Error(body.error || `Training request failed (${response.status}).`);
      }

      setActiveJob(body.job);
      setPhase4Jobs((prev) => [body.job!, ...prev.filter((j) => j.jobId !== body.job!.jobId)]);

      if (body.job.status === 'failed') {
        setPhase4Error(
          formatPhase4OfflineError(
            body.job.error || 'LoRA training failed on GPU worker.',
            'train'
          )
        );
      } else {
        setPhase4Notice(
          `Dispatched local LoRA fine-tuning job ${body.job.jobId} (${outputName.trim()}) to lora-trainer.`
        );
      }
    } catch (cause) {
      setPhase4Error(
        formatPhase4OfflineError(
          cause instanceof Error ? cause.message : 'Unable to start LoRA fine-tuning.',
          'train'
        )
      );
    } finally {
      setIsSubmittingTrain(false);
    }
  }

  async function handleExportMergedGguf(targetModelName?: string, adapterPathOverride?: string) {
    const modelName = (targetModelName || outputName).trim();
    if (!modelName) {
      setPhase4Error(formatPhase4OfflineError('Output model name is required for GGUF export.', 'export'));
      return;
    }

    setIsExportingGguf(true);
    setPhase4Error(null);
    setPhase4Notice('');
    try {
      const response = await fetch('/api/onprem/phase4/export-gguf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          modelName,
          adapterPath: adapterPathOverride || modelName,
          quantization,
          registerInOllama,
          waitForCompletion: true,
        }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        job?: Phase4PersistedJob;
        error?: string;
      };
      if (!response.ok || !body.ok || !body.job) {
        throw new Error(body.error || `GGUF export failed (${response.status}).`);
      }

      setActiveJob(body.job);
      setPhase4Jobs((prev) => [body.job!, ...prev.filter((j) => j.jobId !== body.job!.jobId)]);
      if (body.job.status === 'failed') {
        setPhase4Error(
          formatPhase4OfflineError(
            body.job.error || 'GGUF conversion failed.',
            'export'
          )
        );
      } else {
        const p = extractTrainerProgressFromJobResult(body.job.result);
        setPhase4Notice(
          `Exported quantized GGUF (${p.ggufFile || `${modelName}-${quantization.toLowerCase()}.gguf`})${
            p.ollamaRegistered ? ` and registered in Ollama` : ''
          }.`
        );
        await refreshOllama();
      }
    } catch (cause) {
      setPhase4Error(
        formatPhase4OfflineError(
          cause instanceof Error ? cause.message : 'Unable to export GGUF.',
          'export'
        )
      );
    } finally {
      setIsExportingGguf(false);
    }
  }

  const activeProgress = extractTrainerProgressFromJobResult(
    activeJob ? { ...(activeJob.result || {}), status: activeJob.status } : undefined
  );
  const canExportCompletedLora =
    activeJob?.jobType === 'lora_unsloth_train' && activeJob.status === 'completed';

  return (
    <section
      data-testid="real-model-runtime-panel"
      className="space-y-6 rounded-xl border border-slate-800 bg-slate-950/90 p-5 text-slate-100"
    >
      {/* Top Ollama Runtime Header */}
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-4">
        <div className="space-y-1">
          <h2 className="text-base font-semibold tracking-tight text-slate-100">
            Local Model Runtime &amp; Phase 4 Fine-Tuning
          </h2>
          <p className="max-w-3xl text-xs text-slate-400">
            Manage local Ollama model weights, inspect live VRAM availability, train real Unsloth / PEFT LoRA adapters on CUDA GPUs, merge weights, and export quantized GGUF models directly to Ollama.
          </p>
        </div>
        <div
          data-testid="ollama-runtime-status"
          className={`flex items-center gap-2 text-xs font-medium tabular-nums whitespace-nowrap shrink-0 ${
            status.connected ? 'text-emerald-400' : 'text-amber-300'
          }`}
        >
          {status.connected ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          )}
          <span>
            {status.connected ? `Connected · Ollama ${status.version || ''}` : 'Ollama Disconnected'}
          </span>
        </div>
      </header>

      {/* Live Ollama Model Controls */}
      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto]">
        <div className="space-y-1.5">
          <label htmlFor="ollama-model-selector" className="block text-xs font-medium text-slate-300">
            Active Inference Model
          </label>
          <select
            id="ollama-model-selector"
            data-testid="ollama-model-selector"
            value={selectedModel}
            onChange={(event) => chooseModel(event.target.value)}
            disabled={!models.length}
            className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-slate-100 disabled:opacity-60"
          >
            {!models.length && <option value="">No local Ollama models detected</option>}
            {models.map((model) => (
              <option key={model.digest || model.name} value={model.name}>
                {model.name} · {formatBytes(model.size)}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-end gap-2">
          <button
            type="button"
            data-testid="ollama-refresh-btn"
            onClick={() => void refreshOllama()}
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            data-testid="ollama-export-modelfile-btn"
            onClick={() => void downloadModelfile()}
            disabled={!selectedModel || busy}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-sky-300 hover:border-sky-500/60 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export Modelfile</span>
          </button>
        </div>
      </div>

      {/* Ollama Pull Weights Form */}
      <form
        className="grid gap-2 md:grid-cols-[minmax(0,1fr)_auto]"
        onSubmit={(event) => {
          event.preventDefault();
          void pullModel();
        }}
      >
        <label className="sr-only" htmlFor="ollama-model-download">
          Ollama Model Tag to Pull
        </label>
        <input
          id="ollama-model-download"
          data-testid="ollama-model-download-input"
          value={downloadName}
          onChange={(event) => setDownloadName(event.target.value)}
          placeholder="Ollama tag (e.g. qwen2.5-coder:7b or deepseek-r1:8b)"
          autoComplete="off"
          className="rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500"
        />
        <button
          type="submit"
          data-testid="ollama-model-download-btn"
          disabled={!status.connected || !downloadName.trim() || busy}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <HardDriveDownload className="h-3.5 w-3.5" />
          <span>{busy ? 'Downloading…' : 'Pull Ollama Weights'}</span>
        </button>
      </form>

      {(notice || error) && (
        <p
          role={error ? 'alert' : 'status'}
          className={`rounded-lg border px-3 py-2 text-xs ${
            error
              ? 'border-rose-500/40 bg-rose-950/30 text-rose-200'
              : 'border-slate-800 bg-slate-900 text-slate-300'
          }`}
        >
          {error || notice}
        </p>
      )}

      {/* PHASE 4: Real LoRA Fine-Tuning & Merged GGUF Export */}
      <div
        data-testid="phase4-lora-training-section"
        className="space-y-4 border-t border-slate-800 pt-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <Cpu className="h-4 w-4 text-sky-400 shrink-0" />
              <span>Phase 4 · Local LoRA Fine-Tuning &amp; Merged GGUF Export</span>
            </h3>
            <p className="text-xs text-slate-400">
              Runs Unsloth / PEFT SFTTrainer inside <span className="font-mono text-slate-300">lora-trainer</span> (port 8004), merges LoRA weights (<span className="font-mono text-slate-300">merge_and_unload</span>), quantizes to GGUF via <span className="font-mono text-slate-300">llama.cpp</span>, and registers the model in local Ollama. Requires NVIDIA CUDA GPU; never fakes loss curves on CPU.
            </p>
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-400 whitespace-nowrap">
            VRAM Eviction: Enabled · 0 Paid APIs
          </div>
        </div>

        <form onSubmit={(event) => void handleStartLoraTraining(event)} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="space-y-1">
              <label htmlFor="phase4-base-model" className="block text-xs font-medium text-slate-300">
                Base Model (HF ID or Ollama Tag)
              </label>
              <input
                id="phase4-base-model"
                data-testid="phase4-base-model-input"
                type="text"
                value={baseModel}
                onChange={(e) => setBaseModel(e.target.value)}
                placeholder="Qwen/Qwen2.5-Coder-7B-Instruct"
                className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 font-mono text-xs text-slate-100"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="phase4-output-name" className="block text-xs font-medium text-slate-300">
                Adapter / Export Name
              </label>
              <input
                id="phase4-output-name"
                data-testid="phase4-output-name-input"
                type="text"
                value={outputName}
                onChange={(e) => setOutputName(e.target.value)}
                placeholder="panini-coder-lora-v1"
                className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 font-mono text-xs text-slate-100"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="phase4-lora-rank" className="block text-xs font-medium text-slate-300">
                LoRA Rank (r)
              </label>
              <select
                id="phase4-lora-rank"
                data-testid="phase4-lora-rank-select"
                value={loraRank}
                onChange={(e) => setLoraRank(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 font-mono tabular-nums text-xs text-slate-100"
              >
                <option value={8}>r = 8 (Low VRAM)</option>
                <option value={16}>r = 16 (Balanced)</option>
                <option value={32}>r = 32 (High Capacity)</option>
                <option value={64}>r = 64 (Dense Adapter)</option>
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="phase4-epochs" className="block text-xs font-medium text-slate-300">
                Epochs
              </label>
              <input
                id="phase4-epochs"
                data-testid="phase4-epochs-input"
                type="number"
                min={1}
                max={20}
                value={epochs}
                onChange={(e) => setEpochs(Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
                className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 font-mono tabular-nums text-xs text-slate-100"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="phase4-quantization" className="block text-xs font-medium text-slate-300">
                GGUF Quantization
              </label>
              <select
                id="phase4-quantization"
                data-testid="phase4-quantization-select"
                value={quantization}
                onChange={(e) => setQuantization(e.target.value as Phase4Quantization)}
                className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 font-mono text-xs text-slate-100"
              >
                {ALLOWED_PHASE4_QUANTS.map((q) => (
                  <option key={q} value={q}>
                    {q}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <label htmlFor="phase4-dataset-input" className="font-medium text-slate-300">
                Supervised Dataset (JSON array or JSONL with <span className="font-mono">messages</span> or <span className="font-mono">instruction/output</span>)
              </label>
              <span
                data-testid="phase4-dataset-count"
                className={`font-mono tabular-nums ${
                  datasetValidation.valid ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {datasetValidation.valid
                  ? `${datasetValidation.count} valid examples staged`
                  : datasetValidation.error}
              </span>
            </div>
            <textarea
              id="phase4-dataset-input"
              data-testid="phase4-dataset-input"
              value={datasetText}
              onChange={(event) => setDatasetText(event.target.value)}
              rows={5}
              className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-500"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                data-testid="phase4-register-ollama-checkbox"
                checked={registerInOllama}
                onChange={(e) => setRegisterInOllama(e.target.checked)}
                className="rounded border-slate-700 bg-slate-900"
              />
              <span>Auto-register quantized GGUF inside Ollama via Modelfile</span>
            </label>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="phase4-export-gguf-btn"
                disabled={isExportingGguf || isSubmittingTrain || !outputName.trim()}
                onClick={() =>
                  void handleExportMergedGguf(
                    outputName.trim(),
                    activeProgress.adapterDir || outputName.trim()
                  )
                }
                className={`inline-flex items-center gap-1.5 rounded-lg border px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 disabled:cursor-not-allowed disabled:opacity-50 ${
                  canExportCompletedLora
                    ? 'border-emerald-500 bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                    : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-sky-500/60'
                }`}
              >
                {isExportingGguf ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                <span>
                  {isExportingGguf
                    ? 'Exporting GGUF…'
                    : 'Export Merged GGUF & Register in Ollama'}
                </span>
              </button>

              <button
                type="submit"
                data-testid="phase4-start-lora-btn"
                disabled={!datasetValidation.valid || isSubmittingTrain || !baseModel.trim() || !outputName.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {isSubmittingTrain ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}
                <span>{isSubmittingTrain ? 'Submitting…' : 'Start LoRA Fine-Tuning'}</span>
              </button>
            </div>
          </div>
        </form>

        {/* Live Error Banner (CUDA Missing or Worker Offline) */}
        {phase4Error && (
          <div
            role="alert"
            data-testid="phase4-error-alert"
            className="space-y-2 rounded-lg border border-rose-500/50 bg-rose-950/30 p-3.5 text-xs text-rose-100"
          >
            <div className="flex items-center gap-2 font-semibold text-rose-300">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{phase4Error.title}</span>
            </div>
            <p className="font-mono text-[11px] text-rose-200">{phase4Error.summary}</p>
            <ul className="list-disc space-y-0.5 pl-4 text-[11px] text-rose-200/80">
              {phase4Error.remediationHints.map((hint, idx) => (
                <li key={idx}>{hint}</li>
              ))}
            </ul>
          </div>
        )}

        {phase4Notice && !phase4Error && (
          <p
            role="status"
            data-testid="phase4-status-notice"
            className="rounded-lg border border-emerald-500/40 bg-emerald-950/25 px-3.5 py-2 text-xs text-emerald-200"
          >
            {phase4Notice}
          </p>
        )}

        {/* Active Job Progress Telemetry */}
        {activeJob && (
          <div
            data-testid="phase4-active-job-progress"
            className="space-y-2.5 rounded-lg border border-slate-800 bg-slate-900/70 p-3.5 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-mono text-slate-200">
                Active Job <span className="font-semibold text-sky-400">{activeJob.jobId}</span>
                <span aria-hidden="true" className="mx-2 text-slate-600">·</span>
                <span>{activeJob.jobType}</span>
                <span aria-hidden="true" className="mx-2 text-slate-600">·</span>
                <span
                  className={
                    activeJob.status === 'completed'
                      ? 'font-semibold text-emerald-400'
                      : activeJob.status === 'failed'
                        ? 'font-semibold text-rose-400'
                        : 'font-semibold text-sky-300'
                  }
                >
                  {formatStatusLabel(activeJob.status)}
                </span>
              </div>
              <div className="font-mono tabular-nums text-slate-300">
                {activeProgress.progressPct}% complete
              </div>
            </div>

            <div className="h-1.5 w-full overflow-hidden rounded bg-slate-800">
              <div
                className={`h-full transition-all ${
                  activeJob.status === 'failed'
                    ? 'bg-rose-500'
                    : activeJob.status === 'completed'
                      ? 'bg-emerald-400'
                      : 'bg-sky-400'
                }`}
                style={{ width: `${activeProgress.progressPct}%` }}
              />
            </div>

            {activeJob.jobType === 'gguf_export' ? (
              <div className="grid grid-cols-2 gap-2 font-mono tabular-nums text-[11px] sm:grid-cols-4">
                <div className="truncate">
                  <span className="text-slate-500">Target Model: </span>
                  <span className="text-slate-200">
                    {String(activeJob.payload?.modelName || outputName)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Quantization: </span>
                  <span className="text-slate-200">
                    {String(activeJob.payload?.quantization || quantization)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Ollama Tag: </span>
                  <span className="text-slate-200">
                    {activeProgress.ollamaRegistered
                      ? activeProgress.ollamaModelTag || String(activeJob.payload?.modelName || outputName)
                      : 'GGUF Only'}
                  </span>
                </div>
                <div className="truncate">
                  <span className="text-slate-500">Artifact: </span>
                  <span className="text-emerald-300">
                    {activeProgress.ggufFile || 'Pending'}
                  </span>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2 font-mono tabular-nums text-[11px] sm:grid-cols-4">
                <div>
                  <span className="text-slate-500">Step: </span>
                  <span className="text-slate-200">
                    {activeProgress.step} / {activeProgress.maxSteps || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Epoch: </span>
                  <span className="text-slate-200">
                    {activeProgress.epoch} / {activeProgress.totalEpochs || epochs}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Training Loss: </span>
                  <span className="text-slate-200">
                    {activeProgress.loss !== null ? activeProgress.loss.toFixed(4) : '—'}
                  </span>
                </div>
                <div className="truncate">
                  <span className="text-slate-500">Artifact: </span>
                  <span className="text-emerald-300">
                    {activeProgress.ggufFile || activeProgress.mergedDir || activeProgress.adapterDir || 'Pending'}
                  </span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Persisted SQLite Phase 4 Jobs Table */}
        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-semibold text-slate-200">
              Persisted SQLite LoRA &amp; GGUF Jobs ({phase4Jobs.length})
            </h4>
            <button
              type="button"
              data-testid="phase4-refresh-jobs-btn"
              onClick={() => void refreshPhase4Jobs()}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800 whitespace-nowrap"
            >
              Refresh Jobs
            </button>
          </div>

          {phase4Jobs.length === 0 ? (
            <p className="rounded-lg border border-slate-800 bg-slate-900/40 px-3 py-4 text-center text-xs text-slate-500">
              No Phase 4 LoRA fine-tuning or GGUF export jobs recorded yet. Stage a dataset and click Start LoRA Fine-Tuning.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-800">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-900/70 text-slate-400">
                    <th className="px-3 py-2 font-medium">Job ID</th>
                    <th className="px-3 py-2 font-medium">Operation</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 font-medium text-right">Step / Progress</th>
                    <th className="px-3 py-2 font-medium text-right">Loss</th>
                    <th className="px-3 py-2 font-medium">Detail / Output</th>
                    <th className="px-3 py-2 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 font-mono tabular-nums">
                  {phase4Jobs.map((job) => {
                    const p = extractTrainerProgressFromJobResult({
                      ...(job.result || {}),
                      status: job.status,
                    });
                    const targetName = String(
                      job.payload?.outputName || job.payload?.modelName || 'panini-lora-adapter'
                    );
                    return (
                      <tr
                        key={job.jobId}
                        data-testid={`phase4-job-row-${job.jobId}`}
                        className="hover:bg-slate-900/60"
                      >
                        <td className="px-3 py-2 font-semibold text-sky-400 whitespace-nowrap">
                          {job.jobId}
                        </td>
                        <td className="px-3 py-2 text-slate-300 whitespace-nowrap">
                          {job.jobType === 'lora_unsloth_train' ? 'LoRA Fine-Tune' : 'GGUF Export'}
                        </td>
                        <td
                          className={`px-3 py-2 whitespace-nowrap ${
                            job.status === 'completed'
                              ? 'text-emerald-400'
                              : job.status === 'failed'
                                ? 'text-rose-400'
                                : 'text-sky-300'
                          }`}
                        >
                          {formatStatusLabel(job.status)}
                        </td>
                        <td className="px-3 py-2 text-right text-slate-300 whitespace-nowrap">
                          {p.maxSteps > 0 ? `${p.step}/${p.maxSteps} (${p.progressPct}%)` : `${p.progressPct}%`}
                        </td>
                        <td className="px-3 py-2 text-right text-slate-300 whitespace-nowrap">
                          {p.loss !== null ? p.loss.toFixed(4) : '—'}
                        </td>
                        <td
                          className="max-w-[240px] truncate px-3 py-2 font-sans text-slate-400"
                          title={job.error || p.ggufFile || p.mergedDir || targetName}
                        >
                          {job.error || p.ggufFile || p.mergedDir || targetName}
                        </td>
                        <td className="px-3 py-2 text-right whitespace-nowrap">
                          {job.jobType === 'lora_unsloth_train' && job.status === 'completed' && (
                            <button
                              type="button"
                              onClick={() => void handleExportMergedGguf(targetName, p.adapterDir)}
                              disabled={isExportingGguf}
                              className="rounded border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 font-sans text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50"
                            >
                              Export GGUF
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
