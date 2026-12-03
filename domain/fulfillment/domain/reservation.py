"""Inventory reservation.

A reservation can never exceed available stock. Over-reservation is an invariant
violation, not a silent acceptance.
"""

from __future__ import annotations

from dataclasses import dataclass

from domain.sales.domain.model import CustomerOrder
from domain.shared.errors import ConflictError


@dataclass(slots=True)
class Reservation:
    order_id: str
    reserved: dict[str, int]


def reserve(order: CustomerOrder, inventory: dict[str, int]) -> Reservation:
    reserved: dict[str, int] = {}
    for line in order.lines:
        available = inventory.get(line.sku, 0)
        if line.quantity > available:
            raise ConflictError(
                "INSUFFICIENT_INVENTORY",
                f"SKU '{line.sku}' requested {line.quantity}, available {available}",
            )
        reserved[line.sku] = reserved.get(line.sku, 0) + line.quantity
    return Reservation(order_id=order.id, reserved=reserved)


def can_fulfil(reservation: Reservation, shipped: dict[str, int]) -> bool:
    return all(shipped.get(sku, 0) <= qty for sku, qty in reservation.reserved.items())