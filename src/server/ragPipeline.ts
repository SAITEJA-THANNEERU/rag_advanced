import { knowledgeBase } from "./knowledgeBase.js";
import { callGroqChat, isGroqConfigured, type LLMMessage } from "./groqClient.js";
import {
  INTENT_SYSTEM_PROMPT,
  CONTEXTUALIZE_SYSTEM_PROMPT,
  DOCUMENT_ANSWER_SYSTEM_PROMPT,
  HISTORY_ANSWER_SYSTEM_PROMPT,
  GENERAL_CONVERSATION_SYSTEM_PROMPT,
  buildLiveDataPrompt,
} from "./prompts.js";
import {
  getAuthorizedCount,
  getMachineCount,
  getMachineDetails,
  getProductionSummary,
  isSupabaseConnected,
  OPEN_WORK_ORDER_STATUSES,
  queryPaginatedListing,
  UNRESOLVED_INCIDENT_STATUSES,
  type TableFilters,
} from "./liveData.js";
import type { AuthenticatedUser, ChatMessage, DocumentChunk } from "./types.js";

const MAX_CHAT_HISTORY = 4;
const MAX_LIVE_DATA_CHARS = 8000;
const MAX_DOCUMENT_CONTEXT_CHARS = 6000;
const DEFAULT_LIST_LIMIT = 15;

const LIVE_DATA_TABLES = new Set([
  "machines",
  "production_records",
  "incidents",
  "maintenance_records",
  "work_orders",
  "spare_parts",
  "notifications",
  "data_quality_metrics",
  "sops",
]);

function safeJson(data: unknown): string {
  return JSON.stringify(data);
}

function getRecentHistory(history: ChatMessage[]): ChatMessage[] {
  return Array.isArray(history) ? history.slice(-MAX_CHAT_HISTORY) : [];
}

function extractMachineId(question: string): string | null {
  const match = question.toLowerCase().match(/\bm\d{3,}\b/);
  return match ? match[0].toUpperCase() : null;
}

function isCountQuestion(question: string): boolean {
  const q = question.toLowerCase();
  return [
    "how many",
    "count",
    "number of",
    "total number",
    "total count",
    "how much",
  ].some((t) => q.includes(t));
}

function isSummaryQuestion(question: string): boolean {
  const q = question.toLowerCase();
  return [
    "total",
    "overall",
    "summary",
    "summarize",
    "average",
    "average oee",
    "overall production",
    "production performance",
    "performance summary",
  ].some((t) => q.includes(t));
}

