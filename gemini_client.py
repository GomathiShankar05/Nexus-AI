import os

from dotenv import load_dotenv
from google import genai
from google.genai import types

# Load environment variables
load_dotenv()

# Select model (override with GEMINI_MODEL if needed)
MODEL = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")

# Request timeout in seconds, so a slow call fails cleanly instead of hanging.
TIMEOUT_SECONDS = float(os.getenv("GEMINI_TIMEOUT_SECONDS", "45"))

_client = None


def get_client():
    """Create the Gemini client the first time it's needed.

    Creating it lazily means the app (and its tests) can start without a key.
    Chat then shows a friendly error instead of crashing at import time.
    """
    global _client
    if _client is None:
        api_key = os.getenv("GEMINI_API_KEY")
        if not api_key:
            raise ValueError("Gemini API key not found. Set GEMINI_API_KEY in .env or the environment.")
        _client = genai.Client(
            api_key=api_key,
            http_options=types.HttpOptions(timeout=int(TIMEOUT_SECONDS * 1000)),
        )
    return _client


def generate_response(prompt):
    response = get_client().models.generate_content(
        model=MODEL,
        contents=prompt
    )

    return response.text
