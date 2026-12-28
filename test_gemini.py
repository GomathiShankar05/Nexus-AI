"""Live Gemini smoke test. Skipped unless RUN_LIVE_GEMINI=1 and a key is set."""

import os
import unittest

from dotenv import load_dotenv

load_dotenv()


@unittest.skipUnless(
    os.getenv("RUN_LIVE_GEMINI") == "1" and os.getenv("GEMINI_API_KEY"),
    "Set RUN_LIVE_GEMINI=1 and GEMINI_API_KEY to call the real Gemini API.",
)
class LiveGeminiTest(unittest.TestCase):
    def test_generate_response(self):
        from gemini_client import generate_response

        answer = generate_response("Introduce yourself as Nexus AI in one sentence.")
        self.assertTrue(answer and answer.strip())


if __name__ == "__main__":
    unittest.main()