function isPersonalQuestion(question: string): boolean {
  const q = question.toLowerCase();
  const patterns = [
    /\bmy incidents?\b/,
    /\bincidents? (?:i|i've|i have) reported\b/,
    /\breported by me\b/,
    /\bmy reported incidents?\b/,
    /\bmy maintenance records?\b/,
    /\bmaintenance (?:assigned|allocated) to me\b/,
    /\bmy work orders?\b/,
    /\bwork orders? (?:assigned|allocated) to me\b/,
    /\bassigned to me\b/,
    /\bmy assigned tasks?\b/,
    /\bi reported\b/,
    /\bi created\b/,
  ];
  return patterns.some((p) => p.test(q));
}

function isUnresolvedQuestion(question: string): boolean {
  const q = question.toLowerCase();
  return ["unresolved", "investigating", "not resolved", "still open"].some((t) =>
    q.includes(t)
  );
}

function isOpenWorkOrderQuestion(question: string): boolean {
  const q = question.toLowerCase();
  return ["open", "pending", "outstanding", "in progress", "active work"].some(
    (t) => q.includes(t)
  );
}

function detectLiveDataTable(question: string): string | null {
  const q = question.toLowerCase();
  if (["work order", "work orders", "workorder", "workorders"].some((t) => q.includes(t))) {
    return "work_orders";
  }
  if (["incident", "incidents", "failure", "failures"].some((t) => q.includes(t))) {
    return "incidents";
  }
  if (["maintenance", "maintain", "servicing", "service records"].some((t) => q.includes(t))) {
    return "maintenance_records";
  }
  if (
    ["production", "produced", "output", "defects", "defective units", "downtime", "cycle time"].some(
      (t) => q.includes(t)
    )
  ) {
    return "production_records";
  }
  if (["spare part", "spare parts", "inventory", "stock", "reorder"].some((t) => q.includes(t))) {
    return "spare_parts";
  }
  if (["notification", "notifications", "alerts"].some((t) => q.includes(t))) {
    return "notifications";
  }
  if (
    ["data quality", "sensor quality", "data completeness", "sensor metrics"].some((t) =>
      q.includes(t)
    )
  ) {
    return "data_quality_metrics";
  }
  if (q.includes("sop")) {
    return "sops";
  }
  if (["machine", "machines", "equipment"].some((t) => q.includes(t)) || extractMachineId(q)) {
    return "machines";
  }
  return null;
}

function classifyIntentHeuristic(question: string): "DOCUMENT" | "LIVE_DATA" | "HISTORY" | "GENERAL" {
  const q = question.toLowerCase().trim();

  // History queries
  if (
    /\b(last question|previous question|earlier|repeat your|what did i ask|what did you say|what did you explain)\b/.test(
      q
    )
  ) {
    return "HISTORY";
  }

  // Personal operational queries are always LIVE_DATA
  if (isPersonalQuestion(q)) {
    return "LIVE_DATA";
  }

  // Restricted programming / unrelated technical topics -> GENERAL
  if (
    /\b(python|javascript|typescript|java|react|sql query|write code|coding|algorithm|data structure|machine learning|web development)\b/.test(
      q
    ) &&
    !/\bfactoryops\b/.test(q)
  ) {
    return "GENERAL";
  }

  // Simple greetings / small talk
  if (
    /^(hi|hello|hey|good morning|good afternoon|good evening|thanks|thank you|bye|goodbye|how are you)[!.?]*$/.test(
      q
    )
  ) {
    return "GENERAL";
  }

  // Current / real-time database queries -> LIVE_DATA
  if (
    (extractMachineId(q) && /\b(temperature|vibration|pressure|speed|health|status|oee|current)\b/.test(q)) ||
    /\b(currently|right now|live|open work orders|pending work orders|unresolved incidents|low stock|below minimum stock|how many machines|list all machine|units were produced today|current number of)\b/.test(
      q
    )
  ) {
    return "LIVE_DATA";
  }

  return "DOCUMENT";
}

function isRateLimitError(error: unknown): boolean {
  const message = String(error).toLowerCase();
  return [
    "413",
    "429",
    "rate_limit",
    "rate limit",
    "request too large",
    "tokens per minute",
    "tpm",
    "context length",
    "maximum context",
    "too many tokens",
  ].some((indicator) => message.includes(indicator));
}

function enforcePayloadTokenBudget(data: unknown): unknown | null {
  if (data === null || data === undefined) return null;
  if (safeJson(data).length <= MAX_LIVE_DATA_CHARS) return data;
  if (typeof data !== "object" || !("records" in data)) return null;

  const compact = { ...(data as Record<string, unknown>) };
  const records = Array.isArray(compact.records) ? [...compact.records] : [];
  while (records.length > 0) {
    compact.records = records;
    if (safeJson(compact).length <= MAX_LIVE_DATA_CHARS) return compact;
    records.pop();
  }
  compact.records = [];
  if (safeJson(compact).length <= MAX_LIVE_DATA_CHARS) return compact;
  return null;
}

function buildDeterministicFallbackAnswer(data: unknown, table: string): string {
  if (data === null || data === undefined) {
    return "No matching live records were found.";
  }

  if (typeof data === "object" && !Array.isArray(data)) {
    const obj = data as Record<string, unknown>;
    if (Array.isArray(obj.records)) {
      const records = obj.records as Record<string, unknown>[];
      const total = obj.total_authorized_records ?? records.length;
      const returned = obj.returned_records_count ?? records.length;

      const lines = [
        `Total authorized ${table.replace(/_/g, " ")}: ${total}.`,
        `Records displayed: ${returned}.`,
      ];

      if (obj.is_limited) {
        lines.push("This is a limited listing, not the complete dataset.");
      }

      for (const record of records.slice(0, 10)) {
        const identifier =
          record.machine_id ??
          record.incident_id ??
          record.work_order_id ??
          record.maintenance_id ??
          record.production_id ??
          record.part_number ??
          record.sop_id ??
          record.title ??
          "Record";
        const status = record.status ? ` | Status: ${record.status}` : "";
        lines.push(`- ${String(identifier)}${status}`);
      }

      return lines.join("\n");
    }

    return `FactoryOps ${table.replace(/_/g, " ")} information:\n\`\`\`json\n${JSON.stringify(
      data,
      null,
      2
    )}\n\`\`\``;
  }

  return String(data);
}

function buildDeterministicDocumentAnswer(
  question: string,
  documents: DocumentChunk[]
): string {
  if (documents.length === 0) {
    return "I couldn't find relevant information in the FactoryOps knowledge base to answer this question.";
  }

  const lines: string[] = [
    `Based on the FactoryOps knowledge base for **"${question}"**:`,
    "",
  ];

  for (const doc of documents.slice(0, 3)) {
    const heading = [doc.metadata.subsection, doc.metadata.topic]
      .filter(Boolean)
      .join(" — ");
    const label = heading
      ? `${doc.metadata.source} (${heading})`
      : doc.metadata.source;

    const preview =
      doc.pageContent.length > 900
        ? `${doc.pageContent.slice(0, 900).trim()}...`
        : doc.pageContent.trim();

    lines.push(`### Source: \`${label}\``);
    lines.push(preview);
    lines.push("");
  }

  lines.push(
    "_Configure `GROQ_API_KEY` in `.env` to enable Groq LLM answer synthesis over these retrieved sections._"
  );

  return lines.join("\n");
}

function buildDeterministicHistoryAnswer(
  question: string,
  history: ChatMessage[]
): string {
  if (history.length === 0) {
    return "There is no previous conversation history in this session yet.";
  }
  const q = question.toLowerCase();
  if (q.includes("question") || q.includes("ask")) {
    const lastUser = [...history].reverse().find((m) => m.role === "user");
    return lastUser
      ? `Your last question was: "${lastUser.content}"`
      : "I couldn't find a previous user question in this session.";
  }
  const lastAssistant = [...history].reverse().find((m) => m.role === "assistant");
  return lastAssistant
    ? `Earlier, I answered:\n\n${lastAssistant.content}`
    : "I haven't answered a previous question in this session yet.";
}

function buildDeterministicGeneralAnswer(question: string): string {
  const q = question.toLowerCase().trim();
  if (
    /\b(python|javascript|typescript|java|react|sql query|write code|coding|algorithm|data structure|machine learning|web development)\b/.test(
      q
    )
  ) {
    return "I'm sorry, I can only assist with FactoryOps-related information and general non-technical questions.";
  }
  if (/^(thanks|thank you)/.test(q)) {
    return "You're welcome! Let me know if you have any other questions about FactoryOps.";
  }
  if (/^(bye|goodbye)/.test(q)) {
    return "Goodbye! Feel free to return whenever you need help with FactoryOps.";
  }
  if (/^(hi|hello|hey|good morning|good afternoon|good evening)/.test(q)) {
    return "Hello! I'm the FactoryOps AI Assistant. Ask me about machine documentation, maintenance guidelines, safety procedures, work orders, user roles, or KPIs.";
  }
  return "I'm the FactoryOps AI Assistant. Ask me anything about FactoryOps policies, SOPs, maintenance guidelines, safety procedures, or roles and permissions.";
}

async function contextualizeQuestion(
  question: string,
  history: ChatMessage[]
): Promise<string> {
  if (history.length === 0 || !isGroqConfigured()) {
    return question;
  }

  try {
    const messages: LLMMessage[] = [
      { role: "system", content: CONTEXTUALIZE_SYSTEM_PROMPT },
      ...history.map((m) => ({ role: m.role, content: m.content })),
      { role: "user", content: question },
    ];
    const result = await callGroqChat(messages, 0);
    return result.trim() || question;
  } catch {
    return question;
  }
}

function validateLiveDataRequest(
  user: AuthenticatedUser,
  selectedTable: string,
  question: string
): { userId: string; role: string; queryScope: string } {
  if (!user || !user.user_id || !user.role) {
    throw new Error("PermissionError: Invalid authenticated user.");
  }
  if (user.query_scope !== "GENERAL" && user.query_scope !== "PERSONAL") {
    throw new Error("PermissionError: Invalid query scope.");
  }
  if (!LIVE_DATA_TABLES.has(selectedTable)) {
    throw new Error("PermissionError: Invalid operational table.");
  }

  if (isPersonalQuestion(question) && user.query_scope !== "PERSONAL") {
    throw new Error(
      "PermissionError: Your authenticated session does not have PERSONAL query scope. Refresh your session with the appropriate authorized scope."
    );
  }

  if (user.query_scope === "PERSONAL") {
    const supported = new Set(["incidents"]);
    if (user.role === "TECHNICIAN") {
      supported.add("maintenance_records");
      supported.add("work_orders");
    }
    if (!supported.has(selectedTable)) {
      throw new Error(
        "PermissionError: Your current session is restricted to personal operational records."
      );
    }
  }

  return {
    userId: user.user_id,
    role: user.role,
    queryScope: user.query_scope,
  };
}

async function retrieveDocuments(
  question: string,
  history: ChatMessage[]
): Promise<string> {
  const standaloneQuestion = await contextualizeQuestion(question, history);
  const documents = knowledgeBase.search(standaloneQuestion, 5);

  if (documents.length === 0) {
    return "I couldn't find relevant information in the FactoryOps knowledge base to answer this question.";
  }

  if (!isGroqConfigured()) {
    return buildDeterministicDocumentAnswer(standaloneQuestion, documents);
  }

  const contextParts: string[] = [];
  let currentLength = 0;

  for (let i = 0; i < documents.length; i++) {
    const doc = documents[i];
    const remaining = MAX_DOCUMENT_CONTEXT_CHARS - currentLength;
    if (remaining <= 0) break;

    let section = `Document ${i + 1}\nSource: ${doc.metadata.source}\nContent:\n${doc.pageContent}`;
    if (section.length > remaining) {
      section = section.slice(0, remaining);
    }
    contextParts.push(section);
    currentLength += section.length;
  }

  const context = contextParts.join("\n\n");

  try {
    return await callGroqChat([
      { role: "system", content: DOCUMENT_ANSWER_SYSTEM_PROMPT(context) },
      { role: "user", content: standaloneQuestion },
    ]);
  } catch (error) {
    console.error("Groq document generation failed, falling back:", error);
    return buildDeterministicDocumentAnswer(standaloneQuestion, documents);
  }
}

async function retrieveLiveData(
  question: string,
  history: ChatMessage[],
  user: AuthenticatedUser
): Promise<string> {
  if (!isSupabaseConnected()) {
    return (
      "Live operational database queries require Supabase credentials " +
      "(`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`), which are not currently configured. " +
      "You can still ask questions about the FactoryOps knowledge base documents."
    );
  }

  const standaloneQuestion = await contextualizeQuestion(question, history);
  const questionLower = standaloneQuestion.toLowerCase();

  try {
    const selectedTable = detectLiveDataTable(standaloneQuestion);
    const machineId = extractMachineId(standaloneQuestion);

    if (!selectedTable) {
      return "I couldn't identify the FactoryOps operational data required for this question.";
    }

    const { role, queryScope } = validateLiveDataRequest(
      user,
      selectedTable,
      standaloneQuestion
    );

    let data: unknown = null;

    if (selectedTable === "machines") {
      if (machineId) {
        data = await getMachineDetails(user, machineId);
        if (!data) return "No matching machine was found.";
      } else if (isCountQuestion(questionLower)) {
        data = { total_machines: await getMachineCount(user) };
      } else {
        data = await queryPaginatedListing(user, "machines", undefined, 25);
      }
    } else if (selectedTable === "production_records") {
      const filters: TableFilters = {};
      if (machineId) filters.machine_id = machineId;
      if (isSummaryQuestion(questionLower) || isCountQuestion(questionLower)) {
        data = await getProductionSummary(
          user,
          Object.keys(filters).length ? filters : undefined
        );
      } else {
        data = await queryPaginatedListing(
          user,
          "production_records",
          Object.keys(filters).length ? filters : undefined,
          DEFAULT_LIST_LIMIT
        );
      }
    } else if (selectedTable === "incidents") {
      const filters: TableFilters = {};
      if (isUnresolvedQuestion(questionLower)) {
        filters.status = UNRESOLVED_INCIDENT_STATUSES;
      }
      if (isCountQuestion(questionLower)) {
        data = {
          total_incidents: await getAuthorizedCount(
            user,
            "incidents",
            Object.keys(filters).length ? filters : undefined
          ),
        };
      } else {
        data = await queryPaginatedListing(
          user,
          "incidents",
          Object.keys(filters).length ? filters : undefined,
          DEFAULT_LIST_LIMIT
        );
      }
    } else if (selectedTable === "maintenance_records") {
      if (isCountQuestion(questionLower)) {
        data = {
          total_maintenance_records: await getAuthorizedCount(
            user,
            "maintenance_records"
          ),
        };
      } else {
        data = await queryPaginatedListing(
          user,
          "maintenance_records",
          undefined,
          DEFAULT_LIST_LIMIT
        );
      }
    } else if (selectedTable === "work_orders") {
      const filters: TableFilters = isOpenWorkOrderQuestion(questionLower)
        ? { status: OPEN_WORK_ORDER_STATUSES }
        : {};
      if (isCountQuestion(questionLower)) {
        data = {
          total_work_orders: await getAuthorizedCount(
            user,
            "work_orders",
            Object.keys(filters).length ? filters : undefined
          ),
        };
      } else {
        data = await queryPaginatedListing(
          user,
          "work_orders",
          Object.keys(filters).length ? filters : undefined,
          DEFAULT_LIST_LIMIT
        );
      }
    } else if (selectedTable === "spare_parts") {
      data = await queryPaginatedListing(user, "spare_parts", undefined, 25);
    } else {
      data = await queryPaginatedListing(
        user,
        selectedTable,
        undefined,
        DEFAULT_LIST_LIMIT
      );
    }

    if (data === null || (Array.isArray(data) && data.length === 0)) {
      return "No matching live records were found.";
    }

    const optimizedData = enforcePayloadTokenBudget(data);
    if (optimizedData === null || !isGroqConfigured()) {
      return buildDeterministicFallbackAnswer(
        optimizedData ?? data,
        selectedTable
      );
    }

    const prompt = buildLiveDataPrompt({
      selectedTable,
      role,
      queryScope,
      question: standaloneQuestion,
      databaseContext: safeJson(optimizedData),
    });

    try {
      return await callGroqChat([{ role: "user", content: prompt }], 0);
    } catch (llmError) {
      if (isRateLimitError(llmError)) {
        return buildDeterministicFallbackAnswer(optimizedData, selectedTable);
      }
      return buildDeterministicFallbackAnswer(optimizedData, selectedTable);
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.startsWith("PermissionError:")) {
      return `You don't have permission to access this operational information. ${msg.replace("PermissionError:", "").trim()}`;
    }
    console.error("Live data retrieval error:", msg);
    return "Unable to retrieve live FactoryOps data at the moment. Please try again.";
  }
}

export async function runRagPipeline(params: {
  question: string;
  chatHistory: ChatMessage[];
  user: AuthenticatedUser;
}): Promise<string> {
  const history = getRecentHistory(params.chatHistory);
  let intent: string;

  if (isGroqConfigured()) {
    try {
      const messages: LLMMessage[] = [
        { role: "system", content: INTENT_SYSTEM_PROMPT },
        ...history.map((m) => ({ role: m.role, content: m.content })),
        { role: "user", content: params.question },
      ];
      intent = (await callGroqChat(messages, 0)).trim().toUpperCase();
    } catch {
      intent = classifyIntentHeuristic(params.question);
    }
  } else {
    intent = classifyIntentHeuristic(params.question);
  }

  if (intent === "DOCUMENT") {
    return retrieveDocuments(params.question, history);
  }

  if (intent === "LIVE_DATA") {
    return retrieveLiveData(params.question, history, params.user);
  }

  if (intent === "HISTORY") {
    if (isGroqConfigured()) {
      try {
        return await callGroqChat([
          { role: "system", content: HISTORY_ANSWER_SYSTEM_PROMPT },
          ...history.map((m) => ({ role: m.role, content: m.content })),
          { role: "user", content: params.question },
        ]);
      } catch {
        return buildDeterministicHistoryAnswer(params.question, history);
      }
    }
    return buildDeterministicHistoryAnswer(params.question, history);
  }

  if (isGroqConfigured()) {
    try {
      return await callGroqChat([
        { role: "system", content: GENERAL_CONVERSATION_SYSTEM_PROMPT },
        ...history.map((m) => ({ role: m.role, content: m.content })),
        { role: "user", content: params.question },
      ]);
    } catch {
      return buildDeterministicGeneralAnswer(params.question);
    }
  }
  return buildDeterministicGeneralAnswer(params.question);
}
