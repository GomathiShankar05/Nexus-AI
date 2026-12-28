/* ==========================================================================
   Nexus AI · Frontend
   Talks to the existing FastAPI endpoints (/chat, /conversations, /memories,
   /memory-suggestions, /memory-settings). No build step needed.
   ========================================================================== */

"use strict";

const $ = selector => document.querySelector(selector);

const els = {
    app: $("#app"),
    sidebar: $("#sidebar"),
    scrim: $("#scrim"),
    sidebarOpen: $("#sidebar-open"),
    sidebarClose: $("#sidebar-close"),
    history: $("#chat-history"),
    newChat: $("#new-chat-btn"),
    chat: $("#chat"),
    title: $("#conversation-title"),
    modeButtons: document.querySelectorAll(".mode-option"),
    composer: $("#composer"),
    input: $("#message-input"),
    send: $("#send-btn"),
    memoryToggle: $("#memory-toggle"),
    memoryClose: $("#memory-close"),
    pendingBadge: $("#pending-count-badge"),
    pendingSection: $("#pending-section"),
    pendingCount: $("#pending-count"),
    pendingList: $("#pending-list"),
    memorySearch: $("#memory-search"),
    importantOnly: $("#important-only"),
    memoryGroups: $("#memory-groups"),
    addMemory: $("#add-memory"),
    addMemoryForm: $("#add-memory-form"),
    newMemoryContent: $("#new-memory-content"),
    newMemoryCategory: $("#new-memory-category"),
    newMemoryImportance: $("#new-memory-importance"),
    confirmationToggle: $("#memory-confirmation-toggle"),
    toastStack: $("#toast-stack"),
    dialog: $("#confirm-dialog"),
    dialogTitle: $("#confirm-title"),
    dialogText: $("#confirm-text"),
    dialogOk: $("#confirm-ok"),
};

const DEMO_MODE = document.body.dataset.demoMode === "true";
const REQUEST_TIMEOUT_MS = 60000;

const CATEGORIES = [
    { value: "personal", label: "Personal", color: "#7c9cff" },
    { value: "project", label: "Projects", color: "#34d399" },
    { value: "career", label: "Career", color: "#f472b6" },
    { value: "education", label: "Education", color: "#60a5fa" },
    { value: "goals", label: "Goals", color: "#fbbf24" },
    { value: "preferences", label: "Preferences", color: "#a78bfa" },
    { value: "other", label: "Other", color: "#94a3b8" },
];

const ICONS = {
    pin: '<svg viewBox="0 0 24 24"><path d="M9 4h6l-1 6 4 4H6l4-4-1-6zM12 14v6"/></svg>',
    trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
    edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4"/></svg>',
    copy: '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/></svg>',
    check: '<svg viewBox="0 0 24 24"><path d="M5 12l5 5L20 7"/></svg>',
    brain: '<svg viewBox="0 0 24 24"><path d="M12 3a7 7 0 0 0-4 12.7V18h8v-2.3A7 7 0 0 0 12 3zM9 21h6"/></svg>',
    retry: '<svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6"/></svg>',
    chat: '<svg viewBox="0 0 24 24"><path d="M21 12a8 8 0 0 1-11.5 7.2L4 20l1-4.5A8 8 0 1 1 21 12z"/></svg>',
};

const state = {
    mode: "General Assistant",
    conversationId: null,
    sending: false,
    memories: [],
    pending: [],
};

const welcomeTemplate = els.chat.innerHTML;


/* Utilities -------------------------------------------------------------- */

