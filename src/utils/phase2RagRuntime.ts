export type Phase2AllowedExtension =
  | '.pdf'
  | '.docx'
  | '.doc'
  | '.pptx'
  | '.ppt'
  | '.xlsx'
  | '.xls'
  | '.md'
  | '.txt'
  | '.csv'
  | '.tsv'
  | '.json'
  | '.html'
  | '.htm';

export const PHASE2_ALLOWED_EXTENSIONS: readonly Phase2AllowedExtension[] = [
  '.pdf',
  '.docx',
  '.doc',
  '.pptx',
  '.ppt',
  '.xlsx',
  '.xls',
  '.md',
  '.txt',
  '.csv',
  '.tsv',
  '.json',
  '.html',
  '.htm',
];

export const MAX_PHASE2_UPLOAD_BYTES = 8 * 1024 * 1024;
export const MAX_PHASE2_TEXT_CHARS = 500_000;

export interface Phase2IngestOutcome {
  ok: true;
  collection: string;
  chunksIndexed: number;
  embeddingModel: string;
  ragReplicaUrl: string;
  sourcePath: string;
  title: string;
  latencyMs: number;
}

export interface Phase2ResearchChunkUi {
  docId: string;
  title: string;
  snippet: string;
  score: number;
  rerankScore: number;
  sourcePath: string;
}

export interface Phase2ResearchOutcome {
  query: string;
  collection: string;
  ragReplicaUrl: string;
  llmReplicaUrl: string;
  embeddingModel: string;
  rerankerModel: string;
  synthesisModel: string;
  chunks: Phase2ResearchChunkUi[];
  synthesizedAnswer: string;
  latencyMs: number;
}

export interface Phase2OfflineErrorInfo {
  code: string;
  message: string;
  componentHint: string;
  setupCommands: string[];
  retryable: boolean;
}

