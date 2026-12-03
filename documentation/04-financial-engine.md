# 04 — Financial Engine

The three-way match is the strongest engineering component in the repository. It is **deterministic**: an LLM may *explain* a variance; it may never *compute* one.

Source: `domain/accounts_payable/domain/reconciliation.py` (Python) and `src/domain/reconciliation.ts` (TypeScript).

---

## 1. What is matched

| Document | Role |
| --- | --- |
| **Purchase Order (PO)** | what was ordered, at what price |
| **Goods Receipt Note (GRN)** | what was physically received (may be partial / split across receipts) |
| **Supplier Invoice** | what the supplier billed |

## 2. Line-level algorithm

For each invoice line, matched to its PO line:

```
accepted_qty = min(po_quantity, received_quantity)
expected     = accepted_qty × po_unit_price
actual       = invoiced_quantity × invoice_unit_price

price_variance_pct = |invoice_price − po_price| / po_price
quantity_variance  = |invoiced_qty − accepted_qty|
```

Classification:

| Condition | Status |
| --- | --- |
| `accepted_qty <= 0` | `INVALID` |
| price within tolerance **and** quantity exact | `MATCHED` |
| price beyond tolerance only | `PRICE_VARIANCE` |
| quantity differs only | `QUANTITY_VARIANCE` |
| both | `PRICE_AND_QUANTITY_VARIANCE` |

Aggregate result carries `expected_total_minor`, `invoice_total_minor`, `exposure_minor = invoice_total − expected_total`, `max_price_variance_pct`, `quantity_variance_total`, `within_tolerance`, and `blockers[]` (e.g. `OVER_RECEIPT`, `CURRENCY_MISMATCH`).

## 3. Reference implementation (Python)

```python
from decimal import Decimal
from enum import StrEnum
from pydantic import BaseModel, ConfigDict, Field

class MatchStatus(StrEnum):
    MATCHED = "MATCHED"
    PRICE_VARIANCE = "PRICE_VARIANCE"
    QUANTITY_VARIANCE = "QUANTITY_VARIANCE"
    PRICE_AND_QUANTITY_VARIANCE = "PRICE_AND_QUANTITY_VARIANCE"
    INVALID = "INVALID"

class InvoiceLine(BaseModel):
    model_config = ConfigDict(extra="forbid")
    po_quantity: Decimal = Field(gt=0)
    received_quantity: Decimal = Field(ge=0)
    invoiced_quantity: Decimal = Field(gt=0)
    po_unit_price: Decimal = Field(gt=0)
    invoice_unit_price: Decimal = Field(gt=0)
    price_tolerance: Decimal = Field(default=Decimal("0.02"), ge=0, le=1)
```

> The shipped engine uses integer minor units (not `Decimal`) for exactness and speed; the model above illustrates the rule. Production adds UOM conversion, tax, freight, discounts, multi-currency and contractual tolerances.

## 4. Worked example (the flagship case)

PO-2026-0142, supplier Helix Precision Components:

| Line | Ordered | Received | Invoiced |
| --- | ---: | ---: | ---: |
| HX-220 housing @ €45.00 | 200 | 180 | 200 @ €50.00 |
| HX-SK seal kit @ €12.00 | 250 | 250 | 250 @ €10.00 |

- accepted value = `180×€45 + 250×€12 = €8,100 + €3,000 = €11,100`
- invoiced = `200×€50 + 250×€10 = €10,000 + €2,500 = €12,500`
- exposure = **€1,400**
- price variance = **+11.11%** (housing) / **−16.67%** (seal kit)
- status = `PRICE_AND_QUANTITY_VARIANCE`

## 5. Advanced features (progressive)

- Two-way and three-way matching.
- Partial deliveries and split receipts across multiple GRNs.
- Split invoices and duplicate-invoice detection.
- Multi-currency conversion and VAT/tax reconciliation.
- Freight and additional charges; unit-of-measure conversion.
- Credit/debit notes; contractual price deviations.
- Tolerance policies by supplier, category and business unit.
- Exception prioritisation by financial exposure.
- A financial discrepancy graph linking invoices, POs, receipts, suppliers, contracts and prior disputes.

## 6. Rules the engine must never violate

- Reject invoices **above** PO/receipt quantity rather than silently accepting the difference.
- Use explicit currency precision and accounting rounding.
- Deterministic and reproducible: same inputs → same outputs, always.
- No model judgement in any calculation.

Tests: `tests/unit/test_reconciliation.py` (Python) and `tests/reconciliation.test.ts` (TypeScript) cover exact match, price/quantity variance, partial delivery, over-receipt and currency blockers.

---

## 7. Diagrams

### 7.1 Match algorithm (flowchart)

```mermaid
flowchart TD
    A["For each invoice line"] --> B{"accepted = min(po, received)"}
    B -->|"accepted <= 0"| C["INVALID"]
    B -->|"accepted > 0"| D["expected = accepted x po_price"]
    D --> E["actual = invoiced x invoice_price"]
    E --> F["price_var = |inv_price - po_price| / po_price"]
    F --> G{"price_var > tolerance?"}
    G -->|"yes"| H{"qty differs?"}
    G -->|"no"| I{"qty differs?"}
    H -->|"yes"| J["PRICE_AND_QUANTITY_VARIANCE"]
    H -->|"no"| K["PRICE_VARIANCE"]
    I -->|"yes"| L["QUANTITY_VARIANCE"]
    I -->|"no"| M["MATCHED"]
    C --> N["Aggregate: totals, exposure, blockers"]
    J --> N
    K --> N
    L --> N
    M --> N
```

### 7.2 Sequence — deterministic match in the pipeline

```mermaid
sequenceDiagram
    autonumber
    participant P as Pipeline
    participant W as Workspace
    participant R as Match engine
    participant POL as Policy
    P->>W: load invoice, PO, receipts
    W-->>P: aggregates
    P->>R: build_match(invoice, config.tolerance)
    R->>R: per-line accepted/expected/variance
    R-->>P: MatchResult(status, exposure, blockers)
    P->>POL: evaluate(match, supplier, currency)
    POL-->>P: PolicyDecision
    Note over R,POL: LLM never computes; it only explains
```