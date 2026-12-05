import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { ClaimEvidenceCheck } from './researchVerification';

export interface SessionRecordStore {
  createSession(sessionId: string, expiresAt: number, createdAt: number): void;
  getSessionExpiry(sessionId: string): number | undefined;
  deleteSession(sessionId: string): void;
  deleteExpiredSessions(now: number): void;
}

export interface ResearchValidationRecord {
  query: string;
  sourceCount: number;
  independentDomainCount: number;
  validationStatus: 'multiple_hosts' | 'single_host' | 'unverified';
  sources: Array<{ title: string; url: string; domain: string; snippet?: string }>;
  claimChecks?: ClaimEvidenceCheck[];
  createdAt: string;
}

export interface ResearchSourceRecord {
  title: string;
  url: string;
  domain: string;
  snippet: string;
  sourceEngine?: string;
  createdAt?: string;
}

export interface OnPremGpuJobRecord {
  jobId: string;
  jobType: 'image_flux1' | 'video_ltx' | 'audio_kokoro_tts' | 'audio_whisper_stt' | 'audio_musicgen' | 'lora_unsloth_train' | 'gguf_export';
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

export interface CentralLogRecord {
  id: string;
  timestamp: string;
  severity: 'INFO' | 'WARN' | 'CRITICAL';
  subsystem: 'QuantEngine' | 'ThermalGov' | 'VideoPacer' | 'AuthRBAC' | 'BackupSync' | 'CICD' | 'ContainerMesh';
  message: string;
  acknowledged: boolean;
}

export interface Phase4EvalRunRecord {
  evalId: string;
  targetModel: string;
  passedChecks: number;
  totalChecks: number;
  accuracyPct: number;
  avgLatencyMs: number;
  checks: Array<{
    id: string;
    name: string;
    phase: string;
    passed: boolean;
    latencyMs: number;
    detail: string;
  }>;
  createdAt: string;
}

export class SqliteStore implements SessionRecordStore {
  private readonly db: DatabaseSync;

