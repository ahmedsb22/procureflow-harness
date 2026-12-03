"""Deterministic, dependency-free text embeddings.

A hashing vectoriser (the "hashing trick") maps tokens into a fixed-dimension
space with a signed bucket. It is fully reproducible, needs no model download and
no network, which keeps memory retrieval testable offline. Production swaps this
for a real embedding model behind the same `embed` signature; the pgvector adapter
in `stores` consumes whatever vectors it is given.
"""

from __future__ import annotations

import hashlib
import math
import re

_TOKEN = re.compile(r"[a-z0-9]+")


def tokenize(text: str) -> list[str]:
    return _TOKEN.findall(text.lower())


def embed(text: str, dim: int = 64) -> list[float]:
    vector = [0.0] * dim
    for token in tokenize(text):
        digest = int(hashlib.md5(token.encode("utf-8")).hexdigest(), 16)
        index = digest % dim
        sign = 1.0 if (digest >> 8) & 1 else -1.0
        vector[index] += sign
    norm = math.sqrt(sum(value * value for value in vector))
    if norm == 0:
        return vector
    return [value / norm for value in vector]


def cosine(a: list[float], b: list[float]) -> float:
    return sum(x * y for x, y in zip(a, b, strict=True))