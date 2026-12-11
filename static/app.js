
const chatArea = document.querySelector(".chat-area");
const memoryArea = document.querySelector("#memory-area");
const memoryList = document.querySelector("#memory-list");
const memoryNav = document.querySelector("#memory-nav");
const refreshMemoriesButton = document.querySelector("#refresh-memories-btn");

const memoryEditor = document.querySelector("#memory-editor");
const memoryEditInput = document.querySelector("#memory-edit-input");
const saveMemoryButton = document.querySelector("#save-memory-btn");
const cancelMemoryButton = document.querySelector("#cancel-memory-btn");
const memorySearchInput = document.querySelector("#memory-search");
const memoryCategoryFilter = document.querySelector("#memory-category-filter");
const memoryImportanceFilter = document.querySelector("#memory-importance-filter");
const pendingMemoryList = document.querySelector("#pending-memory-list");
const newMemoryContent = document.querySelector("#new-memory-content");
const newMemoryCategory = document.querySelector("#new-memory-category");
const newMemoryImportance = document.querySelector("#new-memory-importance");
const addMemoryButton = document.querySelector("#add-memory-btn");
const confirmationToggle = document.querySelector("#memory-confirmation-toggle");
const editMemoryCategory = document.querySelector("#memory-edit-category");
const editMemoryImportance = document.querySelector("#memory-edit-importance");

const messageInput = document.querySelector(".input-container textarea");
const sendButton = document.querySelector(".send-btn");
const modeLabel = document.querySelector(".mode-label");
const currentMode = document.querySelector(".current-mode span:last-child");

const navItems = document.querySelectorAll(".nav-item");
const newChatButton = document.querySelector(".new-chat-btn");
const inputSection = document.querySelector(".input-section");

let activeMode = "General Assistant";
let activeConversationId = null;
let currentView = "chat";
let editingMemoryId = null;

const welcomeContent = chatArea.innerHTML;


// Escape HTML safely
function escapeHTML(text) {
    return String(text).replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[character]);
}


// Format inline Markdown
function formatInline(text) {
    let safe = escapeHTML(text);

    safe = safe.replace(/`([^`]+)`/g, "<code>$1</code>");
    safe = safe.replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>");
    safe = safe.replace(/\*(.*?)\*/g, "<em>$1</em>");

    return safe;
}


// Render Markdown
function renderMarkdown(text) {

    const sections = text.split("```");
    let html = "";

    sections.forEach((section, index) => {

        if (index % 2 === 1) {

            const lines = section.split("\n");
            const language = lines[0].trim();

            if (language && !language.includes(" ")) {
                lines.shift();
            }

            const code = lines.join("\n").trim();

            html += `
                <div class="code-container">
                    <div class="code-toolbar">
                        <button class="copy-code-btn" type="button">
                            Copy code
                        </button>
                    </div>
                    <pre class="code-block"><code>${escapeHTML(code)}</code></pre>
                </div>
            `;

            return;
        }

        const lines = section.split("\n");
        let inList = false;
        let listType = "";

        lines.forEach(line => {

            const trimmed = line.trim();

            if (!trimmed) {
                if (inList) {
                    html += `</${listType}>`;
                    inList = false;
                }
                return;
            }

            if (trimmed.startsWith("### ")) {
                if (inList) {
                    html += `</${listType}>`;
                    inList = false;
                }

                html += `<h3>${formatInline(trimmed.slice(4))}</h3>`;
                return;
            }

            if (trimmed.startsWith("## ")) {
                if (inList) {
                    html += `</${listType}>`;
                    inList = false;
                }

                html += `<h2>${formatInline(trimmed.slice(3))}</h2>`;
                return;
            }

            if (trimmed.startsWith("# ")) {
                if (inList) {
                    html += `</${listType}>`;
                    inList = false;
                }

                html += `<h1>${formatInline(trimmed.slice(2))}</h1>`;
                return;
            }

            const unordered = trimmed.match(/^[-*]\s+(.+)/);
            const ordered = trimmed.match(/^\d+\.\s+(.+)/);

            if (unordered || ordered) {

                const newType = unordered ? "ul" : "ol";

                if (!inList || listType !== newType) {

                    if (inList) {
                        html += `</${listType}>`;
                    }

                    html += `<${newType}>`;
                    listType = newType;
                    inList = true;
                }

                const item = unordered ? unordered[1] : ordered[1];

                html += `<li>${formatInline(item)}</li>`;
                return;
            }

            if (inList) {
                html += `</${listType}>`;
                inList = false;
            }

            html += `<p>${formatInline(trimmed)}</p>`;
        });

        if (inList) {
            html += `</${listType}>`;
        }
    });

    return html;
}