  constructor(filePath: string) {
    if (filePath !== ':memory:') mkdirSync(path.dirname(filePath), { recursive: true });
    this.db = new DatabaseSync(filePath);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS sessions (
        session_id TEXT PRIMARY KEY,
        expires_at INTEGER NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS sessions_expires_at ON sessions(expires_at);
      CREATE TABLE IF NOT EXISTS research_validations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        query TEXT NOT NULL,
        source_count INTEGER NOT NULL,
        independent_domain_count INTEGER NOT NULL,
        validation_status TEXT NOT NULL,
        sources_json TEXT NOT NULL,
        claim_checks_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS model_training_jobs (
        job_id TEXT PRIMARY KEY,
        model_name TEXT NOT NULL,
        status TEXT NOT NULL,
        provider TEXT NOT NULL,
        created_at TEXT NOT NULL,
        detail_json TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS research_sources (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        url TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        domain TEXT NOT NULL,
        snippet TEXT NOT NULL,
        source_engine TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE VIRTUAL TABLE IF NOT EXISTS research_sources_fts USING fts5(
        title, url, domain, snippet, source_engine,
        tokenize = 'unicode61'
      );
      CREATE TABLE IF NOT EXISTS onprem_gpu_jobs (
        job_id TEXT PRIMARY KEY,
        job_type TEXT NOT NULL,
        status TEXT NOT NULL,
        target_pool TEXT NOT NULL,
        target_replica_url TEXT NOT NULL,
        model_name TEXT NOT NULL,
        vram_evicted INTEGER NOT NULL DEFAULT 0,
        payload_json TEXT NOT NULL,
        result_json TEXT,
        error_text TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS onprem_gpu_jobs_created_at ON onprem_gpu_jobs(created_at DESC);
      CREATE TABLE IF NOT EXISTS central_logs (
        id TEXT PRIMARY KEY,
        timestamp TEXT NOT NULL,
        severity TEXT NOT NULL,
        subsystem TEXT NOT NULL,
        message TEXT NOT NULL,
        acknowledged INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS system_runtime_params (
        param_key TEXT PRIMARY KEY,
        param_value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS phase4_eval_runs (
        eval_id TEXT PRIMARY KEY,
        target_model TEXT NOT NULL,
        passed_checks INTEGER NOT NULL,
        total_checks INTEGER NOT NULL,
        accuracy_pct REAL NOT NULL,
        avg_latency_ms INTEGER NOT NULL,
        checks_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS phase4_eval_runs_created_at ON phase4_eval_runs(created_at DESC);
    `);
    const researchColumns = this.db
      .prepare('PRAGMA table_info(research_validations)')
      .all() as Array<{ name: string }>;
    if (!researchColumns.some((column) => column.name === 'claim_checks_json')) {
      this.db.exec(
        "ALTER TABLE research_validations ADD COLUMN claim_checks_json TEXT NOT NULL DEFAULT '[]'"
      );
    }
  }

  createSession(sessionId: string, expiresAt: number, createdAt: number): void {
    this.db
      .prepare('INSERT INTO sessions(session_id, expires_at, created_at) VALUES (?, ?, ?)')
      .run(sessionId, expiresAt, createdAt);
  }

  getSessionExpiry(sessionId: string): number | undefined {
    const row = this.db
      .prepare('SELECT expires_at FROM sessions WHERE session_id = ?')
      .get(sessionId) as { expires_at: number } | undefined;
    return row?.expires_at;
  }

  deleteSession(sessionId: string): void {
    this.db.prepare('DELETE FROM sessions WHERE session_id = ?').run(sessionId);
  }

  deleteExpiredSessions(now: number): void {
    this.db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now);
  }

  saveResearchValidation(record: ResearchValidationRecord): void {
    this.db
      .prepare(
        `INSERT INTO research_validations
          (query, source_count, independent_domain_count, validation_status, sources_json, claim_checks_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        record.query,
        record.sourceCount,
        record.independentDomainCount,
        record.validationStatus,
        JSON.stringify(record.sources),
        JSON.stringify(record.claimChecks || []),
        record.createdAt
      );
  }

  upsertResearchSources(sources: ResearchSourceRecord[]): number {
    const sourceStatement = this.db.prepare(
      `INSERT INTO research_sources (url, title, domain, snippet, source_engine, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(url) DO UPDATE SET
         title = excluded.title,
         domain = excluded.domain,
         snippet = excluded.snippet,
         source_engine = excluded.source_engine,
         updated_at = excluded.updated_at`
    );
    const selectId = this.db.prepare('SELECT id FROM research_sources WHERE url = ?');
    const deleteIndex = this.db.prepare('DELETE FROM research_sources_fts WHERE rowid = ?');
    const insertIndex = this.db.prepare(
      `INSERT INTO research_sources_fts (rowid, title, url, domain, snippet, source_engine)
       VALUES (?, ?, ?, ?, ?, ?)`
    );
    let indexed = 0;
    this.db.exec('BEGIN');
    try {
      for (const source of sources) {
        const snippet = source.snippet.trim().slice(0, 4000);
        let url: URL;
        try {
          url = new URL(source.url);
        } catch {
          continue;
        }
        if (url.protocol !== 'https:' || !snippet) continue;

        const canonicalUrl = url.toString();
        const title = source.title.trim().slice(0, 500) || canonicalUrl;
        const domain = url.hostname.toLowerCase().replace(/^www\./, '');
        sourceStatement.run(
          canonicalUrl,
          title,
          domain,
          snippet,
          (source.sourceEngine || 'Retrieved source').slice(0, 200),
          source.createdAt || new Date().toISOString()
        );
        const row = selectId.get(canonicalUrl) as { id: number } | undefined;
        if (!row) throw new Error('Failed to resolve indexed research source.');
        deleteIndex.run(row.id);
        insertIndex.run(
          row.id,
          title,
          canonicalUrl,
          domain,
          snippet,
          (source.sourceEngine || 'Retrieved source').slice(0, 200)
        );
        indexed += 1;
      }
      this.db.exec('COMMIT');
      return indexed;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  getResearchSourcesByUrls(urls: string[]): ResearchSourceRecord[] {
    const uniqueUrls = [...new Set(urls)].slice(0, 20);
    if (!uniqueUrls.length) return [];
    const placeholders = uniqueUrls.map(() => '?').join(', ');
    const rows = this.db
      .prepare(
        `SELECT title, url, domain, snippet, source_engine, updated_at
         FROM research_sources WHERE url IN (${placeholders})`
      )
      .all(...uniqueUrls) as Array<{
      title: string;
      url: string;
      domain: string;
      snippet: string;
      source_engine: string;
      updated_at: string;
    }>;
    return rows.map((row) => ({
      title: row.title,
      url: row.url,
      domain: row.domain,
      snippet: row.snippet,
      sourceEngine: row.source_engine,
      createdAt: row.updated_at,
    }));
  }

  searchResearchSources(
    query: string,
    limit = 5
  ): Array<ResearchSourceRecord & { score: number }> {
    const terms = [...new Set(query.toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) || [])]
      .filter((term) => term.length > 1)
      .slice(0, 24);
    if (!terms.length) return [];

    const matchQuery = terms.map((term) => `"${term.replace(/"/g, '""')}"`).join(' OR ');
    const safeLimit = Math.max(1, Math.min(10, Math.floor(limit)));
    const rows = this.db
      .prepare(
        `SELECT s.title, s.url, s.domain, s.snippet, s.source_engine, s.updated_at,
                bm25(research_sources_fts, 5.0, 0.1, 1.0, 3.0, 0.5) AS score
         FROM research_sources_fts
         JOIN research_sources s ON s.id = research_sources_fts.rowid
         WHERE research_sources_fts MATCH ?
         ORDER BY score ASC, s.updated_at DESC
         LIMIT ?`
      )
      .all(matchQuery, safeLimit) as Array<{
      title: string;
      url: string;
      domain: string;
      snippet: string;
      source_engine: string;
      updated_at: string;
      score: number;
    }>;
    return rows.map((row) => ({
      title: row.title,
      url: row.url,
      domain: row.domain,
      snippet: row.snippet,
      sourceEngine: row.source_engine,
      createdAt: row.updated_at,
      score: row.score,
    }));
  }

  listResearchValidations(limit = 50): ResearchValidationRecord[] {
    const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));
    const rows = this.db
      .prepare(
        `SELECT query, source_count, independent_domain_count, validation_status, sources_json, claim_checks_json, created_at
         FROM research_validations ORDER BY id DESC LIMIT ?`
      )
      .all(safeLimit) as Array<{
      query: string;
      source_count: number;
      independent_domain_count: number;
      validation_status: ResearchValidationRecord['validationStatus'];
      sources_json: string;
      claim_checks_json: string;
      created_at: string;
    }>;
    return rows.map((row) => ({
      query: row.query,
      sourceCount: row.source_count,
      independentDomainCount: row.independent_domain_count,
      validationStatus: row.validation_status,
      sources: JSON.parse(row.sources_json) as ResearchValidationRecord['sources'],
      claimChecks: JSON.parse(row.claim_checks_json) as ClaimEvidenceCheck[],
      createdAt: row.created_at,
    }));
  }

  saveTrainingJob(record: {
    jobId: string;
    modelName: string;
    status: string;
    provider: string;
    createdAt: string;
    detail: unknown;
  }): void {
    this.db
      .prepare(
        `INSERT INTO model_training_jobs(job_id, model_name, status, provider, created_at, detail_json)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(job_id) DO UPDATE SET status = excluded.status, detail_json = excluded.detail_json`
      )
      .run(
        record.jobId,
        record.modelName,
        record.status,
        record.provider,
        record.createdAt,
        JSON.stringify(record.detail)
      );
  }

  listTrainingJobs(limit = 50): Array<{
    jobId: string;
    modelName: string;
    status: string;
    provider: string;
    createdAt: string;
    detail: unknown;
  }> {
    const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));
    const rows = this.db
      .prepare(
        `SELECT job_id, model_name, status, provider, created_at, detail_json
         FROM model_training_jobs ORDER BY created_at DESC LIMIT ?`
      )
      .all(safeLimit) as Array<{
      job_id: string;
      model_name: string;
      status: string;
      provider: string;
      created_at: string;
      detail_json: string;
    }>;
    return rows.map((row) => ({
      jobId: row.job_id,
      modelName: row.model_name,
      status: row.status,
      provider: row.provider,
      createdAt: row.created_at,
      detail: JSON.parse(row.detail_json) as unknown,
    }));
  }

  saveOnPremGpuJob(job: OnPremGpuJobRecord): void {
    this.db
      .prepare(
        `INSERT INTO onprem_gpu_jobs (
          job_id, job_type, status, target_pool, target_replica_url, model_name,
          vram_evicted, payload_json, result_json, error_text, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(job_id) DO UPDATE SET
          status = excluded.status,
          target_replica_url = excluded.target_replica_url,
          vram_evicted = excluded.vram_evicted,
          result_json = excluded.result_json,
          error_text = excluded.error_text,
          updated_at = excluded.updated_at`
      )
      .run(
        job.jobId,
        job.jobType,
        job.status,
        job.targetPool,
        job.targetReplicaUrl,
        job.modelName,
        job.vramEvicted ? 1 : 0,
        JSON.stringify(job.payload || {}),
        job.result ? JSON.stringify(job.result) : null,
        job.error || null,
        job.createdAt,
        job.updatedAt
      );
  }

  getOnPremGpuJob(jobId: string): OnPremGpuJobRecord | undefined {
    const row = this.db
      .prepare(
        `SELECT job_id, job_type, status, target_pool, target_replica_url, model_name,
                vram_evicted, payload_json, result_json, error_text, created_at, updated_at
         FROM onprem_gpu_jobs WHERE job_id = ?`
      )
      .get(jobId) as
      | {
          job_id: string;
          job_type: OnPremGpuJobRecord['jobType'];
          status: OnPremGpuJobRecord['status'];
          target_pool: string;
          target_replica_url: string;
          model_name: string;
          vram_evicted: number;
          payload_json: string;
          result_json: string | null;
          error_text: string | null;
          created_at: string;
          updated_at: string;
        }
      | undefined;
    if (!row) return undefined;
    return {
      jobId: row.job_id,
      jobType: row.job_type,
      status: row.status,
      targetPool: row.target_pool,
      targetReplicaUrl: row.target_replica_url,
      modelName: row.model_name,
      vramEvicted: row.vram_evicted === 1,
      payload: JSON.parse(row.payload_json) as Record<string, unknown>,
      result: row.result_json ? (JSON.parse(row.result_json) as Record<string, unknown>) : undefined,
      error: row.error_text || undefined,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  listOnPremGpuJobs(limit = 50): OnPremGpuJobRecord[] {
    const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));
    const rows = this.db
      .prepare(
        `SELECT job_id, job_type, status, target_pool, target_replica_url, model_name,
                vram_evicted, payload_json, result_json, error_text, created_at, updated_at
         FROM onprem_gpu_jobs ORDER BY created_at DESC LIMIT ?`
      )
      .all(safeLimit) as Array<{
      job_id: string;
      job_type: OnPremGpuJobRecord['jobType'];
      status: OnPremGpuJobRecord['status'];
      target_pool: string;
      target_replica_url: string;
      model_name: string;
      vram_evicted: number;
      payload_json: string;
      result_json: string | null;
      error_text: string | null;
      created_at: string;
      updated_at: string;
    }>;
    return rows.map((row) => ({
      jobId: row.job_id,
      jobType: row.job_type,
      status: row.status,
      targetPool: row.target_pool,
      targetReplicaUrl: row.target_replica_url,
      modelName: row.model_name,
      vramEvicted: row.vram_evicted === 1,
      payload: JSON.parse(row.payload_json) as Record<string, unknown>,
      result: row.result_json ? (JSON.parse(row.result_json) as Record<string, unknown>) : undefined,
      error: row.error_text || undefined,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  }

  appendCentralLog(entry: {
    id?: string;
    timestamp?: string;
    severity: CentralLogRecord['severity'];
    subsystem: CentralLogRecord['subsystem'];
    message: string;
    acknowledged?: boolean;
  }): CentralLogRecord {
    const id =
      entry.id ||
      `log-${Date.now()}-${Math.floor(Math.random() * 100000)
        .toString()
        .padStart(5, '0')}`;
    const timestamp =
      entry.timestamp || new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
    const acknowledged = Boolean(entry.acknowledged);
    this.db
      .prepare(
        `INSERT INTO central_logs (id, timestamp, severity, subsystem, message, acknowledged)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        timestamp,
        entry.severity,
        entry.subsystem,
        entry.message.slice(0, 2000),
        acknowledged ? 1 : 0
      );
    return {
      id,
      timestamp,
      severity: entry.severity,
      subsystem: entry.subsystem,
      message: entry.message.slice(0, 2000),
      acknowledged,
    };
  }

  listCentralLogs(limit = 150): CentralLogRecord[] {
    const safeLimit = Math.max(1, Math.min(500, Math.floor(limit)));
    const rows = this.db
      .prepare(
        `SELECT id, timestamp, severity, subsystem, message, acknowledged
         FROM central_logs ORDER BY rowid DESC LIMIT ?`
      )
      .all(safeLimit) as Array<{
      id: string;
      timestamp: string;
      severity: CentralLogRecord['severity'];
      subsystem: CentralLogRecord['subsystem'];
      message: string;
      acknowledged: number;
    }>;
    return rows.map((row) => ({
      id: row.id,
      timestamp: row.timestamp,
      severity: row.severity,
      subsystem: row.subsystem,
      message: row.message,
      acknowledged: row.acknowledged === 1,
    }));
  }

  acknowledgeCriticalCentralLogs(): number {
    const result = this.db
      .prepare(`UPDATE central_logs SET acknowledged = 1 WHERE severity = 'CRITICAL' AND acknowledged = 0`)
      .run();
    return Number(result.changes || 0);
  }

  getSystemRuntimeParams(): Record<string, string> {
    const rows = this.db
      .prepare(`SELECT param_key, param_value FROM system_runtime_params`)
      .all() as Array<{ param_key: string; param_value: string }>;
    const out: Record<string, string> = {};
    for (const row of rows) {
      out[row.param_key] = row.param_value;
    }
    return out;
  }

  setSystemRuntimeParams(entries: Record<string, string>): void {
    const upsert = this.db.prepare(
      `INSERT INTO system_runtime_params (param_key, param_value, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(param_key) DO UPDATE SET
         param_value = excluded.param_value,
         updated_at = excluded.updated_at`
    );
    const now = new Date().toISOString();
    this.db.exec('BEGIN');
    try {
      for (const [key, value] of Object.entries(entries)) {
        upsert.run(key.slice(0, 120), value.slice(0, 1000), now);
      }
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  clearSystemRuntimeParams(): void {
    this.db.prepare(`DELETE FROM system_runtime_params`).run();
  }

  savePhase4EvalRun(record: Phase4EvalRunRecord): void {
    this.db
      .prepare(
        `INSERT INTO phase4_eval_runs (
          eval_id, target_model, passed_checks, total_checks,
          accuracy_pct, avg_latency_ms, checks_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(eval_id) DO UPDATE SET
          passed_checks = excluded.passed_checks,
          total_checks = excluded.total_checks,
          accuracy_pct = excluded.accuracy_pct,
          avg_latency_ms = excluded.avg_latency_ms,
          checks_json = excluded.checks_json`
      )
      .run(
        record.evalId,
        record.targetModel,
        record.passedChecks,
        record.totalChecks,
        record.accuracyPct,
        record.avgLatencyMs,
        JSON.stringify(record.checks),
        record.createdAt
      );
  }

  listPhase4EvalRuns(limit = 20): Phase4EvalRunRecord[] {
    const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
    const rows = this.db
      .prepare(
        `SELECT eval_id, target_model, passed_checks, total_checks,
                accuracy_pct, avg_latency_ms, checks_json, created_at
         FROM phase4_eval_runs ORDER BY created_at DESC LIMIT ?`
      )
      .all(safeLimit) as Array<{
      eval_id: string;
      target_model: string;
      passed_checks: number;
      total_checks: number;
      accuracy_pct: number;
      avg_latency_ms: number;
      checks_json: string;
      created_at: string;
    }>;
    return rows.map((r) => ({
      evalId: r.eval_id,
      targetModel: r.target_model,
      passedChecks: r.passed_checks,
      totalChecks: r.total_checks,
      accuracyPct: r.accuracy_pct,
      avgLatencyMs: r.avg_latency_ms,
      checks: JSON.parse(r.checks_json) as Phase4EvalRunRecord['checks'],
      createdAt: r.created_at,
    }));
  }

  summarizeOnPremTelemetry(): {
    totalGpuJobs: number;
    completedGpuJobs: number;
    failedGpuJobs: number;
    runningGpuJobs: number;
    loraTrainJobsCount: number;
    ggufExportJobsCount: number;
    avgJobDurationMs: number;
    evalRunsCount: number;
    latestEval: Phase4EvalRunRecord | null;
  } {
    const jobs = this.listOnPremGpuJobs(200);
    const evals = this.listPhase4EvalRuns(1);
    let completed = 0;
    let failed = 0;
    let running = 0;
    let loraCount = 0;
    let ggufCount = 0;
    let totalDurMs = 0;
    let durCount = 0;
    for (const j of jobs) {
      if (j.status === 'completed') completed += 1;
      else if (j.status === 'failed') failed += 1;
      else running += 1;
      if (j.jobType === 'lora_unsloth_train') loraCount += 1;
      if (j.jobType === 'gguf_export') ggufCount += 1;
      const startMs = Date.parse(j.createdAt);
      const endMs = Date.parse(j.updatedAt);
      if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs >= startMs && (j.status === 'completed' || j.status === 'failed')) {
        totalDurMs += endMs - startMs;
        durCount += 1;
      }
    }
    const evalCountRow = this.db
      .prepare('SELECT COUNT(*) AS cnt FROM phase4_eval_runs')
      .get() as { cnt: number };
    return {
      totalGpuJobs: jobs.length,
      completedGpuJobs: completed,
      failedGpuJobs: failed,
      runningGpuJobs: running,
      loraTrainJobsCount: loraCount,
      ggufExportJobsCount: ggufCount,
      avgJobDurationMs: durCount > 0 ? Math.round(totalDurMs / durCount) : 0,
      evalRunsCount: Number(evalCountRow?.cnt || 0),
      latestEval: evals[0] || null,
    };
  }

  close(): void {
    this.db.close();
  }
}
