from __future__ import annotations

from pf_platform.security.rate_limit import RateLimiter


def test_rate_limiter_blocks_after_limit():
    limiter = RateLimiter(limit=2, window_s=60)
    assert limiter.check("ip", now=0) is True
    assert limiter.check("ip", now=1) is True
    assert limiter.check("ip", now=2) is False


def test_rate_limiter_window_slides():
    limiter = RateLimiter(limit=1, window_s=10)
    assert limiter.check("ip", now=0) is True
    assert limiter.check("ip", now=11) is True  # old hit expired