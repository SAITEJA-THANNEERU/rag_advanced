import fs from "node:fs";
import path from "node:path";
import type { DocumentChunk } from "./types.js";

const DATA_DIR = path.resolve(process.cwd(), "data/factoryops");
const CHUNK_SIZE = 1800;
const CHUNK_OVERLAP = 270;
const FACTORY_ID = "FAC-001";

const ALLOWED_ROLES = [
  "SUPER_ADMIN",
  "ADMIN",
  "MANAGER_SUPERVISOR",
  "PRODUCTION_PLANNER",
  "TECHNICIAN",
];

const STOP_WORDS = new Set([
  "a", "an", "the", "and", "or", "but", "if", "then", "else", "when", "at",
  "by", "for", "with", "about", "against", "between", "into", "through",
  "during", "before", "after", "above", "below", "to", "from", "up", "down",
  "in", "out", "on", "off", "over", "under", "again", "further", "once",
  "is", "are", "was", "were", "be", "been", "being", "have", "has", "had",
  "do", "does", "did", "can", "could", "should", "would", "will", "shall",
  "may", "might", "must", "what", "which", "who", "whom", "this", "that",
  "these", "those", "how", "why", "where", "of", "as", "it", "its", "me",
  "my", "you", "your", "we", "our", "they", "their", "tell", "explain",
  "show", "give", "list",
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, " ")
    .split(/\s+/)
    .filter((token) => token.length > 1 && !STOP_WORDS.has(token));
}

