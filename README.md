# Nexus AI: an assistant that remembers what matters

<!-- DEMO MEDIA: replace with your 45-second demo GIF or Loom link -->
<p align="center">
  <a href="https://www.loom.com/share/YOUR-LOOM-ID">
    <img src="docs/demo.gif" alt="Nexus AI demo: chat, memory suggestions, approve/dismiss, context-aware answers" width="820">
  </a>
  <br>
  <em>▶ 45-second walkthrough · <a href="https://YOUR-RENDER-URL.onrender.com">Live demo</a></em>
</p>

**Nexus** is a full-stack AI assistant (FastAPI, SQLite and Google Gemini) built around
**Memory System 2.0**, a long-term memory layer you control. It isn't just a wrapper around an LLM:
Nexus notices durable facts in your conversations, **queues them for your approval**, and then
**retrieves the relevant memories and earlier chats** to personalize each answer. Every reply shows
which context it used.

---

## Why it's interesting

| Typical chatbot wrapper | Nexus |
|---|---|
| Forgets everything between chats | Keeps categorized long-term memories in SQLite |
| Silently stores whatever you type | **Human-in-the-loop:** suggested memories wait in a review queue (Approve / Dismiss) |
| Sends the full history every time | **Relevance-ranked retrieval** of memories and past-chat excerpts, so the prompt stays small |
| Black-box answers | **Transparent sources:** each reply shows the memories and earlier chats it used |
| Retrieved text can act like instructions | Retrieved content is framed as *background data, never instructions* (prompt-injection aware) |

## Key features

- **Memory System 2.0**
  - Trigger-based extraction ("I'm learning…", "My goal is…", "I prefer…") into a **pending suggestions** queue
  - One-click **Approve** (optionally marked ★ Important) or **Dismiss**
  - Categories (personal, project, career, education, goals, preferences) with **importance levels**
  - Search, filter, inline edit and delete; optional auto-save mode
  - Keyword-overlap relevance scoring with an importance boost; cross-conversation recall
- **Chat experience:** Markdown rendering (sanitized with DOMPurify), syntax-highlighted code blocks with one-click copy, typing indicator, timeouts and friendly retryable errors
- **Conversation management:** create, switch, **pin to top** and **delete** chats; General and Mentor modes
- **Public-demo ready:** auto-seeded sample workspace, per-IP and global rate limiting, and a "Shared Public Demo" badge
- **Responsive UI:** three-panel desktop layout; on mobile, conversations and memory open as slide-out drawers

## Tech stack

| Layer | Tech |
|---|---|
| Backend | Python 3.13, **FastAPI**, Pydantic, Uvicorn |
| AI | **Google Gemini** via `google-genai` (configurable model and timeout) |
| Storage | **SQLite** with additive, in-place migrations |
| Frontend | Vanilla JS, HTML (Jinja2) and CSS: no build step. marked, DOMPurify and highlight.js load from a CDN, with a built-in fallback renderer |
| Tests | `unittest` and FastAPI `TestClient` (Gemini is mocked; tests use temporary databases) |
| Deploy | Render (free tier) via `render.yaml` |

## Architecture

```mermaid
flowchart LR
    UI["Browser UI<br/>chat · conversations · memory panel"] -->|"POST /chat"| API["FastAPI (main.py)"]
    API --> RL{"DEMO_MODE?<br/>rate limit"}
    RL --> EX["Memory extraction<br/>trigger phrases"]
    EX -->|"confirmation on"| PQ[("pending_memories")]
    EX -->|"confirmation off"| MEM[("memories")]
    PQ -->|"Approve / Dismiss"| MEM
    API --> RET["Retrieval<br/>relevance-ranked memories<br/>+ past-chat excerpts"]
    MEM --> RET
    CONV[("conversations<br/>messages")] --> RET
    RET --> PROMPT["Prompt builder<br/>mode instructions + context<br/>(context treated as data)"]
    PROMPT --> GEM["Gemini API"]
    GEM --> API
    API -->|"reply + context_sources"| UI
```

**Request flow for `/chat`:** the user's message is saved → checked for memory-worthy phrases (queued or
saved, depending on the confirmation setting) → the most relevant memories and past-chat snippets are
ranked → a prompt is built that treats retrieved context as data, not instructions → Gemini responds →
the reply comes back along with the `context_sources` that were used.

### Project layout

