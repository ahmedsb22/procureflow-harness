"""Money is integer minor units. Formatting only happens at the edge."""

from __future__ import annotations

from .model import Currency

SYMBOLS: dict[str, str] = {"EUR": "€", "USD": "$", "GBP": "£"}


def currency_symbol(currency: Currency) -> str:
    return SYMBOLS.get(currency, currency)


def format_money(
    minor: int,
    currency: Currency = "EUR",
    *,
    compact: bool = False,
    sign: bool = False,
) -> str:
    symbol = currency_symbol(currency)
    value = minor / 100
    if compact:
        rendered = f"{abs(value):,.0f}"
    else:
        rendered = f"{abs(value):,.2f}"
    prefix = "-" if value < 0 else ("+" if sign and value > 0 else "")
    return f"{prefix}{symbol}{rendered}"


def format_pct(value: float, digits: int = 1) -> str:
    return f"{value:.{digits}f}%"


def to_minor(amount: str | float) -> int:
    return round(float(amount) * 100)


def to_major(minor: int) -> float:
    return minor / 100
