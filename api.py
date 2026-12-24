from collections import OrderedDict
from contextlib import asynccontextmanager
import logging
import os
import sys
import threading
import time
from typing import List

from dotenv import load_dotenv
load_dotenv()

from fastapi import FastAPI, HTTPException, Depends
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from src.auth import is_jwt_configured, verify_token


# ==========================================
# LOGGING CONFIGURATION
# ==========================================

logging.basicConfig(
    level=os.getenv("LOG_LEVEL", "INFO").upper(),
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    stream=sys.stdout,
)
logger = logging.getLogger("factoryops.api")


# ==========================================
# LAZY RAG RUNTIME LOADER
# ==========================================

_rag_runtime = None
_rag_runtime_lock = threading.Lock()


def _get_rag_runtime():
    """
    Lazily import the RAG pipeline and LangChain message types on first /chat.

    Keeps Uvicorn startup instant so Render binds to 0.0.0.0:$PORT immediately
    without waiting for LangChain, Groq, Supabase, or PyTorch imports.
    """
    global _rag_runtime

    if _rag_runtime is not None:
        return _rag_runtime

    with _rag_runtime_lock:
        if _rag_runtime is not None:
            return _rag_runtime

        start = time.monotonic()
        logger.info("Loading RAG pipeline runtime lazily on first chat request...")

        from langchain_core.messages import HumanMessage, AIMessage
        from src.rag_pipeline import rag_chain

        _rag_runtime = (rag_chain, HumanMessage, AIMessage)
        elapsed_ms = (time.monotonic() - start) * 1000
        logger.info("RAG pipeline runtime loaded in %.1f ms", elapsed_ms)

    return _rag_runtime


# ==========================================
# FASTAPI LIFESPAN (NON-BLOCKING DIAGNOSTICS)
# ==========================================

@asynccontextmanager
async def lifespan(_app: FastAPI):
    from src.config import is_groq_configured
    from src.supabase_client import is_supabase_configured

    port = os.getenv("PORT", "unset")
    logger.info(
        "Startup diagnostics: python=%s pid=%s port=%s "
        "env_jwt=%s env_groq=%s env_supabase=%s "
        "lazy_embeddings=True lazy_llm=True lazy_supabase=True",
        sys.version.split()[0],
        os.getpid(),
        port,
        "set" if is_jwt_configured() else "MISSING",
        "set" if is_groq_configured() else "MISSING",
        "set" if is_supabase_configured() else "MISSING",
    )

    if not is_jwt_configured():
        logger.warning("RAG_INTERNAL_JWT_SECRET is missing; /chat will reject requests with HTTP 500.")
    if not is_groq_configured():
        logger.warning("GROQ_API_KEY is missing; LLM calls will fail until configured.")
    if not is_supabase_configured():
        logger.warning("SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing; database calls will fail until configured.")

    yield

    logger.info("FactoryOps RAG API shutting down cleanly.")


# ==========================================
# FASTAPI APPLICATION
# ==========================================

app = FastAPI(
    title="FactoryOps Conversational RAG API",
    description="Authenticated FactoryOps RAG Backend",
    version="2.1.0",
    lifespan=lifespan,
)


# ==========================================
# CORS CONFIGURATION
# ==========================================

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)


# ==========================================
# BOUNDED CONVERSATION HISTORY
# ==========================================

MAX_SESSIONS = 100
MAX_MESSAGES_PER_SESSION = 20

store: OrderedDict[str, List] = OrderedDict()


# ==========================================
# REQUEST MODEL
# ==========================================

class ChatRequest(BaseModel):
    session_id: str = Field(min_length=1, max_length=128)
    question: str = Field(min_length=1, max_length=5000)


# ==========================================
# HEALTH ENDPOINTS (ZERO MODEL/DB DEPENDENCY)
# ==========================================

@app.get("/")
def home():
    return {
        "message": "FactoryOps RAG API is running"
    }


@app.get("/health")
def health():
    return {
        "status": "healthy"
    }


# ==========================================
# AUTHENTICATED CHAT ENDPOINT
# ==========================================

@app.post("/chat")
def chat(
    request: ChatRequest,
    user: dict = Depends(verify_token)
):
    try:

        # ----------------------------------
        # 1. Validate question
        # ----------------------------------

        question = request.question.strip()

        if not question:
            raise HTTPException(
                status_code=400,
                detail="Question cannot be empty"
            )

        if len(question) > 5000:
            raise HTTPException(
                status_code=400,
                detail="Question is too long"
            )

        # ----------------------------------
        # 2. Validate authenticated identity
        # ----------------------------------

        user_id = user.get("user_id")
        role = user.get("role")
        factory_id = user.get("factory_id")

        if not user_id or not role:
            raise HTTPException(
                status_code=403,
                detail="Invalid authenticated user"
            )

        if role != "SUPER_ADMIN" and not factory_id:
            raise HTTPException(
                status_code=403,
                detail="Factory assignment required"
            )

        # ----------------------------------
        # 3. Isolate conversation by user
        # ----------------------------------

        session_key = f"{user_id}:{request.session_id}"

        if session_key not in store:
            if len(store) >= MAX_SESSIONS:
                store.popitem(last=False)
            store[session_key] = []
        else:
            store.move_to_end(session_key)

        chat_history = store[session_key]

        # ----------------------------------
        # 4. Lazily load RAG pipeline & run
        # ----------------------------------

        rag_chain, human_msg_cls, ai_msg_cls = _get_rag_runtime()

        answer = rag_chain.invoke({
            "input": question,
            "chat_history": chat_history[-10:],
            "user": user
        })

        # ----------------------------------
        # 5. Update bounded conversation history
        # ----------------------------------

        chat_history.append(human_msg_cls(content=question))
        chat_history.append(ai_msg_cls(content=answer))

        if len(chat_history) > MAX_MESSAGES_PER_SESSION:
            store[session_key] = chat_history[-MAX_MESSAGES_PER_SESSION:]

        # ----------------------------------
        # 6. Return response
        # ----------------------------------

        return {
            "session_id": request.session_id,
            "question": question,
            "answer": answer
        }

    except HTTPException:
        raise

    except Exception:
        logger.exception("Error processing chat request")
        raise HTTPException(
            status_code=500,
            detail="Error processing your question"
        )


# ==========================================
# CLEAR CHAT HISTORY
# ==========================================

@app.delete("/clear-history/{session_id}")
def clear_history(
    session_id: str,
    user: dict = Depends(verify_token)
):
    session_key = f"{user['user_id']}:{session_id}"
    store.pop(session_key, None)
    return {
        "message": "Chat history cleared successfully"
    }

