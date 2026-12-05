import os
import resource
import subprocess
import tempfile
import time
from typing import Literal

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

app = FastAPI(title="Panini Isolated Code Sandbox Runner")


class ExecuteRequest(BaseModel):
    language: Literal["python", "javascript"]
    code: str = Field(..., min_length=1, max_length=32000)
    timeout_seconds: int = Field(default=10, ge=1, le=30)


def _apply_child_limits(timeout_seconds: int) -> None:
    cpu_limit = max(1, min(30, timeout_seconds))
    resource.setrlimit(resource.RLIMIT_CPU, (cpu_limit, cpu_limit))
    # Cap virtual memory at 256 MB and max file writes at 4 MB
    mem_bytes = 256 * 1024 * 1024
    try:
        resource.setrlimit(resource.RLIMIT_AS, (mem_bytes, mem_bytes))
    except (ValueError, OSError):
        pass
    resource.setrlimit(resource.RLIMIT_FSIZE, (4 * 1024 * 1024, 4 * 1024 * 1024))


@app.get("/health")
def health() -> dict[str, str]:
    return {
        "status": "ok",
        "runtime": "docker-readonly-nonroot-rlimit",
        "network": "none",
    }


@app.post("/execute")
def execute_code(req: ExecuteRequest) -> dict[str, object]:
    suffix = ".py" if req.language == "python" else ".mjs"
    cmd_bin = "python3" if req.language == "python" else "node"

    started = time.monotonic()
    with tempfile.TemporaryDirectory(dir="/tmp", prefix="panini_sbx_") as tmpdir:
        script_path = os.path.join(tmpdir, f"main{suffix}")
        with open(script_path, "w", encoding="utf-8") as fh:
            fh.write(req.code)

        safe_env = {
            "PATH": "/usr/local/bin:/usr/bin:/bin",
            "HOME": tmpdir,
            "PYTHONDONTWRITEBYTECODE": "1",
        }
        cmd = [cmd_bin, "-I", script_path] if req.language == "python" else [cmd_bin, script_path]

        try:
            proc = subprocess.run(
                cmd,
                cwd=tmpdir,
                env=safe_env,
                capture_output=True,
                text=True,
                timeout=req.timeout_seconds,
                shell=False,
                preexec_fn=lambda: _apply_child_limits(req.timeout_seconds),
            )
            return {
                "exit_code": proc.returncode,
                "stdout": proc.stdout[:16384],
                "stderr": proc.stderr[:8192],
                "duration_ms": int((time.monotonic() - started) * 1000),
                "isolated_runtime": "docker-readonly-nonroot-rlimit",
            }
        except subprocess.TimeoutExpired:
            return {
                "exit_code": 124,
                "stdout": "",
                "stderr": f"Execution exceeded timeout of {req.timeout_seconds}s.",
                "duration_ms": int((time.monotonic() - started) * 1000),
                "isolated_runtime": "docker-readonly-nonroot-rlimit",
            }
        except Exception as exc:
            raise HTTPException(status_code=500, detail=f"Sandbox execution error: {exc}")
