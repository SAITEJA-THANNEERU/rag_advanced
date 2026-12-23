import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

interface Message {
  role: "user" | "assistant";
  content: string;
}

function generateSessionId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `session-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export default function App() {
  const [sessionId, setSessionId] = useState<string>(() => generateSessionId());
  const [messages, setMessages] = useState<Message[]>([]);
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const apiUrl =
    typeof window !== "undefined" ? window.location.origin : "http://127.0.0.1:3000";

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  async function handleClearChat() {
    setError(null);
    setStatusMessage(null);
    try {
      const response = await fetch(
        `/clear-history/${encodeURIComponent(sessionId)}`,
        { method: "DELETE" }
      );
      if (!response.ok) {
        const text = await response.text();
        throw new Error(text || `HTTP ${response.status}`);
      }
      setMessages([]);
      setSessionId(generateSessionId());
      setStatusMessage("Conversation cleared.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(`Could not clear chat: ${msg}`);
    }
  }

  async function sendQuestion() {
    const trimmed = question.trim();
    if (!trimmed || loading) return;

    setError(null);
    setStatusMessage(null);
    setMessages((prev) => [...prev, { role: "user", content: trimmed }]);
    setQuestion("");
    setLoading(true);

    try {
      const response = await fetch("/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          session_id: sessionId,
          question: trimmed,
        }),
      });

      if (!response.ok) {
        const text = await response.text();
        throw new Error(`Backend returned an error: ${text || response.statusText}`);
      }

      const data = (await response.json()) as { answer?: string };
      if (typeof data.answer !== "string") {
        throw new Error("Invalid response received from backend.");
      }

      setMessages((prev) => [...prev, { role: "assistant", content: data.answer! }]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Something went wrong.";
      setError(msg);
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void sendQuestion();
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void sendQuestion();
    }
  }

  return (
    <div className="app-shell">
      <aside className={`sidebar ${sidebarOpen ? "open" : "collapsed"}`}>
        <div className="sidebar-inner">
          <div className="sidebar-header">
            <h2>⚙️ Settings</h2>
            <button
              type="button"
              className="sidebar-toggle-inline"
              onClick={() => setSidebarOpen(false)}
              aria-label="Collapse sidebar"
            >
              ×
            </button>
          </div>

          <div className="sidebar-section">
            <p className="sidebar-label">
              <strong>Knowledge Base:</strong>
            </p>
            <div className="success-box">Company Policy Documents</div>
          </div>

          <hr className="divider" />

          <div className="sidebar-section">
            <p className="caption">Backend Connection</p>
            <pre className="code-box">{apiUrl}</pre>
          </div>

          <button
            type="button"
            className="primary-button full-width"
            onClick={() => void handleClearChat()}
          >
            🗑️ Clear Chat
          </button>

          {statusMessage && <div className="success-box mt-sm">{statusMessage}</div>}

          <hr className="divider" />

          <p className="caption">Powered by Express, Node.js, Supabase and Groq</p>
        </div>
      </aside>

      <main className="main-area">
        {!sidebarOpen && (
          <button
            type="button"
            className="sidebar-reopen"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open settings sidebar"
          >
            ⚙️
          </button>
        )}

        <div className="chat-container">
          <header className="page-header">
            <h1>🤖 Advanced RAG Chatbot</h1>
            <p className="subtitle">
              Ask questions about your company policy documents
            </p>
            <hr className="divider" />
          </header>

          <section className="messages-list" aria-live="polite">
            {messages.map((msg, idx) => (
              <div key={idx} className={`chat-message ${msg.role}`}>
                <div className="avatar" aria-hidden="true">
                  {msg.role === "user" ? "🧑" : "🤖"}
                </div>
                <div className="message-content">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>
                    {msg.content}
                  </ReactMarkdown>
                </div>
              </div>
            ))}

            {loading && (
              <div className="chat-message assistant loading-row">
                <div className="avatar" aria-hidden="true">
                  🤖
                </div>
                <div className="message-content spinner-text">
                  <span className="spinner" aria-hidden="true" />
                  <span>Searching documents and generating answer...</span>
                </div>
              </div>
            )}

            {error && (
              <div className="error-box" role="alert">
                {error}
              </div>
            )}

            <div ref={messagesEndRef} />
          </section>

          <form className="chat-input-form" onSubmit={handleSubmit}>
            <div className="chat-input-box">
              <textarea
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Ask something about company policies..."
                rows={1}
                disabled={loading}
              />
              <button
                type="submit"
                className="send-button"
                disabled={loading || !question.trim()}
                aria-label="Send message"
              >
                ➤
              </button>
            </div>
          </form>
        </div>
      </main>
    </div>
  );
}
