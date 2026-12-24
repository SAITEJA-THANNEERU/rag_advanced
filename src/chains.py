import threading
from src.config import get_llm

_chains_cache = {}
_chains_lock = threading.Lock()


def _build_chain(cache_key: str, prompt_attr: str):
    chain = _chains_cache.get(cache_key)
    if chain is not None:
        return chain

    with _chains_lock:
        chain = _chains_cache.get(cache_key)
        if chain is not None:
            return chain

        from langchain_core.output_parsers import StrOutputParser
        from src import prompts

        prompt = getattr(prompts, prompt_attr)
        chain = prompt | get_llm() | StrOutputParser()
        _chains_cache[cache_key] = chain

    return chain


def get_intent_chain():
    return _build_chain("intent", "intent_prompt")


def get_contextualize_chain():
    return _build_chain("contextualize", "contextualize_prompt")


def get_document_answer_chain():
    return _build_chain("document_answer", "answer_prompt")


def get_history_answer_chain():
    return _build_chain("history_answer", "history_prompt")


def get_general_chain():
    return _build_chain("general", "general_prompt")


class _LazyChainProxy:
    """Backward-compatible proxy deferring LCEL chain construction until invoke()."""

    def __init__(self, getter):
        self._getter = getter

    def invoke(self, *args, **kwargs):
        return self._getter().invoke(*args, **kwargs)


intent_chain = _LazyChainProxy(get_intent_chain)
contextualize_chain = _LazyChainProxy(get_contextualize_chain)
document_answer_chain = _LazyChainProxy(get_document_answer_chain)
history_answer_chain = _LazyChainProxy(get_history_answer_chain)
general_chain = _LazyChainProxy(get_general_chain)