function splitMarkdownByHeaders(content: string): Array<{
  content: string;
  section?: string;
  subsection?: string;
  topic?: string;
}> {
  const lines = content.split(/\r?\n/);
  const sections: Array<{
    content: string;
    section?: string;
    subsection?: string;
    topic?: string;
  }> = [];

  let currentSection: string | undefined;
  let currentSubsection: string | undefined;
  let currentTopic: string | undefined;
  let buffer: string[] = [];

  const flush = () => {
    const text = buffer.join("\n").trim();
    if (text) {
      sections.push({
        content: text,
        section: currentSection,
        subsection: currentSubsection,
        topic: currentTopic,
      });
    }
    buffer = [];
  };

  for (const line of lines) {
    if (/^#\s+/.test(line)) {
      flush();
      currentSection = line.replace(/^#\s+/, "").trim();
      currentSubsection = undefined;
      currentTopic = undefined;
      buffer.push(line);
    } else if (/^##\s+/.test(line)) {
      flush();
      currentSubsection = line.replace(/^##\s+/, "").trim();
      currentTopic = undefined;
      buffer.push(line);
    } else if (/^###\s+/.test(line)) {
      flush();
      currentTopic = line.replace(/^###\s+/, "").trim();
      buffer.push(line);
    } else {
      buffer.push(line);
    }
  }

  flush();
  return sections;
}

function splitTextWithOverlap(
  text: string,
  chunkSize: number,
  chunkOverlap: number
): Array<{ text: string; startIndex: number }> {
  if (text.length <= chunkSize) {
    return [{ text, startIndex: 0 }];
  }

  const results: Array<{ text: string; startIndex: number }> = [];
  let start = 0;

  while (start < text.length) {
    let end = Math.min(start + chunkSize, text.length);

    if (end < text.length) {
      const slice = text.slice(start, end);
      const breakIdx = Math.max(
        slice.lastIndexOf("\n\n"),
        slice.lastIndexOf("\n"),
        slice.lastIndexOf(". "),
        slice.lastIndexOf(" ")
      );
      if (breakIdx > chunkSize * 0.4) {
        end = start + breakIdx + 1;
      }
    }

    const chunkText = text.slice(start, end).trim();
    if (chunkText) {
      results.push({ text: chunkText, startIndex: start });
    }

    if (end >= text.length) break;
    start = Math.max(end - chunkOverlap, start + 1);
  }

  return results;
}

class LocalKnowledgeBase {
  private chunks: DocumentChunk[] = [];
  private termFrequencies: Map<string, number>[] = [];
  private docLengths: number[] = [];
  private docFreq: Map<string, number> = new Map();
  private avgDocLength = 0;
  private loadedFiles: string[] = [];

  constructor() {
    this.load();
  }

  public getDocumentFiles(): string[] {
    return [...this.loadedFiles];
  }

  public getChunkCount(): number {
    return this.chunks.length;
  }

  private load(): void {
    if (!fs.existsSync(DATA_DIR)) {
      console.warn(`[KnowledgeBase] Directory not found: ${DATA_DIR}`);
      return;
    }

    const files = fs
      .readdirSync(DATA_DIR)
      .filter((f) => f.endsWith(".md"))
      .sort();

    let chunkCounter = 0;

    for (const fileName of files) {
      const fullPath = path.join(DATA_DIR, fileName);
      const content = fs.readFileSync(fullPath, "utf-8");
      if (!content.trim()) continue;

      this.loadedFiles.push(fileName);
      const docId = path.basename(fileName, ".md");
      const sections = splitMarkdownByHeaders(content);

      for (const section of sections) {
        const bodyOnly = section.content
          .split(/\r?\n/)
          .filter((line) => !/^#{1,6}\s+/.test(line.trim()))
          .join("\n")
          .trim();
        if (bodyOnly.length < 20) continue;

        const subChunks = splitTextWithOverlap(
          section.content,
          CHUNK_SIZE,
          CHUNK_OVERLAP
        );

        for (const sub of subChunks) {
          const safetyCritical =
            fileName.toLowerCase().includes("safety") ||
            (section.subsection ?? "").toLowerCase().includes("safety") ||
            (section.topic ?? "").toLowerCase().includes("safety");

          this.chunks.push({
            id: `${docId}-${chunkCounter++}`,
            pageContent: sub.text,
            metadata: {
              source: fileName,
              doc_id: docId,
              corpus: "factoryops",
              factory_id: FACTORY_ID,
              section: section.section,
              subsection: section.subsection,
              topic: section.topic,
              allowed_roles: ALLOWED_ROLES,
              verification_status: "SEE_SOURCE_DOCUMENT",
              safety_critical: safetyCritical,
              start_index: sub.startIndex,
            },
          });
        }
      }
    }

    // Build BM25 index over chunks
    let totalLen = 0;
    for (const chunk of this.chunks) {
      const headerBoostText = [
        chunk.metadata.doc_id.replace(/_/g, " "),
        chunk.metadata.section ?? "",
        chunk.metadata.subsection ?? "",
        chunk.metadata.topic ?? "",
      ].join(" ");

      const tokens = tokenize(`${headerBoostText} ${headerBoostText} ${chunk.pageContent}`);
      const tf = new Map<string, number>();
      for (const token of tokens) {
        tf.set(token, (tf.get(token) ?? 0) + 1);
      }
      this.termFrequencies.push(tf);
      this.docLengths.push(tokens.length);
      totalLen += tokens.length;

      for (const term of tf.keys()) {
        this.docFreq.set(term, (this.docFreq.get(term) ?? 0) + 1);
      }
    }

    this.avgDocLength =
      this.chunks.length > 0 ? totalLen / this.chunks.length : 1;

    console.log(
      `[KnowledgeBase] Loaded ${this.loadedFiles.length} documents (${this.chunks.length} chunks) from data/factoryops.`
    );
  }

  public search(query: string, k = 5): DocumentChunk[] {
    if (this.chunks.length === 0) return [];

    const queryTokens = tokenize(query);
    if (queryTokens.length === 0) return [];

    const N = this.chunks.length;
    const k1 = 1.5;
    const b = 0.75;
    const queryLower = query.toLowerCase();

    const scored: Array<{ chunk: DocumentChunk; score: number }> = [];

    for (let i = 0; i < N; i++) {
      const tf = this.termFrequencies[i];
      const dl = this.docLengths[i];
      let score = 0;

      for (const term of queryTokens) {
        const freq = tf.get(term) ?? 0;
        if (freq === 0) continue;

        const df = this.docFreq.get(term) ?? 0;
        const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
        const numerator = freq * (k1 + 1);
        const denominator = freq + k1 * (1 - b + b * (dl / this.avgDocLength));
        score += idf * (numerator / denominator);
      }

      // Bonus for exact phrase match in heading or body
      const chunk = this.chunks[i];
      const heading = `${chunk.metadata.subsection ?? ""} ${chunk.metadata.topic ?? ""}`.toLowerCase();
      if (heading && queryLower.length > 3 && heading.includes(queryLower)) {
        score += 3.0;
      }

      if (score > 0) {
        scored.push({
          chunk: {
            ...chunk,
            metadata: {
              ...chunk.metadata,
              score: Number(score.toFixed(4)),
            },
          },
          score,
        });
      }
    }

    scored.sort((a, bScore) => bScore.score - a.score);
    return scored.slice(0, k).map((item) => item.chunk);
  }
}

export const knowledgeBase = new LocalKnowledgeBase();
