from __future__ import annotations

from pf_platform.memory.embeddings import cosine, embed
from pf_platform.memory.stores import MemoryManager


def test_embeddings_are_deterministic_and_normalised():
    a = embed("price tolerance policy")
    b = embed("price tolerance policy")
    assert a == b
    assert abs(cosine(a, a) - 1.0) < 1e-9


def test_episodic_recall_returns_most_similar():
    memory = MemoryManager()
    memory.remember_episodic(
        record_id="e1",
        tenant_id="t1",
        text="supplier late delivery dispute",
        created_at="2026-01-01T00:00:00Z",
    )
    memory.remember_episodic(
        record_id="e2",
        tenant_id="t1",
        text="currency mismatch on invoice",
        created_at="2026-01-02T00:00:00Z",
    )
    hits = memory.recall_episodic("late delivery dispute", tenant_id="t1", top_k=1)
    assert hits[0][0].id == "e1"


def test_semantic_retrieval_respects_effective_date():
    memory = MemoryManager()
    memory.remember_semantic(
        record_id="v1",
        tenant_id="t1",
        text="price tolerance 2 percent",
        effective_from="2025-01-01T00:00:00Z",
        created_at="2025-01-01T00:00:00Z",
    )
    memory.remember_semantic(
        record_id="v2",
        tenant_id="t1",
        text="price tolerance 5 percent",
        effective_from="2026-01-01T00:00:00Z",
        created_at="2026-01-01T00:00:00Z",
    )

    as_2025 = {
        r.id
        for r, _ in memory.retrieve_policy(
            "price tolerance", tenant_id="t1", as_of="2025-06-01T00:00:00Z"
        )
    }
    assert as_2025 == {"v1"}  # future version is never applied retroactively

    as_2026 = {
        r.id
        for r, _ in memory.retrieve_policy(
            "price tolerance", tenant_id="t1", as_of="2026-06-01T00:00:00Z"
        )
    }
    assert "v2" in as_2026


def test_tenant_isolation_in_memory():
    memory = MemoryManager()
    memory.remember_episodic(
        record_id="e1", tenant_id="t1", text="supplier dispute", created_at="2026-01-01T00:00:00Z"
    )
    assert memory.recall_episodic("supplier dispute", tenant_id="t2") == []