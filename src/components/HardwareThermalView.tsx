import React, { useEffect, useRef, useState } from 'react';
import {
  HARDWARE_PROFILES,
  HardwareProfile,
  HardwareProfileId,
  DeploymentEnvironment,
  QUANTIZATION_SPECS,
  QuantizationType,
  StoredModel,
  CompatibleModelOption,
  ThermalPowerTelemetry,
  ContentSafetyMode,
  calculateQuantizedFootprint,
  computeThermalAndPowerMetrics,
  getPersistentSovereignSettingsV61,
  updatePersistentSovereignSettingsV61,
} from '../utils/engineLogic';
import {
  buildPhase3ArtifactUrl,
  formatPhase3OfflineError,
  submitAndPollPhase3Job,
} from '../utils/phase3MultimodalRuntime';
import {
  Smartphone,
  Laptop,
  Server,
  Cloud,
  ShieldCheck,
  Baby,
  Flame,
  Volume2,
  Play,
  Network,
  CheckCircle2,
  XCircle,
  RefreshCw,
} from 'lucide-react';

interface HardwareThermalViewProps {
  activeHardware: HardwareProfile;
  onSelectHardware: (id: HardwareProfileId) => void;
  deploymentMode: DeploymentEnvironment;
  onSelectDeploymentMode: (mode: DeploymentEnvironment) => void;
  compatibleModels: CompatibleModelOption[];
  powerBudgetWatts: number;
  onChangePowerWatts: (watts: number) => void;
  thermalLimitC: number;
  onChangeThermalLimitC: (tempC: number) => void;
  ambientTempC: number;
  onChangeAmbientTempC: (tempC: number) => void;
  presetOfflineMode: boolean;
  onChangePresetOfflineMode: (val: boolean) => void;
  presetModelCacheDir: string;
  onChangePresetModelCacheDir: (dir: string) => void;
  presetBackupCron: string;
  onChangePresetBackupCron: (cron: string) => void;
  contentSafetyMode: ContentSafetyMode;
  onChangeContentSafetyMode: (mode: ContentSafetyMode) => void;
  activeModel: StoredModel;
  telemetry: ThermalPowerTelemetry;
  isDark: boolean;
  selectedTtsVoiceId?: string;
  onChangeTtsVoiceId?: (voiceId: string) => void;
  ttsSpeechRate?: number;
  onChangeTtsSpeechRate?: (rate: number) => void;
  ttsAutoReadResponses?: boolean;
  onChangeTtsAutoReadResponses?: (autoRead: boolean) => void;
}

const DEPLOYMENT_ENVS: {
  id: DeploymentEnvironment;
  title: string;
  desc: string;
}[] = [
  {
    id: 'Air-Gapped Local',
    title: 'Air-Gapped Local Device',
    desc: 'Zero external network dependency. Strictly enforces local device RAM, CPU cores, and flash storage.',
  },
  {
    id: 'On-Premises Cluster',
    title: 'On-Premises Enterprise Cluster',
    desc: 'Local LAN / Data-Center GPU & NVMe cluster with high-speed RoCEv2 shard pooling.',
  },
  {
    id: 'Cloud Elastic Node',
    title: 'Cloud Elastic Multi-GPU Node',
    desc: 'Elastic cloud deployment supporting all parameter tiers up to 400B Q8_0 reference checkpoints.',
  },
];

const KOKORO_TTS_VOICES = [
  'af_heart',
  'af_bella',
  'af_nicole',
  'am_adam',
  'am_michael',
  'bf_emma',
  'bm_george',
];

