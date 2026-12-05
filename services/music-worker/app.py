import base64
import io
import os
import uuid
from collections import OrderedDict
from typing import Any

import numpy as np
import scipy.io.wavfile as wavfile
from fastapi import FastAPI, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, Field

MUSIC_MODEL = os.environ.get("MUSIC_MODEL", "facebook/musicgen-small")
HF_HOME = os.environ.get("HF_HOME", "/models/hf-cache")
MAX_CACHED_ARTIFACTS = 64

app = FastAPI(title="Panini Local Music Worker (Open-Weight MusicGen)")

_music_model = None
_music_processor = None
_artifact_store: OrderedDict[str, bytes] = OrderedDict()


def cache_wav_artifact(wav_bytes: bytes) -> str:
    artifact_id = f"music_{uuid.uuid4().hex[:16]}.wav"
    _artifact_store[artifact_id] = wav_bytes
    while len(_artifact_store) > MAX_CACHED_ARTIFACTS:
        _artifact_store.popitem(last=False)
    return artifact_id


def get_musicgen():
    global _music_model, _music_processor
    if _music_model is None or _music_processor is None:
        import torch
        from transformers import AutoProcessor, MusicgenForConditionalGeneration

        os.environ.setdefault("HF_HOME", HF_HOME)
        local_only = os.environ.get("OFFLINE_ONLY", "0") == "1"
        _music_processor = AutoProcessor.from_pretrained(
            MUSIC_MODEL,
            cache_dir=os.path.join(HF_HOME, "hub"),
            local_files_only=local_only,
        )
        _music_model = MusicgenForConditionalGeneration.from_pretrained(
            MUSIC_MODEL,
            cache_dir=os.path.join(HF_HOME, "hub"),
            local_files_only=local_only,
        )
        device = "cuda" if torch.cuda.is_available() else "cpu"
        _music_model.to(device)
    return _music_processor, _music_model


class MusicGenerateRequest(BaseModel):
    prompt: str = Field(..., min_length=1, max_length=2000)
    duration_seconds: int = Field(default=12, ge=2, le=45)
    model: str = Field(default=MUSIC_MODEL, max_length=160)
    seed: int | None = Field(default=None, ge=0, le=2_147_483_647)


@app.get("/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "engine": "musicgen",
        "model": MUSIC_MODEL,
        "hf_home": HF_HOME,
        "cached_artifacts": len(_artifact_store),
    }


@app.post("/generate")
def generate_music(req: MusicGenerateRequest) -> dict[str, Any]:
    try:
        import torch

        processor, model = get_musicgen()
        if req.seed is not None:
            torch.manual_seed(req.seed)
        inputs = processor(text=[req.prompt], padding=True, return_tensors="pt")
        device = next(model.parameters()).device
        inputs = {k: v.to(device) for k, v in inputs.items()}
        # MusicGen generates ~50 audio tokens per second at 32kHz
        max_new_tokens = max(100, min(2250, int(req.duration_seconds * 50)))
        with torch.no_grad():
            audio_values = model.generate(**inputs, max_new_tokens=max_new_tokens)

        sampling_rate = int(getattr(model.config.audio_encoder, "sampling_rate", 32000))
        waveform = audio_values[0, 0].cpu().numpy()
        peak = float(np.max(np.abs(waveform))) if waveform.size else 1.0
        if peak > 0:
            waveform = np.clip(waveform / max(1.0, peak), -1.0, 1.0)
        pcm16 = (waveform * 32767.0).astype(np.int16)

        buf = io.BytesIO()
        wavfile.write(buf, rate=sampling_rate, data=pcm16)
        wav_bytes = buf.getvalue()
        artifact_id = cache_wav_artifact(wav_bytes)

        return {
            "ok": True,
            "engine": "musicgen",
            "model": req.model or MUSIC_MODEL,
            "sample_rate": sampling_rate,
            "duration_seconds": req.duration_seconds,
            "byte_length": len(wav_bytes),
            "artifact_id": artifact_id,
            "artifact_path": f"/artifacts/{artifact_id}",
            "audio_base64": base64.b64encode(wav_bytes).decode("ascii"),
        }
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail=f"Local MusicGen synthesis failed (ensure {MUSIC_MODEL} is cached in {HF_HOME}): {exc}",
        )


@app.get("/artifacts/{artifact_id}")
def get_artifact(artifact_id: str) -> Response:
    if not artifact_id or "/" in artifact_id or ".." in artifact_id:
        raise HTTPException(status_code=400, detail="Invalid artifact ID.")
    wav_bytes = _artifact_store.get(artifact_id)
    if wav_bytes is None:
        raise HTTPException(status_code=404, detail="Music artifact not found or evicted.")
    return Response(
        content=wav_bytes,
        media_type="audio/wav",
        headers={
            "Content-Disposition": f'inline; filename="{artifact_id}"',
            "X-Content-Type-Options": "nosniff",
        },
    )