function escapeHTML(text) {
    return String(text ?? "").replace(/[&<>"']/g, ch => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    })[ch]);
}

function debounce(fn, wait) {
    let timer;
    return (...args) => {
        clearTimeout(timer);
        timer = setTimeout(() => fn(...args), wait);
    };
}

function categoryInfo(value) {
    return CATEGORIES.find(c => c.value === value) || CATEGORIES[CATEGORIES.length - 1];
}

function relativeTime(sqliteTimestamp) {
    if (!sqliteTimestamp) return "";
    // SQLite CURRENT_TIMESTAMP is UTC with no zone, e.g. "2026-12-28 10:15:00".
    const date = new Date(String(sqliteTimestamp).replace(" ", "T") + "Z");
    if (Number.isNaN(date.getTime())) return "";
    const seconds = Math.max(0, (Date.now() - date.getTime()) / 1000);
    if (seconds < 60) return "just now";
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
    if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
    if (seconds < 604800) return `${Math.floor(seconds / 86400)}d ago`;
    return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

async function api(url, options = {}) {
    const response = await fetch(url, {
        ...options,
        headers: options.body ? { "Content-Type": "application/json", ...(options.headers || {}) } : options.headers,
    });
    let data = null;
    try { data = await response.json(); } catch { /* empty body */ }
    if (!response.ok) {
        const error = new Error((data && data.detail) || `Request failed (${response.status})`);
        error.status = response.status;
        error.data = data;
        throw error;
    }
    return data;
}

function toast(message, type = "info", action = null, duration = 3800) {
    const node = document.createElement("div");
    node.className = `toast ${type}`;
    const text = document.createElement("span");
    text.textContent = message;
    node.appendChild(text);
    if (action) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = action.label;
        button.addEventListener("click", () => { action.onClick(); dismiss(); });
        node.appendChild(button);
    }
    els.toastStack.appendChild(node);
    const dismiss = () => {
        node.classList.add("hide");
        setTimeout(() => node.remove(), 200);
    };
    setTimeout(dismiss, duration);
}

function confirmAction({ title, text, okLabel = "Delete" }) {
    if (typeof els.dialog.showModal !== "function") {
        return Promise.resolve(window.confirm(`${title}\n\n${text}`));
    }
    els.dialogTitle.textContent = title;
    els.dialogText.textContent = text;
    els.dialogOk.textContent = okLabel;
    els.dialog.returnValue = "";
    els.dialog.showModal();
    return new Promise(resolve => {
        els.dialog.addEventListener("close", () => resolve(els.dialog.returnValue === "ok"), { once: true });
    });
}

async function copyToClipboard(text, button, doneLabel = "Copied") {
    const original = button.innerHTML;
    try {
        if (navigator.clipboard && window.isSecureContext) {
            await navigator.clipboard.writeText(text);
        } else {
            const area = document.createElement("textarea");
            area.value = text;
            area.style.position = "fixed";
            area.style.opacity = "0";
            document.body.appendChild(area);
            area.select();
            document.execCommand("copy");
            area.remove();
        }
        button.classList.add("copied");
        button.innerHTML = `${ICONS.check}<span>${doneLabel}</span>`;
    } catch (error) {
        console.error("Copy failed:", error);
        toast("Couldn't copy to the clipboard.", "error");
        return;
    }
    setTimeout(() => {
        button.classList.remove("copied");
        button.innerHTML = original;
    }, 1600);
}


/* Markdown --------------------------------------------------------------- */

function fallbackMarkdown(text) {
    // Used only when the CDN libraries fail to load. Everything is escaped.
    const inline = value => escapeHTML(value)
        .replace(/`([^`]+)`/g, "<code>$1</code>")
        .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
        .replace(/(^|[^*])\*([^*]+)\*/g, "$1<em>$2</em>")
        .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2">$1</a>');

    let html = "";
    String(text).split("```").forEach((section, index) => {
        if (index % 2 === 1) {
            const lines = section.split("\n");
            const lang = /^[\w+#.-]+$/.test(lines[0].trim()) ? lines.shift().trim() : "";
            html += `<pre><code class="language-${escapeHTML(lang)}">${escapeHTML(lines.join("\n").replace(/\n$/, ""))}</code></pre>`;
            return;
        }
        let list = null;
        const close = () => { if (list) { html += `</${list}>`; list = null; } };
        section.split("\n").forEach(raw => {
            const line = raw.trim();
            if (!line) return close();
            const heading = line.match(/^(#{1,4})\s+(.*)/);
            if (heading) { close(); const n = heading[1].length; html += `<h${n}>${inline(heading[2])}</h${n}>`; return; }
            const ul = line.match(/^[-*]\s+(.*)/);
            const ol = line.match(/^\d+[.)]\s+(.*)/);
            if (ul || ol) {
                const type = ul ? "ul" : "ol";
                if (list !== type) { close(); html += `<${type}>`; list = type; }
                html += `<li>${inline((ul || ol)[1])}</li>`;
                return;
            }
            close();
            html += `<p>${inline(line)}</p>`;
        });
        close();
    });
    return html;
}

function renderMarkdown(text) {
    const container = document.createElement("div");
    container.className = "markdown";

    if (window.marked && window.DOMPurify) {
        const raw = window.marked.parse(String(text), { gfm: true, breaks: false });
        container.innerHTML = window.DOMPurify.sanitize(raw, { USE_PROFILES: { html: true } });
    } else {
        container.innerHTML = fallbackMarkdown(text);
    }

    container.querySelectorAll("a[href]").forEach(link => {
        link.target = "_blank";
        link.rel = "noopener noreferrer";
    });

    container.querySelectorAll("pre > code").forEach(code => {
        const pre = code.parentElement;
        const langClass = [...code.classList].find(c => c.startsWith("language-"));
        const lang = langClass ? langClass.replace("language-", "") : "";

        const wrapper = document.createElement("div");
        wrapper.className = "code-block";
        const head = document.createElement("div");
        head.className = "code-head";
        const label = document.createElement("span");
        label.textContent = lang || "code";
        const copy = document.createElement("button");
        copy.type = "button";
        copy.className = "copy-btn";
        copy.innerHTML = `${ICONS.copy}<span>Copy</span>`;
        copy.setAttribute("aria-label", "Copy code");
        copy.addEventListener("click", () => copyToClipboard(code.textContent, copy));
        head.append(label, copy);

        pre.replaceWith(wrapper);
        wrapper.append(head, pre);

        if (window.hljs) {
            try {
                if (lang && window.hljs.getLanguage(lang)) {
                    window.hljs.highlightElement(code);
                } else {
                    const result = window.hljs.highlightAuto(code.textContent);
                    code.innerHTML = result.value;
                    code.classList.add("hljs");
                    if (!lang && result.language) label.textContent = result.language;
                }
            } catch (error) {
                console.warn("Highlight failed:", error);
            }
        }
    });

    return container;
}


/* Chat rendering --------------------------------------------------------- */

function clearWelcome() {
    const welcome = els.chat.querySelector("#welcome");
    if (welcome) welcome.remove();
}

function showWelcome() {
    els.chat.innerHTML = welcomeTemplate;
    bindPromptCards();
}

function scrollChatToBottom() {
    els.chat.scrollTop = els.chat.scrollHeight;
}

function createMessageShell(role) {
    const message = document.createElement("div");
    message.className = `message ${role}-message`;
    const avatar = document.createElement("div");
    avatar.className = "avatar";
    avatar.textContent = role === "user" ? "Y" : "N";
    avatar.setAttribute("aria-hidden", "true");
    const body = document.createElement("div");
    body.className = "message-body";
    const bubble = document.createElement("div");
    bubble.className = "bubble";
    body.appendChild(bubble);
    message.append(avatar, body);
    return { message, body, bubble };
}

function addUserMessage(text) {
    const { message, bubble } = createMessageShell("user");
    bubble.textContent = text;
    els.chat.appendChild(message);
    scrollChatToBottom();
    return message;
}

function addAssistantMessage(text, { contextSources = null, variant = null, retryText = null } = {}) {
    const { message, body, bubble } = createMessageShell("assistant");
    if (variant) message.classList.add(`is-${variant}`);

    if (variant) {
        bubble.textContent = text;
    } else {
        bubble.appendChild(renderMarkdown(text));
    }

    const meta = document.createElement("div");
    meta.className = "message-meta";

    const memories = (contextSources && contextSources.memories) || [];
    const chats = (contextSources && contextSources.previous_chats) || [];
    let contextList = null;

    if (memories.length || chats.length) {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "context-chip";
        chip.setAttribute("aria-expanded", "false");
        const parts = [];
        if (memories.length) parts.push(`${memories.length} ${memories.length === 1 ? "memory" : "memories"}`);
        if (chats.length) parts.push(`${chats.length} earlier ${chats.length === 1 ? "chat" : "chats"}`);
        chip.innerHTML = `${ICONS.brain}<span>Used ${escapeHTML(parts.join(" · "))}</span>`;

        contextList = document.createElement("div");
        contextList.className = "context-list";
        contextList.hidden = true;
        memories.forEach(memory => {
            const item = document.createElement("div");
            item.className = "context-item";
            item.innerHTML = `<span class="context-type memory">${escapeHTML(categoryInfo(memory.category).label)}</span>`;
            const detail = document.createElement("span");
            detail.textContent = memory.content;
            item.appendChild(detail);
            contextList.appendChild(item);
        });
        chats.forEach(chat => {
            const item = document.createElement("div");
            item.className = "context-item";
            item.innerHTML = '<span class="context-type">Chat</span>';
            const detail = document.createElement("span");
            detail.textContent = `${chat.title}: ${chat.excerpt}`;
            item.appendChild(detail);
            contextList.appendChild(item);
        });

        chip.addEventListener("click", () => {
            const open = contextList.hidden;
            contextList.hidden = !open;
            chip.setAttribute("aria-expanded", String(open));
        });
        meta.appendChild(chip);
    }

    if (retryText) {
        const retry = document.createElement("button");
        retry.type = "button";
        retry.className = "msg-action";
        retry.innerHTML = `${ICONS.retry}<span>Try again</span>`;
        retry.addEventListener("click", () => {
            message.remove();
            sendMessage(retryText, { reuseUserBubble: true });
        });
        meta.appendChild(retry);
    }

    if (!variant) {
        const copy = document.createElement("button");
        copy.type = "button";
        copy.className = "msg-action";
        copy.innerHTML = `${ICONS.copy}<span>Copy</span>`;
        copy.addEventListener("click", () => copyToClipboard(text, copy));
        meta.appendChild(copy);
    }

    if (meta.children.length) body.appendChild(meta);
    if (contextList) body.appendChild(contextList);

    els.chat.appendChild(message);
    scrollChatToBottom();
    return message;
}

function showTypingIndicator() {
    const { message, bubble } = createMessageShell("assistant");
    message.classList.add("thinking");
    bubble.innerHTML = `
        <div class="typing" role="status">
            <span class="typing-dots" aria-hidden="true"><span></span><span></span><span></span></span>
            <span class="typing-text">Nexus is thinking…</span>
        </div>`;
    els.chat.appendChild(message);
    scrollChatToBottom();

    const label = bubble.querySelector(".typing-text");
    const timers = [
        setTimeout(() => { label.textContent = "Recalling relevant memories and past chats…"; }, 4000),
        setTimeout(() => { label.textContent = "Still working. Gemini is taking a little longer than usual…"; }, 15000),
    ];
    return {
        remove() {
            timers.forEach(clearTimeout);
            message.remove();
        },
    };
}


/* Sending ---------------------------------------------------------------- */

function updateSendState() {
    els.send.disabled = state.sending || !els.input.value.trim();
}

function autosizeInput() {
    els.input.style.height = "auto";
    els.input.style.height = `${Math.min(els.input.scrollHeight, 200)}px`;
}

async function sendMessage(text, { reuseUserBubble = false } = {}) {
    text = (text ?? els.input.value).trim();
    if (!text || state.sending) return;

    state.sending = true;
    clearWelcome();
    if (!reuseUserBubble) addUserMessage(text);
    els.input.value = "";
    autosizeInput();
    updateSendState();

    const typing = showTypingIndicator();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
        const response = await fetch("/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ message: text, mode: state.mode, conversation_id: state.conversationId }),
            signal: controller.signal,
        });
        let data = null;
        try { data = await response.json(); } catch { /* non-JSON */ }
        typing.remove();

        if (response.status === 429 || response.status === 413) {
            addAssistantMessage(
                (data && data.detail) || "The demo is busy right now. Please try again shortly.",
                { variant: "warning", retryText: response.status === 429 ? text : null }
            );
            return;
        }
        if (!response.ok || !data) {
            throw new Error(`Server responded with ${response.status}`);
        }
        if (data.error) {
            addAssistantMessage(data.error, { variant: "warning" });
            return;
        }

        const isNewConversation = state.conversationId === null;
        state.conversationId = data.conversation_id;

        addAssistantMessage(data.reply, {
            contextSources: data.context_sources,
            variant: data.ai_error ? "error" : null,
            retryText: data.ai_error ? text : null,
        });

        if (data.memory_pending) {
            toast("Nexus suggested a new memory.", "info", { label: "Review", onClick: () => setMemoryPanel(true) });
            loadPending();
        } else if (data.memory_saved) {
            toast("Saved a new memory.", "success");
            loadMemories();
        }

        await loadConversations();
        if (isNewConversation) setTitle(text.slice(0, 40));
    } catch (error) {
        typing.remove();
        console.error("Chat error:", error);
        const timedOut = error.name === "AbortError";
        addAssistantMessage(
            timedOut
                ? "Nexus took too long to respond. The AI service may be busy, so please try again."
                : "I couldn't reach the Nexus server. Check your connection and try again.",
            { variant: "error", retryText: text }
        );
    } finally {
        clearTimeout(timeout);
        state.sending = false;
        updateSendState();
        els.input.focus();
    }
}


