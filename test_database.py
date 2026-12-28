import unittest

import test_support  # noqa: F401  (must come first)
import database


class MemoryDatabaseTests(unittest.TestCase):
    def setUp(self):
        test_support.use_fresh_database(self.id().split(".")[-1])

    def test_trigger_phrase_queues_a_pending_suggestion(self):
        suggestion_id = database.auto_save_memory("I am learning Python.")
        self.assertIsNotNone(suggestion_id)
        pending = database.get_pending_memories()
        self.assertEqual([p["content"] for p in pending], ["I am learning Python."])
        self.assertEqual(database.get_all_memories(), [])

    def test_non_trigger_message_is_ignored(self):
        self.assertIsNone(database.auto_save_memory("What is the weather?"))
        self.assertEqual(database.get_pending_memories(), [])

    def test_duplicate_suggestion_is_not_queued_twice(self):
        first = database.auto_save_memory("My goal is to ship Nexus")
        second = database.auto_save_memory("my goal is to ship nexus")
        self.assertEqual(first, second)
        self.assertEqual(len(database.get_pending_memories()), 1)

    def test_approve_moves_suggestion_into_memories(self):
        pending_id = database.auto_save_memory("I prefer short answers")
        self.assertTrue(database.approve_pending_memory(pending_id, "important"))
        memories = database.get_all_memories()
        self.assertEqual(len(memories), 1)
        self.assertEqual(memories[0]["importance"], "important")
        self.assertEqual(database.get_pending_memories(), [])

    def test_reject_removes_suggestion(self):
        pending_id = database.auto_save_memory("I enjoy hiking")
        self.assertTrue(database.reject_pending_memory(pending_id))
        self.assertFalse(database.reject_pending_memory(pending_id))

    def test_important_memories_sort_first_and_search_filters(self):
        database.save_memory("project", "Building a FastAPI app", "normal")
        database.save_memory("career", "Wants a backend role", "important")
        self.assertEqual(database.get_all_memories()[0]["importance"], "important")
        self.assertEqual(len(database.get_all_memories(search="FastAPI")), 1)
        self.assertEqual(len(database.get_all_memories(category="career")), 1)

    def test_pin_and_delete_conversation(self):
        older = database.create_conversation("Older chat")
        newer = database.create_conversation("Newer chat")
        database.save_message(older, "user", "hello")
        self.assertTrue(database.set_conversation_pinned(older, True))
        self.assertEqual(database.get_conversations()[0]["id"], older)
        self.assertTrue(database.delete_conversation(older))
        self.assertEqual(database.get_messages(older), [])
        self.assertEqual([c["id"] for c in database.get_conversations()], [newer])

    def test_confirmation_setting_round_trip(self):
        self.assertTrue(database.get_memory_confirmation_setting())
        database.set_memory_confirmation_setting(False)
        self.assertFalse(database.get_memory_confirmation_setting())
        self.assertTrue(database.save_memory_from_message("I am building a robot"))


if __name__ == "__main__":
    unittest.main()