// Copy text
async function copyText(text, button) {

    try {

        await navigator.clipboard.writeText(text);

        const originalText = button.textContent;
        button.textContent = "Copied!";

        setTimeout(() => {
            button.textContent = originalText;
        }, 1500);

    } catch (error) {

        console.error("Copy failed:", error);
        button.textContent = "Copy failed";
    }
}


// Switch modes
navItems.forEach((button, index) => {

    if (button.id === "memory-nav") return;

    button.addEventListener("click", () => {

        showChat();

        activeMode = index === 0
            ? "General Assistant"
            : "Mentor Mode";

        navItems.forEach(item => item.classList.remove("active"));
        button.classList.add("active");

        currentMode.textContent = activeMode;
        modeLabel.textContent = activeMode;
    });

});


// Show chat view
function showChat() {

    currentView = "chat";

    chatArea.style.display = "";
    memoryArea.style.display = "none";
    inputSection.style.display = "";

    closeMemoryEditor();
}


// Show memory view
async function showMemory() {

    currentView = "memory";

    chatArea.style.display = "none";
    memoryArea.style.display = "block";
    inputSection.style.display = "none";

    navItems.forEach(item => item.classList.remove("active"));
    memoryNav.classList.add("active");

    currentMode.textContent = "Memory";

    await loadMemories();
    await loadPendingMemories();
    await loadMemorySettings();
}


// Memory navigation
memoryNav.addEventListener("click", showMemory);


// Load saved memories
async function loadMemories() {

    memoryList.innerHTML = "<p>Loading memories...</p>";

    try {

        const params = new URLSearchParams();
        if (memorySearchInput.value.trim()) params.set("search", memorySearchInput.value.trim());
        if (memoryCategoryFilter.value) params.set("category", memoryCategoryFilter.value);

        const response = await fetch(`/memories?${params.toString()}`);

        if (!response.ok) {
            throw new Error("Could not load memories");
        }

        const fetchedMemories = await response.json();
        const memories = memoryImportanceFilter.value
            ? fetchedMemories.filter(memory =>
                (memory.importance || "normal") === memoryImportanceFilter.value
            )
            : fetchedMemories;

        memoryList.innerHTML = "";

        if (memories.length === 0) {
            memoryList.innerHTML = `
                <div class="memory-empty">
                    <h3>No saved memories</h3>
                    <p>Nexus hasn't saved any memories yet.</p>
                </div>
            `;
            return;
        }

        memories.forEach(memory => {

            const card = document.createElement("div");
            card.className = "memory-card";

            const category = escapeHTML(memory.category || "General");
            const content = escapeHTML(memory.content || "");
            const importance = memory.importance === "important" ? "Important" : "Normal";

            card.innerHTML = `
                <div class="memory-card-header">
                    <div class="memory-badges">
                        <span class="memory-category">${category}</span>
                        <span class="memory-importance ${memory.importance === "important" ? "important" : ""}">${importance}</span>
                    </div>
                    <span class="memory-id">ID: ${Number(memory.id)}</span>
                </div>

                <p class="memory-content">${content}</p>

                <div class="memory-actions">

                    <button
                        class="edit-memory-btn"
                        type="button"
                    >
                        Edit
                    </button>

                    <button
                        class="delete-memory-btn"
                        type="button"
                    >
                        Delete
                    </button>

                </div>
            `;

            const editButton = card.querySelector(".edit-memory-btn");
            const deleteButton = card.querySelector(".delete-memory-btn");

            editButton.addEventListener("click", () => {
                openMemoryEditor(memory);
            });

            deleteButton.addEventListener("click", () => {
                deleteMemory(memory.id, deleteButton);
            });

            memoryList.appendChild(card);

        });

    } catch (error) {

        console.error("Memory Error:", error);

        memoryList.innerHTML = `
            <div class="memory-empty">
                <h3>Unable to load memories</h3>
                <p>Please check your server and try again.</p>
            </div>
        `;
    }
}


