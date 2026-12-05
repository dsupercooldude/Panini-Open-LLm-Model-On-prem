import base64
import binascii
import os
import tempfile
import uuid
from pathlib import Path
from typing import Any, List, Optional

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

QDRANT_URL = os.environ.get("QDRANT_URL", "http://qdrant:6333")
EMBEDDING_MODEL = os.environ.get("EMBEDDING_MODEL", "BAAI/bge-m3")
RERANKER_MODEL = os.environ.get("RERANKER_MODEL", "BAAI/bge-reranker-v2-m3")
DEFAULT_COLLECTION = os.environ.get("COLLECTION_NAME", "panini_local_docs")
DOCS_ROOT = Path("/data/docs").resolve()
ALLOWED_EXTENSIONS = {
    ".pdf",
    ".docx",
    ".doc",
    ".pptx",
    ".ppt",
    ".xlsx",
    ".xls",
    ".md",
    ".txt",
    ".csv",
    ".tsv",
    ".json",
    ".html",
    ".htm",
}
MAX_UPLOAD_BYTES = 8 * 1024 * 1024

app = FastAPI(title="Panini Offline RAG Worker (Docling + bge-m3 + Qdrant + bge-reranker)")

_embedder = None
_reranker = None
_qdrant = None


def get_embedder():
    global _embedder
    if _embedder is None:
        from sentence_transformers import SentenceTransformer

        _embedder = SentenceTransformer(EMBEDDING_MODEL)
    return _embedder


def get_reranker():
    global _reranker
    if _reranker is None:
        from sentence_transformers import CrossEncoder

        _reranker = CrossEncoder(RERANKER_MODEL)
    return _reranker


def get_qdrant():
    global _qdrant
    if _qdrant is None:
        from qdrant_client import QdrantClient

        _qdrant = QdrantClient(url=QDRANT_URL, timeout=15.0)
    return _qdrant


def ensure_collection(client: Any, collection_name: str, vector_size: int) -> None:
    from qdrant_client.models import Distance, VectorParams

    existing = {c.name for c in client.get_collections().collections}
    if collection_name not in existing:
        client.create_collection(
            collection_name=collection_name,
            vectors_config=VectorParams(size=vector_size, distance=Distance.COSINE),
        )


def chunk_text(text: str, max_chars: int = 1200, overlap: int = 150) -> List[str]:
    cleaned = " ".join(text.split())
    if not cleaned:
        return []
    chunks: List[str] = []
    start = 0
    while start < len(cleaned):
        end = min(len(cleaned), start + max_chars)
        chunks.append(cleaned[start:end])
        if end == len(cleaned):
            break
        start = max(0, end - overlap)
    return chunks


def extract_text_from_file(file_path: Path) -> str:
    ext = file_path.suffix.lower()
    if ext in {".md", ".txt", ".csv", ".tsv", ".json"}:
        return file_path.read_text(encoding="utf-8", errors="replace")
    from docling.document_converter import DocumentConverter

    converter = DocumentConverter()
    converted = converter.convert(str(file_path))
    return converted.document.export_to_markdown()


class IngestRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=300)
    text: Optional[str] = Field(default=None, max_length=500000)
    relative_file_path: Optional[str] = Field(default=None, max_length=300)
    file_name: Optional[str] = Field(default=None, max_length=255)
    file_base64: Optional[str] = Field(default=None, max_length=12000000)
    collection: str = Field(default=DEFAULT_COLLECTION, pattern=r"^[a-zA-Z0-9_-]{1,64}$")


class QueryRequest(BaseModel):
    query: str = Field(..., min_length=1, max_length=4000)
    top_k: int = Field(default=6, ge=1, le=20)
    collection: str = Field(default=DEFAULT_COLLECTION, pattern=r"^[a-zA-Z0-9_-]{1,64}$")


@app.get("/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "collection": DEFAULT_COLLECTION,
        "embedding_model": EMBEDDING_MODEL,
        "reranker_model": RERANKER_MODEL,
        "qdrant_url": QDRANT_URL,
        "parser": "docling",
    }


