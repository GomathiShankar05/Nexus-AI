"""Sample data for the public demo.

Render's free tier wipes the filesystem when the service spins down, so the
demo database starts empty after every restart. When DEMO_MODE=true and the
database has no data at all, this module fills it with a small sample
workspace so a visitor sees Memory System 2.0 working straight away.

It never writes to a database that already has data, and it never runs
unless DEMO_MODE is on.
"""

import os

from database import count_rows, get_connection


def demo_mode_enabled():
    return os.getenv("DEMO_MODE", "false").strip().lower() in {"1", "true", "yes", "on"}


DEMO_MEMORIES = [
    # (category, content, importance)
    ("career", "Alex is a final-year CS student preparing for backend engineering interviews.", "important"),
    ("project", "Alex is building 'TaskFlow', a FastAPI + PostgreSQL task manager for their portfolio.", "important"),
    ("education", "Alex is learning system design and is currently studying caching and rate limiting.", "normal"),
    ("preferences", "Alex prefers short explanations with Python code examples over long theory.", "normal"),
    ("goals", "Alex's goal is to land a backend internship by summer and ship TaskFlow before applying.", "important"),
    ("personal", "Alex studies best in the evenings and likes weekly checklists to stay on track.", "normal"),
]

DEMO_PENDING = [
    ("personal", "I am learning Docker so I can deploy TaskFlow on Render."),
    ("personal", "I prefer dark-mode UIs and keyboard shortcuts in my tools."),
]

DEMO_CONVERSATIONS = [
    {
        "title": "TaskFlow: add rate limiting",
        "mode": "Mentor Mode",
        "pinned": True,
        "age": "-2 hours",
        "messages": [
            ("user", "How should I add rate limiting to my API?"),
            ("assistant",
             "Good timing: this lines up with the **caching and rate limiting** topics you're studying, "
             "and it's a strong feature to show in **TaskFlow**.\n\n"
             "## The simplest approach: a sliding window\n\n"
             "1. Keep a list of request timestamps per client (IP or user ID).\n"
             "2. Drop timestamps older than the window (e.g. 60 seconds).\n"
             "3. If the list is still at the limit, return **HTTP 429**.\n\n"
             "Since you prefer code over theory, here's a minimal FastAPI dependency:\n\n"
             "```python\n"
             "import time\n"
             "from collections import defaultdict, deque\n"
             "from fastapi import HTTPException, Request\n\n"
             "WINDOW, LIMIT = 60, 20\n"
             "hits = defaultdict(deque)\n\n"
             "def rate_limit(request: Request):\n"
             "    now = time.monotonic()\n"
             "    q = hits[request.client.host]\n"
             "    while q and now - q[0] > WINDOW:\n"
             "        q.popleft()\n"
             "    if len(q) >= LIMIT:\n"
             "        raise HTTPException(429, \"Too many requests\")\n"
             "    q.append(now)\n"
             "```\n\n"
             "Add it with `Depends(rate_limit)`. When TaskFlow runs on more than one instance, move the "
             "counters to **Redis**. That's a good system design talking point for your interviews."),
            ("user", "Nice. What should I write in the README about it?"),
            ("assistant",
             "Keep it short and focused on results, which is what reviewers skim for:\n\n"
             "- **What:** Per-client sliding-window rate limiting (20 req/min).\n"
             "- **Why:** Protects the API from abuse and keeps latency predictable.\n"
             "- **Next:** Redis-backed counters for multi-instance deploys.\n\n"
             "One line like that under *Features* shows you thought about production, not just CRUD."),
        ],
    },
    {
        "title": "Interview prep plan",
        "mode": "General Assistant",
        "pinned": False,
        "age": "-1 day",
        "messages": [
            ("user", "Can you make me a weekly plan for backend interview prep?"),
            ("assistant",
             "Here's a weekly checklist built around your evening study time and your summer internship goal:\n\n"
             "### Weekly plan\n"
             "- **Mon:** 2 LeetCode mediums (arrays / hashing)\n"
             "- **Tue:** System design: caching strategies\n"
             "- **Wed:** TaskFlow: ship one feature end to end\n"
             "- **Thu:** 2 LeetCode mediums (trees / graphs)\n"
             "- **Fri:** System design: rate limiting & queues\n"
             "- **Sat:** Mock interview + write up what you learned\n"
             "- **Sun:** Rest, then review the checklist\n\n"
             "Tie each system design topic back to TaskFlow so you have real examples to talk about."),
        ],
    },
    {
        "title": "SQL vs NoSQL for TaskFlow",
        "mode": "General Assistant",
        "pinned": False,
        "age": "-3 days",
        "messages": [
            ("user", "Should TaskFlow use PostgreSQL or MongoDB?"),
            ("assistant",
             "For **TaskFlow** I'd stay with **PostgreSQL**:\n\n"
             "- Tasks, users and projects are relational, so foreign keys and joins fit naturally.\n"
             "- Transactions keep task state consistent.\n"
             "- It's the most common choice in backend interviews, so it's easy to discuss.\n\n"
             "MongoDB makes more sense when your data is mostly unstructured documents. "
             "You could mention that trade-off in an interview to show you understand both."),
        ],
    },
]


def seed_demo_data():
    """Fill an empty demo database with sample data.

    Returns True if it seeded, False if it skipped. It skips unless
    DEMO_MODE is on AND the database has no conversations, messages,
    memories or pending suggestions.
    """
    if not demo_mode_enabled():
        return False

    counts = count_rows()
    if any(counts.values()):
        return False

    with get_connection() as connection:
        for category, content, importance in DEMO_MEMORIES:
            connection.execute(
                "INSERT INTO memories (category, content, importance) VALUES (?, ?, ?)",
                (category, content, importance),
            )

        for category, content in DEMO_PENDING:
            connection.execute(
                "INSERT INTO pending_memories (category, content) VALUES (?, ?)",
                (category, content),
            )

        for conversation in DEMO_CONVERSATIONS:
            age = conversation["age"]
            cursor = connection.execute(
                """
                INSERT INTO conversations (title, mode, is_pinned, created_at, updated_at)
                VALUES (?, ?, ?, datetime('now', ?), datetime('now', ?))
                """,
                (conversation["title"], conversation["mode"],
                 1 if conversation["pinned"] else 0, age, age),
            )
            conversation_id = cursor.lastrowid
            for role, content in conversation["messages"]:
                connection.execute(
                    """
                    INSERT INTO messages (conversation_id, role, content, created_at)
                    VALUES (?, ?, ?, datetime('now', ?))
                    """,
                    (conversation_id, role, content, age),
                )
    return True
