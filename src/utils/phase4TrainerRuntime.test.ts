import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALLOWED_PHASE4_QUANTS,
  extractTrainerProgressFromJobResult,
  formatPhase4OfflineError,
  parsePhase4DatasetInput,
  validatePhase4ExportGgufPayload,
  validatePhase4TrainPayload,
} from './phase4TrainerRuntime';

test('parsePhase4DatasetInput parses valid JSON arrays and JSONL lines', () => {
  const jsonArr = parsePhase4DatasetInput(
    JSON.stringify([
      { instruction: 'Write ping check', output: 'curl -f http://localhost/health' },
      { messages: [{ role: 'user', content: 'Hi' }, { role: 'assistant', content: 'Hello' }] },
    ])
  );
  assert.equal(jsonArr.length, 2);
  assert.equal(jsonArr[0].instruction, 'Write ping check');

  const jsonl = parsePhase4DatasetInput(
    [
      '{"instruction":"Explain RRF","output":"Reciprocal rank fusion combines ranks."}',
      '{"text":"Raw sovereign manual paragraph."}',
    ].join('\n')
  );
  assert.equal(jsonl.length, 2);
  assert.equal(jsonl[1].text, 'Raw sovereign manual paragraph.');
});

test('parsePhase4DatasetInput rejects empty, malformed, and schema-invalid inputs', () => {
  assert.throws(() => parsePhase4DatasetInput('   '), /empty/i);
  assert.throws(() => parsePhase4DatasetInput('[{bad json'), /Invalid JSON array/i);
  assert.throws(() => parsePhase4DatasetInput('{"instruction":"A","output":"B"}\n{bad'), /Invalid JSONL on line 2/i);
  assert.throws(() => parsePhase4DatasetInput('[]'), /zero examples/i);
  assert.throws(
    () => parsePhase4DatasetInput('[{"instruction":"Only question"}]'),
    /Example #1 is invalid/i
  );
});

test('validatePhase4TrainPayload enforces adapter name, rank, epochs, and quantization', () => {
  const ok = validatePhase4TrainPayload({
    baseModel: 'Qwen/Qwen2.5-Coder-7B-Instruct',
    outputName: 'panini_coder_lora-v2',
    dataset: [{ instruction: 'Task', output: 'Solution' }],
    loraRank: 32,
    epochs: 3,
    quantization: 'q5_k_m',
  });
  assert.equal(ok.baseModel, 'Qwen/Qwen2.5-Coder-7B-Instruct');
  assert.equal(ok.outputName, 'panini_coder_lora-v2');
  assert.equal(ok.loraRank, 32);
  assert.equal(ok.epochs, 3);
  assert.equal(ok.quantization, 'Q5_K_M');
  assert.ok(ALLOWED_PHASE4_QUANTS.includes(ok.quantization));

  assert.throws(
    () =>
      validatePhase4TrainPayload({
        baseModel: '../../etc/passwd',
        outputName: 'ok-adapter',
        dataset: [{ text: 'hello' }],
      }),
    /Invalid baseModel/i
  );
  assert.throws(
    () =>
      validatePhase4TrainPayload({
        baseModel: 'qwen2.5-coder:7b',
        outputName: 'a',
        dataset: [{ text: 'hello' }],
      }),
    /Invalid output adapter name/i
  );
  assert.throws(
    () =>
      validatePhase4TrainPayload({
        outputName: 'valid-adapter',
        dataset: [{ text: 'hello' }],
        loraRank: 2,
      }),
    /loraRank must be an integer between 4 and 128/i
  );
  assert.throws(
    () =>
      validatePhase4TrainPayload({
        outputName: 'valid-adapter',
        dataset: [{ text: 'hello' }],
        epochs: 25,
      }),
    /epochs must be an integer between 1 and 20/i
  );
  assert.throws(
    () =>
      validatePhase4TrainPayload({
        outputName: 'valid-adapter',
        dataset: [{ text: 'hello' }],
        quantization: 'IQ1_FAKE',
      }),
    /Unsupported quantization/i
  );
});

test('validatePhase4ExportGgufPayload prevents path traversal and normalizes quant', () => {
  const ok = validatePhase4ExportGgufPayload({
    modelName: 'panini-lora-v1',
    adapterPath: 'panini-lora-v1/merged',
    quantization: 'Q4_K_M',
  });
  assert.equal(ok.registerInOllama, true);
  assert.equal(ok.adapterPath, 'panini-lora-v1/merged');
  assert.equal(ok.quantization, 'Q4_K_M');

  assert.throws(
    () =>
      validatePhase4ExportGgufPayload({
        modelName: 'panini-lora-v1',
        adapterPath: '../secret',
      }),
    /Invalid adapterPath/i
  );
  assert.throws(
    () =>
      validatePhase4ExportGgufPayload({
        modelName: 'panini-lora-v1',
        adapterPath: '/etc/passwd',
      }),
    /Invalid adapterPath/i
  );
});

test('extractTrainerProgressFromJobResult normalizes snake_case and camelCase worker metrics', () => {
  const snake = extractTrainerProgressFromJobResult({
    status: 'running',
    step: 6,
    max_steps: 12,
    epoch: 1.5,
    epochs: 3,
    loss: 0.4123,
    learning_rate: 0.00018,
    adapter_dir: '/models/lora-adapters/a1/adapter',
    merged_dir: '/models/lora-adapters/a1/merged',
  });
  assert.equal(snake.step, 6);
  assert.equal(snake.maxSteps, 12);
  assert.equal(snake.progressPct, 50);
  assert.equal(snake.epoch, 1.5);
  assert.equal(snake.totalEpochs, 3);
  assert.equal(snake.loss, 0.4123);
  assert.equal(snake.learningRate, 0.00018);
  assert.equal(snake.mergedDir, '/models/lora-adapters/a1/merged');

  const done = extractTrainerProgressFromJobResult({
    status: 'completed',
    ggufFile: '/models/gguf-exports/custom.gguf',
    ollamaRegistered: true,
    ollamaModelTag: 'custom',
  });
  assert.equal(done.progressPct, 100);
  assert.equal(done.ollamaRegistered, true);
  assert.equal(done.ollamaModelTag, 'custom');
});

test('formatPhase4OfflineError distinguishes CUDA GPU absence from offline container', () => {
  const cudaErr = formatPhase4OfflineError(
    'CUDA GPU is required for real Unsloth/PEFT LoRA training, but torch.cuda.is_available() is False.',
    'train'
  );
  assert.equal(cudaErr.isCudaMissing, true);
  assert.equal(cudaErr.isServiceOffline, false);
  assert.match(cudaErr.title, /CUDA GPU Required/i);

  const offlineErr = formatPhase4OfflineError('fetch failed ECONNREFUSED 127.0.0.1:8004', 'export');
  assert.equal(offlineErr.isCudaMissing, false);
  assert.equal(offlineErr.isServiceOffline, true);
  assert.match(offlineErr.title, /Unreachable/i);
});
