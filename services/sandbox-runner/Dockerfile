FROM python:3.11-slim

WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1

RUN apt-get update \
  && apt-get install -y --no-install-recommends nodejs \
  && pip install --no-cache-dir fastapi==0.115.6 uvicorn==0.34.0 pydantic==2.10.4 \
  && rm -rf /var/lib/apt/lists/* \
  && useradd -m -u 10002 sandbox

COPY app.py .
USER sandbox
EXPOSE 8002

CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8002"]