// Open inline memory editor
function openMemoryEditor(memory) {

    editingMemoryId = memory.id;

    memoryEditInput.value = memory.content;
    editMemoryCategory.value = memory.category || "personal";
    editMemoryImportance.value = memory.importance || "normal";

    memoryList.style.display = "none";
    memoryEditor.style.display = "block";

    memoryEditInput.focus();
}


// Close inline memory editor
function closeMemoryEditor() {

    editingMemoryId = null;

    memoryEditInput.value = "";

    memoryEditor.style.display = "none";
    memoryList.style.display = "";
}


// Save edited memory
async function saveMemory() {

    if (editingMemoryId === null) return;

    const newContent = memoryEditInput.value.trim();

    if (!newContent) {
        alert("Memory content cannot be empty.");
        memoryEditInput.focus();
        return;
    }

    saveMemoryButton.disabled = true;
    saveMemoryButton.textContent = "Saving...";

    try {

        const response = await fetch(`/memories/${editingMemoryId}`, {
            method: "PUT",

            headers: {
                "Content-Type": "application/json"
            },

            body: JSON.stringify({
                content: newContent,
                category: editMemoryCategory.value,
                importance: editMemoryImportance.value
            })
        });

        if (!response.ok) {
            throw new Error("Could not update memory");
        }

        closeMemoryEditor();

        await loadMemories();

    } catch (error) {

        console.error("Edit Memory Error:", error);

        alert("Unable to update this memory. Please try again.");

    } finally {

        saveMemoryButton.disabled = false;
        saveMemoryButton.textContent = "Save Changes";
    }
}


// Save button
saveMemoryButton.addEventListener("click", saveMemory);


// Cancel button
cancelMemoryButton.addEventListener("click", closeMemoryEditor);


// Delete an individual memory
async function deleteMemory(memoryId, button) {

    const confirmed = confirm(
        "Are you sure you want to delete this memory?"
    );

    if (!confirmed) return;

    button.disabled = true;
    button.textContent = "Deleting...";

    try {

        const response = await fetch(`/memories/${memoryId}`, {
            method: "DELETE"
        });

        if (!response.ok) {
            throw new Error("Could not delete memory");
        }

        await loadMemories();

    } catch (error) {

        console.error("Delete Memory Error:", error);

        alert("Unable to delete this memory. Please try again.");

        button.disabled = false;
        button.textContent = "Delete";
    }
}


// Create a memory manually
async function createMemory() {
    const content = newMemoryContent.value.trim();
    if (!content) {
        alert("Enter something for Nexus to remember.");
        newMemoryContent.focus();
        return;
    }

    addMemoryButton.disabled = true;
    addMemoryButton.textContent = "Adding...";
    try {
        const response = await fetch("/memories", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                content,
                category: newMemoryCategory.value,
                importance: newMemoryImportance.value
            })
        });
        if (!response.ok) throw new Error("Could not create memory");
        newMemoryContent.value = "";
        await loadMemories();
    } catch (error) {
        console.error("Create Memory Error:", error);
        alert("Unable to add this memory. Please try again.");
    } finally {
        addMemoryButton.disabled = false;
        addMemoryButton.textContent = "Add Memory";
    }
}


// Load suggestions waiting for approval
async function loadPendingMemories() {
    pendingMemoryList.innerHTML = "<p>Loading suggestions...</p>";
    try {
        const response = await fetch("/memory-suggestions");
        if (!response.ok) throw new Error("Could not load suggestions");
        const suggestions = await response.json();
        pendingMemoryList.innerHTML = "";

        if (!suggestions.length) {
            pendingMemoryList.innerHTML = `
                <div class="memory-empty">
                    <h3>No suggestions to review</h3>
                    <p>When Nexus notices something that may be useful to remember, it will appear here.</p>
                </div>`;
            return;
        }

        suggestions.forEach(suggestion => {
            const card = document.createElement("div");
            card.className = "memory-card pending-memory-card";
            card.innerHTML = `
                <div class="memory-card-header">
                    <span class="memory-category">${escapeHTML(suggestion.category)}</span>
                    <span class="memory-id">Awaiting approval</span>
                </div>
                <p class="memory-content">${escapeHTML(suggestion.content)}</p>
                <div class="memory-actions">
                    <select class="pending-importance">
                        <option value="normal">Normal importance</option>
                        <option value="important">Important</option>
                    </select>
                    <button class="approve-memory-btn" type="button">Approve</button>
                    <button class="dismiss-memory-btn" type="button">Dismiss</button>
                </div>`;
            const importance = card.querySelector(".pending-importance");
            card.querySelector(".approve-memory-btn").addEventListener("click", () => {
                approveSuggestion(suggestion.id, importance.value);
            });
            card.querySelector(".dismiss-memory-btn").addEventListener("click", () => {
                dismissSuggestion(suggestion.id);
            });
            pendingMemoryList.appendChild(card);
        });
    } catch (error) {
        console.error("Pending Memory Error:", error);
        pendingMemoryList.innerHTML = "<p>Unable to load memory suggestions.</p>";
    }
}