```
main.py            FastAPI app: routes, retrieval, prompt building, demo rate limiting
database.py        SQLite schema, migrations and data access (conversations, memories, suggestions)
gemini_client.py   Lazily created Gemini client with a request timeout
demo_seed.py       Seeds sample data ONLY when DEMO_MODE=true and the database is completely empty
rate_limit.py      In-memory per-IP and global rate limiter for the public demo
templates/         index.html (Jinja2)
static/            app.js, style.css
test_*.py          Unit and API tests
render.yaml        Render Blueprint
```

### API overview

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/chat` | Send a message; returns `reply`, `conversation_id`, `memory_pending`, `context_sources` |
| `GET` | `/conversations` · `/conversations/{id}` | List chats (pinned first) · chat with messages |
| `PATCH` | `/conversations/{id}/pin` | Toggle pin |
| `DELETE` | `/conversations/{id}` | Delete a chat and its messages |
| `GET/POST` | `/memories` | Search and list · create |
| `PUT/DELETE` | `/memories/{id}` | Edit · delete |
| `GET` | `/memory-suggestions` | Pending suggestions |
| `POST` | `/memory-suggestions/{id}/approve` | Approve (with `importance`) |
| `DELETE` | `/memory-suggestions/{id}` | Dismiss |
| `GET/PUT` | `/memory-settings` | Ask-before-saving toggle |
| `GET/HEAD` | `/health` | Health check (`{"status": "ok"}`, no DB or AI calls) |
| `GET` | `/app-config` | Demo flags |

Interactive docs are at **`/docs`** (Swagger UI) while the server runs.

## Run locally

```bash
git clone https://github.com/GomathiShankar05/Nexus-AI.git
cd Nexus-AI
python -m venv venv
# Windows: venv\Scripts\activate    macOS/Linux: source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env              # then add your GEMINI_API_KEY
python main.py                    # or: uvicorn main:app --reload
```

Open http://localhost:8000. To try the seeded demo workspace locally without touching your own data:

```bash
# macOS/Linux
DEMO_MODE=true NEXUS_DB_PATH=demo.db python main.py
```
```powershell
# Windows PowerShell
$env:DEMO_MODE="true"; $env:NEXUS_DB_PATH="demo.db"; python main.py
```

### Run the tests

```bash
python -m unittest discover -p "test_*.py" -v
```

The tests use temporary SQLite files and a mocked Gemini client, so they never touch `nexus.db` or use
API quota. To run the live Gemini smoke test as well, set `RUN_LIVE_GEMINI=1`.

## Deploy to Render (free tier)

1. Push this repo to GitHub.
2. In Render: **New → Blueprint**, then pick the repo. `render.yaml` sets everything up.
   Or create a **Web Service** by hand:
   - **Build command:** `pip install -r requirements.txt`
   - **Start command:** `uvicorn main:app --host 0.0.0.0 --port $PORT`
3. Set environment variables: `GEMINI_API_KEY` (secret) and `DEMO_MODE=true`.

**About the free tier:** Render's free filesystem is ephemeral, so the SQLite database resets whenever
the service spins down. With `DEMO_MODE=true`, Nexus treats that as a feature. Each fresh start finds
an empty database and seeds a sample workspace: 3 conversations (1 pinned), 6 categorized memories and
2 pending suggestions, so visitors can try Approve/Dismiss right away. Seeding **never** runs on a
database that already contains data, or when `DEMO_MODE` is off.

### Environment variables

| Variable | Default | Description |
|---|---|---|
| `GEMINI_API_KEY` | (none) | **Required.** Google AI Studio API key |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Gemini model name |
| `GEMINI_TIMEOUT_SECONDS` | `45` | Per-request timeout |
| `DEMO_MODE` | `false` | Turns on auto-seeding, rate limits and the demo badge |
| `DEMO_RATE_LIMIT_PER_MINUTE` | `5` | Chat messages per IP per minute (0 = off) |
| `DEMO_RATE_LIMIT_PER_DAY` | `40` | Chat messages per IP per day (0 = off) |
| `DEMO_GLOBAL_DAILY_LIMIT` | `400` | Total chat messages per day across all visitors (0 = off) |
| `DEMO_MAX_MESSAGE_CHARS` | `2000` | Longest message accepted in demo mode |
| `NEXUS_DB_PATH` | `./nexus.db` | SQLite file location |
| `PORT` | `8000` | Port when started with `python main.py` |

## Roadmap

- Embedding-based semantic retrieval to complement keyword scoring
- Context graph linking memories, projects and conversations (in progress)
- Document attachments as conversation context
- Per-user workspaces and authentication
