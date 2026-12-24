import logging
import os
import threading
import time
from dotenv import load_dotenv

load_dotenv()

logger = logging.getLogger("factoryops.supabase")

_supabase_client = None
_supabase_lock = threading.Lock()


def is_supabase_configured() -> bool:
    """Return True if Supabase environment variables are present (no I/O)."""
    return bool(
        os.getenv("SUPABASE_URL", "").strip()
        and os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    )


def get_supabase():
    """
    Return a process-wide lazy Supabase Client singleton.

    Deferred until first database/RPC call so module import never blocks
    Uvicorn startup or performs network/SSL initialization before $PORT binds.
    """
    global _supabase_client

    if _supabase_client is not None:
        return _supabase_client

    with _supabase_lock:
        if _supabase_client is not None:
            return _supabase_client

        supabase_url = os.getenv("SUPABASE_URL", "").strip()
        supabase_key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()

        if not supabase_url or not supabase_key:
            raise RuntimeError(
                "Supabase credentials (SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY) are missing"
            )

        start = time.monotonic()
        logger.info("Initializing Supabase client lazily...")

        from supabase import create_client

        _supabase_client = create_client(supabase_url, supabase_key)

        elapsed_ms = (time.monotonic() - start) * 1000
        logger.info("Supabase client initialized in %.1f ms", elapsed_ms)

    return _supabase_client


class _LazySupabaseProxy:
    """Backward-compatible proxy deferring client creation until attribute access."""

    def __getattr__(self, name: str):
        return getattr(get_supabase(), name)

    def __repr__(self) -> str:
        status = "initialized" if _supabase_client is not None else "deferred"
        return f"<LazySupabaseProxy ({status})>"


# Lazy singleton proxy (does not call create_client() or touch the network at import time)
supabase = _LazySupabaseProxy()

