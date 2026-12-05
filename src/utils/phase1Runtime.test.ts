import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatModelSizeBytes,
  parseLiveOllamaModelsPayload,
  selectPreferredLiveModel,
  parseSseEventStreamChunk,
  formatPhase1OfflineError,
  mapFenceToSandboxLanguage,
  extractExecutableCodeBlocks,
  buildSandboxFixPrompt,
} from './phase1Runtime';

test('formatModelSizeBytes formats GB/MB cleanly and handles missing sizes', () => {
  assert.equal(formatModelSizeBytes(undefined), 'local weights');
  assert.equal(formatModelSizeBytes(0), 'local weights');
  assert.equal(formatModelSizeBytes(4.7 * 1024 ** 3), '4.7 GB');
  assert.equal(formatModelSizeBytes(512 * 1024 ** 2), '512.0 MB');
});

test('parseLiveOllamaModelsPayload merges /api/onprem/phase1/ready and /api/llm/models while excluding :cloud tags', () => {
  const models = parseLiveOllamaModelsPayload({
    llmModelsPayload: {
      models: [
        { name: 'qwen2.5-coder:7b', size: 4700000000 },
        { name: 'some-model:cloud', size: 1234 },
      ],
    },
    readyPayload: {
      installedModelDetails: [
        {
          name: 'qwen2.5-coder:7b',
          poolIds: ['llm_coder'],
          replicaUrls: ['http://127.0.0.1:11434'],
        },
        {
          name: 'deepseek-r1:8b',
          size: 5200000000,
          poolIds: ['llm_reasoner'],
          replicaUrls: ['http://127.0.0.1:11434'],
        },
      ],
      installedModels: ['deepseek-r1:8b', 'llama3.2:3b', 'remote-proxy:cloud'],
    },
  });

  assert.deepEqual(
    models.map((m) => m.name),
    ['deepseek-r1:8b', 'llama3.2:3b', 'qwen2.5-coder:7b']
  );
  const qwen = models.find((m) => m.name === 'qwen2.5-coder:7b');
  assert.equal(qwen?.size, 4700000000);
  assert.deepEqual(qwen?.poolIds, ['llm_coder']);

  assert.deepEqual(parseLiveOllamaModelsPayload({ readyPayload: {}, llmModelsPayload: {} }), []);
});

test('selectPreferredLiveModel selects coder for coding and reasoner for chat unless overridden', () => {
  const live = [
    { name: 'deepseek-r1:8b' },
    { name: 'qwen2.5-coder:7b' },
  ];
  assert.equal(selectPreferredLiveModel(live, 'coding'), 'qwen2.5-coder:7b');
  assert.equal(selectPreferredLiveModel(live, 'chat'), 'deepseek-r1:8b');
  assert.equal(selectPreferredLiveModel(live, 'chat', 'qwen2.5-coder:7b'), 'qwen2.5-coder:7b');
  assert.equal(selectPreferredLiveModel([], 'coding'), '');
});

test('parseSseEventStreamChunk decodes split SSE frames cleanly and preserves partial trailing remainder', () => {
  const chunk1 =
    'data: {"type":"meta","provider":"ollama","poolId":"llm_coder","replicaUrl":"http://127.0.0.1:11434","model":"qwen2.5-coder:7b"}\n\n' +
    'data: {"type":"token","delta":"def fib"}\n\n' +
    'data: {"type":"tok';

  const first = parseSseEventStreamChunk(chunk1);
  assert.equal(first.events.length, 2);
  assert.equal(first.events[0].type, 'meta');
  assert.deepEqual(first.events[1], { type: 'token', delta: 'def fib' });
  assert.equal(first.remainder, 'data: {"type":"tok');

  const chunk2 = first.remainder + 'en","delta":"(n): return n"}\n\ndata: {"type":"error","code":"OLLAMA_UNREACHABLE","statusCode":503,"error":"Down"}\n\n';
  const second = parseSseEventStreamChunk(chunk2);
  assert.equal(second.remainder, '');
  assert.equal(second.events.length, 2);
  assert.deepEqual(second.events[0], { type: 'token', delta: '(n): return n' });
  assert.deepEqual(second.events[1], {
    type: 'error',
    code: 'OLLAMA_UNREACHABLE',
    statusCode: 503,
    error: 'Down',
  });
});

test('formatPhase1OfflineError produces actionable setup hints with zero fallback', () => {
  const info = formatPhase1OfflineError(
    503,
    { code: 'NO_LOCAL_OLLAMA_MODEL', error: 'No Ollama model loaded' },
    'deepseek-r1:8b'
  );
  assert.equal(info.code, 'NO_LOCAL_OLLAMA_MODEL');
  assert.match(info.message, /No Ollama model loaded/);
  assert.match(info.endpointHint, /Deterministic fallback responses are disabled/);
  assert.ok(info.setupCommands.some((cmd) => cmd.includes('deepseek-r1:8b')));
});

test('extractExecutableCodeBlocks maps python/js blocks and flags unsupported fences', () => {
  const md = [
    'Here is Python:',
    '```python',
    'print(6 * 7)',
    '```',
    '',
    'And JavaScript:',
    '```js',
    'console.log("ok")',
    '```',
    '',
    'And Rust:',
    '```rust',
    'fn main() {}',
    '```',
  ].join('\n');

  const blocks = extractExecutableCodeBlocks(md);
  assert.equal(blocks.length, 3);
  assert.equal(blocks[0].sandboxLanguage, 'python');
  assert.equal(blocks[1].sandboxLanguage, 'javascript');
  assert.equal(blocks[2].sandboxLanguage, null);
  assert.equal(mapFenceToSandboxLanguage('', 'Python'), 'python');
});

test('buildSandboxFixPrompt formats failing code, exitCode, and stderr cleanly for Qwen2.5-Coder', () => {
  const prompt = buildSandboxFixPrompt({
    originalPrompt: 'Compute average safely',
    language: 'python',
    code: 'print(1 / 0)',
    stderr: 'ZeroDivisionError: division by zero',
    exitCode: 1,
  });
  assert.match(prompt, /Original task:\nCompute average safely/);
  assert.match(prompt, /exit code 1/);
  assert.match(prompt, /ZeroDivisionError: division by zero/);
  assert.match(prompt, /```python\nprint\(1 \/ 0\)\n```/);
});
