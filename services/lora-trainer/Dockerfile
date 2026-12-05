FROM python:3.11-slim

WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1

RUN apt-get update \
  && apt-get install -y --no-install-recommends git build-essential cmake curl \
  && rm -rf /var/lib/apt/lists/*

# Build llama.cpp GGUF converter & quantizer for real Phase 4 GGUF exports
RUN git clone --depth 1 https://github.com/ggerganov/llama.cpp.git /opt/llama.cpp \
  && cmake -S /opt/llama.cpp -B /opt/llama.cpp/build -DLLAMA_CURL=OFF \
  && cmake --build /opt/llama.cpp/build --target llama-quantize -j"$(nproc)" \
  && pip install --no-cache-dir -r /opt/llama.cpp/requirements/requirements-convert_hf_to_gguf.txt

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY app.py .

RUN useradd -m -u 10005 trainer \
  && mkdir -p /models/hf-cache /models/gguf-exports /models/lora-adapters \
  && chown -R trainer:trainer /app /models /opt/llama.cpp

USER trainer
EXPOSE 8004

CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8004"]
