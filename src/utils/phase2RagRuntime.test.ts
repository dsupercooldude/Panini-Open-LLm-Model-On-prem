import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizeRagCollectionName,
  getLowerFileExtension,
  isAllowedPhase2DocumentName,
  validateRagIngestInput,
  buildDeepResearchRagQuery,
  formatPhase2OfflineError,
  MAX_PHASE2_UPLOAD_BYTES,
} from './phase2RagRuntime';

test('sanitizeRagCollectionName normalizes collection names and falls back to default', () => {
  assert.equal(sanitizeRagCollectionName(''), 'panini_local_docs');
  assert.equal(sanitizeRagCollectionName('  security docs/../../etc '), 'securitydocsetc');
  assert.equal(sanitizeRagCollectionName('qdrant_secops-2026'), 'qdrant_secops-2026');
});

test('file extension helpers accept Docling/text extensions and reject binaries/scripts', () => {
  assert.equal(getLowerFileExtension('reports/q4-plan.PDF'), '.pdf');
  assert.equal(isAllowedPhase2DocumentName('architecture.docx'), true);
  assert.equal(isAllowedPhase2DocumentName('slides.pptx'), true);
  assert.equal(isAllowedPhase2DocumentName('notes.md'), true);
  assert.equal(isAllowedPhase2DocumentName('payload.sh'), false);
  assert.equal(isAllowedPhase2DocumentName('malware.exe'), false);
  assert.equal(isAllowedPhase2DocumentName('noextension'), false);
});

test('validateRagIngestInput validates uploads, relative paths, and blocks traversal & oversized payloads', () => {
  // Valid text upload
  const okText = validateRagIngestInput({
    title: 'Local Sovereign RAG Architecture',
    text: 'Docling chunks documents and BAAI/bge-m3 computes dense + sparse vectors.',
    collection: 'sovereign_rag',
  });
  assert.equal(okText.valid, true);
  assert.equal(okText.collection, 'sovereign_rag');

  // Valid base64 PDF upload
  const okPdf = validateRagIngestInput({
    title: 'Zero Trust Whitepaper',
    fileName: '../weird/Zero Trust.pdf',
    base64Content: Buffer.from('%PDF-1.4 sample').toString('base64'),
  });
  assert.equal(okPdf.valid, true);
  assert.equal(okPdf.sanitizedFileName, 'Zero_Trust.pdf');

  // Traversal path rejection
  const traversal = validateRagIngestInput({
    title: 'Bad Path',
    relativeFilePath: '../secrets/keys.txt',
  });
  assert.equal(traversal.valid, false);
  assert.match(traversal.error || '', /traversal/i);

  // Absolute path rejection
  const absPath = validateRagIngestInput({
    title: 'Abs Path',
    relativeFilePath: '/etc/passwd',
  });
  assert.equal(absPath.valid, false);

  // Bad extension
  const badExt = validateRagIngestInput({
    title: 'Shell script',
    fileName: 'run.sh',
    base64Content: Buffer.from('echo hi').toString('base64'),
  });
  assert.equal(badExt.valid, false);

  // Oversized base64 payload (> 8 MB)
  const oversizedB64 = 'A'.repeat(Math.ceil((MAX_PHASE2_UPLOAD_BYTES + 1024) * (4 / 3)));
  const tooBig = validateRagIngestInput({
    title: 'Huge PDF',
    fileName: 'huge.pdf',
    base64Content: oversizedB64,
  });
  assert.equal(tooBig.valid, false);
  assert.match(tooBig.error || '', /limit/i);
});

test('buildDeepResearchRagQuery merges topic and stages cleanly within token limits', () => {
  const query = buildDeepResearchRagQuery('Zero Trust Architecture', [
    { title: 'Identity Controls', objective: 'Compare RBAC and mTLS enforcement' },
    { title: 'Telemetry', objective: 'Assess local audit trail guarantees' },
  ]);
  assert.match(query, /^Zero Trust Architecture/);
  assert.match(query, /\(1\) Identity Controls: Compare RBAC and mTLS enforcement/);
  assert.match(query, /\(2\) Telemetry: Assess local audit trail guarantees/);
});

test('formatPhase2OfflineError produces distinct hints for rag-worker vs DeepSeek-R1 without fallbacks', () => {
  const ragDown = formatPhase2OfflineError(
    503,
    { code: 'RAG_WORKER_FAILED', error: 'Connection refused http://rag-worker:8001/query' },
    'research'
  );
  assert.equal(ragDown.code, 'RAG_WORKER_FAILED');
  assert.match(ragDown.componentHint, /Keyword-only SQLite FTS5 and web-crawl fallbacks are disabled/);
  assert.ok(ragDown.setupCommands.some((c) => c.includes('bootstrap-models.sh')));

  const llmDown = formatPhase2OfflineError(
    503,
    { code: 'NO_LOCAL_OLLAMA_MODEL', error: 'DeepSeek-R1 not loaded in Ollama 11434' },
    'research'
  );
  assert.equal(llmDown.code, 'NO_LOCAL_OLLAMA_MODEL');
  assert.match(llmDown.componentHint, /Local DeepSeek-R1/);
});
