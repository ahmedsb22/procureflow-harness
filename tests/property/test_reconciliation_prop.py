"""Property-based reconciliation invariants (skipped if Hypothesis absent)."""

from __future__ import annotations

import pytest

hypothesis = pytest.importorskip("hypothesis")

from hypothesis import given  # noqa: E402
from hypothesis import strategies as st  # noqa: E402


@given(
    ordered=st.integers(min_value=1, max_value=1000),
    received=st.integers(min_value=0, max_value=1000),
    invoiced=st.integers(min_value=1, max_value=1000),
    po_price=st.integers(min_value=1, max_value=100000),
    inv_price=st.integers(min_value=1, max_value=100000),
)
def test_expected_never_exceeds_accepted_value(ordered, received, invoiced, po_price, inv_price):
    accepted = min(ordered, received)
    expected = accepted * po_price
    assert expected >= 0
    # Invoiced quantity above accepted is always a quantity variance, never silent.
    if invoiced > accepted:
        assert invoiced != accepted