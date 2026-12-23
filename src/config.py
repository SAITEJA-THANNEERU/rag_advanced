import gc
import os
import threading
from dotenv import load_dotenv

from langchain_groq import ChatGroq
from langchain_core.documents import Document

from src.supabase_client import supabase


# Load environment variables
load_dotenv()

# Reduce PyTorch/tokenizer thread-pool memory overhead on 512 MB containers
os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")
os.environ.setdefault("OMP_NUM_THREADS", "1")
os.environ.setdefault("MKL_NUM_THREADS", "1")
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
os.environ.setdefault("TORCH_NUM_THREADS", "1")

EMBEDDING_MODEL = "sentence-transformers/all-MiniLM-L6-v2"

_embeddings_instance = None
_embeddings_lock = threading.Lock()


def get_embeddings():
    """
    Return a process-wide singleton CPU HuggingFaceEmbeddings instance.

    Loaded lazily on first semantic search so FastAPI can bind to $PORT and
    serve /health without eagerly allocating PyTorch weights at import time.
    Preserves the exact 384-dimensional sentence-transformers/all-MiniLM-L6-v2
    embedding space compatible with existing Supabase pgvector rows.
    """
    global _embeddings_instance

    if _embeddings_instance is not None:
        return _embeddings_instance

    with _embeddings_lock:
        if _embeddings_instance is not None:
            return _embeddings_instance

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

    return _embeddings_instance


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


# Lazy singleton proxy (does not load weights at import time)
embeddings = _LazyEmbeddingsProxy()


# Custom Supabase Retriever
class SupabaseRetriever:

    def __init__(self, k=5):
        self.k = k

    def invoke(self, query):

        # Generate query embedding using the shared CPU singleton
        query_embedding = get_embeddings().embed_query(query)

        # Retrieve only FactoryOps documents
        response = supabase.rpc(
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


# Create retriever
retriever = SupabaseRetriever(k=5)


# Initialize Groq LLM
llm = ChatGroq(
    model="openai/gpt-oss-20b",
    temperature=0,
    api_key=os.getenv("GROQ_API_KEY")
)
