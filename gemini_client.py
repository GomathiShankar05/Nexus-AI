
import os
from dotenv import load_dotenv
from google import genai

# Load environment variables
load_dotenv()

# Get API key
api_key = os.getenv("GEMINI_API_KEY")

if not api_key:
    raise ValueError("Gemini API key not found in .env file")

# Initialize Gemini client
client = genai.Client(api_key=api_key)

# Select model
MODEL = "gemini-3.5-flash-lite"


def generate_response(prompt):
    response = client.models.generate_content(
        model=MODEL,
        contents=prompt
    )

    return response.text