/* Modes + title ---------------------------------------------------------- */

function setMode(mode) {
    state.mode = mode === "Mentor Mode" ? "Mentor Mode" : "General Assistant";
    els.modeButtons.forEach(button => {
        const active = button.dataset.mode === state.mode;
        button.classList.toggle("active", active);
        button.setAttribute("aria-checked", String(active));
    });
    els.input.placeholder = state.mode === "Mentor Mode"
        ? "Ask Nexus to teach you something…"
        : "Message Nexus…";
}

function setTitle(title) {
    els.title.textContent = title || "New conversation";
}


/* Conversations ---------------------------------------------------------- */

function buildChatRow(conversation) {
    const row = document.createElement("div");
    row.className = "chat-row";
    if (conversation.id === state.conversationId) row.classList.add("active");

    const open = document.createElement("button");
    open.type = "button";
    open.className = "chat-open";
    open.title = conversation.title || "New Chat";
    const title = document.createElement("span");
    title.className = "chat-title";
    title.textContent = conversation.title || "New Chat";
    const meta = document.createElement("span");
    meta.className = "chat-meta";
    const mode = conversation.mode === "Mentor Mode" ? "Mentor" : "General";
    meta.textContent = `${mode} · ${relativeTime(conversation.updated_at)}`;
    open.append(title, meta);
    open.addEventListener("click", () => openConversation(conversation.id));

    const actions = document.createElement("div");
    actions.className = "chat-actions";

    const pin = document.createElement("button");
    pin.type = "button";
    pin.className = "icon-btn pin-btn";
    if (conversation.is_pinned) pin.classList.add("is-pinned");
    pin.title = conversation.is_pinned ? "Unpin chat" : "Pin chat";
    pin.setAttribute("aria-label", pin.title);
    pin.setAttribute("aria-pressed", String(Boolean(conversation.is_pinned)));
    pin.innerHTML = ICONS.pin;
    pin.addEventListener("click", event => {
        event.stopPropagation();
        togglePin(conversation);
    });

    const del = document.createElement("button");
    del.type = "button";
    del.className = "icon-btn delete-btn";
    del.title = "Delete chat";
    del.setAttribute("aria-label", "Delete chat");
    del.innerHTML = ICONS.trash;
    del.addEventListener("click", event => {
        event.stopPropagation();
        deleteConversation(conversation);
    });

    actions.append(pin, del);
    row.append(open, actions);
    if (conversation.is_pinned) {
        row.classList.add("pinned-row");
        const indicator = document.createElement("span");
        indicator.className = "pin-indicator";
        indicator.setAttribute("aria-hidden", "true");
        indicator.innerHTML = ICONS.pin;
        row.appendChild(indicator);
    }
    return row;
}

