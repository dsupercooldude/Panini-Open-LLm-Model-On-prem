import json
import os
import re
import sqlite3
import subprocess
import threading
import time
from pathlib import Path
from typing import Any, Dict, List, Optional

import requests
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

GGUF_EXPORT_DIR = Path(os.environ.get("GGUF_EXPORT_DIR", "/models/gguf-exports")).resolve()
LORA_ADAPTER_DIR = Path(os.environ.get("LORA_ADAPTER_DIR", "/models/lora-adapters")).resolve()
LORA_JOBS_DB_PATH = Path(
    os.environ.get("LORA_JOBS_DB_PATH", str(LORA_ADAPTER_DIR / "lora_jobs.sqlite"))
).resolve()
OLLAMA_REGISTER_URL = os.environ.get("OLLAMA_REGISTER_URL", "http://ollama-coder:11434").rstrip("/")
LLAMA_CPP_DIR = Path(os.environ.get("LLAMA_CPP_DIR", "/opt/llama.cpp"))

SAFE_NAME_RE = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,160}$")
SAFE_TAG_RE = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9._-]{0,80}$")
ALLOWED_QUANTS = {"F16", "Q8_0", "Q6_K", "Q5_K_M", "Q4_K_M", "Q4_0"}

app = FastAPI(title="Panini Phase 4 LoRA Trainer & llama.cpp GGUF Exporter")
_db_lock = threading.Lock()