@app.post("/ingest")
def ingest(req: IngestRequest) -> dict[str, Any]:
    source_path = "inline"
    raw_text = (req.text or "").strip()

    if req.relative_file_path:
        candidate = (DOCS_ROOT / req.relative_file_path).resolve()
        if (
            not str(candidate).startswith(str(DOCS_ROOT) + os.sep)
            or not candidate.is_file()
            or candidate.suffix.lower() not in ALLOWED_EXTENSIONS
        ):
            raise HTTPException(
                status_code=400,
                detail="Document path must be an allowed document inside /data/docs.",
            )
        source_path = str(candidate.relative_to(DOCS_ROOT))
        raw_text = extract_text_from_file(candidate)
    elif req.file_base64:
        safe_name = Path(req.file_name or "document.txt").name
        ext = Path(safe_name).suffix.lower()
        if ext not in ALLOWED_EXTENSIONS:
            raise HTTPException(
                status_code=400,
                detail=f"Unsupported uploaded file extension: {ext or '(none)'}",
            )
        try:
            payload = base64.b64decode(req.file_base64, validate=True)
        except (binascii.Error, ValueError) as exc:
            raise HTTPException(status_code=400, detail="Invalid base64 document payload.") from exc
        if not payload or len(payload) > MAX_UPLOAD_BYTES:
            raise HTTPException(status_code=400, detail="Uploaded document must be 1 byte .. 8 MB.")

        source_path = f"upload/{safe_name}"
        with tempfile.TemporaryDirectory(prefix="panini_doc_") as tmpdir:
            temp_file = Path(tmpdir) / safe_name
            temp_file.write_bytes(payload)
            raw_text = extract_text_from_file(temp_file)

    chunks = chunk_text(raw_text)
    if not chunks:
        raise HTTPException(status_code=400, detail="No extractable text found in document.")

    try:
        embedder = get_embedder()
        vectors = embedder.encode(chunks, normalize_embeddings=True).tolist()
    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail=f"Embedding model ({EMBEDDING_MODEL}) failed to load: {exc}",
        ) from exc

    try:
        client = get_qdrant()
        ensure_collection(client, req.collection, len(vectors[0]))

        from qdrant_client.models import PointStruct

        points = [
            PointStruct(
                id=str(uuid.uuid4()),
                vector=vec,
                payload={
                    "doc_id": f"{req.title[:48]}-{idx}",
                    "title": req.title,
                    "snippet": chunk,
                    "source_path": source_path,
                },
            )
            for idx, (chunk, vec) in enumerate(zip(chunks, vectors))
        ]
        client.upsert(collection_name=req.collection, points=points)
    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail=f"Qdrant vector database ({QDRANT_URL}) unavailable: {exc}",
        ) from exc

    return {
        "ok": True,
        "collection": req.collection,
        "chunks_indexed": len(points),
        "embedding_model": EMBEDDING_MODEL,
        "source_path": source_path,
    }


@app.post("/query")
def query_docs(req: QueryRequest) -> dict[str, Any]:
    try:
        embedder = get_embedder()
        q_vec = embedder.encode([req.query], normalize_embeddings=True)[0].tolist()
    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail=f"Embedding model ({EMBEDDING_MODEL}) failed to load: {exc}",
        ) from exc

    try:
        client = get_qdrant()
        existing = {c.name for c in client.get_collections().collections}
        if req.collection not in existing:
            return {
                "embedding_model": EMBEDDING_MODEL,
                "reranker_model": RERANKER_MODEL,
                "chunks": [],
            }

        hits = client.search(
            collection_name=req.collection,
            query_vector=q_vec,
            limit=min(30, req.top_k * 3),
        )
    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail=f"Qdrant vector database ({QDRANT_URL}) unavailable: {exc}",
        ) from exc

    if not hits:
        return {
            "embedding_model": EMBEDDING_MODEL,
            "reranker_model": RERANKER_MODEL,
            "chunks": [],
        }

    try:
        reranker = get_reranker()
        pairs = [(req.query, str(h.payload.get("snippet", ""))) for h in hits]
        scores = reranker.predict(pairs).tolist()
    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail=f"Reranker model ({RERANKER_MODEL}) failed to load: {exc}",
        ) from exc

    ranked = []
    for hit, r_score in zip(hits, scores):
        payload = hit.payload or {}
        ranked.append(
            {
                "docId": str(payload.get("doc_id", hit.id)),
                "title": str(payload.get("title", "Untitled")),
                "snippet": str(payload.get("snippet", "")),
                "score": float(hit.score),
                "rerankScore": float(r_score),
                "sourcePath": str(payload.get("source_path", "local")),
            }
        )
    ranked.sort(key=lambda item: item["rerankScore"], reverse=True)
    return {
        "embedding_model": EMBEDDING_MODEL,
        "reranker_model": RERANKER_MODEL,
        "chunks": ranked[: req.top_k],
    }
