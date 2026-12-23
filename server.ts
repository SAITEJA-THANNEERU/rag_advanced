import express, { type Request, type Response } from "express";
import cors from "cors";
import path from "node:path";
import dotenv from "dotenv";
import { verifyToken, type AuthenticatedRequest } from "./src/server/auth.js";
import { runRagPipeline } from "./src/server/ragPipeline.js";
import { knowledgeBase } from "./src/server/knowledgeBase.js";
import { isSupabaseConnected } from "./src/server/liveData.js";
import { isGroqConfigured } from "./src/server/groqClient.js";
import type { ChatMessage } from "./src/server/types.js";

dotenv.config();

const PORT = 3000;
const HOST = "0.0.0.0";

const app = express();

app.use(
  cors({
    origin: "*",
    credentials: false,
    methods: ["GET", "POST", "DELETE"],
    allowedHeaders: ["Authorization", "Content-Type"],
  })
);
app.use(express.json({ limit: "1mb" }));

// In-memory conversation history isolated by user_id:session_id
const store = new Map<string, ChatMessage[]>();

// API info endpoint (mirrors GET / in api.py)
app.get("/api", (_req: Request, res: Response) => {
  res.json({
    message: "FactoryOps RAG API is running",
    documents_loaded: knowledgeBase.getDocumentFiles().length,
    chunks_indexed: knowledgeBase.getChunkCount(),
    groq_configured: isGroqConfigured(),
    supabase_connected: isSupabaseConnected(),
  });
});

// Health endpoint (mirrors GET /health in api.py)
app.get("/health", (_req: Request, res: Response) => {
  res.json({ status: "healthy" });
});

// Authenticated chat endpoint (mirrors POST /chat in api.py)
app.post("/chat", verifyToken, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const body = req.body as { session_id?: unknown; question?: unknown };
    const sessionId = typeof body?.session_id === "string" ? body.session_id.trim() : "";
    const question = typeof body?.question === "string" ? body.question.trim() : "";

    if (!sessionId || sessionId.length > 128) {
      res.status(400).json({ detail: "Invalid session_id" });
      return;
    }

    if (!question) {
      res.status(400).json({ detail: "Question cannot be empty" });
      return;
    }

    if (question.length > 5000) {
      res.status(400).json({ detail: "Question is too long" });
      return;
    }

    const user = req.user;
    if (!user || !user.user_id || !user.role) {
      res.status(403).json({ detail: "Invalid authenticated user" });
      return;
    }

    if (user.role !== "SUPER_ADMIN" && !user.factory_id) {
      res.status(403).json({ detail: "Factory assignment required" });
      return;
    }

    const sessionKey = `${user.user_id}:${sessionId}`;
    const chatHistory = store.get(sessionKey) ?? [];
    if (!store.has(sessionKey)) {
      store.set(sessionKey, chatHistory);
    }

    const answer = await runRagPipeline({
      question,
      chatHistory: chatHistory.slice(-10),
      user,
    });

    chatHistory.push({ role: "user", content: question });
    chatHistory.push({ role: "assistant", content: answer });

    res.json({
      session_id: sessionId,
      question,
      answer,
    });
  } catch (error) {
    console.error("Error processing chat request:", error);
    res.status(500).json({ detail: "Error processing your question" });
  }
});

// Clear chat history endpoint (mirrors DELETE /clear-history/{session_id} in api.py)
app.delete(
  "/clear-history/:session_id",
  verifyToken,
  (req: AuthenticatedRequest, res: Response) => {
    const user = req.user;
    const rawSessionId = req.params.session_id;
    const sessionId = Array.isArray(rawSessionId) ? rawSessionId[0] : rawSessionId;

    if (!user) {
      res.status(401).json({ detail: "Missing authorization token" });
      return;
    }

    const sessionKey = `${user.user_id}:${sessionId}`;
    store.delete(sessionKey);

    res.json({ message: "Chat history cleared successfully" });
  }
);

async function startServer() {
  const isProd = process.env.NODE_ENV === "production";

  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true, host: HOST, port: PORT, allowedHosts: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("/{*splat}", (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`FactoryOps RAG server listening on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
