"""Hierarchical memory: working + episodic + semantic, over a pluggable vector store.

Three tiers, three lifetimes, three sources of truth:

* Working  — the current case/task context (a plain dict, workflow-scoped).
* Episodic — past interactions (what happened with this supplier before).
* Semantic — versioned policies/contracts, retrieved *as of the transaction date*,
  never "the most recently uploaded document".

The default `InMemoryVectorStore` is a cosine-similarity index. `PgVectorStore`
documents the production mapping to Postgres/pgvector; it is intentionally not a
second source of truth — business records still live in the system of record.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any, Protocol

from pf_platform.memory.embeddings import cosine, embed


@dataclass(slots=True)
class MemoryRecord:
    id: str
    tenant_id: str
    tier: str
    text: str
    created_at: str
    effective_from: str | None = None
    metadata: dict[str, Any] = field(default_factory=dict)


RecordFilter = Callable[[MemoryRecord], bool]


class VectorStore(Protocol):
    def add(self, record: MemoryRecord, vector: list[float]) -> None: ...

    def query(
        self, vector: list[float], top_k: int, predicate: RecordFilter
    ) -> list[tuple[MemoryRecord, float]]: ...


class InMemoryVectorStore:
    def __init__(self) -> None:
        self._rows: list[tuple[MemoryRecord, list[float]]] = []

    def add(self, record: MemoryRecord, vector: list[float]) -> None:
        self._rows.append((record, vector))

    def query(
        self, vector: list[float], top_k: int, predicate: RecordFilter
    ) -> list[tuple[MemoryRecord, float]]:
        scored = [
            (record, cosine(vector, stored))
            for record, stored in self._rows
            if predicate(record)
        ]
        scored.sort(key=lambda pair: pair[1], reverse=True)
        return scored[:top_k]


class PgVectorStore:
    """Production adapter shape for Postgres + pgvector.

    Not implemented in the offline build: it would issue
    `ORDER BY embedding <=> :query LIMIT :k` with tenant and
    `effective_from <= :as_of` filters pushed into SQL. It exists so the
    migration is a drop-in, not a rewrite.
    """

    def __init__(self, dsn: str) -> None:
        self._dsn = dsn

    def add(self, record: MemoryRecord, vector: list[float]) -> None:
        raise NotImplementedError("pgvector adapter is wired in Phase 1 (PostgreSQL)")

    def query(
        self, vector: list[float], top_k: int, predicate: RecordFilter
    ) -> list[tuple[MemoryRecord, float]]:
        raise NotImplementedError("pgvector adapter is wired in Phase 1 (PostgreSQL)")


class MemoryManager:
    def __init__(self, store: VectorStore | None = None, *, dim: int = 64) -> None:
        self.store = store or InMemoryVectorStore()
        self.dim = dim
        self.working: dict[str, Any] = {}

    def remember_episodic(
        self,
        *,
        record_id: str,
        tenant_id: str,
        text: str,
        created_at: str,
        metadata: dict | None = None,
    ) -> MemoryRecord:
        record = MemoryRecord(
            record_id, tenant_id, "episodic", text, created_at, None, metadata or {}
        )
        self.store.add(record, embed(text, self.dim))
        return record

    def remember_semantic(
        self,
        *,
        record_id: str,
        tenant_id: str,
        text: str,
        effective_from: str,
        created_at: str,
        metadata: dict | None = None,
    ) -> MemoryRecord:
        record = MemoryRecord(
            record_id, tenant_id, "semantic", text, created_at, effective_from, metadata or {}
        )
        self.store.add(record, embed(text, self.dim))
        return record

    def recall_episodic(
        self, query: str, *, tenant_id: str, top_k: int = 3
    ) -> list[tuple[MemoryRecord, float]]:
        vector = embed(query, self.dim)
        return self.store.query(
            vector, top_k, lambda r: r.tenant_id == tenant_id and r.tier == "episodic"
        )

    def retrieve_policy(
        self, query: str, *, tenant_id: str, as_of: str, top_k: int = 3
    ) -> list[tuple[MemoryRecord, float]]:
        """Return the policy versions applicable *at* `as_of`, best match first."""
        vector = embed(query, self.dim)

        def predicate(record: MemoryRecord) -> bool:
            if record.tenant_id != tenant_id or record.tier != "semantic":
                return False
            return record.effective_from is not None and record.effective_from <= as_of

        return self.store.query(vector, top_k, predicate)