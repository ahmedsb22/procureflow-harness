"""O2C value objects and entities.

Money is integer minor units. Order status is an explicit state machine; the
service layer enforces the transitions and invariants.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Literal

Currency = Literal["EUR", "USD", "GBP"]
OrderStatus = Literal[
    "PENDING",
    "CREDIT_HOLD",
    "RESERVED",
    "FULFILLED",
    "INVOICED",
    "PAID",
    "REJECTED",
]
CreditStatus = Literal["APPROVED", "LIMIT_EXCEEDED", "ON_HOLD"]


@dataclass(slots=True)
class OrderLine:
    sku: str
    description: str
    quantity: int
    unit_price_minor: int


@dataclass(slots=True)
class CustomerOrder:
    id: str
    tenant_id: str
    customer_id: str
    currency: Currency
    lines: list[OrderLine]
    status: OrderStatus = "PENDING"
    version: int = 1
    total_minor: int = 0
    credit_reason_codes: list[str] = field(default_factory=list)

    def compute_total(self) -> int:
        self.total_minor = sum(line.quantity * line.unit_price_minor for line in self.lines)
        return self.total_minor


@dataclass(slots=True)
class CreditProfile:
    customer_id: str
    limit_minor: int
    outstanding_minor: int
    status: CreditStatus = "APPROVED"

    def available_minor(self) -> int:
        return self.limit_minor - self.outstanding_minor


@dataclass(slots=True)
class CreditDecision:
    approved: bool
    status: CreditStatus
    reason_codes: list[str]
    available_minor: int


@dataclass(slots=True)
class CreditPolicy:
    require_approval_above_minor: int
    approved_roles: list[str]