async function approveSuggestion(id, importance) {
    try {
        const response = await fetch(`/memory-suggestions/${id}/approve`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ importance })
        });
        if (!response.ok) throw new Error("Approval failed");
        await loadPendingMemories();
        await loadMemories();
    } catch (error) {
        console.error(error);
        alert("Unable to approve this suggestion.");
    }
}


async function dismissSuggestion(id) {
    if (!confirm("Dismiss this memory suggestion?")) return;
    try {
        const response = await fetch(`/memory-suggestions/${id}`, { method: "DELETE" });
        if (!response.ok) throw new Error("Dismissal failed");
        await loadPendingMemories();
    } catch (error) {
        console.error(error);
        alert("Unable to dismiss this suggestion.");
    }
}


async function loadMemorySettings() {
    try {
        const response = await fetch("/memory-settings");
        if (!response.ok) throw new Error("Could not load memory settings");
        const settings = await response.json();
        confirmationToggle.checked = settings.confirmation_enabled;
    } catch (error) {
        console.error("Memory Settings Error:", error);
    }
}


async function updateMemorySettings() {
    confirmationToggle.disabled = true;
    try {
        const response = await fetch("/memory-settings", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ enabled: confirmationToggle.checked })
        });
        if (!response.ok) throw new Error("Could not update setting");
    } catch (error) {
        console.error(error);
        alert("Unable to update memory confirmation setting.");
        confirmationToggle.checked = !confirmationToggle.checked;
    } finally {
        confirmationToggle.disabled = false;
    }
}


addMemoryButton.addEventListener("click", createMemory);
memorySearchInput.addEventListener("input", loadMemories);
memoryCategoryFilter.addEventListener("change", loadMemories);
memoryImportanceFilter.addEventListener("change", loadMemories);
confirmationToggle.addEventListener("change", updateMemorySettings);
refreshMemoriesButton.addEventListener("click", async () => {
    await loadMemories();
    await loadPendingMemories();
});


// Display messages
function addMessage(text, sender, contextSources = null) {

    chatArea.classList.add("has-messages");

    const message = document.createElement("div");
    message.className = `message ${sender}-message`;

    const label = document.createElement("div");
    label.className = "message-label";
    label.textContent = sender === "user" ? "You" : "Nexus";

    const content = document.createElement("div");
    content.className = "message-content";

    if (sender === "assistant") {

        content.innerHTML = renderMarkdown(text);

        content.querySelectorAll(".copy-code-btn").forEach(button => {

            button.addEventListener("click", () => {

                const code = button
                    .closest(".code-container")
                    .querySelector("code").textContent;

                copyText(code, button);
            });

        });

        const actions = document.createElement("div");
        actions.className = "message-actions";

        const copyResponseButton = document.createElement("button");
        copyResponseButton.className = "copy-response-btn";
        copyResponseButton.type = "button";
        copyResponseButton.textContent = "Copy response";

        copyResponseButton.addEventListener("click", () => {
            copyText(text, copyResponseButton);
        });

        actions.appendChild(copyResponseButton);

        message.appendChild(label);
        message.appendChild(content);

        // Show which saved context was used to help answer this message.
        if (contextSources) {
            const memorySources = contextSources.memories || [];
            const chatSources = contextSources.previous_chats || [];

            if (memorySources.length || chatSources.length) {
                const sourcePanel = document.createElement("details");
                sourcePanel.className = "context-sources";

                const sourceSummary = document.createElement("summary");
                sourceSummary.textContent =
                    `Context used: ${memorySources.length} memories · ${chatSources.length} earlier chats`;
                sourcePanel.appendChild(sourceSummary);

                const sourceList = document.createElement("div");
                sourceList.className = "context-source-list";

                memorySources.forEach(memory => {
                    const item = document.createElement("div");
                    item.className = "context-source-item";
                    const category = document.createElement("span");
                    category.className = "context-source-type";
                    category.textContent = `Memory · ${memory.category || "other"}`;
                    const detail = document.createElement("span");
                    detail.textContent = memory.content;
                    item.appendChild(category);
                    item.appendChild(detail);
                    sourceList.appendChild(item);
                });

                chatSources.forEach(chat => {
                    const item = document.createElement("div");
                    item.className = "context-source-item";
                    const category = document.createElement("span");
                    category.className = "context-source-type";
                    category.textContent = "Earlier conversation";
                    const detail = document.createElement("span");
                    detail.textContent = `${chat.title}: ${chat.excerpt}`;
                    item.appendChild(category);
                    item.appendChild(detail);
                    sourceList.appendChild(item);
                });

                sourcePanel.appendChild(sourceList);
                message.appendChild(sourcePanel);
            }
        }

        message.appendChild(actions);

    } else {

        content.textContent = text;

        message.appendChild(label);
        message.appendChild(content);
    }

    chatArea.appendChild(message);
    chatArea.scrollTop = chatArea.scrollHeight;
}


