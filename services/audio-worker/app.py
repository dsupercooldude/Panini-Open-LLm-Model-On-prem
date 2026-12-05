import base64
import io
import os
import tempfile
import uuid
from collections import OrderedDict
from typing import Any

import numpy as np
import soundfile as sf
from fastapi import FastAPI, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, Field

WHISPER_MODEL = os.environ.get("WHISPER_MODEL", "small")
DEFAULT_VOICE = os.environ.get("KOKORO_VOICE", "af_heart")
MAX_CACHED_ARTIFACTS = 64

app = FastAPI(title="Panini Local Audio Worker (Kokoro-82M TTS + faster-whisper STT)")

_kokoro_pipeline = None
_whisper_model = None
_artifact_store: OrderedDict[str, bytes] = OrderedDict()


def cache_wav_artifact(wav_bytes: bytes) -> str:
    artifact_id = f"tts_{uuid.uuid4().hex[:16]}.wav"
    _artifact_store[artifact_id] = wav_bytes
    while len(_artifact_store) > MAX_CACHED_ARTIFACTS:
        _artifact_store.popitem(last=False)
    return artifact_id


def get_kokoro():
    global _kokoro_pipeline
    if _kokoro_pipeline is None:
        from kokoro import KPipeline

        _kokoro_pipeline = KPipeline(lang_code="a")
    return _kokoro_pipeline


def get_whisper(model_name: str):
    global _whisper_model
    if _whisper_model is None:
        from faster_whisper import WhisperModel

        device = "cuda" if os.path.exists("/dev/nvidia0") else "cpu"
        compute_type = "float16" if device == "cuda" else "int8"
        _whisper_model = WhisperModel(model_name, device=device, compute_type=compute_type)
    return _whisper_model


class TtsRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=8000)
    voice: str = Field(default=DEFAULT_VOICE, pattern=r"^[a-zA-Z0-9_-]{2,40}$")
    speed: float = Field(default=1.0, ge=0.5, le=2.0)


class SttRequest(BaseModel):
    audio_base64: str = Field(..., min_length=8, max_length=16_000_000)
    model: str = Field(default=WHISPER_MODEL, pattern=r"^[a-zA-Z0-9._-]{2,40}$")


@app.get("/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "tts": "kokoro-82m",
        "stt": f"faster-whisper-{WHISPER_MODEL}",
        "cached_artifacts": len(_artifact_store),
    }


@app.post("/tts")
def synthesize(req: TtsRequest) -> dict[str, Any]:
    try:
        pipeline = get_kokoro()
        chunks = [audio for _, _, audio in pipeline(req.text, voice=req.voice, speed=req.speed)]
        if not chunks:
            raise HTTPException(status_code=500, detail="Kokoro-82M returned no audio samples.")
        merged = np.concatenate(chunks)
        buf = io.BytesIO()
        sf.write(buf, merged, 24000, format="WAV")
        wav_bytes = buf.getvalue()
        artifact_id = cache_wav_artifact(wav_bytes)
        wav_b64 = base64.b64encode(wav_bytes).decode("ascii")
        return {
            "ok": True,
            "engine": "kokoro-82m",
            "voice": req.voice,
            "sample_rate": 24000,
            "byte_length": len(wav_bytes),
            "artifact_id": artifact_id,
            "artifact_path": f"/artifacts/{artifact_id}",
            "audio_base64": wav_b64,
            "audio_data_url": f"data:audio/wav;base64,{wav_b64}",
        }
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Kokoro TTS error: {exc}")


@app.get("/artifacts/{artifact_id}")
def get_artifact(artifact_id: str) -> Response:
    if not artifact_id or "/" in artifact_id or ".." in artifact_id:
        raise HTTPException(status_code=400, detail="Invalid artifact ID.")
    wav_bytes = _artifact_store.get(artifact_id)
    if wav_bytes is None:
        raise HTTPException(status_code=404, detail="Audio artifact not found or evicted.")
    return Response(
        content=wav_bytes,
        media_type="audio/wav",
        headers={
            "Content-Disposition": f'inline; filename="{artifact_id}"',
            "X-Content-Type-Options": "nosniff",
        },
    )


@app.post("/stt")
def transcribe(req: SttRequest) -> dict[str, Any]:
    try:
        raw_b64 = req.audio_base64.split(",", 1)[-1]
        audio_bytes = base64.b64decode(raw_b64, validate=True)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid base64 audio payload.")

    try:
        model = get_whisper(req.model)
        with tempfile.NamedTemporaryFile(suffix=".wav", delete=True) as tmp:
            tmp.write(audio_bytes)
            tmp.flush()
            segments, info = model.transcribe(tmp.name, beam_size=5)
            transcript = " ".join(seg.text.strip() for seg in segments).strip()
        return {
            "ok": True,
            "engine": f"faster-whisper-{req.model}",
            "language": info.language,
            "transcript": transcript,
        }
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Whisper STT error: {exc}")