async function loadConversations() {
    try {
        const conversations = await api("/conversations");
        els.history.innerHTML = "";

        if (!conversations.length) {
            els.history.innerHTML = '<p class="history-empty">No conversations yet. Start one to see it here.</p>';
            return;
        }

        const groups = [
            { label: "Pinned", icon: ICONS.pin, items: conversations.filter(c => c.is_pinned) },
            { label: "Recent", icon: ICONS.chat, items: conversations.filter(c => !c.is_pinned) },
        ];
        groups.forEach(group => {
            if (!group.items.length) return;
            const section = document.createElement("div");
            section.className = "history-group";
            const label = document.createElement("div");
            label.className = "history-label";
            label.innerHTML = `${group.icon}<span>${group.label}</span>`;
            section.appendChild(label);
            group.items.forEach(item => section.appendChild(buildChatRow(item)));
            els.history.appendChild(section);
        });
    } catch (error) {
        console.error("History error:", error);
        els.history.innerHTML = '<p class="history-empty">Unable to load conversations.</p>';
    }
}

async function openConversation(conversationId) {
    try {
        const data = await api(`/conversations/${conversationId}`);
        state.conversationId = conversationId;
        setMode(data.conversation.mode);
        setTitle(data.conversation.title);

        els.chat.innerHTML = "";
        if (!data.messages.length) {
            showWelcome();
        }
        data.messages.forEach(item => {
            if (item.role === "user") addUserMessage(item.content);
            else addAssistantMessage(item.content);
        });
        els.chat.scrollTop = 0;
        if (data.messages.length > 4) scrollChatToBottom();

        closeSidebar();
        loadConversations();
    } catch (error) {
        console.error("Conversation error:", error);
        toast("Unable to open this conversation.", "error");
        loadConversations();
    }
}