// Thinking animation
function showThinkingIndicator() {

    const message = document.createElement("div");
    message.className = "message assistant-message thinking-message";

    message.innerHTML = `
        <div class="message-label">Nexus</div>

        <div class="message-content thinking-content">
            <span>Nexus is thinking</span>

            <div class="thinking-dots">
                <span></span>
                <span></span>
                <span></span>
            </div>
        </div>
    `;

    chatArea.appendChild(message);
    chatArea.scrollTop = chatArea.scrollHeight;

    return message;
}


// Send message to backend
async function sendMessage() {

    const text = messageInput.value.trim();

    if (!text || sendButton.disabled) return;

    const welcome = chatArea.querySelector(".welcome-screen");

    if (welcome) {
        chatArea.innerHTML = "";
    }

    addMessage(text, "user");

    messageInput.value = "";
    sendButton.disabled = true;

    const thinkingIndicator = showThinkingIndicator();

    try {

        const response = await fetch("/chat", {
            method: "POST",

            headers: {
                "Content-Type": "application/json"
            },

            body: JSON.stringify({
                message: text,
                mode: activeMode,
                conversation_id: activeConversationId
            })
        });

        if (!response.ok) {
            throw new Error("Server error: " + response.status);
        }

        const data = await response.json();

        activeConversationId = data.conversation_id;

        thinkingIndicator.remove();

        addMessage(data.reply, "assistant", data.context_sources || null);

        loadConversations();

    } catch (error) {

        console.error("Nexus Error:", error);

        thinkingIndicator.remove();

        addMessage(
            "Sorry, I couldn't connect to Nexus AI. Please try again.",
            "assistant"
        );

    } finally {

        sendButton.disabled = false;
        messageInput.focus();

        chatArea.scrollTop = chatArea.scrollHeight;
    }
}


// Send button
sendButton.addEventListener("click", sendMessage);


// Enter to send, Shift + Enter for new line
messageInput.addEventListener("keydown", event => {

    if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        sendMessage();
    }

});


// New chat
newChatButton.addEventListener("click", () => {

    showChat();

    activeMode = "General Assistant";
    activeConversationId = null;

    chatArea.innerHTML = welcomeContent;
    chatArea.classList.remove("has-messages");

    messageInput.value = "";

    currentMode.textContent = activeMode;
    modeLabel.textContent = "General Mode";

    navItems.forEach(item => item.classList.remove("active"));
    navItems[0].classList.add("active");

    messageInput.focus();

    loadConversations();
});


