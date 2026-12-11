from database import init_db, auto_save_memory, get_pending_memories, get_all_memories

init_db()

message = "I am learning Python."
suggestion_id = auto_save_memory(message)

print("Suggestion queued:", suggestion_id is not None)
print("\n--- PENDING MEMORY SUGGESTIONS ---")
for suggestion in get_pending_memories():
    print(suggestion)

print("\n--- APPROVED MEMORIES ---")
for memory in get_all_memories():
    print(memory)
