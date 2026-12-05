FROM python:3.11-slim

WORKDIR /opt
ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1

RUN apt-get update \
  && apt-get install -y --no-install-recommends git ffmpeg libgl1 libglib2.0-0 curl \
  && rm -rf /var/lib/apt/lists/*

# Clone open-source ComfyUI + VideoHelperSuite for LTX-Video MP4 encoding
RUN git clone --depth 1 https://github.com/comfyanonymous/ComfyUI.git /opt/ComfyUI \
  && pip install --no-cache-dir torch torchvision torchaudio \
  && pip install --no-cache-dir -r /opt/ComfyUI/requirements.txt \
  && git clone --depth 1 https://github.com/Kosinkadink/ComfyUI-VideoHelperSuite.git /opt/ComfyUI/custom_nodes/ComfyUI-VideoHelperSuite \
  && pip install --no-cache-dir -r /opt/ComfyUI/custom_nodes/ComfyUI-VideoHelperSuite/requirements.txt

COPY entrypoint.sh /opt/entrypoint.sh
RUN chmod +x /opt/entrypoint.sh \
  && useradd -m -u 10004 comfy \
  && mkdir -p /opt/ComfyUI/models/checkpoints /opt/ComfyUI/models/clip /opt/ComfyUI/models/vae /opt/ComfyUI/models/loras /opt/ComfyUI/output \
  && chown -R comfy:comfy /opt/ComfyUI /opt/entrypoint.sh

USER comfy
WORKDIR /opt/ComfyUI
EXPOSE 8188

ENTRYPOINT ["/opt/entrypoint.sh"]