// Load recent conversations
async function loadConversations() {

    const chatHistory = document.querySelector("#chat-history");

    try {

        const response = await fetch("/conversations");

        if (!response.ok) {
            throw new Error("Could not load conversations");
        }

        const conversations = await response.json();

        chatHistory.innerHTML = "";

        if (conversations.length === 0) {
            chatHistory.innerHTML = "<p>No conversations yet.</p>";
            return;
        }

        conversations.forEach(conversation => {

            const row = document.createElement("div");
            row.className = "history-chat-row";
            if (conversation.id === activeConversationId) {
                row.classList.add("active");
            }

            const openButton = document.createElement("button");
            openButton.type = "button";
            openButton.className = "history-chat-item";
            openButton.textContent = conversation.title || "New Chat";
            openButton.title = conversation.title || "New Chat";
            openButton.addEventListener("click", () => {
                loadConversation(conversation.id);
            });

            const actions = document.createElement("div");
            actions.className = "history-chat-actions";

            const pinButton = document.createElement("button");
            pinButton.type = "button";
            pinButton.className = "history-action-btn pin-chat-btn";
            pinButton.textContent = conversation.is_pinned ? "📌" : "⌖";
            pinButton.title = conversation.is_pinned ? "Unpin chat" : "Pin chat";
            pinButton.setAttribute("aria-label", pinButton.title);
            if (conversation.is_pinned) {
                pinButton.classList.add("is-pinned");
            }
            pinButton.addEventListener("click", async event => {
                event.stopPropagation();
                await toggleConversationPin(conversation.id);
            });

            const deleteButton = document.createElement("button");
            deleteButton.type = "button";
            deleteButton.className = "history-action-btn delete-chat-btn";
            deleteButton.textContent = "×";
            deleteButton.title = "Delete chat";
            deleteButton.setAttribute("aria-label", "Delete chat");
            deleteButton.addEventListener("click", async event => {
                event.stopPropagation();
                await removeConversation(conversation.id, conversation.title || "this chat");
            });

            actions.appendChild(pinButton);
            actions.appendChild(deleteButton);
            row.appendChild(openButton);
            row.appendChild(actions);
            chatHistory.appendChild(row);
        });

    } catch (error) {

        console.error("History Error:", error);
        chatHistory.innerHTML = "<p>Unable to load conversations.</p>";
    }
}


// Pin or unpin a conversation
async function toggleConversationPin(conversationId) {
    try {
        const response = await fetch(`/conversations/${conversationId}/pin`, {
            method: "PATCH"
        });

        if (!response.ok) {
            throw new Error("Could not update pinned chat");
        }

        await loadConversations();
    } catch (error) {
        console.error("Pin Chat Error:", error);
        alert("Unable to update this chat. Please try again.");
    }
}


// Delete a conversation after confirmation
async function removeConversation(conversationId, title) {
    if (!confirm(`Delete "${title}" and all its messages? This cannot be undone.`)) {
        return;
    }

    try {
        const response = await fetch(`/conversations/${conversationId}`, {
            method: "DELETE"
        });

        if (!response.ok) {
            throw new Error("Could not delete conversation");
        }

        if (conversationId === activeConversationId) {
            activeConversationId = null;
            activeMode = "General Assistant";
            chatArea.innerHTML = welcomeContent;
            chatArea.classList.remove("has-messages");
            currentMode.textContent = activeMode;
            modeLabel.textContent = "General Mode";
            navItems.forEach(item => item.classList.remove("active"));
            navItems[0].classList.add("active");
            showChat();
        }

        await loadConversations();
    } catch (error) {
        console.error("Delete Chat Error:", error);
        alert("Unable to delete this chat. Please try again.");
    }
}


// Open an existing conversation
async function loadConversation(conversationId) {

    try {

        const response = await fetch(`/conversations/${conversationId}`);

        if (!response.ok) {
            throw new Error("Could not load conversation");
        }

        const data = await response.json();

        showChat();

        activeConversationId = conversationId;
        activeMode = data.conversation.mode;

        currentMode.textContent = activeMode;
        modeLabel.textContent = activeMode;

        navItems.forEach(item => item.classList.remove("active"));

        const selectedModeIndex =
            activeMode === "Mentor Mode" ? 1 : 0;

        navItems[selectedModeIndex].classList.add("active");

        chatArea.innerHTML = "";
        chatArea.classList.add("has-messages");

        data.messages.forEach(message => {
            addMessage(message.content, message.role);
        });

        loadConversations();

    } catch (error) {

        console.error("Conversation Error:", error);
        alert("Unable to open this conversation.");
    }
}


// Load history when Nexus starts
loadConversations();