export function sanitizeRagCollectionName(raw?: string): string {
  const cleaned = (raw || '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return cleaned || 'panini_local_docs';
}

export function getLowerFileExtension(fileNameOrPath: string): string {
  const trimmed = fileNameOrPath.trim();
  const base = trimmed.split(/[\\/]/).pop() || '';
  const dotIdx = base.lastIndexOf('.');
  if (dotIdx <= 0) return '';
  return base.slice(dotIdx).toLowerCase();
}

export function isAllowedPhase2DocumentName(fileNameOrPath: string): boolean {
  const ext = getLowerFileExtension(fileNameOrPath);
  return (PHASE2_ALLOWED_EXTENSIONS as readonly string[]).includes(ext);
}

export function validateRagIngestInput(input: {
  title?: string;
  text?: string;
  relativeFilePath?: string;
  fileName?: string;
  base64Content?: string;
  collection?: string;
}): {
  valid: boolean;
  error?: string;
  normalizedTitle: string;
  collection: string;
  sanitizedFileName?: string;
} {
  const normalizedTitle = (input.title || '').trim().slice(0, 300);
  const collection = sanitizeRagCollectionName(input.collection);

  if (!normalizedTitle) {
    return {
      valid: false,
      error: 'Document title is required (1..300 characters).',
      normalizedTitle: '',
      collection,
    };
  }

  const hasText = Boolean(input.text && input.text.trim().length > 0);
  const hasPath = Boolean(input.relativeFilePath && input.relativeFilePath.trim().length > 0);
  const hasFile = Boolean(input.base64Content && input.base64Content.trim().length > 0);

  if (!hasText && !hasPath && !hasFile) {
    return {
      valid: false,
      error: 'Provide an uploaded document, a relative /data/docs path, or text content to index.',
      normalizedTitle,
      collection,
    };
  }

  if (input.text && input.text.length > MAX_PHASE2_TEXT_CHARS) {
    return {
      valid: false,
      error: `Document text exceeds ${MAX_PHASE2_TEXT_CHARS.toLocaleString()} characters.`,
      normalizedTitle,
      collection,
    };
  }

  if (hasPath) {
    const rel = input.relativeFilePath!.trim();
    if (
      rel.includes('\0') ||
      rel.startsWith('/') ||
      rel.startsWith('\\') ||
      rel.split(/[\\/]/).some((seg) => seg === '..')
    ) {
      return {
        valid: false,
        error: 'Document path must be relative to /data/docs without ".." traversal segments.',
        normalizedTitle,
        collection,
      };
    }
    if (!isAllowedPhase2DocumentName(rel)) {
      return {
        valid: false,
        error: `Unsupported file extension for "${rel}". Allowed: ${PHASE2_ALLOWED_EXTENSIONS.join(', ')}`,
        normalizedTitle,
        collection,
      };
    }
  }

  let sanitizedFileName: string | undefined;
  if (hasFile) {
    const rawName = (input.fileName || '').trim();
    const baseName = rawName.split(/[\\/]/).pop()?.replace(/[^a-zA-Z0-9._-]/g, '_') || '';
    if (!baseName || !isAllowedPhase2DocumentName(baseName)) {
      return {
        valid: false,
        error: `Uploaded file name must end with an allowed extension (${PHASE2_ALLOWED_EXTENSIONS.join(', ')}).`,
        normalizedTitle,
        collection,
      };
    }
    sanitizedFileName = baseName;

    const cleanB64 = input.base64Content!.replace(/^data:[^;]+;base64,/i, '').replace(/\s+/g, '');
    const estimatedBytes = Math.floor((cleanB64.length * 3) / 4);
    if (estimatedBytes <= 0) {
      return {
        valid: false,
        error: 'Uploaded file payload is empty.',
        normalizedTitle,
        collection,
      };
    }
    if (estimatedBytes > MAX_PHASE2_UPLOAD_BYTES) {
      return {
        valid: false,
        error: `Uploaded file exceeds ${(MAX_PHASE2_UPLOAD_BYTES / (1024 * 1024)).toFixed(0)} MB limit.`,
        normalizedTitle,
        collection,
      };
    }
  }

  return {
    valid: true,
    normalizedTitle,
    collection,
    sanitizedFileName,
  };
}

export function buildDeepResearchRagQuery(
  topic: string,
  steps: Array<{ title: string; objective: string }>
): string {
  const cleanTopic = (topic || '').trim();
  if (!steps || steps.length === 0) return cleanTopic.slice(0, 3800);
  const stageSummary = steps
    .slice(0, 6)
    .map((s, idx) => `(${idx + 1}) ${s.title.trim()}: ${s.objective.trim()}`)
    .join(' | ');
  const combined = `${cleanTopic}\nStages: ${stageSummary}`;
  return combined.slice(0, 3800);
}

export function formatPhase2OfflineError(
  status: number,
  body?: { code?: string; error?: string },
  context: 'ingest' | 'research' = 'research'
): Phase2OfflineErrorInfo {
  const code = body?.code || (status === 0 ? 'NETWORK_UNREACHABLE' : `HTTP_${status}`);
  const rawMessage = (body?.error || '').trim();
  const isRagDown =
    /rag_research|rag_worker|qdrant|8001|6333/i.test(rawMessage) || code === 'RAG_WORKER_FAILED';
  const isLlmDown =
    /llm_reasoner|deepseek|no local ollama|11434/i.test(rawMessage) ||
    code === 'NO_LOCAL_OLLAMA_MODEL';

  const serviceLabel = isRagDown
    ? 'rag-worker (Docling + BAAI/bge-m3 + BAAI/bge-reranker-v2-m3) or Qdrant'
    : isLlmDown
    ? 'Local DeepSeek-R1 / Ollama reasoner'
    : context === 'ingest'
    ? 'rag-worker / Qdrant indexing service'
    : 'rag-worker, Qdrant, or DeepSeek-R1 runtime';

  const message =
    rawMessage ||
    (status === 0
      ? `Unable to reach the Panini backend while contacting ${serviceLabel}.`
      : `${serviceLabel} is unavailable (HTTP ${status}).`);

  return {
    code,
    message,
    componentHint:
      context === 'ingest'
        ? 'Document indexing requires live rag-worker (port 8001) + Qdrant (port 6333). Deterministic shard fabrication is disabled.'
        : `Offline Deep Research requires live ${serviceLabel}. Keyword-only SQLite FTS5 and web-crawl fallbacks are disabled.`,
    setupCommands: [
      'OFFLINE_ONLY=0 ./scripts/bootstrap-models.sh   # Caches DeepSeek-R1 + BAAI/bge-m3 + BAAI/bge-reranker-v2-m3 into ./models/hf-cache',
      'docker compose up -d qdrant rag-worker ollama-reasoner',
    ],
    retryable: true,
  };
}
