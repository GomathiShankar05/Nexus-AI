import os
import unittest
from unittest import mock

import test_support  # noqa: F401  (must come first)
import database
import demo_seed


class DemoSeedTests(unittest.TestCase):
    def setUp(self):
        test_support.use_fresh_database(self.id().split(".")[-1])

    def test_does_not_seed_when_demo_mode_is_off(self):
        with mock.patch.dict(os.environ, {"DEMO_MODE": "false"}):
            self.assertFalse(demo_seed.seed_demo_data())
        self.assertFalse(any(database.count_rows().values()))

    def test_seeds_empty_database_in_demo_mode(self):
        with mock.patch.dict(os.environ, {"DEMO_MODE": "true"}):
            self.assertTrue(demo_seed.seed_demo_data())
        counts = database.count_rows()
        self.assertEqual(counts["conversations"], 3)
        self.assertEqual(counts["memories"], 6)
        self.assertEqual(counts["pending_memories"], 2)
        conversations = database.get_conversations()
        self.assertEqual(sum(c["is_pinned"] for c in conversations), 1)
        self.assertTrue(conversations[0]["is_pinned"])
        importances = {m["importance"] for m in database.get_all_memories()}
        self.assertEqual(importances, {"normal", "important"})
        categories = {m["category"] for m in database.get_all_memories()}
        self.assertGreaterEqual(len(categories), 5)

    def test_second_run_does_not_duplicate(self):
        with mock.patch.dict(os.environ, {"DEMO_MODE": "true"}):
            self.assertTrue(demo_seed.seed_demo_data())
            self.assertFalse(demo_seed.seed_demo_data())
        self.assertEqual(database.count_rows()["memories"], 6)

    def test_never_seeds_a_populated_database(self):
        for setup in (
            lambda: database.save_memory("personal", "real memory"),
            lambda: database.create_conversation("real chat"),
            lambda: database.auto_save_memory("I am learning Go"),
        ):
            with self.subTest(setup=setup):
                test_support.use_fresh_database("populated")
                setup()
                before = database.count_rows()
                with mock.patch.dict(os.environ, {"DEMO_MODE": "true"}):
                    self.assertFalse(demo_seed.seed_demo_data())
                self.assertEqual(database.count_rows(), before)


if __name__ == "__main__":
    unittest.main()