function startNewChat() {
    state.conversationId = null;
    setMode("General Assistant");
    setTitle(null);
    showWelcome();
    els.input.value = "";
    autosizeInput();
    updateSendState();
    closeSidebar();
    loadConversations();
    els.input.focus();
}

async function togglePin(conversation) {
    try {
        const result = await api(`/conversations/${conversation.id}/pin`, { method: "PATCH" });
        toast(result.is_pinned ? "Pinned to the top." : "Unpinned.", "success", null, 2200);
        await loadConversations();
    } catch (error) {
        console.error("Pin error:", error);
        toast("Unable to update this chat.", "error");
    }
}

async function deleteConversation(conversation) {
    const ok = await confirmAction({
        title: "Delete conversation?",
        text: `"${conversation.title || "New Chat"}" and all of its messages will be permanently deleted.`,
    });
    if (!ok) return;
    try {
        await api(`/conversations/${conversation.id}`, { method: "DELETE" });
        if (conversation.id === state.conversationId) startNewChat();
        toast("Conversation deleted.", "success", null, 2200);
        await loadConversations();
    } catch (error) {
        console.error("Delete chat error:", error);
        toast("Unable to delete this chat.", "error");
    }
}


/* Memory panel ----------------------------------------------------------- */

function isNarrow() {
    return window.matchMedia("(max-width: 1200px)").matches;
}

