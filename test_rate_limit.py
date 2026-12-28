import unittest

from rate_limit import DemoRateLimiter


class RateLimiterTests(unittest.TestCase):
    def test_per_minute_limit_then_recovers(self):
        limiter = DemoRateLimiter(per_minute=3, per_day=0, global_per_day=0)
        for second in range(3):
            self.assertTrue(limiter.check("1.1.1.1", now=1000 + second)[0])
        allowed, retry, message = limiter.check("1.1.1.1", now=1003)
        self.assertFalse(allowed)
        self.assertGreater(retry, 0)
        self.assertIn("wait", message)
        # Another visitor is unaffected.
        self.assertTrue(limiter.check("2.2.2.2", now=1003)[0])
        # After the window passes, requests are allowed again.
        self.assertTrue(limiter.check("1.1.1.1", now=1061)[0])

    def test_daily_and_global_limits(self):
        limiter = DemoRateLimiter(per_minute=0, per_day=2, global_per_day=3)
        self.assertTrue(limiter.check("a", now=0)[0])
        self.assertTrue(limiter.check("a", now=100)[0])
        self.assertIn("daily message limit", limiter.check("a", now=200)[2])
        self.assertTrue(limiter.check("b", now=300)[0])
        allowed, _, message = limiter.check("c", now=400)
        self.assertFalse(allowed)
        self.assertIn("shared demo", message)
        self.assertTrue(limiter.check("c", now=86401)[0])

    def test_blocked_requests_are_not_counted(self):
        limiter = DemoRateLimiter(per_minute=1, per_day=0, global_per_day=0)
        self.assertTrue(limiter.check("x", now=0)[0])
        for second in range(1, 30):
            self.assertFalse(limiter.check("x", now=second)[0])
        self.assertTrue(limiter.check("x", now=61)[0])


if __name__ == "__main__":
    unittest.main()
