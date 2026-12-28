"""End-to-end API tests with Gemini mocked out (no network, no real DB)."""

import os
import unittest
from unittest import mock

import test_support  # noqa: F401  (must come first)

os.environ["DEMO_MODE"] = "true"
test_support.use_fresh_database("api_bootstrap")

from fastapi.testclient import TestClient  # noqa: E402

import database  # noqa: E402
import main  # noqa: E402
from rate_limit import DemoRateLimiter  # noqa: E402


class ApiTests(unittest.TestCase):
    def setUp(self):
        test_support.use_fresh_database(self.id().split(".")[-1])
        main.demo_rate_limiter = DemoRateLimiter(per_minute=3, per_day=0, global_per_day=0)
        self.client = TestClient(main.app)
        patcher = mock.patch.object(main, "generate_response", return_value="**Hello** from Nexus")
        self.generate = patcher.start()
        self.addCleanup(patcher.stop)

    def test_home_shows_demo_badge_and_config(self):
        page = self.client.get("/")
        self.assertEqual(page.status_code, 200)
        self.assertIn("Shared Public Demo", page.text)
        self.assertTrue(self.client.get("/app-config").json()["demo_mode"])

    def test_health_get_returns_ok(self):
        response = self.client.get("/health")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"status": "ok"})

    def test_health_head_returns_200(self):
        response = self.client.head("/health")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.content, b"")

    def test_health_pings_do_not_touch_rate_limiter(self):
        with mock.patch.object(main.demo_rate_limiter, "check", wraps=main.demo_rate_limiter.check) as check:
            for _ in range(50):
                self.assertEqual(self.client.get("/health").status_code, 200)
                self.assertEqual(self.client.head("/health").status_code, 200)
            check.assert_not_called()
        # The per-minute quota (3 in these tests) is still fully available for chat.
        for _ in range(3):
            self.assertEqual(self.client.post("/chat", json={"message": "hello"}).status_code, 200)

    def test_chat_creates_conversation_and_memory_suggestion(self):
        response = self.client.post("/chat", json={"message": "I am learning Rust"})
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["reply"], "**Hello** from Nexus")
        self.assertTrue(data["memory_pending"])
        self.assertFalse(data["ai_error"])
        detail = self.client.get(f"/conversations/{data['conversation_id']}").json()
        self.assertEqual([m["role"] for m in detail["messages"]], ["user", "assistant"])

    def test_chat_uses_approved_memories_in_prompt(self):
        database.save_memory("project", "Building TaskFlow with FastAPI", "important")
        response = self.client.post("/chat", json={"message": "What should TaskFlow do next?"})
        prompt = self.generate.call_args[0][0]
        self.assertIn("Building TaskFlow with FastAPI", prompt)
        self.assertEqual(len(response.json()["context_sources"]["memories"]), 1)

    def test_gemini_failure_returns_friendly_reply(self):
        self.generate.side_effect = RuntimeError("timeout")
        data = self.client.post("/chat", json={"message": "hi there"}).json()
        self.assertTrue(data["ai_error"])
        self.assertIn("trouble connecting", data["reply"])

    def test_rate_limit_returns_429_with_friendly_message(self):
        for _ in range(3):
            self.assertEqual(self.client.post("/chat", json={"message": "hello"}).status_code, 200)
        limited = self.client.post("/chat", json={"message": "hello"})
        self.assertEqual(limited.status_code, 429)
        self.assertEqual(limited.json()["error"], "rate_limited")
        self.assertIn("Retry-After", limited.headers)
        self.assertEqual(self.generate.call_count, 3)

    def test_overlong_message_rejected_in_demo(self):
        response = self.client.post("/chat", json={"message": "x" * (main.DEMO_MAX_MESSAGE_CHARS + 1)})
        self.assertEqual(response.status_code, 413)
        self.generate.assert_not_called()

    def test_memory_suggestion_approve_and_dismiss(self):
        first = database.auto_save_memory("I am learning Docker")
        second = database.auto_save_memory("I prefer dark mode")
        approved = self.client.post(f"/memory-suggestions/{first}/approve", json={"importance": "important"})
        self.assertEqual(approved.status_code, 200)
        self.assertEqual(self.client.delete(f"/memory-suggestions/{second}").status_code, 200)
        self.assertEqual(self.client.get("/memory-suggestions").json(), [])
        memories = self.client.get("/memories").json()
        self.assertEqual([(m["content"], m["importance"]) for m in memories],
                         [("I am learning Docker", "important")])

    def test_pin_toggle_and_delete_conversation(self):
        conversation_id = database.create_conversation("Chat")
        self.assertTrue(self.client.patch(f"/conversations/{conversation_id}/pin").json()["is_pinned"])
        self.assertFalse(self.client.patch(f"/conversations/{conversation_id}/pin").json()["is_pinned"])
        self.assertEqual(self.client.delete(f"/conversations/{conversation_id}").status_code, 200)
        self.assertEqual(self.client.delete(f"/conversations/{conversation_id}").status_code, 404)

    def test_memory_crud(self):
        created = self.client.post("/memories", json={"content": "Likes Python", "category": "preferences"})
        memory_id = created.json()["id"]
        self.assertEqual(self.client.put(f"/memories/{memory_id}", json={"content": "Loves Python"}).status_code, 200)
        self.assertEqual(self.client.post("/memories", json={"content": "x", "category": "bogus"}).status_code, 400)
        self.assertEqual(self.client.delete(f"/memories/{memory_id}").status_code, 200)


if __name__ == "__main__":
    unittest.main()