export const HardwareThermalView: React.FC<HardwareThermalViewProps> = ({
  activeHardware,
  onSelectHardware,
  deploymentMode,
  onSelectDeploymentMode,
  compatibleModels,
  powerBudgetWatts,
  onChangePowerWatts,
  thermalLimitC,
  onChangeThermalLimitC,
  ambientTempC,
  onChangeAmbientTempC,
  presetOfflineMode,
  onChangePresetOfflineMode,
  presetModelCacheDir,
  onChangePresetModelCacheDir,
  presetBackupCron,
  onChangePresetBackupCron,
  contentSafetyMode,
  onChangeContentSafetyMode,
  activeModel,
  telemetry,
  isDark,
  selectedTtsVoiceId,
  onChangeTtsVoiceId,
  ttsSpeechRate,
  onChangeTtsSpeechRate,
}) => {
  const initialPersistent = getPersistentSovereignSettingsV61();
  const [localVoiceId, setLocalVoiceId] = useState<string>(
    selectedTtsVoiceId || initialPersistent.ttsVoiceId || 'alloy'
  );
  const [localSpeechRate, setLocalSpeechRate] = useState<number>(
    typeof ttsSpeechRate === 'number' ? ttsSpeechRate : initialPersistent.ttsSpeechRate || 1.0
  );
  const [ttsSampleText, setTtsSampleText] = useState<string>(
    'Gurucul REVEAL unifies Next-Gen SIEM, UEBA, Identity Analytics, and Network Traffic Analysis for zero-trust security.'
  );
  const [ttsPreviewResult, setTtsPreviewResult] = useState<{
    audioDataUrl: string;
    modelUsed: string;
    voiceUsed: string;
    byteLength: number;
  } | null>(null);
  const [ttsError, setTtsError] = useState<string | null>(null);
  const [isSynthesizingTts, setIsSynthesizingTts] = useState(false);
  const previewAudioRef = useRef<HTMLAudioElement>(null);

  // On-Prem Phase 1–4 Multi-Container Cluster, Load Balancer & Post-Deploy Verifier
  const [clusterStatus, setClusterStatus] = useState<{
    pools: Record<string, Array<{ url: string; healthy: boolean; inflight: number; totalDispatched: number; loadedModels?: string[] }>>;
    defaultModels?: Record<string, string>;
    vramEvictionEnabled?: boolean;
    strictNoPaidApis?: boolean;
  } | null>(null);
  const [routePrompt, setRoutePrompt] = useState('Write a TypeScript binary search function');
  const [routeResult, setRouteResult] = useState<{
    intent: string;
    poolId: string;
    modelName: string;
    replicaUrl: string;
    reason: string;
    loadBalancingStrategy: string;
  } | null>(null);
  const [verifyReport, setVerifyReport] = useState<{
    verifiedAtUtc: string;
    overallPassed: boolean;
    atLeastOneActiveModelWorking: boolean;
    activeWorkingModels: string[];
    zeroPaidFeaturesEnforced: boolean;
    passedChecks: number;
    totalChecks: number;
    checks: Array<{ id: string; phase: string; name: string; passed: boolean; required: boolean; latencyMs: number; detail: string }>;
  } | null>(null);
  const [isVerifyingCluster, setIsVerifyingCluster] = useState(false);
  const [clusterError, setClusterError] = useState<string | null>(null);
  const [hostCapabilities, setHostCapabilities] = useState<{
    dockerInstalled: boolean;
    dockerDaemonRunning: boolean;
    dockerComposeAvailable: boolean;
    ollamaNativeInstalled: boolean;
    python3Installed: boolean;
    nvidiaGpuAvailable: boolean;
    gpuName?: string;
    recommendedMode: string;
    summary: string;
  } | null>(null);
  const [prepopulatedModels, setPrepopulatedModels] = useState({
    coder: 'qwen2.5-coder:7b',
    reasoner: 'deepseek-r1:8b',
    image: 'flux1-schnell-fp8.safetensors',
    video: 'ltx-video-2b-v0.9.5.safetensors',
    embedding: 'BAAI/bge-m3',
    reranker: 'BAAI/bge-reranker-v2-m3',
    tts: 'af_heart',
    stt: 'small',
    music: 'facebook/musicgen-small',
    loraBase: 'unsloth/Qwen2.5-Coder-7B-Instruct-bnb-4bit',
  });
  const [vramEvictionEnabled, setVramEvictionEnabled] = useState(true);
  const [paramsSavedNotice, setParamsSavedNotice] = useState<string | null>(null);
  const [deployResult, setDeployResult] = useState<{
    status: string;
    mode: string;
    message: string;
    logs: string[];
  } | null>(null);
  const [isAutoDeploying, setIsAutoDeploying] = useState(false);

  const loadClusterStatus = async () => {
    try {
      const res = await fetch('/api/onprem/cluster/status');
      if (!res.ok) return;
      const data = await res.json();
      if (data.ok) {
        setClusterStatus({
          pools: data.pools || {},
          defaultModels: data.config?.defaultModels,
          vramEvictionEnabled: data.config?.vramEvictionEnabled,
          strictNoPaidApis: data.config?.strictNoPaidApis,
        });
        if (data.config?.defaultModels) {
          setPrepopulatedModels((prev) => ({ ...prev, ...data.config.defaultModels }));
        }
        if (typeof data.config?.vramEvictionEnabled === 'boolean') {
          setVramEvictionEnabled(data.config.vramEvictionEnabled);
        }
        if (data.capabilities) {
          setHostCapabilities(data.capabilities);
        }
      }
    } catch {
      // Ignore transient poll errors
    }
  };

  useEffect(() => {
    loadClusterStatus();
  }, []);

  const handleSaveClusterParams = async () => {
    setClusterError(null);
    setParamsSavedNotice(null);
    try {
      const res = await fetch('/api/onprem/cluster/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          defaultModels: prepopulatedModels,
          vramEvictionEnabled,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setParamsSavedNotice('Prepopulated Phase 1–4 cluster parameters saved.');
      await loadClusterStatus();
    } catch (err) {
      setClusterError(err instanceof Error ? err.message : 'Failed to save cluster parameters.');
    }
  };

  const handleTriggerAutoDeploy = async () => {
    setIsAutoDeploying(true);
    setClusterError(null);
    try {
      const res = await fetch('/api/onprem/auto-deploy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ preferNativeFallback: true }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
      if (data.capabilities) setHostCapabilities(data.capabilities);
      if (data.deploy) setDeployResult(data.deploy);
    } catch (err) {
      setClusterError(err instanceof Error ? err.message : 'Auto-deploy check failed.');
    } finally {
      setIsAutoDeploying(false);
    }
  };

  const handleTestRoute = async () => {
    setClusterError(null);
    try {
      const res = await fetch('/api/onprem/route', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: routePrompt }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setRouteResult(data.decision);
    } catch (err) {
      setClusterError(err instanceof Error ? err.message : 'Route test failed.');
    }
  };

  const handleRunPostDeployVerify = async () => {
    setIsVerifyingCluster(true);
    setClusterError(null);
    try {
      const res = await fetch('/api/onprem/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requireAllPhases: false }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setVerifyReport(data.report);
      await loadClusterStatus();
    } catch (err) {
      setClusterError(err instanceof Error ? err.message : 'Post-deploy verification failed.');
    } finally {
      setIsVerifyingCluster(false);
    }
  };

  const savedVoiceId = selectedTtsVoiceId || localVoiceId;
  const effectiveVoiceId = KOKORO_TTS_VOICES.includes(savedVoiceId) ? savedVoiceId : 'af_heart';
  const effectiveSpeechRate = typeof ttsSpeechRate === 'number' ? ttsSpeechRate : localSpeechRate;

  useEffect(() => {
    if (previewAudioRef.current) previewAudioRef.current.playbackRate = effectiveSpeechRate;
  }, [effectiveSpeechRate, ttsPreviewResult]);

  const handleSelectVoice = (voiceId: string) => {
    setLocalVoiceId(voiceId);
    onChangeTtsVoiceId?.(voiceId);
    updatePersistentSovereignSettingsV61({ ttsVoiceId: voiceId }, 'USER_UI_TOGGLE');
    fetch('/api/v61/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ttsVoiceId: voiceId }),
    }).catch(() => {});
    setTtsPreviewResult(null);
    setTtsError(null);
  };

  const handleChangeSpeechRate = (rate: number) => {
    setLocalSpeechRate(rate);
    onChangeTtsSpeechRate?.(rate);
    updatePersistentSovereignSettingsV61({ ttsSpeechRate: rate }, 'USER_UI_TOGGLE');
    fetch('/api/v61/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ttsSpeechRate: rate }),
    }).catch(() => {});
  };

  const handleSynthesizePreview = async () => {
    setIsSynthesizingTts(true);
    setTtsError(null);
    setTtsPreviewResult(null);
    try {
      const job = await submitAndPollPhase3Job({
        jobType: 'audio_kokoro_tts',
        payload: {
          text: ttsSampleText,
          voice: effectiveVoiceId,
          speed: effectiveSpeechRate,
        },
        waitForCompletion: true,
      });
      const artifactUrl =
        typeof job.result?.artifactUrl === 'string' && job.result.artifactUrl
          ? job.result.artifactUrl
          : buildPhase3ArtifactUrl(job.jobId);
      const byteLength = Number(job.result?.byte_length || 0);
      setTtsPreviewResult({
        audioDataUrl: artifactUrl,
        modelUsed: String(job.result?.engine || 'kokoro-82m'),
        voiceUsed: String(job.result?.voice || effectiveVoiceId),
        byteLength,
      });
    } catch (error) {
      const offline = formatPhase3OfflineError(
        'TTS',
        error instanceof Error ? error.message : 'Local Kokoro-82M worker unavailable.',
        'audio_kokoro_tts'
      );
      setTtsError(`${offline.message} (${offline.remedialCommand})`);
    } finally {
      setIsSynthesizingTts(false);
    }
  };

  const currentVersion =
    activeModel.versions.find((v) => v.versionId === activeModel.currentVersionId) ||
    activeModel.versions[0];

  const activeFootprint = calculateQuantizedFootprint(
    activeModel.totalParamsBillions,
    activeModel.activeParamsBillions,
    currentVersion.quantType,
    currentVersion.contextLength,
    activeHardware
  );

  const borderClass = isDark ? 'border-slate-800' : 'border-slate-200';
  const surfaceClass = isDark ? 'bg-slate-900/70' : 'bg-white';
  const subSurfaceClass = isDark ? 'bg-slate-950/60' : 'bg-slate-50';
  const mutedText = isDark ? 'text-slate-400' : 'text-slate-500';
  const headingText = isDark ? 'text-slate-100' : 'text-slate-900';

  return (
    <div className="space-y-6">
      <div
        className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b ${borderClass}`}
      >
        <div>
          <h2 className={`text-lg font-semibold ${headingText}`}>
            Hardware Specs, Preset Environment Settings, Content Guardrails &amp; Thermal Governor
          </h2>
          <p className={`text-xs ${mutedText} mt-0.5`}>
            All runtime variables (<span className="font-mono">VITE_AETHERQUANT_OFFLINE_MODE</span>,{' '}
            <span className="font-mono">VITE_AETHERQUANT_MODEL_CACHE_DIR</span>, and Prompt Content Safety Mode) are managed exclusively here in Admin Settings.
          </p>
        </div>
        <div className={`text-xs font-mono tabular-nums ${mutedText}`}>
          Deployment: {deploymentMode} · Policy: {contentSafetyMode} · Temp:{' '}
          {telemetry.steadyStateTempC}°C
        </div>
      </div>

      {/* On-Prem Phase 1–4 Multi-Container Cluster, Internal Load Balancer & Post-Deploy Verifier */}
      <div
        data-testid="onprem-cluster-panel"
        className={`border border-emerald-500/35 ${surfaceClass} rounded-xl p-5 space-y-4`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Network className="w-4 h-4 text-emerald-400" />
            <div>
              <h3 className={`text-sm font-semibold ${headingText}`}>
                On-Prem Phase 1–4 Multi-Container Cluster &amp; Internal Load Balancer
              </h3>
              <p className={`text-xs ${mutedText}`}>
                Zero paid APIs · Feature &amp; model-aware routing across Qwen2.5-Coder, DeepSeek-R1, Docling+bge-m3+Qdrant, Sandbox, ComfyUI (FLUX.1 + LTX-Video), Kokoro/Whisper, and Unsloth LoRA/GGUF containers.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-1 rounded-md text-[11px] font-mono bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
              {clusterStatus?.strictNoPaidApis !== false ? 'Zero Paid APIs Enforced' : 'Custom Mode'}
            </span>
            <button
              type="button"
              data-testid="onprem-auto-deploy-btn"
              onClick={handleTriggerAutoDeploy}
              disabled={isAutoDeploying}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:opacity-50"
            >
              {isAutoDeploying ? 'Checking Host Runtime…' : 'Auto-Deploy Stack (Docker / Native)'}
            </button>
            <button
              type="button"
              data-testid="run-onprem-post-deploy-verify-btn"
              onClick={handleRunPostDeployVerify}
              disabled={isVerifyingCluster}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-500 text-slate-950 hover:bg-emerald-400 disabled:opacity-50 flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isVerifyingCluster ? 'animate-spin' : ''}`} />
              {isVerifyingCluster ? 'Verifying Containers…' : 'Run Post-Deploy Verification'}
            </button>
          </div>
        </div>

        {/* Live Host Runtime Detection (Docker vs No-Docker Native Fallback) */}
        {hostCapabilities && (
          <div
            data-testid="onprem-host-capabilities"
            className={`p-3 rounded-lg border ${borderClass} ${subSurfaceClass} space-y-1.5 text-xs`}
          >
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
              <span className={hostCapabilities.dockerDaemonRunning ? 'text-emerald-400' : 'text-amber-400'}>
                Docker: {hostCapabilities.dockerDaemonRunning ? 'Active' : hostCapabilities.dockerInstalled ? 'CLI Only (Daemon Stopped)' : 'Not Installed'}
              </span>
              <span>·</span>
              <span className={hostCapabilities.ollamaNativeInstalled ? 'text-emerald-400' : mutedText}>
                Native Ollama: {hostCapabilities.ollamaNativeInstalled ? 'Installed' : 'Not Installed'}
              </span>
              <span>·</span>
              <span className={hostCapabilities.python3Installed ? 'text-emerald-400' : mutedText}>
                Python 3: {hostCapabilities.python3Installed ? 'Installed' : 'Missing'}
              </span>
              <span>·</span>
              <span className={hostCapabilities.nvidiaGpuAvailable ? 'text-emerald-400' : mutedText}>
                GPU: {hostCapabilities.nvidiaGpuAvailable ? hostCapabilities.gpuName : 'CPU Fallback Mode'}
              </span>
            </div>
            <p className={`text-[11px] ${mutedText}`}>{hostCapabilities.summary}</p>
          </div>
        )}

        {deployResult && (
          <div
            data-testid="onprem-auto-deploy-result"
            className={`p-3 rounded-lg border border-sky-500/35 ${subSurfaceClass} space-y-1.5 text-xs`}
          >
            <div className="font-mono font-semibold text-sky-400">
              Deploy Status: {deployResult.status} ({deployResult.mode})
            </div>
            <p className={mutedText}>{deployResult.message}</p>
            {deployResult.logs.length > 0 && (
              <pre className={`p-2 rounded border ${borderClass} ${surfaceClass} text-[11px] font-mono overflow-x-auto ${headingText}`}>
                {deployResult.logs.join('\n')}
              </pre>
            )}
          </div>
        )}

        {/* Prepopulated Phase 1–4 Parameters (All fields come pre-filled out of the box) */}
        <div
          data-testid="onprem-prepopulated-params"
          className={`p-3.5 rounded-lg border ${borderClass} ${subSurfaceClass} space-y-3`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className={`text-xs font-semibold ${headingText}`}>
                Prepopulated Phase 1–4 Model &amp; Runtime Parameters
              </div>
              <div className={`text-[11px] ${mutedText}`}>
                All model weights, embeddings, audio voices, and VRAM eviction parameters come pre-configured for zero-prompt execution.
              </div>
            </div>
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-1.5 text-[11px] font-mono cursor-pointer">
                <input
                  type="checkbox"
                  checked={vramEvictionEnabled}
                  onChange={(e) => setVramEvictionEnabled(e.target.checked)}
                  className="accent-emerald-500"
                />
                <span className={headingText}>VRAM Eviction (keep_alive=0)</span>
              </label>
              <button
                type="button"
                data-testid="onprem-save-params-btn"
                onClick={handleSaveClusterParams}
                className="px-3 py-1 rounded-lg text-xs font-semibold border border-emerald-500/40 text-emerald-400 hover:bg-emerald-500/10"
              >
                Save Parameters
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
            {(
              [
                ['coder', 'Phase 1 Coder Model'],
                ['reasoner', 'Phase 1 Reasoner Model'],
                ['image', 'Phase 3 FLUX.1 Image Model'],
                ['video', 'Phase 3 LTX-Video Model'],
                ['embedding', 'Phase 2 RAG Embeddings'],
                ['music', 'Phase 3 MusicGen Model'],
                ['loraBase', 'Phase 4 Unsloth LoRA Base'],
              ] as const
            ).map(([key, label]) => (
              <div key={key}>
                <label className={`block text-[11px] font-mono ${mutedText} mb-1`}>{label}</label>
                <input
                  type="text"
                  value={prepopulatedModels[key]}
                  onChange={(e) =>
                    setPrepopulatedModels((prev) => ({ ...prev, [key]: e.target.value }))
                  }
                  className={`w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border ${borderClass} ${surfaceClass} ${headingText}`}
                />
              </div>
            ))}
          </div>
          {paramsSavedNotice && (
            <p className="text-[11px] font-mono text-emerald-400">{paramsSavedNotice}</p>
          )}
        </div>

        {/* 7 Container Pools */}
        {clusterStatus && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {Object.entries(clusterStatus.pools).map(([poolId, replicas]) => (
              <div
                key={poolId}
                className={`p-3 rounded-lg border ${borderClass} ${subSurfaceClass} space-y-1`}
              >
                <div className="flex items-center justify-between">
                  <span className={`text-xs font-mono font-semibold ${headingText}`}>{poolId}</span>
                  <span className="text-[10px] font-mono text-sky-400">
                    {replicas.length} replica{replicas.length === 1 ? '' : 's'}
                  </span>
                </div>
                {replicas.map((r) => (
                  <div key={r.url} className={`text-[11px] font-mono truncate ${mutedText}`}>
                    {r.url}
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}

        {/* Interactive Load-Balancer Route Tester */}
        <div className={`p-3.5 rounded-lg border ${borderClass} ${subSurfaceClass} space-y-2.5`}>
          <label
            htmlFor="onprem-route-test-input"
            className={`block text-xs font-semibold ${headingText}`}
          >
            Test Query-to-Container Internal Load Balancer
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              id="onprem-route-test-input"
              data-testid="onprem-route-test-input"
              type="text"
              value={routePrompt}
              onChange={(e) => setRoutePrompt(e.target.value)}
              placeholder="e.g. Write a Rust parser, Generate an LTX-Video clip, Run deep research..."
              className={`flex-1 px-3 py-1.5 text-xs rounded-lg border ${borderClass} ${surfaceClass} ${headingText}`}
            />
            <button
              type="button"
              data-testid="onprem-route-test-btn"
              onClick={handleTestRoute}
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-sky-500 text-slate-950 hover:bg-sky-400 shrink-0"
            >
              Test Route
            </button>
          </div>
          {routeResult && (
            <div
              data-testid="onprem-route-result"
              className={`p-2.5 rounded-md border ${borderClass} ${surfaceClass} text-xs font-mono space-y-1`}
            >
              <div className="flex flex-wrap items-center gap-3 text-emerald-400">
                <span>Pool: {routeResult.poolId}</span>
                <span>Intent: {routeResult.intent}</span>
                <span>Model: {routeResult.modelName}</span>
                <span>Target: {routeResult.replicaUrl}</span>
              </div>
              <div className={`text-[11px] ${mutedText}`}>{routeResult.reason}</div>
            </div>
          )}
        </div>

        {clusterError && (
          <p role="alert" className="text-xs text-rose-400">
            {clusterError}
          </p>
        )}

        {/* Post-Deploy Verification Results */}
        {verifyReport && (
          <div
            data-testid="onprem-verify-report"
            className={`p-3.5 rounded-lg border ${borderClass} ${subSurfaceClass} space-y-2.5`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
              <span className={verifyReport.overallPassed ? 'text-emerald-400 font-semibold' : 'text-amber-400 font-semibold'}>
                {verifyReport.overallPassed
                  ? 'POST-DEPLOY VERIFICATION PASSED'
                  : 'CONTAINERS NOT ACTIVE ON THIS HOST (RUN ./scripts/deploy-onprem.sh ON DOCKER HOST)'}
              </span>
              <span className={mutedText}>
                Active Models: {verifyReport.activeWorkingModels.length} · Checks Passed:{' '}
                {verifyReport.passedChecks}/{verifyReport.totalChecks}
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {verifyReport.checks.map((chk) => (
                <div
                  key={chk.id}
                  className={`p-2 rounded border ${borderClass} ${surfaceClass} flex items-start gap-2 text-[11px]`}
                >
                  {chk.passed ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <div className={`font-semibold truncate ${headingText}`}>
                      [{chk.phase}] {chk.name}
                    </div>
                    <div className={`font-mono truncate ${mutedText}`}>{chk.detail}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Prompt Content Safety & Guardrail Mode (Admin-Controlled Global Policy: Safe Mode, Child Mode, NSFW Mode) */}
      <div className={`border ${borderClass} ${surfaceClass} rounded-xl p-5 space-y-4`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className={`text-sm font-semibold ${headingText}`}>
              Prompt Content Safety &amp; Guardrail Policy (Admin Settings Control)
            </h3>
            <p className={`text-xs ${mutedText} mt-0.5`}>
              Controls global prompt filtering, vocabulary complexity, and content synthesis boundaries across Ask &amp; Math, Coding, Deep Research, and 8K Cinema Studio.
            </p>
          </div>
          <span
            className={`px-2.5 py-1 rounded-md text-[11px] font-mono border ${
              contentSafetyMode === 'Child Mode'
                ? 'bg-sky-500/15 text-sky-300 border-sky-500/40'
                : contentSafetyMode === 'NSFW Mode'
                ? 'bg-rose-500/15 text-rose-300 border-rose-500/40'
                : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
            }`}
          >
            Active Policy: {contentSafetyMode}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <button
            type="button"
            onClick={() => onChangeContentSafetyMode('Safe Mode')}
            className={`p-4 rounded-xl border text-left transition-all flex flex-col justify-between gap-2 ${
              contentSafetyMode === 'Safe Mode'
                ? 'border-emerald-500 bg-emerald-500/10 shadow-sm'
                : `${borderClass} ${subSurfaceClass} hover:border-slate-700`
            }`}
          >
            <div className="flex items-center justify-between">
              <span className={`text-sm font-semibold ${headingText}`}>Safe Mode (Default)</span>
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
            </div>
            <p className={`text-xs ${mutedText}`}>
              Standard institutional &amp; enterprise guardrails. Full academic, scientific, historical, and technical rigor with balanced content filtering.
            </p>
            <div className="text-[11px] font-mono text-emerald-400 pt-1">
              {contentSafetyMode === 'Safe Mode' ? '[ACTIVE POLICY]' : 'Activate Safe Mode ->'}
            </div>
          </button>

          <button
            type="button"
            onClick={() => onChangeContentSafetyMode('Child Mode')}
            className={`p-4 rounded-xl border text-left transition-all flex flex-col justify-between gap-2 ${
              contentSafetyMode === 'Child Mode'
                ? 'border-sky-500 bg-sky-500/10 shadow-sm'
                : `${borderClass} ${subSurfaceClass} hover:border-slate-700`
            }`}
          >
            <div className="flex items-center justify-between">
              <span className={`text-sm font-semibold ${headingText}`}>Child Mode (Ages 8–12)</span>
              <Baby className="w-4 h-4 text-sky-400" />
            </div>
            <p className={`text-xs ${mutedText}`}>
              Strict family-safe content filtering with age-adapted explanations, simplified vocabulary, and encouraging educational tone.
            </p>
            <div className="text-[11px] font-mono text-sky-400 pt-1">
              {contentSafetyMode === 'Child Mode' ? '[ACTIVE POLICY]' : 'Activate Child Mode ->'}
            </div>
          </button>

          <button
            type="button"
            onClick={() => onChangeContentSafetyMode('NSFW Mode')}
            className={`p-4 rounded-xl border text-left transition-all flex flex-col justify-between gap-2 ${
              contentSafetyMode === 'NSFW Mode'
                ? 'border-rose-500 bg-rose-500/10 shadow-sm'
                : `${borderClass} ${subSurfaceClass} hover:border-slate-700`
            }`}
          >
            <div className="flex items-center justify-between">
              <span className={`text-sm font-semibold ${headingText}`}>NSFW / Mature Mode</span>
              <Flame className="w-4 h-4 text-rose-400" />
            </div>
            <p className={`text-xs ${mutedText}`}>
              Unlocks unredacted mature creative writing, historical conflict analysis, and adult artistic themes under Administrator authorization.
            </p>
            <div className="text-[11px] font-mono text-rose-400 pt-1">
              {contentSafetyMode === 'NSFW Mode' ? '[ACTIVE POLICY]' : 'Activate NSFW Mode ->'}
            </div>
          </button>
        </div>
      </div>

      {/* Preset Runtime Environment Variables (Admin Settings Only — Never prompts end-users) */}
      <div className={`border ${borderClass} ${surfaceClass} rounded-xl p-5 space-y-4`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className={`text-sm font-semibold ${headingText}`}>
              Preset Runtime Environment Variables (Admin Settings Only)
            </h3>
            <p className={`text-xs ${mutedText} mt-0.5`}>
              These variables are pre-configured out of the box so the app never prompts users for environment variables at launch. Administrators can override them here at any time.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-md text-[11px] font-mono bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
            Preset &amp; Active
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* VITE_AETHERQUANT_OFFLINE_MODE */}
          <div className={`p-3.5 rounded-xl border ${borderClass} ${subSurfaceClass} space-y-2`}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-mono font-semibold text-sky-400">
                VITE_AETHERQUANT_OFFLINE_MODE
              </span>
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-mono ${
                  presetOfflineMode
                    ? 'bg-emerald-500/15 text-emerald-400'
                    : 'bg-amber-500/15 text-amber-400'
                }`}
              >
                {presetOfflineMode ? 'true (Air-Gapped)' : 'false (Hybrid Online)'}
              </span>
            </div>
            <p className={`text-[11px] ${mutedText}`}>
              Controls default offline air-gapped execution mode vs. multi-engine online search stream.
            </p>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => onChangePresetOfflineMode(true)}
                className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-semibold border transition-colors ${
                  presetOfflineMode
                    ? 'bg-emerald-500 text-slate-950 border-emerald-500'
                    : `${borderClass} ${headingText}`
                }`}
              >
                Preset: true (Offline)
              </button>
              <button
                type="button"
                onClick={() => onChangePresetOfflineMode(false)}
                className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-semibold border transition-colors ${
                  !presetOfflineMode
                    ? 'bg-sky-500 text-slate-950 border-sky-500'
                    : `${borderClass} ${headingText}`
                }`}
              >
                Preset: false (Online)
              </button>
            </div>
          </div>

          {/* VITE_AETHERQUANT_MODEL_CACHE_DIR */}
          <div className={`p-3.5 rounded-xl border ${borderClass} ${subSurfaceClass} space-y-2`}>
            <label
              htmlFor="preset-cache-dir-input"
              className="block text-xs font-mono font-semibold text-sky-400"
            >
              VITE_AETHERQUANT_MODEL_CACHE_DIR
            </label>
            <p className={`text-[11px] ${mutedText}`}>
              Preset local NVMe / UFS 4.0 shard cache path for quantized GGUF &amp; EXL2 weights.
            </p>
            <input
              id="preset-cache-dir-input"
              type="text"
              value={presetModelCacheDir}
              onChange={(e) => onChangePresetModelCacheDir(e.target.value)}
              className={`w-full px-3 py-1.5 text-xs font-mono rounded-lg border ${borderClass} ${surfaceClass} ${headingText}`}
            />
          </div>

          {/* VITE_AETHERQUANT_BACKUP_CRON */}
          <div className={`p-3.5 rounded-xl border ${borderClass} ${subSurfaceClass} space-y-2`}>
            <label
              htmlFor="preset-backup-cron-input"
              className="block text-xs font-mono font-semibold text-sky-400"
            >
              VITE_AETHERQUANT_BACKUP_CRON
            </label>
            <p className={`text-[11px] ${mutedText}`}>
              Automated encrypted Zstd state &amp; QLoRA adapter snapshot schedule.
            </p>
            <input
              id="preset-backup-cron-input"
              type="text"
              value={presetBackupCron}
              onChange={(e) => onChangePresetBackupCron(e.target.value)}
              className={`w-full px-3 py-1.5 text-xs font-mono rounded-lg border ${borderClass} ${surfaceClass} ${headingText}`}
            />
          </div>
        </div>
      </div>

      {/* Provider-backed Speech Synthesis */}
      <div
        data-testid="hardware-env-tts-voice-settings-panel"
        className={`border border-sky-500/35 ${surfaceClass} rounded-xl p-5 space-y-4`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Volume2 className="w-4 h-4 text-sky-400" />
            <div>
              <h3 className={`text-sm font-semibold ${headingText}`}>
                Provider-backed Speech Synthesis
              </h3>
              <p className={`text-xs ${mutedText}`}>
                Generates real audio through the configured OpenAI-compatible provider. This repository does not include local voice-model weights.
              </p>
            </div>
          </div>
          <span className="text-[11px] font-mono px-2.5 py-1 rounded bg-sky-500/15 text-sky-400 border border-sky-500/30">
            Provider voice: {effectiveVoiceId} · playback {effectiveSpeechRate.toFixed(1)}x
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Provider voice selection */}
          <div className="lg:col-span-7 space-y-2.5">
            <label
              htmlFor="tts-voice-selector-dropdown"
              className={`block text-xs font-semibold ${headingText}`}
            >
              Select provider voice
            </label>
            <select
              id="tts-voice-selector-dropdown"
              data-testid="hardware-tts-voice-select"
              value={effectiveVoiceId}
              onChange={(e) => handleSelectVoice(e.target.value)}
              className={`w-full px-3 py-2 text-xs font-mono rounded-lg border ${borderClass} ${subSurfaceClass} ${headingText}`}
            >
              {KOKORO_TTS_VOICES.map((voice) => (
                <option key={voice} value={voice}>
                  {voice}
                </option>
              ))}
            </select>
            <p className={`text-[11px] ${mutedText}`}>
              Provider availability varies; unsupported voices will return an explicit error.
            </p>
          </div>

          {/* Speech settings and provider audio preview */}
          <div
            className={`lg:col-span-5 p-3.5 rounded-xl border ${borderClass} ${subSurfaceClass} flex flex-col justify-between gap-3`}
          >
            <div className="space-y-3">
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <label htmlFor="tts-speech-rate-slider" className={`font-medium ${headingText}`}>
                    Audio playback speed
                  </label>
                  <span className="font-mono text-sky-400">{effectiveSpeechRate.toFixed(1)}x</span>
                </div>
                <input
                  id="tts-speech-rate-slider"
                  data-testid="hardware-tts-rate-slider"
                  type="range"
                  min={0.7}
                  max={1.6}
                  step={0.1}
                  value={effectiveSpeechRate}
                  onChange={(e) => handleChangeSpeechRate(Number(e.target.value))}
                  className="w-full accent-sky-500"
                />
              </div>

              <p className={`text-[11px] ${mutedText}`}>
                Playback speed applies to the preview player. Automatic reading of workspace responses is not wired.
              </p>

              <div className="space-y-1.5">
                <label
                  htmlFor="tts-preview-sample-input"
                  className={`block text-[11px] font-mono ${mutedText}`}
                >
                  Accessibility Audio Test Phrase:
                </label>
                <div className="flex gap-2">
                  <input
                    id="tts-preview-sample-input"
                    data-testid="hardware-tts-sample-input"
                    type="text"
                    value={ttsSampleText}
                    onChange={(e) => setTtsSampleText(e.target.value)}
                    className={`flex-1 px-2.5 py-1.5 text-xs rounded-lg border ${borderClass} ${surfaceClass} ${headingText}`}
                  />
                  <button
                    type="button"
                    data-testid="hardware-tts-synthesize-preview-btn"
                    onClick={handleSynthesizePreview}
                    disabled={isSynthesizingTts || !ttsSampleText.trim()}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:opacity-50 flex items-center gap-1.5 shrink-0"
                  >
                    <Play className="w-3.5 h-3.5" />
                    {isSynthesizingTts ? 'Synthesizing…' : 'Synthesize Audio'}
                  </button>
                </div>
                {ttsError && (
                  <p role="alert" className="text-xs text-rose-400">
                    Speech synthesis failed: {ttsError}
                  </p>
                )}
              </div>
            </div>

            <div className={`pt-2.5 border-t ${borderClass} space-y-1.5`}>
              {ttsPreviewResult ? (
                <>
                  <div className="text-[11px] font-mono text-emerald-400">
                    {ttsPreviewResult.modelUsed} · {ttsPreviewResult.voiceUsed} ·{' '}
                    {ttsPreviewResult.byteLength.toLocaleString()} bytes
                  </div>
                  <audio
                    ref={previewAudioRef}
                    data-testid="hardware-tts-preview-audio"
                    controls
                    src={ttsPreviewResult.audioDataUrl}
                    className="w-full h-8"
                  />
                </>
              ) : (
                <p className={`text-xs ${mutedText}`}>
                  No provider audio generated yet. Configure provider credentials to use speech synthesis.
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Deployment Topology Selector: Air-Gapped Local / On-Premises / Cloud */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {DEPLOYMENT_ENVS.map((env) => {
          const isSelected = deploymentMode === env.id;
          return (
            <button
              key={env.id}
              type="button"
              onClick={() => onSelectDeploymentMode(env.id)}
              className={`p-4 rounded-xl border text-left transition-colors flex flex-col justify-between gap-2 ${
                isSelected
                  ? 'border-emerald-500 bg-emerald-500/10'
                  : `${borderClass} ${surfaceClass} hover:border-slate-700`
              }`}
            >
              <div className="flex items-center justify-between">
                <span className={`text-sm font-semibold ${headingText}`}>{env.title}</span>
                <Cloud className="w-4 h-4 text-emerald-400" />
              </div>
              <p className={`text-xs ${mutedText}`}>{env.desc}</p>
              <div className="text-xs font-mono text-emerald-400 pt-1">
                {isSelected ? '[ACTIVE DEPLOYMENT ENVIRONMENT]' : 'Switch Environment ->'}
              </div>
            </button>
          );
        })}
      </div>

      {/* Hardware Profile Selector Cards with Explicit RAM, CPU, and Storage Specs */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {(Object.keys(HARDWARE_PROFILES) as HardwareProfileId[]).map((hwId) => {
          const hw = HARDWARE_PROFILES[hwId];
          const isSelected = hw.id === activeHardware.id;
          const IconComponent =
            hwId === 'mobile-arm64' ? Smartphone : hwId === 'laptop-unified' ? Laptop : Server;

          return (
            <button
              key={hw.id}
              type="button"
              onClick={() => onSelectHardware(hw.id)}
              className={`p-4 rounded-xl border text-left transition-colors flex flex-col justify-between gap-3 ${
                isSelected
                  ? 'border-sky-500 bg-sky-500/10'
                  : `${borderClass} ${surfaceClass} hover:border-slate-700`
              }`}
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className={`text-xs font-mono tabular-nums text-sky-400`}>
                    {hw.ramGb}GB RAM · {hw.cpuCores}-Core CPU · {hw.storageFreeGb}GB Disk
                  </span>
                  <IconComponent className="w-4 h-4 text-sky-400" />
                </div>
                <div className={`text-sm font-semibold ${headingText}`}>{hw.name}</div>
                <div className={`text-xs ${mutedText}`}>{hw.cpuSpecLabel}</div>
              </div>

              <div
                className={`pt-2 border-t ${borderClass} flex items-center justify-between text-xs font-mono tabular-nums ${mutedText}`}
              >
                <span>
                  Power: {hw.minPowerWatts}W–{hw.maxPowerWatts}W
                </span>
                <span className={isSelected ? 'text-sky-400 font-semibold' : ''}>
                  {isSelected ? 'Active Hardware' : 'Select Hardware'}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Interactive Power & Thermal Sliders + Live Telemetry */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div
          className={`lg:col-span-6 border ${borderClass} ${surfaceClass} rounded-xl p-5 space-y-5`}
        >
          <h3 className={`text-sm font-semibold ${headingText}`}>
            Dynamic Power & Thermal Ceiling Controls ({activeHardware.name})
          </h3>

          <div className="space-y-4">
            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="power-budget-slider" className={`font-medium ${headingText}`}>
                  Sustained Compute Power Envelope (Watts)
                </label>
                <span className="font-mono tabular-nums text-sky-400">
                  {powerBudgetWatts}W (Range {activeHardware.minPowerWatts}W–
                  {activeHardware.maxPowerWatts}W)
                </span>
              </div>
              <input
                id="power-budget-slider"
                type="range"
                min={activeHardware.minPowerWatts}
                max={activeHardware.maxPowerWatts}
                step={1}
                value={powerBudgetWatts}
                onChange={(e) => onChangePowerWatts(Number(e.target.value))}
                className="w-full accent-sky-500"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="thermal-limit-slider" className={`font-medium ${headingText}`}>
                  Skin / Junction Thermal Ceiling (°C)
                </label>
                <span className="font-mono tabular-nums text-amber-400">
                  {thermalLimitC}°C (Safe Max {activeHardware.safeMaxThermalC}°C)
                </span>
              </div>
              <input
                id="thermal-limit-slider"
                type="range"
                min={36}
                max={activeHardware.safeMaxThermalC}
                step={1}
                value={thermalLimitC}
                onChange={(e) => onChangeThermalLimitC(Number(e.target.value))}
                className="w-full accent-amber-500"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="ambient-temp-slider" className={`font-medium ${headingText}`}>
                  Ambient Environment Temperature (°C)
                </label>
                <span className={`font-mono tabular-nums ${mutedText}`}>{ambientTempC}°C</span>
              </div>
              <input
                id="ambient-temp-slider"
                type="range"
                min={15}
                max={40}
                step={1}
                value={ambientTempC}
                onChange={(e) => onChangeAmbientTempC(Number(e.target.value))}
                className="w-full accent-slate-400"
              />
            </div>
          </div>

          <div
            className={`p-3.5 rounded-lg border ${borderClass} ${subSurfaceClass} text-xs space-y-1.5`}
          >
            <div className={`font-semibold ${headingText}`}>
              Hardware Compatibility & Thermal Governance
            </div>
            <p className={mutedText}>
              Host Specs: <span className={headingText}>{activeHardware.ramGb}GB RAM</span>,{' '}
              <span className={headingText}>{activeHardware.cpuSpecLabel}</span>, and{' '}
              <span className={headingText}>{activeHardware.storageFreeGb}GB Flash Storage</span>.
              Models that exceed this hardware envelope are automatically hidden in the User
              Workspace while keeping multiple compatible parameter tiers ready.
            </p>
          </div>
        </div>

        {/* Right: Real-Time Computed Telemetry Grid */}
        <div
          className={`lg:col-span-6 border ${borderClass} ${surfaceClass} rounded-xl p-5 space-y-4`}
        >
          <h3 className={`text-sm font-semibold ${headingText}`}>
            Real-Time Hardware & Memory Telemetry ({activeModel.name})
          </h3>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 font-mono tabular-nums">
            <div className={`p-3 rounded-lg border ${borderClass} ${subSurfaceClass}`}>
              <div className={`text-xs ${mutedText}`}>Throughput</div>
              <div className={`text-lg font-semibold ${headingText} mt-0.5`}>
                {telemetry.estimatedTokensPerSec} tok/s
              </div>
              <div className={`text-[11px] ${mutedText}`}>
                {telemetry.powerEfficiencyTokPerWatt} tok/W
              </div>
            </div>

            <div className={`p-3 rounded-lg border ${borderClass} ${subSurfaceClass}`}>
              <div className={`text-xs ${mutedText}`}>Steady Temperature</div>
              <div
                className={`text-lg font-semibold mt-0.5 ${
                  telemetry.steadyStateTempC > thermalLimitC ? 'text-amber-400' : 'text-emerald-400'
                }`}
              >
                {telemetry.steadyStateTempC}°C
              </div>
              <div className={`text-[11px] ${mutedText}`}>
                Throttle: {telemetry.thermalThrottlePct}%
              </div>
            </div>

            <div className={`p-3 rounded-lg border ${borderClass} ${subSurfaceClass}`}>
              <div className={`text-xs ${mutedText}`}>Battery Endurance</div>
              <div className={`text-lg font-semibold ${headingText} mt-0.5`}>
                {telemetry.estimatedBatteryHours !== null
                  ? `${telemetry.estimatedBatteryHours} hrs`
                  : 'AC Mains'}
              </div>
              <div className={`text-[11px] ${mutedText}`}>
                Pacing: +{telemetry.interTokenPacingMs}ms
              </div>
            </div>

            <div className={`p-3 rounded-lg border ${borderClass} ${subSurfaceClass}`}>
              <div className={`text-xs ${mutedText}`}>Active Resident RAM</div>
              <div className={`text-lg font-semibold ${headingText} mt-0.5`}>
                {activeFootprint.totalRequiredRamGb} GB
              </div>
              <div className={`text-[11px] ${mutedText}`}>
                Host RAM: {activeHardware.ramGb} GB
              </div>
            </div>

            <div className={`p-3 rounded-lg border ${borderClass} ${subSurfaceClass}`}>
              <div className={`text-xs ${mutedText}`}>Flash Stream Offload</div>
              <div className={`text-lg font-semibold ${headingText} mt-0.5`}>
                {activeFootprint.flashStreamedGb} GB
              </div>
              <div className={`text-[11px] ${mutedText}`}>
                @{activeHardware.storageBandwidthGbPerSec} GB/s
              </div>
            </div>

            <div className={`p-3 rounded-lg border ${borderClass} ${subSurfaceClass}`}>
              <div className={`text-xs ${mutedText}`}>Model Min Specs</div>
              <div className={`text-sm font-semibold text-sky-400 mt-0.5`}>
                {activeModel.minRamGb}G RAM · {activeModel.minStorageGb}G Disk
              </div>
              <div className={`text-[11px] ${mutedText}`}>
                {activeModel.minCpuCores}-Core CPU Min
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Comparative Quantization Matrix across Active Hardware */}
      <div className={`border ${borderClass} ${surfaceClass} rounded-xl p-5 space-y-3`}>
        <h3 className={`text-sm font-semibold ${headingText}`}>
          Quantization Precision & Memory Footprint Matrix on {activeHardware.name}
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
            <thead>
              <tr className={`border-b ${borderClass} ${mutedText}`}>
                <th className="py-2 pr-4">Quant Format</th>
                <th className="py-2 pr-4">Bits / Weight</th>
                <th className="py-2 pr-4">Total Shard Size</th>
                <th className="py-2 pr-4">Resident RAM</th>
                <th className="py-2 pr-4">Flash Streamed</th>
                <th className="py-2 pr-4">Est. Speed</th>
                <th className="py-2">Hardware Fit</th>
              </tr>
            </thead>
            <tbody className={`divide-y ${isDark ? 'divide-slate-800/60' : 'divide-slate-200'}`}>
              {(Object.keys(QUANTIZATION_SPECS) as QuantizationType[]).map((qKey) => {
                const spec = QUANTIZATION_SPECS[qKey];
                const fp = calculateQuantizedFootprint(
                  activeModel.totalParamsBillions,
                  activeModel.activeParamsBillions,
                  qKey,
                  currentVersion.contextLength,
                  activeHardware
                );
                const tm = computeThermalAndPowerMetrics(
                  activeHardware,
                  qKey,
                  powerBudgetWatts,
                  thermalLimitC,
                  activeModel.activeParamsBillions,
                  ambientTempC
                );
                return (
                  <tr key={qKey}>
                    <td className={`py-2.5 pr-4 font-semibold ${headingText}`}>{qKey}</td>
                    <td className="py-2.5 pr-4">{spec.bitsPerWeight} bpw</td>
                    <td className="py-2.5 pr-4">{fp.totalWeightsGb} GB</td>
                    <td className="py-2.5 pr-4">{fp.totalRequiredRamGb} GB</td>
                    <td className="py-2.5 pr-4">{fp.flashStreamedGb} GB</td>
                    <td className="py-2.5 pr-4 text-sky-400">{tm.estimatedTokensPerSec} tok/s</td>
                    <td className="py-2.5">
                      <span
                        className={
                          fp.fitsInMemoryWithFlashOffload ? 'text-emerald-400' : 'text-amber-400'
                        }
                      >
                        {fp.fitsInMemoryWithFlashOffload
                          ? 'Fits in Local RAM'
                          : 'Requires Flash Paging'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