function setMemoryPanel(open, persist = true) {
    els.app.classList.toggle("memory-collapsed", !open);
    els.memoryToggle.setAttribute("aria-expanded", String(open));
    updateScrim();
    if (persist && !isNarrow()) {
        try { localStorage.setItem("nexus.memoryPanel", open ? "open" : "closed"); } catch { /* ignore */ }
    }
}

function openSidebar() {
    els.app.classList.add("nav-open");
    updateScrim();
}

function closeSidebar() {
    els.app.classList.remove("nav-open");
    updateScrim();
}

function updateScrim() {
    const memoryOverlay = isNarrow() && !els.app.classList.contains("memory-collapsed");
    const sidebarOverlay = els.app.classList.contains("nav-open");
    els.scrim.hidden = !(memoryOverlay || sidebarOverlay);
}

function initialMemoryPanelState() {
    if (isNarrow()) return false;
    try { return localStorage.getItem("nexus.memoryPanel") !== "closed"; } catch { return true; }
}

function renderPending() {
    const count = state.pending.length;
    els.pendingCount.textContent = count;
    els.pendingBadge.textContent = count;
    els.pendingBadge.hidden = count === 0;
    els.pendingSection.classList.toggle("is-empty", count === 0);
    els.pendingList.innerHTML = "";

    if (!count) {
        els.pendingList.innerHTML = '<p class="pending-empty">You\'re all caught up. Try saying "I am learning…" or "My goal is…" in a chat.</p>';
        return;
    }

    state.pending.forEach(suggestion => {
        const card = document.createElement("div");
        card.className = "pending-card";
        const text = document.createElement("p");
        text.textContent = suggestion.content;

        const actions = document.createElement("div");
        actions.className = "pending-actions";

        const star = document.createElement("button");
        star.type = "button";
        star.className = "star-toggle";
        star.setAttribute("aria-pressed", "false");
        star.title = "Mark as important when approving";
        star.textContent = "☆ Important";
        star.addEventListener("click", () => {
            const pressed = star.getAttribute("aria-pressed") !== "true";
            star.setAttribute("aria-pressed", String(pressed));
            star.textContent = pressed ? "★ Important" : "☆ Important";
        });

        const approve = document.createElement("button");
        approve.type = "button";
        approve.className = "btn btn-success btn-sm";
        approve.textContent = "Approve";
        approve.addEventListener("click", () =>
            resolveSuggestion(suggestion, card, "approve", star.getAttribute("aria-pressed") === "true" ? "important" : "normal"));

        const dismiss = document.createElement("button");
        dismiss.type = "button";
        dismiss.className = "btn btn-ghost btn-sm";
        dismiss.textContent = "Dismiss";
        dismiss.addEventListener("click", () => resolveSuggestion(suggestion, card, "dismiss"));

        actions.append(star, approve, dismiss);
        card.append(text, actions);
        els.pendingList.appendChild(card);
    });
}

async function loadPending() {
    try {
        state.pending = await api("/memory-suggestions");
        renderPending();
    } catch (error) {
        console.error("Pending error:", error);
        els.pendingList.innerHTML = '<p class="pending-empty">Unable to load suggestions.</p>';
    }
}

async function resolveSuggestion(suggestion, card, action, importance = "normal") {
    card.querySelectorAll("button").forEach(button => { button.disabled = true; });
    try {
        if (action === "approve") {
            await api(`/memory-suggestions/${suggestion.id}/approve`, {
                method: "POST",
                body: JSON.stringify({ importance }),
            });
        } else {
            await api(`/memory-suggestions/${suggestion.id}`, { method: "DELETE" });
        }
        card.classList.add("card-leave");
        await new Promise(resolve => setTimeout(resolve, 180));
        state.pending = state.pending.filter(item => item.id !== suggestion.id);
        renderPending();
        if (action === "approve") {
            toast("Memory approved. Nexus will remember this.", "success", null, 2600);
            await loadMemories();
        } else {
            toast("Suggestion dismissed.", "info", null, 2000);
        }
    } catch (error) {
        console.error("Suggestion error:", error);
        toast(action === "approve" ? "Unable to approve this suggestion." : "Unable to dismiss this suggestion.", "error");
        card.querySelectorAll("button").forEach(button => { button.disabled = false; });
        loadPending();
    }
}

