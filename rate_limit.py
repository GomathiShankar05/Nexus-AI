"""In-memory rate limiting for the public demo.

It protects the Gemini API quota when the app runs as a shared public demo.
The counters live in process memory, which is enough for one Render
instance, and they reset whenever the server restarts.
"""

import os
import threading
import time
from collections import defaultdict, deque


def _int_env(name, default):
    try:
        return max(0, int(os.getenv(name, default)))
    except (TypeError, ValueError):
        return default


class DemoRateLimiter:
    """Per-client minute and day limits plus a global daily cap. 0 turns a limit off."""

    def __init__(self, per_minute=None, per_day=None, global_per_day=None):
        self.per_minute = _int_env("DEMO_RATE_LIMIT_PER_MINUTE", 5) if per_minute is None else per_minute
        self.per_day = _int_env("DEMO_RATE_LIMIT_PER_DAY", 40) if per_day is None else per_day
        self.global_per_day = (
            _int_env("DEMO_GLOBAL_DAILY_LIMIT", 400) if global_per_day is None else global_per_day
        )
        self._clients = defaultdict(deque)
        self._global = deque()
        self._lock = threading.Lock()

    @staticmethod
    def _trim(queue, now, window):
        while queue and now - queue[0] >= window:
            queue.popleft()

    def check(self, client_id, now=None):
        """Record one request. Returns (allowed, retry_after_seconds, message)."""
        now = time.time() if now is None else now
        with self._lock:
            hits = self._clients[client_id]
            self._trim(hits, now, 86400)
            self._trim(self._global, now, 86400)

            if self.global_per_day and len(self._global) >= self.global_per_day:
                retry = int(86400 - (now - self._global[0])) + 1
                return False, retry, (
                    "The shared demo has reached its daily AI message limit. "
                    "Memory, pinning and browsing still work. Please try chatting again later."
                )

            if self.per_day and len(hits) >= self.per_day:
                retry = int(86400 - (now - hits[0])) + 1
                return False, retry, (
                    "You've reached the daily message limit for this public demo. "
                    "Thanks for trying Nexus! Run it locally for unlimited use."
                )

            if self.per_minute:
                recent = sum(1 for stamp in hits if now - stamp < 60)
                if recent >= self.per_minute:
                    oldest_recent = next(stamp for stamp in hits if now - stamp < 60)
                    retry = int(60 - (now - oldest_recent)) + 1
                    return False, retry, (
                        f"You're sending messages a little fast. Please wait about {retry} "
                        "seconds and try again."
                    )

            hits.append(now)
            self._global.append(now)
            return True, 0, ""

    def reset(self):
        with self._lock:
            self._clients.clear()
            self._global.clear()


def client_id_from_request(request):
    """The visitor's IP. Uses the first X-Forwarded-For hop, since Render sits behind a proxy."""
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"