def _init_db() -> None:
    LORA_JOBS_DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(str(LORA_JOBS_DB_PATH)) as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS lora_jobs (
                job_id TEXT PRIMARY KEY,
                job_type TEXT NOT NULL DEFAULT 'lora_train',
                status TEXT NOT NULL,
                base_model TEXT NOT NULL,
                output_adapter_name TEXT NOT NULL DEFAULT '',
                examples INTEGER NOT NULL DEFAULT 0,
                lora_r INTEGER NOT NULL DEFAULT 16,
                epochs INTEGER NOT NULL DEFAULT 2,
                quantization TEXT NOT NULL DEFAULT 'Q4_K_M',
                step INTEGER NOT NULL DEFAULT 0,
                max_steps INTEGER NOT NULL DEFAULT 0,
                epoch REAL NOT NULL DEFAULT 0.0,
                loss REAL,
                learning_rate REAL,
                progress_pct INTEGER NOT NULL DEFAULT 0,
                trainer_backend TEXT NOT NULL DEFAULT 'unsloth-peft-trl',
                adapter_dir TEXT,
                merged_dir TEXT,
                gguf_file TEXT,
                ollama_registered INTEGER NOT NULL DEFAULT 0,
                ollama_model_tag TEXT,
                error TEXT,
                created_at REAL NOT NULL,
                started_at REAL,
                finished_at REAL,
                updated_at REAL NOT NULL
            )
            """
        )
        conn.commit()


def _row_to_dict(row: sqlite3.Row) -> Dict[str, Any]:
    d = dict(row)
    d["ollama_registered"] = bool(d.get("ollama_registered", 0))
    return d


def _save_job(record: Dict[str, Any]) -> None:
    now = time.time()
    with _db_lock, sqlite3.connect(str(LORA_JOBS_DB_PATH)) as conn:
        conn.execute(
            """
            INSERT INTO lora_jobs (
                job_id, job_type, status, base_model, output_adapter_name,
                examples, lora_r, epochs, quantization,
                step, max_steps, epoch, loss, learning_rate, progress_pct,
                trainer_backend, adapter_dir, merged_dir, gguf_file,
                ollama_registered, ollama_model_tag, error,
                created_at, started_at, finished_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(job_id) DO UPDATE SET
                status=excluded.status,
                step=excluded.step,
                max_steps=excluded.max_steps,
                epoch=excluded.epoch,
                loss=excluded.loss,
                learning_rate=excluded.learning_rate,
                progress_pct=excluded.progress_pct,
                trainer_backend=excluded.trainer_backend,
                adapter_dir=excluded.adapter_dir,
                merged_dir=excluded.merged_dir,
                gguf_file=excluded.gguf_file,
                ollama_registered=excluded.ollama_registered,
                ollama_model_tag=excluded.ollama_model_tag,
                error=excluded.error,
                started_at=excluded.started_at,
                finished_at=excluded.finished_at,
                updated_at=excluded.updated_at
            """,
            (
                record["job_id"],
                record.get("job_type", "lora_train"),
                record["status"],
                record.get("base_model", ""),
                record.get("output_adapter_name", ""),
                int(record.get("examples", 0)),
                int(record.get("lora_r", 16)),
                int(record.get("epochs", 2)),
                str(record.get("quantization", "Q4_K_M")),
                int(record.get("step", 0)),
                int(record.get("max_steps", 0)),
                float(record.get("epoch", 0.0)),
                record.get("loss"),
                record.get("learning_rate"),
                int(record.get("progress_pct", 0)),
                str(record.get("trainer_backend", "unsloth-peft-trl")),
                record.get("adapter_dir"),
                record.get("merged_dir"),
                record.get("gguf_file"),
                1 if record.get("ollama_registered") else 0,
                record.get("ollama_model_tag"),
                record.get("error"),
                float(record.get("created_at", now)),
                record.get("started_at"),
                record.get("finished_at"),
                now,
            ),
        )
        conn.commit()


def _get_job_from_db(job_id: str) -> Optional[Dict[str, Any]]:
    with _db_lock, sqlite3.connect(str(LORA_JOBS_DB_PATH)) as conn:
        conn.row_factory = sqlite3.Row
        row = conn.execute("SELECT * FROM lora_jobs WHERE job_id = ?", (job_id,)).fetchone()
        return _row_to_dict(row) if row else None


def _list_jobs_from_db(limit: int = 40) -> List[Dict[str, Any]]:
    safe_limit = max(1, min(100, int(limit)))
    with _db_lock, sqlite3.connect(str(LORA_JOBS_DB_PATH)) as conn:
        conn.row_factory = sqlite3.Row
        rows = conn.execute(
            "SELECT * FROM lora_jobs ORDER BY created_at DESC LIMIT ?", (safe_limit,)
        ).fetchall()
        return [_row_to_dict(r) for r in rows]


_init_db()


class TrainLoraRequest(BaseModel):
    job_id: str = Field(..., pattern=r"^[a-zA-Z0-9_-]{4,64}$")
    base_model: str = Field(..., min_length=2, max_length=160)
    output_adapter_name: str = Field(..., pattern=r"^[a-zA-Z0-9][a-zA-Z0-9._-]{1,80}$")
    dataset_jsonl: List[Dict[str, Any]] = Field(default_factory=list, max_length=50000)
    lora_r: int = Field(default=16, ge=4, le=128)
    epochs: int = Field(default=2, ge=1, le=20)
    quantization: str = Field(default="Q4_K_M")


class ExportGgufRequest(BaseModel):
    job_id: str = Field(..., pattern=r"^[a-zA-Z0-9_-]{4,64}$")
    model_name: str = Field(..., min_length=2, max_length=160)
    adapter_path: str = Field(default="", max_length=240)
    quantization: str = Field(default="Q4_K_M")
    register_in_ollama: bool = True


def _format_example_to_text(row: Dict[str, Any], tokenizer: Any) -> str:
    if isinstance(row.get("messages"), list) and row["messages"]:
        if hasattr(tokenizer, "apply_chat_template"):
            try:
                return str(
                    tokenizer.apply_chat_template(
                        row["messages"], tokenize=False, add_generation_prompt=False
                    )
                )
            except Exception:
                pass
        return "\n".join(
            f"{m.get('role', 'user')}: {m.get('content', '')}" for m in row["messages"]
        )
    if "instruction" in row and "output" in row:
        inp = f"\nInput: {row['input']}" if row.get("input") else ""
        return f"### Instruction:\n{row['instruction']}{inp}\n\n### Response:\n{row['output']}"
    return str(row.get("text", ""))


def _run_lora_background(req: TrainLoraRequest) -> None:
    record = _get_job_from_db(req.job_id) or {
        "job_id": req.job_id,
        "job_type": "lora_train",
        "base_model": req.base_model,
        "output_adapter_name": req.output_adapter_name,
        "examples": len(req.dataset_jsonl),
        "lora_r": req.lora_r,
        "epochs": req.epochs,
        "quantization": req.quantization.upper(),
        "created_at": time.time(),
    }
    record["status"] = "running"
    record["started_at"] = time.time()
    _save_job(record)

    out_dir = (LORA_ADAPTER_DIR / req.output_adapter_name).resolve()
    if not str(out_dir).startswith(str(LORA_ADAPTER_DIR) + os.sep):
        record["status"] = "failed"
        record["error"] = "Invalid output adapter directory."
        record["finished_at"] = time.time()
        _save_job(record)
        return

    out_dir.mkdir(parents=True, exist_ok=True)
    dataset_path = out_dir / "train_dataset.jsonl"
    with open(dataset_path, "w", encoding="utf-8") as fh:
        for row in req.dataset_jsonl:
            fh.write(json.dumps(row, ensure_ascii=False) + "\n")

    try:
        import torch

        if not torch.cuda.is_available():
            raise RuntimeError(
                "CUDA GPU is required for Unsloth/PEFT LoRA training "
                "(torch.cuda.is_available() returned False). "
                f"Dataset verified and staged at {dataset_path}; attach an NVIDIA GPU to execute training."
            )

        from datasets import load_dataset
        from transformers import TrainerCallback
        from trl import SFTConfig, SFTTrainer

        class SqliteProgressCallback(TrainerCallback):
            def on_step_end(self, args, state, control, **kwargs):
                max_steps = int(state.max_steps or 0)
                step = int(state.global_step or 0)
                record["step"] = step
                record["max_steps"] = max_steps
                record["epoch"] = round(float(state.epoch or 0.0), 3)
                if max_steps > 0:
                    record["progress_pct"] = min(99, int((step / max_steps) * 100))
                _save_job(record)

            def on_log(self, args, state, control, logs=None, **kwargs):
                if logs:
                    if "loss" in logs and logs["loss"] is not None:
                        record["loss"] = round(float(logs["loss"]), 5)
                    if "learning_rate" in logs and logs["learning_rate"] is not None:
                        record["learning_rate"] = float(logs["learning_rate"])
                    if "epoch" in logs and logs["epoch"] is not None:
                        record["epoch"] = round(float(logs["epoch"]), 3)
                record["step"] = int(state.global_step or record.get("step", 0))
                record["max_steps"] = int(state.max_steps or record.get("max_steps", 0))
                if record["max_steps"] > 0:
                    record["progress_pct"] = min(99, int((record["step"] / record["max_steps"]) * 100))
                _save_job(record)

        raw_ds = load_dataset("json", data_files=str(dataset_path), split="train")
        adapter_dir = out_dir / "adapter"
        merged_dir = out_dir / "merged"
        use_unsloth = False

        try:
            from unsloth import FastLanguageModel  # type: ignore

            use_unsloth = True
        except ImportError:
            use_unsloth = False

        if use_unsloth:
            record["trainer_backend"] = "unsloth-4bit-lora"
            _save_job(record)
            model, tokenizer = FastLanguageModel.from_pretrained(
                model_name=req.base_model,
                max_seq_length=2048,
                dtype=None,
                load_in_4bit=True,
            )
            model = FastLanguageModel.get_peft_model(
                model,
                r=req.lora_r,
                lora_alpha=req.lora_r * 2,
                target_modules=[
                    "q_proj",
                    "k_proj",
                    "v_proj",
                    "o_proj",
                    "gate_proj",
                    "up_proj",
                    "down_proj",
                ],
                lora_dropout=0.0,
                bias="none",
            )
            formatted_ds = raw_ds.map(
                lambda row: {"text": _format_example_to_text(row, tokenizer)}
            )
            trainer = SFTTrainer(
                model=model,
                tokenizer=tokenizer,
                train_dataset=formatted_ds,
                dataset_text_field="text",
                callbacks=[SqliteProgressCallback()],
                args=SFTConfig(
                    output_dir=str(out_dir / "checkpoints"),
                    num_train_epochs=req.epochs,
                    per_device_train_batch_size=2,
                    gradient_accumulation_steps=4,
                    logging_steps=1,
                    save_strategy="epoch",
                    fp16=not torch.cuda.is_bf16_supported(),
                    bf16=torch.cuda.is_bf16_supported(),
                ),
            )
            trainer.train()
            model.save_pretrained(str(adapter_dir))
            tokenizer.save_pretrained(str(adapter_dir))
            model.save_pretrained_merged(str(merged_dir), tokenizer, save_method="merged_16bit")
        else:
            from peft import LoraConfig, get_peft_model
            from transformers import AutoModelForCausalLM, AutoTokenizer

            record["trainer_backend"] = "peft-trl-sft"
            _save_job(record)
            tokenizer = AutoTokenizer.from_pretrained(req.base_model)
            if tokenizer.pad_token is None and tokenizer.eos_token is not None:
                tokenizer.pad_token = tokenizer.eos_token
            base_model = AutoModelForCausalLM.from_pretrained(
                req.base_model,
                device_map="auto",
                torch_dtype=torch.bfloat16 if torch.cuda.is_bf16_supported() else torch.float16,
            )
            peft_cfg = LoraConfig(
                r=req.lora_r,
                lora_alpha=req.lora_r * 2,
                target_modules=["q_proj", "k_proj", "v_proj", "o_proj"],
                lora_dropout=0.05,
                bias="none",
                task_type="CAUSAL_LM",
            )
            peft_model = get_peft_model(base_model, peft_cfg)
            formatted_ds = raw_ds.map(
                lambda row: {"text": _format_example_to_text(row, tokenizer)}
            )
            trainer = SFTTrainer(
                model=peft_model,
                tokenizer=tokenizer,
                train_dataset=formatted_ds,
                dataset_text_field="text",
                callbacks=[SqliteProgressCallback()],
                args=SFTConfig(
                    output_dir=str(out_dir / "checkpoints"),
                    num_train_epochs=req.epochs,
                    per_device_train_batch_size=2,
                    gradient_accumulation_steps=4,
                    logging_steps=1,
                    save_strategy="epoch",
                ),
            )
            trainer.train()
            trainer.model.save_pretrained(str(adapter_dir))
            tokenizer.save_pretrained(str(adapter_dir))
            merged_model = trainer.model.merge_and_unload()
            merged_model.save_pretrained(str(merged_dir))
            tokenizer.save_pretrained(str(merged_dir))

        record["status"] = "completed"
        record["progress_pct"] = 100
        record["adapter_dir"] = str(adapter_dir)
        record["merged_dir"] = str(merged_dir)
        record["error"] = None
    except Exception as exc:
        record["status"] = "failed"
        record["error"] = str(exc)
    finally:
        record["finished_at"] = time.time()
        _save_job(record)


def _gpu_capabilities() -> Dict[str, Any]:
    cuda_available = False
    gpu_name = None
    unsloth_installed = False
    try:
        import torch

        cuda_available = bool(torch.cuda.is_available())
        if cuda_available:
            gpu_name = torch.cuda.get_device_name(0)
    except Exception:
        cuda_available = False

    try:
        import unsloth  # noqa: F401

        unsloth_installed = True
    except Exception:
        unsloth_installed = False

    return {
        "cuda_available": cuda_available,
        "gpu_name": gpu_name,
        "unsloth_installed": unsloth_installed,
    }


@app.get("/health")
def health() -> Dict[str, Any]:
    quantizer = LLAMA_CPP_DIR / "build" / "bin" / "llama-quantize"
    converter = LLAMA_CPP_DIR / "convert_hf_to_gguf.py"
    caps = _gpu_capabilities()
    return {
        "status": "ok",
        "trainer": "unsloth-peft-trl",
        "gguf_converter": "llama.cpp",
        "cuda_available": caps["cuda_available"],
        "gpu_name": caps["gpu_name"],
        "unsloth_installed": caps["unsloth_installed"],
        "quantizer_present": quantizer.exists(),
        "converter_present": converter.exists(),
        "gguf_export_dir": str(GGUF_EXPORT_DIR),
        "jobs_db_path": str(LORA_JOBS_DB_PATH),
    }


@app.get("/jobs")
def list_jobs(limit: int = 40) -> Dict[str, Any]:
    return {"ok": True, "jobs": _list_jobs_from_db(limit)}


@app.get("/jobs/{job_id}")
def get_job(job_id: str) -> Dict[str, Any]:
    record = _get_job_from_db(job_id)
    if not record:
        raise HTTPException(status_code=404, detail="Training/export job not found.")
    return record


@app.post("/train/lora")
def train_lora(req: TrainLoraRequest) -> Dict[str, Any]:
    if not SAFE_NAME_RE.match(req.base_model) or ".." in req.base_model:
        raise HTTPException(status_code=400, detail="Invalid base_model identifier.")
    if len(req.dataset_jsonl) == 0:
        raise HTTPException(status_code=400, detail="Provide at least one JSONL training example.")
    quant = req.quantization.upper()
    if quant not in ALLOWED_QUANTS:
        raise HTTPException(status_code=400, detail=f"Unsupported quantization: {quant}")

    now = time.time()
    record: Dict[str, Any] = {
        "job_id": req.job_id,
        "job_type": "lora_train",
        "status": "queued",
        "base_model": req.base_model,
        "output_adapter_name": req.output_adapter_name,
        "examples": len(req.dataset_jsonl),
        "lora_r": req.lora_r,
        "epochs": req.epochs,
        "quantization": quant,
        "step": 0,
        "max_steps": 0,
        "epoch": 0.0,
        "loss": None,
        "learning_rate": None,
        "progress_pct": 0,
        "created_at": now,
    }
    _save_job(record)
    thread = threading.Thread(target=_run_lora_background, args=(req,), daemon=True)
    thread.start()
    return record


@app.post("/export/gguf")
def export_gguf(req: ExportGgufRequest) -> Dict[str, Any]:
    quant = req.quantization.upper()
    if quant not in ALLOWED_QUANTS:
        raise HTTPException(status_code=400, detail=f"Unsupported quantization: {quant}")
    safe_tag = re.sub(r"[^a-zA-Z0-9._-]", "_", req.model_name)[:80]
    if not SAFE_TAG_RE.match(safe_tag):
        raise HTTPException(status_code=400, detail="Invalid model name for GGUF export.")
    if ".." in req.adapter_path or req.adapter_path.startswith("/") or "\\" in req.adapter_path:
        raise HTTPException(status_code=400, detail="Invalid adapter_path traversal.")

    GGUF_EXPORT_DIR.mkdir(parents=True, exist_ok=True)
    f16_path = GGUF_EXPORT_DIR / f"{safe_tag}-f16.gguf"
    final_path = GGUF_EXPORT_DIR / f"{safe_tag}-{quant.lower()}.gguf"

    if req.adapter_path:
        candidate = (LORA_ADAPTER_DIR / req.adapter_path).resolve()
        # If caller pointed at <run>/adapter or <run>, automatically resolve sibling merged/ directory first
        if (candidate / "merged").exists():
            source_dir = (candidate / "merged").resolve()
        elif candidate.name == "adapter" and (candidate.parent / "merged").exists():
            source_dir = (candidate.parent / "merged").resolve()
        else:
            source_dir = candidate
    else:
        merged_candidate = (LORA_ADAPTER_DIR / safe_tag / "merged").resolve()
        adapter_candidate = (LORA_ADAPTER_DIR / safe_tag / "adapter").resolve()
        source_dir = merged_candidate if merged_candidate.exists() else adapter_candidate

    if not str(source_dir).startswith(str(LORA_ADAPTER_DIR) + os.sep) or not source_dir.exists():
        raise HTTPException(
            status_code=404,
            detail=f"Merged HuggingFace model directory not found at {source_dir}. Complete LoRA training with merge_and_unload() first.",
        )

    convert_script = LLAMA_CPP_DIR / "convert_hf_to_gguf.py"
    quantize_bin = LLAMA_CPP_DIR / "build" / "bin" / "llama-quantize"
    if not convert_script.exists():
        raise HTTPException(
            status_code=503,
            detail=f"llama.cpp converter missing at {convert_script}. Rebuild lora-trainer image.",
        )
    if quant != "F16" and not quantize_bin.exists():
        raise HTTPException(
            status_code=503,
            detail=f"llama-quantize binary missing at {quantize_bin}. Rebuild lora-trainer image.",
        )

    now = time.time()
    export_record: Dict[str, Any] = {
        "job_id": req.job_id,
        "job_type": "gguf_export",
        "status": "running",
        "base_model": str(source_dir),
        "output_adapter_name": safe_tag,
        "quantization": quant,
        "progress_pct": 10,
        "created_at": now,
        "started_at": now,
    }
    _save_job(export_record)

    try:
        subprocess.run(
            ["python3", str(convert_script), str(source_dir), "--outfile", str(f16_path), "--outtype", "f16"],
            check=True,
            shell=False,
            timeout=900,
        )
        export_record["progress_pct"] = 60
        _save_job(export_record)

        if quant != "F16":
            subprocess.run(
                [str(quantize_bin), str(f16_path), str(final_path), quant],
                check=True,
                shell=False,
                timeout=900,
            )
        else:
            final_path = f16_path

        ollama_registered = False
        if req.register_in_ollama:
            modelfile = f"FROM {final_path}\nPARAMETER temperature 0.2\n"
            res = requests.post(
                f"{OLLAMA_REGISTER_URL}/api/create",
                json={"name": safe_tag, "modelfile": modelfile, "stream": False},
                timeout=120,
            )
            ollama_registered = bool(res.ok)

        export_record["status"] = "completed"
        export_record["progress_pct"] = 100
        export_record["gguf_file"] = str(final_path)
        export_record["merged_dir"] = str(source_dir)
        export_record["ollama_registered"] = ollama_registered
        export_record["ollama_model_tag"] = safe_tag
        export_record["finished_at"] = time.time()
        _save_job(export_record)

        return {
            "ok": True,
            "job_id": req.job_id,
            "merged_dir": str(source_dir),
            "gguf_file": str(final_path),
            "quantization": quant,
            "ollama_registered": ollama_registered,
            "ollama_model_tag": safe_tag,
        }
    except subprocess.CalledProcessError as exc:
        export_record["status"] = "failed"
        export_record["error"] = f"llama.cpp conversion failed with exit code {exc.returncode}"
        export_record["finished_at"] = time.time()
        _save_job(export_record)
        raise HTTPException(status_code=500, detail=export_record["error"]) from exc
    except Exception as exc:
        export_record["status"] = "failed"
        export_record["error"] = str(exc)
        export_record["finished_at"] = time.time()
        _save_job(export_record)
        raise HTTPException(status_code=500, detail=export_record["error"]) from exc