function memoryCard(memory) {
    const card = document.createElement("div");
    card.className = "memory-card";
    if (memory.importance === "important") card.classList.add("important");

    const view = () => {
        card.innerHTML = "";
        const text = document.createElement("p");
        text.textContent = memory.content;

        const foot = document.createElement("div");
        foot.className = "memory-card-foot";
        const badge = document.createElement("span");
        const important = memory.importance === "important";
        badge.className = `badge ${important ? "badge-important" : "badge-normal"}`;
        badge.textContent = important ? "★ Important" : "Normal";

        const actions = document.createElement("div");
        actions.className = "memory-card-actions";
        const edit = document.createElement("button");
        edit.type = "button";
        edit.className = "icon-btn";
        edit.title = "Edit memory";
        edit.setAttribute("aria-label", "Edit memory");
        edit.innerHTML = ICONS.edit;
        edit.addEventListener("click", editMode);
        const del = document.createElement("button");
        del.type = "button";
        del.className = "icon-btn delete-btn";
        del.title = "Delete memory";
        del.setAttribute("aria-label", "Delete memory");
        del.innerHTML = ICONS.trash;
        del.addEventListener("click", () => deleteMemory(memory));
        actions.append(edit, del);

        foot.append(badge, actions);
        card.append(text, foot);
    };

    const editMode = () => {
        card.innerHTML = "";
        const form = document.createElement("form");
        form.className = "memory-edit";
        const area = document.createElement("textarea");
        area.rows = 3;
        area.value = memory.content;
        area.required = true;
        area.setAttribute("aria-label", "Memory content");
        const row = document.createElement("div");
        row.className = "row";
        const category = categorySelect(memory.category);
        const importance = document.createElement("select");
        importance.setAttribute("aria-label", "Importance");
        importance.innerHTML = '<option value="normal">Normal</option><option value="important">Important</option>';
        importance.value = memory.importance || "normal";
        row.append(category, importance);
        const buttons = document.createElement("div");
        buttons.className = "row";
        buttons.style.justifyContent = "flex-end";
        const cancel = document.createElement("button");
        cancel.type = "button";
        cancel.className = "btn btn-ghost btn-sm";
        cancel.textContent = "Cancel";
        cancel.addEventListener("click", view);
        const save = document.createElement("button");
        save.type = "submit";
        save.className = "btn btn-primary btn-sm";
        save.textContent = "Save";
        buttons.append(cancel, save);
        form.append(area, row, buttons);
        form.addEventListener("submit", async event => {
            event.preventDefault();
            const content = area.value.trim();
            if (!content) return area.focus();
            save.disabled = true;
            try {
                await api(`/memories/${memory.id}`, {
                    method: "PUT",
                    body: JSON.stringify({ content, category: category.value, importance: importance.value }),
                });
                toast("Memory updated.", "success", null, 2000);
                await loadMemories();
            } catch (error) {
                console.error("Edit memory error:", error);
                toast("Unable to update this memory.", "error");
                save.disabled = false;
            }
        });
        card.appendChild(form);
        area.focus();
    };

    view();
    return card;
}

function categorySelect(selected = "personal") {
    const select = document.createElement("select");
    select.setAttribute("aria-label", "Category");
    CATEGORIES.forEach(c => {
        const option = document.createElement("option");
        option.value = c.value;
        option.textContent = c.label;
        select.appendChild(option);
    });
    select.value = selected || "personal";
    return select;
}

function renderMemories() {
    const query = els.memorySearch.value.trim();
    const memories = els.importantOnly.checked
        ? state.memories.filter(m => m.importance === "important")
        : state.memories;

    els.memoryGroups.innerHTML = "";

    if (!memories.length) {
        els.memoryGroups.innerHTML = query || els.importantOnly.checked
            ? '<div class="memory-empty"><strong>No matching memories</strong>Try a different search or filter.</div>'
            : '<div class="memory-empty"><strong>No memories yet</strong>Approve a suggestion or add one manually.</div>';
        return;
    }

    CATEGORIES.forEach(category => {
        const items = memories.filter(m => (categoryInfo(m.category).value) === category.value);
        if (!items.length) return;
        const group = document.createElement("section");
        const head = document.createElement("div");
        head.className = "memory-group-head";
        head.innerHTML = `<span class="cat-dot" style="background:${category.color}"></span><span>${category.label}</span><span class="pill">${items.length}</span>`;
        const list = document.createElement("div");
        list.className = "memory-list";
        items.forEach(memory => list.appendChild(memoryCard(memory)));
        group.append(head, list);
        els.memoryGroups.appendChild(group);
    });
}

async function loadMemories() {
    try {
        const params = new URLSearchParams();
        const query = els.memorySearch.value.trim();
        if (query) params.set("search", query);
        state.memories = await api(`/memories?${params.toString()}`);
        renderMemories();
    } catch (error) {
        console.error("Memory error:", error);
        els.memoryGroups.innerHTML = '<div class="memory-empty"><strong>Unable to load memories</strong>Please check the server and try again.</div>';
    }
}

