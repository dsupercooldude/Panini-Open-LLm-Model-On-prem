import React, { useEffect, useState } from 'react';
import { Activity, RefreshCw, ShieldCheck, Radio, SlidersHorizontal, RotateCcw, Save } from 'lucide-react';
import type { CentralizedLogEntry } from '../utils/initialData';

export interface ContainerDiagnosticItem {
  id: string;
  serviceName: string;
  poolId: string;
  envVarName: string;
  endpointUrl: string;
  healthEndpoint: string;
  status: 'online' | 'degraded' | 'unreachable';
  httpStatus?: number;
  latencyMs: number;
  uptimeSeconds: number;
  vramUsedMb: number | null;
  vramTotalMb: number | null;
  vramUtilizationPct: number | null;
  loadedModels: string[];
  detail: string;
  checkedAtUtc: string;
}

export interface SystemDiagnosticsData {
  checkedAtUtc: string;
  orchestratorUptimeSeconds: number;
  onlineCount: number;
  totalCount: number;
  avgLatencyMs: number;
  hostGpuName?: string;
  hostVramUsedMb: number | null;
  hostVramTotalMb: number | null;
  hostVramUtilizationPct: number | null;
  containers: ContainerDiagnosticItem[];
}

interface VerificationSummary {
  verifiedAtUtc: string;
  overallPassed: boolean;
  atLeastOneActiveModelWorking: boolean;
  activeWorkingModels: string[];
  zeroPaidFeaturesEnforced: boolean;
  passedChecks: number;
  totalChecks: number;
}

interface SystemDiagnosticsViewProps {
  logs: CentralizedLogEntry[];
  onRefreshCentralLogs: () => Promise<void> | void;
  onOpenCentralLogsTab: () => void;
  isDark: boolean;
}

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return 'Offline';
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(hrs).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
}

