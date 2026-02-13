import fs from "node:fs";
import path from "node:path";
import type { ConversationRecord } from "./types.js";

/**
 * Append-only JSONL store for conversation records.
 * Each line is a JSON object representing a conversation event.
 */
export class ConversationStore {
  private filePath: string;

  constructor(storePath: string) {
    this.filePath = storePath.endsWith(".jsonl")
      ? storePath
      : path.join(storePath, "conversations.jsonl");

    // Ensure directory exists
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  /** Append a conversation record to the store */
  append(record: ConversationRecord): void {
    const line = JSON.stringify(record) + "\n";
    fs.appendFileSync(this.filePath, line, "utf8");
  }

  /** Read all records from the store */
  readAll(): ConversationRecord[] {
    if (!fs.existsSync(this.filePath)) {
      return [];
    }

    const content = fs.readFileSync(this.filePath, "utf8");
    return content
      .split("\n")
      .filter(Boolean)
      .map((line) => {
        try {
          return JSON.parse(line) as ConversationRecord;
        } catch {
          return null;
        }
      })
      .filter((r): r is ConversationRecord => r !== null);
  }

  /** Find the latest record for a conversation ID */
  findLatest(conversationId: string): ConversationRecord | undefined {
    const records = this.readAll();
    // Records are appended chronologically, so last match is latest
    for (let i = records.length - 1; i >= 0; i--) {
      if (records[i].conversationId === conversationId) {
        return records[i];
      }
    }
    return undefined;
  }

  /** Get all active conversations (latest record per ID with status=active) */
  getActive(): ConversationRecord[] {
    const records = this.readAll();
    const latest = new Map<string, ConversationRecord>();

    for (const record of records) {
      latest.set(record.conversationId, record);
    }

    return Array.from(latest.values()).filter((r) => r.status === "active");
  }
}