async function deleteMemory(memory) {
    const ok = await confirmAction({
        title: "Delete memory?",
        text: "Nexus will stop using this information in future answers.",
    });
    if (!ok) return;
    try {
        await api(`/memories/${memory.id}`, { method: "DELETE" });
        toast("Memory deleted.", "success", null, 2000);
        await loadMemories();
    } catch (error) {
        console.error("Delete memory error:", error);
        toast("Unable to delete this memory.", "error");
    }
}

async function createMemory(event) {
    event.preventDefault();
    const content = els.newMemoryContent.value.trim();
    if (!content) return els.newMemoryContent.focus();
    const submit = els.addMemoryForm.querySelector("button[type=submit]");
    submit.disabled = true;
    try {
        await api("/memories", {
            method: "POST",
            body: JSON.stringify({
                content,
                category: els.newMemoryCategory.value,
                importance: els.newMemoryImportance.value,
            }),
        });
        els.newMemoryContent.value = "";
        els.addMemory.open = false;
        toast("Memory saved.", "success", null, 2000);
        await loadMemories();
    } catch (error) {
        console.error("Create memory error:", error);
        toast(error.message || "Unable to save this memory.", "error");
    } finally {
        submit.disabled = false;
    }
}

async function loadMemorySettings() {
    try {
        const settings = await api("/memory-settings");
        els.confirmationToggle.checked = Boolean(settings.confirmation_enabled);
    } catch (error) {
        console.error("Memory settings error:", error);
    }
}

async function updateMemorySettings() {
    els.confirmationToggle.disabled = true;
    try {
        await api("/memory-settings", {
            method: "PUT",
            body: JSON.stringify({ enabled: els.confirmationToggle.checked }),
        });
        toast(els.confirmationToggle.checked
            ? "Nexus will ask before saving new memories."
            : "Nexus will save detected memories automatically.", "info", null, 2600);
    } catch (error) {
        console.error(error);
        toast("Unable to update this setting.", "error");
        els.confirmationToggle.checked = !els.confirmationToggle.checked;
    } finally {
        els.confirmationToggle.disabled = false;
    }
}


/* Wiring ----------------------------------------------------------------- */

function bindPromptCards() {
    els.chat.querySelectorAll(".prompt-card").forEach(card => {
        card.addEventListener("click", () => sendMessage(card.dataset.prompt));
    });
}

function init() {
    CATEGORIES.forEach(c => {
        const option = document.createElement("option");
        option.value = c.value;
        option.textContent = c.label;
        els.newMemoryCategory.appendChild(option);
    });

    els.composer.addEventListener("submit", event => {
        event.preventDefault();
        sendMessage();
    });
    els.input.addEventListener("input", () => { autosizeInput(); updateSendState(); });
    els.input.addEventListener("keydown", event => {
        if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
            event.preventDefault();
            sendMessage();
        }
    });

    els.modeButtons.forEach(button => button.addEventListener("click", () => setMode(button.dataset.mode)));
    els.newChat.addEventListener("click", startNewChat);

    els.memoryToggle.addEventListener("click", () =>
        setMemoryPanel(els.app.classList.contains("memory-collapsed")));
    els.memoryClose.addEventListener("click", () => setMemoryPanel(false));
    els.sidebarOpen.addEventListener("click", openSidebar);
    els.sidebarClose.addEventListener("click", closeSidebar);
    els.scrim.addEventListener("click", () => {
        closeSidebar();
        if (isNarrow()) setMemoryPanel(false, false);
    });
    document.addEventListener("keydown", event => {
        if (event.key !== "Escape" || (els.dialog.open)) return;
        if (els.app.classList.contains("nav-open")) closeSidebar();
        else if (isNarrow() && !els.app.classList.contains("memory-collapsed")) setMemoryPanel(false, false);
    });
    window.matchMedia("(max-width: 1200px)").addEventListener("change", () => {
        setMemoryPanel(initialMemoryPanelState(), false);
    });

    els.memorySearch.addEventListener("input", debounce(loadMemories, 200));
    els.importantOnly.addEventListener("change", renderMemories);
    els.addMemoryForm.addEventListener("submit", createMemory);
    els.confirmationToggle.addEventListener("change", updateMemorySettings);

    bindPromptCards();
    setMemoryPanel(initialMemoryPanelState(), false);
    setMode("General Assistant");
    updateSendState();

    if (DEMO_MODE) {
        api("/app-config").then(config => {
            if (config && config.max_message_chars) els.input.maxLength = config.max_message_chars;
        }).catch(() => {});
    }

    loadConversations();
    loadPending();
    loadMemories();
    loadMemorySettings();
}

init();