export const SystemDiagnosticsView: React.FC<SystemDiagnosticsViewProps> = ({
  logs,
  onRefreshCentralLogs,
  onOpenCentralLogsTab,
  isDark,
}) => {
  const [diagnostics, setDiagnostics] = useState<SystemDiagnosticsData | null>(null);
  const [verificationSummary, setVerificationSummary] = useState<VerificationSummary | null>(null);
  const [loggedCount, setLoggedCount] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isVerifying, setIsVerifying] = useState(false);
  const [pingingId, setPingingId] = useState<string | null>(null);
  const [autoPoll, setAutoPoll] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [logFilter, setLogFilter] = useState<'ALL' | 'ContainerMesh' | 'CRITICAL'>('ALL');
  const [showParamsEditor, setShowParamsEditor] = useState(false);
  const [backendParams, setBackendParams] = useState<Record<string, string>>({});
  const [defaultParams, setDefaultParams] = useState<Record<string, string>>({});
  const [modifiedParamKeys, setModifiedParamKeys] = useState<string[]>([]);
  const [isSavingParams, setIsSavingParams] = useState(false);
  const [paramsStatusMsg, setParamsStatusMsg] = useState<string | null>(null);

  const borderClass = isDark ? 'border-slate-800' : 'border-slate-200';
  const surfaceClass = isDark ? 'bg-slate-900/75' : 'bg-white';
  const subSurfaceClass = isDark ? 'bg-slate-950/60' : 'bg-slate-50';
  const headingText = isDark ? 'text-slate-100' : 'text-slate-900';
  const mutedText = isDark ? 'text-slate-400' : 'text-slate-500';

  const fetchDiagnostics = async () => {
    try {
      setError(null);
      const res = await fetch('/api/onprem/diagnostics');
      const data = (await res.json()) as {
        ok?: boolean;
        diagnostics?: SystemDiagnosticsData;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.diagnostics) {
        throw new Error(data.error || `Diagnostics returned HTTP ${res.status}`);
      }
      setDiagnostics(data.diagnostics);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch diagnostics telemetry.');
    } finally {
      setIsLoading(false);
    }
  };

  const fetchBackendParameters = async () => {
    try {
      const res = await fetch('/api/onprem/parameters');
      const data = (await res.json()) as {
        ok?: boolean;
        activeParams?: Record<string, string>;
        defaultParams?: Record<string, string>;
        modifiedKeys?: string[];
      };
      if (res.ok && data.ok && data.activeParams) {
        setBackendParams(data.activeParams);
        setDefaultParams(data.defaultParams || data.activeParams);
        setModifiedParamKeys(data.modifiedKeys || []);
      }
    } catch {
      // Keep existing state if transient poll fails
    }
  };

  useEffect(() => {
    void fetchDiagnostics();
    void fetchBackendParameters();
  }, []);

  useEffect(() => {
    if (!autoPoll) return;
    const timer = window.setInterval(() => {
      void fetchDiagnostics();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [autoPoll]);

  const handleRunVerificationAndLog = async () => {
    setIsVerifying(true);
    setError(null);
    try {
      const res = await fetch('/api/onprem/diagnostics/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requireAllPhases: false }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        diagnostics?: SystemDiagnosticsData;
        report?: VerificationSummary;
        loggedCount?: number;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `Verification returned HTTP ${res.status}`);
      }
      if (data.diagnostics) setDiagnostics(data.diagnostics);
      if (data.report) setVerificationSummary(data.report);
      if (typeof data.loggedCount === 'number') setLoggedCount(data.loggedCount);
      await onRefreshCentralLogs();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Container verification run failed.');
    } finally {
      setIsVerifying(false);
    }
  };

  const handlePingContainer = async (id: string) => {
    setPingingId(id);
    setError(null);
    try {
      const res = await fetch('/api/onprem/diagnostics/ping', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        container?: ContainerDiagnosticItem;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.container) {
        throw new Error(data.error || `Ping failed with HTTP ${res.status}`);
      }
      setDiagnostics((prev) =>
        prev
          ? {
              ...prev,
              containers: prev.containers.map((c) =>
                c.id === data.container!.id ? data.container! : c
              ),
              onlineCount: prev.containers
                .map((c) => (c.id === data.container!.id ? data.container! : c))
                .filter((c) => c.status === 'online').length,
            }
          : prev
      );
      await onRefreshCentralLogs();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Container ping failed.');
    } finally {
      setPingingId(null);
    }
  };

  const handleSaveBackendParams = async () => {
    setIsSavingParams(true);
    setError(null);
    setParamsStatusMsg(null);
    try {
      const res = await fetch('/api/onprem/parameters', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ params: backendParams }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        activeParams?: Record<string, string>;
        defaultParams?: Record<string, string>;
        modifiedKeys?: string[];
        error?: string;
      };
      if (!res.ok || !data.ok || !data.activeParams) {
        throw new Error(data.error || `Failed to save parameters (HTTP ${res.status})`);
      }
      setBackendParams(data.activeParams);
      setDefaultParams(data.defaultParams || data.activeParams);
      setModifiedParamKeys(data.modifiedKeys || []);
      setParamsStatusMsg('Backend parameters saved and applied live.');
      await Promise.all([fetchDiagnostics(), onRefreshCentralLogs()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save backend parameters.');
    } finally {
      setIsSavingParams(false);
    }
  };

  const handleResetBackendParams = async () => {
    setIsSavingParams(true);
    setError(null);
    setParamsStatusMsg(null);
    try {
      const res = await fetch('/api/onprem/parameters/reset', { method: 'POST' });
      const data = (await res.json()) as {
        ok?: boolean;
        activeParams?: Record<string, string>;
        defaultParams?: Record<string, string>;
        modifiedKeys?: string[];
        error?: string;
      };
      if (!res.ok || !data.ok || !data.activeParams) {
        throw new Error(data.error || `Failed to reset parameters (HTTP ${res.status})`);
      }
      setBackendParams(data.activeParams);
      setDefaultParams(data.defaultParams || data.activeParams);
      setModifiedParamKeys(data.modifiedKeys || []);
      setParamsStatusMsg('Restored all pre-filled system defaults.');
      await Promise.all([fetchDiagnostics(), onRefreshCentralLogs()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reset backend parameters.');
    } finally {
      setIsSavingParams(false);
    }
  };

  const filteredLogs = logs
    .filter((entry) => {
      if (logFilter === 'ContainerMesh') {
        return entry.subsystem === 'ContainerMesh' || entry.subsystem === 'CICD';
      }
      if (logFilter === 'CRITICAL') {
        return entry.severity === 'CRITICAL';
      }
      return true;
    })
    .slice(0, 12);

  return (
    <div data-testid="system-diagnostics-view" className="space-y-6">
      {/* Header & Actions */}
      <div className={`border ${borderClass} ${surfaceClass} rounded-xl p-5 space-y-4`}>
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <h2 className={`text-lg font-semibold ${headingText} flex items-center gap-2`}>
              <Activity className="w-5 h-5 text-sky-400 shrink-0" />
              <span>System Diagnostics</span>
            </h2>
            <p className={`text-xs ${mutedText}`}>
              Real-time container health, service uptime, latency, and VRAM utilization across every backend service defined in the environment configuration.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="diagnostics-live-poll-toggle"
              onClick={() => setAutoPoll((prev) => !prev)}
              className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                autoPoll
                  ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-300'
                  : `${borderClass} ${subSurfaceClass} ${mutedText}`
              }`}
            >
              <Radio className="w-3.5 h-3.5" />
              <span>{autoPoll ? 'Live Polling (5s): On' : 'Live Polling (5s): Off'}</span>
            </button>
            <button
              type="button"
              data-testid="diagnostics-refresh-btn"
              onClick={() => void fetchDiagnostics()}
              className={`px-3 py-2 text-xs font-medium rounded-lg border ${borderClass} ${subSurfaceClass} ${headingText} hover:border-sky-500/50 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0`}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh Telemetry</span>
            </button>
            <button
              type="button"
              data-testid="diagnostics-verify-and-log-btn"
              disabled={isVerifying}
              onClick={() => void handleRunVerificationAndLog()}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:opacity-50 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>
                {isVerifying
                  ? 'Verifying Containers...'
                  : 'Run Post-Deploy Verification & Log'}
              </span>
            </button>
          </div>
        </div>

        {error && (
          <div
            data-testid="diagnostics-error-banner"
            className="p-3 rounded-lg border border-rose-500/50 bg-rose-950/30 text-xs text-rose-200"
          >
            {error}
          </div>
        )}

        {/* Cluster Summary Telemetry Row */}
        <div
          data-testid="diagnostics-summary-cards"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
        >
          <div className={`p-4 rounded-xl border ${borderClass} ${subSurfaceClass} space-y-1.5`}>
            <div className={`text-xs ${mutedText}`}>Active Containers</div>
            <div className={`text-2xl font-semibold font-mono tabular-nums ${headingText}`}>
              {diagnostics ? `${diagnostics.onlineCount} / ${diagnostics.totalCount}` : '—'}
            </div>
            <div className={`text-xs ${mutedText}`}>
              {diagnostics
                ? diagnostics.onlineCount === diagnostics.totalCount && diagnostics.totalCount > 0
                  ? 'All configured services online'
                  : diagnostics.onlineCount > 0
                  ? 'Partial pool active'
                  : 'No containers currently reachable'
                : 'Probing endpoints...'}
            </div>
          </div>

          <div className={`p-4 rounded-xl border ${borderClass} ${subSurfaceClass} space-y-1.5`}>
            <div className={`text-xs ${mutedText}`}>Cluster VRAM Utilization</div>
            <div className={`text-2xl font-semibold font-mono tabular-nums ${headingText}`}>
              {diagnostics?.hostVramUtilizationPct !== null &&
              diagnostics?.hostVramUtilizationPct !== undefined
                ? `${diagnostics.hostVramUtilizationPct}%`
                : diagnostics?.hostVramUsedMb !== null && diagnostics?.hostVramUsedMb !== undefined
                ? `${diagnostics.hostVramUsedMb} MB`
                : 'CPU Fallback'}
            </div>
            <div className="w-full h-1.5 rounded bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-sky-400 transition-all"
                style={{
                  width: `${Math.max(
                    0,
                    Math.min(100, diagnostics?.hostVramUtilizationPct || 0)
                  )}%`,
                }}
              />
            </div>
            <div className={`text-xs font-mono tabular-nums ${mutedText}`}>
              {diagnostics?.hostVramUsedMb !== null && diagnostics?.hostVramUsedMb !== undefined
                ? `${diagnostics.hostVramUsedMb}${
                    diagnostics.hostVramTotalMb ? ` / ${diagnostics.hostVramTotalMb}` : ''
                  } MB`
                : diagnostics?.hostGpuName || 'No GPU device attached'}
            </div>
          </div>

          <div className={`p-4 rounded-xl border ${borderClass} ${subSurfaceClass} space-y-1.5`}>
            <div className={`text-xs ${mutedText}`}>Orchestrator Uptime</div>
            <div className={`text-2xl font-semibold font-mono tabular-nums ${headingText}`}>
              {diagnostics ? formatDuration(diagnostics.orchestratorUptimeSeconds) : '—'}
            </div>
            <div className={`text-xs font-mono tabular-nums ${mutedText}`}>
              Checked {diagnostics ? diagnostics.checkedAtUtc.slice(11, 19) + ' UTC' : 'pending'}
            </div>
          </div>

          <div className={`p-4 rounded-xl border ${borderClass} ${subSurfaceClass} space-y-1.5`}>
            <div className={`text-xs ${mutedText}`}>Average Ping Latency</div>
            <div className={`text-2xl font-semibold font-mono tabular-nums ${headingText}`}>
              {diagnostics ? `${diagnostics.avgLatencyMs} ms` : '—'}
            </div>
            <div className={`text-xs ${mutedText}`}>
              {verificationSummary
                ? `Last verify: ${verificationSummary.passedChecks}/${verificationSummary.totalChecks} checks (${loggedCount || 0} logged)`
                : 'Click Verify to log audit trail'}
            </div>
          </div>
        </div>
      </div>

      {/* Container Health, Uptime & VRAM Matrix */}
      <div className={`border ${borderClass} ${surfaceClass} rounded-xl p-5 space-y-4`}>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h3 className={`text-sm font-semibold ${headingText}`}>
              Environment-Configured Container Services
            </h3>
            <p className={`text-xs ${mutedText} mt-0.5`}>
              Each row reflects live HTTP health checks against endpoints loaded from environment variables.
            </p>
          </div>
          <div className={`text-xs font-mono tabular-nums ${mutedText}`}>
            Zero Paid APIs Enforced · Local Mesh Only
          </div>
        </div>

        {isLoading && !diagnostics ? (
          <div className={`p-6 text-center text-xs ${mutedText}`}>
            Probing configured backend containers...
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table
              data-testid="diagnostics-container-table"
              className="w-full text-left border-collapse"
            >
              <thead>
                <tr className={`border-b ${borderClass} text-xs ${mutedText}`}>
                  <th className="py-2.5 px-3 font-medium">Service</th>
                  <th className="py-2.5 px-3 font-medium">Endpoint &amp; Env Var</th>
                  <th className="py-2.5 px-3 font-medium">Status</th>
                  <th className="py-2.5 px-3 font-medium">Uptime</th>
                  <th className="py-2.5 px-3 font-medium">Latency</th>
                  <th className="py-2.5 px-3 font-medium">VRAM Utilization</th>
                  <th className="py-2.5 px-3 font-medium">Details / Models</th>
                  <th className="py-2.5 px-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-xs">
                {(diagnostics?.containers || []).map((container) => {
                  const statusTone =
                    container.status === 'online'
                      ? 'text-emerald-400 font-semibold'
                      : container.status === 'degraded'
                      ? 'text-amber-400 font-semibold'
                      : 'text-rose-400 font-semibold';
                  const vramPct = container.vramUtilizationPct;
                  return (
                    <tr
                      key={container.id}
                      data-testid={`diagnostics-row-${container.id}`}
                      className="hover:bg-slate-800/20"
                    >
                      <td className={`py-3 px-3 font-medium ${headingText} whitespace-nowrap`}>
                        {container.serviceName}
                      </td>
                      <td className="py-3 px-3">
                        <div className={`font-mono ${headingText}`}>{container.healthEndpoint}</div>
                        <div className={`font-mono text-[11px] ${mutedText}`}>
                          {container.envVarName}
                        </div>
                      </td>
                      <td className={`py-3 px-3 whitespace-nowrap ${statusTone}`}>
                        {container.status === 'online'
                          ? 'Online'
                          : container.status === 'degraded'
                          ? `Degraded (${container.httpStatus ?? 'ERR'})`
                          : 'Unreachable'}
                      </td>
                      <td className={`py-3 px-3 font-mono tabular-nums whitespace-nowrap ${headingText}`}>
                        {formatDuration(container.uptimeSeconds)}
                      </td>
                      <td className={`py-3 px-3 font-mono tabular-nums whitespace-nowrap ${mutedText}`}>
                        {container.latencyMs} ms
                      </td>
                      <td className="py-3 px-3 min-w-[155px]">
                        {container.vramUsedMb !== null ? (
                          <div className="space-y-1">
                            <div className={`font-mono tabular-nums ${headingText}`}>
                              {container.vramUsedMb}
                              {container.vramTotalMb ? ` / ${container.vramTotalMb}` : ''} MB
                              {vramPct !== null ? ` (${vramPct}%)` : ''}
                            </div>
                            {vramPct !== null && (
                              <div className="w-full h-1.5 rounded bg-slate-800 overflow-hidden">
                                <div
                                  className="h-full bg-emerald-400 transition-all"
                                  style={{ width: `${Math.max(0, Math.min(100, vramPct))}%` }}
                                />
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className={`font-mono ${mutedText}`}>
                            {container.status === 'online' ? 'CPU / Shared' : 'N/A'}
                          </span>
                        )}
                      </td>
                      <td className={`py-3 px-3 max-w-[260px] truncate ${mutedText}`} title={container.detail}>
                        {container.detail}
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          data-testid={`ping-container-${container.id}`}
                          disabled={pingingId === container.id}
                          onClick={() => void handlePingContainer(container.id)}
                          className={`px-3 py-1.5 text-xs font-medium rounded-lg border ${borderClass} ${subSurfaceClass} ${headingText} hover:border-sky-500/60 disabled:opacity-50 transition-colors`}
                        >
                          {pingingId === container.id ? 'Pinging...' : 'Ping'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Pre-Filled Backend System Parameters (No Manual Env Entry Required) */}
      <div className={`border ${borderClass} ${surfaceClass} rounded-xl p-5 space-y-4`}>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className={`text-sm font-semibold ${headingText} flex items-center gap-2`}>
              <SlidersHorizontal className="w-4 h-4 text-sky-400 shrink-0" />
              <span>Pre-Filled System Parameters (Backend-Managed)</span>
            </h3>
            <p className={`text-xs ${mutedText} mt-0.5`}>
              All {Object.keys(backendParams).length || 17} service URLs and open-source model defaults are provided automatically by the backend ({modifiedParamKeys.length} custom override{modifiedParamKeys.length === 1 ? '' : 's'}).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="diagnostics-toggle-params-btn"
              onClick={() => setShowParamsEditor((prev) => !prev)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border ${borderClass} ${subSurfaceClass} ${headingText} hover:border-sky-500/60 transition-colors`}
            >
              {showParamsEditor ? 'Hide Parameters' : 'Edit Backend Parameters'}
            </button>
          </div>
        </div>

        {paramsStatusMsg && (
          <div
            data-testid="diagnostics-params-status"
            className="p-2.5 rounded-lg border border-emerald-500/40 bg-emerald-950/30 text-xs text-emerald-200"
          >
            {paramsStatusMsg}
          </div>
        )}

        {showParamsEditor && (
          <div data-testid="diagnostics-params-editor" className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {Object.entries(backendParams).map(([key, value]) => {
                const isModified = value !== defaultParams[key];
                return (
                  <label key={key} className="block space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className={`font-mono font-medium ${headingText}`}>{key}</span>
                      {isModified && (
                        <span className="text-[11px] font-medium text-sky-400">Override</span>
                      )}
                    </div>
                    <input
                      type="text"
                      aria-label={key}
                      data-testid={`param-input-${key}`}
                      value={value}
                      onChange={(e) =>
                        setBackendParams((prev) => ({ ...prev, [key]: e.target.value }))
                      }
                      className={`w-full px-3 py-1.5 text-xs font-mono rounded-lg border ${borderClass} ${subSurfaceClass} ${headingText} focus:outline-none focus:border-sky-500`}
                    />
                  </label>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-800/60">
              <button
                type="button"
                data-testid="diagnostics-reset-params-btn"
                disabled={isSavingParams}
                onClick={() => void handleResetBackendParams()}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border ${borderClass} ${subSurfaceClass} ${headingText} hover:border-amber-500/60 disabled:opacity-50 transition-colors flex items-center gap-1.5`}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset to System Defaults</span>
              </button>
              <button
                type="button"
                data-testid="diagnostics-save-params-btn"
                disabled={isSavingParams}
                onClick={() => void handleSaveBackendParams()}
                className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:opacity-50 transition-colors flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isSavingParams ? 'Saving...' : 'Save Backend Parameters'}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Central Verification Log Stream */}
      <div className={`border ${borderClass} ${surfaceClass} rounded-xl p-5 space-y-4`}>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className={`text-sm font-semibold ${headingText}`}>
              Central Logging System — Post-Deployment &amp; Health Events
            </h3>
            <p className={`text-xs ${mutedText} mt-0.5`}>
              Real-time events persisted from post-deployment verification scripts, manual pings, and cluster subsystems.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className={`flex items-center gap-1 p-1 rounded-lg border ${borderClass} ${subSurfaceClass}`}>
              {(['ALL', 'ContainerMesh', 'CRITICAL'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setLogFilter(tab)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                    logFilter === tab
                      ? 'bg-sky-500 text-slate-950 font-semibold'
                      : `${mutedText} hover:text-slate-200`
                  }`}
                >
                  {tab === 'ContainerMesh' ? 'Container Mesh' : tab}
                </button>
              ))}
            </div>
            <button
              type="button"
              data-testid="diagnostics-open-full-logs-btn"
              onClick={onOpenCentralLogsTab}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border ${borderClass} ${subSurfaceClass} ${headingText} hover:border-sky-500/60 transition-colors`}
            >
              Open Full Central Logs
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table
            data-testid="diagnostics-central-logs-table"
            className="w-full text-left border-collapse"
          >
            <thead>
              <tr className={`border-b ${borderClass} text-xs ${mutedText}`}>
                <th className="py-2 px-3 font-medium">Timestamp</th>
                <th className="py-2 px-3 font-medium">Severity</th>
                <th className="py-2 px-3 font-medium">Subsystem</th>
                <th className="py-2 px-3 font-medium">Event Message</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/50 text-xs font-mono tabular-nums">
              {filteredLogs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-800/20">
                  <td className={`py-2 px-3 whitespace-nowrap ${mutedText}`}>{log.timestamp}</td>
                  <td className="py-2 px-3 whitespace-nowrap">
                    <span
                      className={
                        log.severity === 'CRITICAL'
                          ? 'text-rose-400 font-semibold'
                          : log.severity === 'WARN'
                          ? 'text-amber-400'
                          : 'text-emerald-400'
                      }
                    >
                      {log.severity}
                    </span>
                  </td>
                  <td className={`py-2 px-3 whitespace-nowrap ${headingText}`}>{log.subsystem}</td>
                  <td className={`py-2 px-3 font-sans ${headingText}`}>{log.message}</td>
                </tr>
              ))}
              {filteredLogs.length === 0 && (
                <tr>
                  <td colSpan={4} className={`py-4 px-3 text-center font-sans ${mutedText}`}>
                    No central log entries match the selected filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
