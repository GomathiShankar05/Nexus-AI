import os
import sqlite3
from pathlib import Path

# NEXUS_DB_PATH lets tests and deployments point at a different SQLite file.
# The default stays the local nexus.db next to this module.
DB_PATH = Path(
    os.getenv("NEXUS_DB_PATH")
    or Path(__file__).resolve().parent / "nexus.db"
)


def get_connection():
    connection = sqlite3.connect(DB_PATH)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    return connection


def init_db():
    with get_connection() as connection:
        connection.execute("""
            CREATE TABLE IF NOT EXISTS conversations (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL DEFAULT 'New Chat',
                mode TEXT NOT NULL DEFAULT 'General Assistant',
                summary TEXT DEFAULT '',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)

        # Safe migration for pinned conversations. Existing chats remain intact.
        conversation_columns = {
            row["name"] for row in
            connection.execute("PRAGMA table_info(conversations)").fetchall()
        }
        if "is_pinned" not in conversation_columns:
            connection.execute(
                "ALTER TABLE conversations ADD COLUMN is_pinned INTEGER NOT NULL DEFAULT 0"
            )
        connection.execute("""
            CREATE TABLE IF NOT EXISTS messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                conversation_id INTEGER NOT NULL,
                role TEXT NOT NULL,
                content TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (conversation_id) REFERENCES conversations(id)
                ON DELETE CASCADE
            )
        """)
        connection.execute("""
            CREATE TABLE IF NOT EXISTS memories (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                category TEXT NOT NULL,
                content TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)

        # Safe migrations: existing memory rows and IDs are preserved.
        columns = {
            row["name"] for row in
            connection.execute("PRAGMA table_info(memories)").fetchall()
        }
        if "importance" not in columns:
            connection.execute(
                "ALTER TABLE memories ADD COLUMN importance TEXT NOT NULL DEFAULT 'normal'"
            )

        connection.execute("""
            CREATE TABLE IF NOT EXISTS pending_memories (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                category TEXT NOT NULL DEFAULT 'personal',
                content TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)
        connection.execute("""
            CREATE TABLE IF NOT EXISTS app_settings (
                setting_key TEXT PRIMARY KEY,
                setting_value TEXT NOT NULL
            )
        """)
        connection.execute("""
            INSERT OR IGNORE INTO app_settings (setting_key, setting_value)
            VALUES ('memory_confirmation', 'enabled')
        """)


def create_conversation(title="New Chat", mode="General Assistant"):
    with get_connection() as connection:
        cursor = connection.execute(
            "INSERT INTO conversations (title, mode) VALUES (?, ?)",
            (title, mode)
        )
        return cursor.lastrowid


def save_message(conversation_id, role, content):
    with get_connection() as connection:
        connection.execute(
            "INSERT INTO messages (conversation_id, role, content) VALUES (?, ?, ?)",
            (conversation_id, role, content)
        )
        connection.execute(
            "UPDATE conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = ?",
            (conversation_id,)
        )


def get_messages(conversation_id):
    with get_connection() as connection:
        rows = connection.execute("""
            SELECT role, content, created_at FROM messages
            WHERE conversation_id = ? ORDER BY id ASC
        """, (conversation_id,)).fetchall()
        return [dict(row) for row in rows]


def get_conversations():
    with get_connection() as connection:
        rows = connection.execute(
            "SELECT * FROM conversations ORDER BY is_pinned DESC, updated_at DESC"
        ).fetchall()
        return [dict(row) for row in rows]


def set_conversation_pinned(conversation_id, is_pinned):
    with get_connection() as connection:
        cursor = connection.execute(
            "UPDATE conversations SET is_pinned = ? WHERE id = ?",
            (1 if is_pinned else 0, conversation_id)
        )
        return cursor.rowcount > 0


def delete_conversation(conversation_id):
    with get_connection() as connection:
        cursor = connection.execute(
            "DELETE FROM conversations WHERE id = ?",
            (conversation_id,)
        )
        return cursor.rowcount > 0


def save_memory(category, content, importance="normal"):
    with get_connection() as connection:
        cursor = connection.execute("""
            INSERT INTO memories (category, content, importance)
            VALUES (?, ?, ?)
        """, (category, content, importance))
        return cursor.lastrowid


def get_all_memories(search="", category=""):
    query = "SELECT * FROM memories WHERE 1=1"
    params = []
    if search:
        query += " AND (content LIKE ? OR category LIKE ?)"
        params.extend([f"%{search}%", f"%{search}%"])
    if category:
        query += " AND category = ?"
        params.append(category)
    query += " ORDER BY CASE importance WHEN 'important' THEN 0 ELSE 1 END, updated_at DESC"
    with get_connection() as connection:
        rows = connection.execute(query, params).fetchall()
        return [dict(row) for row in rows]


def delete_memory(memory_id):
    with get_connection() as connection:
        cursor = connection.execute(
            "DELETE FROM memories WHERE id = ?", (memory_id,)
        )
        return cursor.rowcount > 0


def update_memory(memory_id, new_content, category=None, importance=None):
    updates = ["content = ?", "updated_at = CURRENT_TIMESTAMP"]
    params = [new_content]
    if category is not None:
        updates.append("category = ?")
        params.append(category)
    if importance is not None:
        updates.append("importance = ?")
        params.append(importance)
    params.append(memory_id)
    with get_connection() as connection:
        cursor = connection.execute(
            f"UPDATE memories SET {', '.join(updates)} WHERE id = ?", params
        )
        return cursor.rowcount > 0


def search_memories(keyword):
    if not keyword:
        return []
    with get_connection() as connection:
        rows = connection.execute("""
            SELECT * FROM memories
            WHERE content LIKE ? OR category LIKE ?
            ORDER BY updated_at DESC
        """, (f"%{keyword}%", f"%{keyword}%")).fetchall()
        return [dict(row) for row in rows]


def queue_memory_suggestion(message):
    message = message.strip()
    triggers = [
        "my project is", "my project name is", "i am learning", "i'm learning",
        "i am studying", "i'm studying", "my goal is", "my ambition is",
        "i want to become", "i would like to become", "i prefer", "i like",
        "i enjoy", "i am working on", "i'm working on", "i am building",
        "i'm building", "my interest is", "i am interested in"
    ]
    lower_message = message.lower()
    if not any(trigger in lower_message for trigger in triggers):
        return None

    with get_connection() as connection:
        exists = connection.execute("""
            SELECT id FROM memories WHERE LOWER(content) = LOWER(?)
        """, (message,)).fetchone()
        if exists:
            return None
        pending = connection.execute("""
            SELECT id FROM pending_memories WHERE LOWER(content) = LOWER(?)
        """, (message,)).fetchone()
        if pending:
            return pending["id"]
        cursor = connection.execute("""
            INSERT INTO pending_memories (category, content) VALUES (?, ?)
        """, ("personal", message))
        return cursor.lastrowid


def get_pending_memories():
    with get_connection() as connection:
        rows = connection.execute("""
            SELECT * FROM pending_memories ORDER BY created_at DESC
        """).fetchall()
        return [dict(row) for row in rows]


def approve_pending_memory(pending_id, importance="normal"):
    with get_connection() as connection:
        row = connection.execute(
            "SELECT category, content FROM pending_memories WHERE id = ?",
            (pending_id,)
        ).fetchone()
        if row is None:
            return False
        duplicate = connection.execute(
            "SELECT id FROM memories WHERE LOWER(content) = LOWER(?)",
            (row["content"],)
        ).fetchone()
        if not duplicate:
            connection.execute("""
                INSERT INTO memories (category, content, importance)
                VALUES (?, ?, ?)
            """, (row["category"], row["content"], importance))
        connection.execute("DELETE FROM pending_memories WHERE id = ?", (pending_id,))
        return True


def reject_pending_memory(pending_id):
    with get_connection() as connection:
        cursor = connection.execute(
            "DELETE FROM pending_memories WHERE id = ?", (pending_id,)
        )
        return cursor.rowcount > 0


def get_memory_confirmation_setting():
    with get_connection() as connection:
        row = connection.execute("""
            SELECT setting_value FROM app_settings
            WHERE setting_key = 'memory_confirmation'
        """).fetchone()
        return row["setting_value"] == "enabled" if row else True


def set_memory_confirmation_setting(enabled):
    value = "enabled" if enabled else "disabled"
    with get_connection() as connection:
        connection.execute("""
            INSERT INTO app_settings (setting_key, setting_value)
            VALUES ('memory_confirmation', ?)
            ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value
        """, (value,))


def count_rows():
    """Row counts used by the demo seeder to confirm the database is empty."""
    with get_connection() as connection:
        return {
            table: connection.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]
            for table in ("conversations", "messages", "memories", "pending_memories")
        }


def auto_save_memory(message):
    """Backward-compatible name: now queues a suggestion instead of saving it."""
    return queue_memory_suggestion(message)


def save_memory_from_message(message):
    """Save a triggered memory directly when the user disables confirmation."""
    message = message.strip()
    triggers = [
        "my project is", "my project name is", "i am learning", "i'm learning",
        "i am studying", "i'm studying", "my goal is", "my ambition is",
        "i want to become", "i would like to become", "i prefer", "i like",
        "i enjoy", "i am working on", "i'm working on", "i am building",
        "i'm building", "my interest is", "i am interested in"
    ]
    if not any(trigger in message.lower() for trigger in triggers):
        return False
    with get_connection() as connection:
        existing = connection.execute(
            "SELECT id FROM memories WHERE LOWER(content) = LOWER(?)",
            (message,)
        ).fetchone()
        if existing:
            return False
        connection.execute("""
            INSERT INTO memories (category, content, importance)
            VALUES (?, ?, 'normal')
        """, ("personal", message))
    return True
