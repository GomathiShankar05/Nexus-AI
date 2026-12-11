
from gemini_client import generate_response

try:
    answer = generate_response("Introduce yourself as Nexus AI in one sentence.")
    print("\n--- GEMINI RESPONSE ---")
    print(answer)

except Exception as error:
    print("\n--- GEMINI ERROR ---")
    print(error)
