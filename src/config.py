import gc
import logging
import os
import threading
import time
from dotenv import load_dotenv

from src.supabase_client import get_supabase


# Load environment variables
load_dotenv()

logger = logging.getLogger("factoryops.config")

# Reduce PyTorch/tokenizer thread-pool memory overhead on 512 MB containers
os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")
os.environ.setdefault("OMP_NUM_THREADS", "1")
os.environ.setdefault("MKL_NUM_THREADS", "1")
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
os.environ.setdefault("TORCH_NUM_THREADS", "1")

EMBEDDING_MODEL = "sentence-transformers/all-MiniLM-L6-v2"
GROQ_MODEL = "openai/gpt-oss-20b"

_embeddings_instance = None
_embeddings_lock = threading.Lock()

_llm_instance = None
_llm_lock = threading.Lock()


def is_groq_configured() -> bool:
    """Return True if GROQ_API_KEY is set (never exposes key value)."""
    return bool(os.getenv("GROQ_API_KEY", "").strip())


def is_embeddings_loaded() -> bool:
    """Return True if the embedding model is currently loaded in memory."""
    return _embeddings_instance is not None


def get_embeddings():
    """
    Return a process-wide singleton CPU HuggingFaceEmbeddings instance.

    Loaded lazily on first semantic search so FastAPI can bind to $PORT and
    serve /health without eagerly importing PyTorch or downloading weights.
    Preserves the exact 384-dimensional sentence-transformers/all-MiniLM-L6-v2
    embedding space compatible with existing Supabase pgvector rows.
    """
    global _embeddings_instance

    if _embeddings_instance is not None:
        return _embeddings_instance

    with _embeddings_lock:
        if _embeddings_instance is not None:
            return _embeddings_instance

        start = time.monotonic()
        logger.info("Loading embedding model lazily (%s, device=cpu)...", EMBEDDING_MODEL)

        from langchain_huggingface import HuggingFaceEmbeddings

        try:
            import torch
            torch.set_num_threads(1)
        except Exception:
            pass

        _embeddings_instance = HuggingFaceEmbeddings(
            model_name=EMBEDDING_MODEL,
            model_kwargs={"device": "cpu"},
            encode_kwargs={"normalize_embeddings": False},
        )
        gc.collect()

        elapsed = time.monotonic() - start
        logger.info("Embedding model loaded in %.2fs", elapsed)

    return _embeddings_instance


def get_llm():
    """
    Return a process-wide lazy ChatGroq singleton.

    Deferred until first LLM call so module import never initializes Groq/httpx
    or fails startup when GROQ_API_KEY is not yet configured.
    """
    global _llm_instance

    if _llm_instance is not None:
        return _llm_instance

    with _llm_lock:
        if _llm_instance is not None:
            return _llm_instance

        api_key = os.getenv("GROQ_API_KEY", "").strip()
        if not api_key:
            raise RuntimeError("GROQ_API_KEY is missing")

        start = time.monotonic()
        logger.info("Initializing Groq LLM client lazily (%s)...", GROQ_MODEL)

        from langchain_groq import ChatGroq

        _llm_instance = ChatGroq(
            model=GROQ_MODEL,
            temperature=0,
            api_key=api_key,
        )

        elapsed_ms = (time.monotonic() - start) * 1000
        logger.info("Groq LLM client initialized in %.1f ms", elapsed_ms)

    return _llm_instance


class _LazyEmbeddingsProxy:
    """
    Backward-compatible lazy proxy for callers importing `embeddings` directly.
    Prevents model loading at import time while delegating to the singleton.
    """

    def embed_query(self, text: str):
        return get_embeddings().embed_query(text)

    def embed_documents(self, texts: list[str]):
        return get_embeddings().embed_documents(texts)

    def __call__(self, text: str):
        return get_embeddings().embed_query(text)


class _LazyLLMProxy:
    """Backward-compatible lazy proxy for callers importing `llm` directly."""

    def invoke(self, *args, **kwargs):
        return get_llm().invoke(*args, **kwargs)

    def __getattr__(self, name: str):
        return getattr(get_llm(), name)


# Lazy singleton proxies (zero heavyweight imports or network I/O at import time)
embeddings = _LazyEmbeddingsProxy()
llm = _LazyLLMProxy()


# Custom Supabase Retriever
class SupabaseRetriever:

    def __init__(self, k=5):
        self.k = k

    def invoke(self, query):
        from langchain_core.documents import Document

        # Generate query embedding using the shared CPU singleton
        query_embedding = get_embeddings().embed_query(query)

        # Retrieve only FactoryOps documents via lazy Supabase singleton
        response = get_supabase().rpc(
            "match_documents",
            {
                "query_embedding": query_embedding,
                "match_count": self.k,
                "filter": {
                    "corpus": "factoryops"
                }
            }
        ).execute()

        documents = []

        for item in response.data or []:
            documents.append(
                Document(
                    page_content=item["content"],
                    metadata={
                        **(item.get("metadata") or {}),
                        "similarity": item["similarity"],
                        "id": item["id"]
                    }
                )
            )

        return documents


# Create lightweight retriever (stores k=5 only; no model/client init)
retriever = SupabaseRetriever(k=5)

