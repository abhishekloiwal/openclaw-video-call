import os from "node:os";
import path from "node:path";
import { TavusClient } from "./tavus-client.js";
import { ConversationStore } from "./store.js";
import type { VideoCallConfig } from "./config.js";
import type {
  ConversationRecord,
  StartConversationParams,
  StartConversationResult,
  EndConversationResult,
  TavusTranscriptMessage,
} from "./types.js";

type Logger = {
  info: (message: string) => void;
  warn: (message: string) => void;
  error: (message: string) => void;
};

export class ConversationManager {
  private client: TavusClient;
  private store: ConversationStore;
  private config: VideoCallConfig;
  private logger: Logger;

  constructor(params: {
    config: VideoCallConfig;
    logger: Logger;
  }) {
    this.config = params.config;
    this.logger = params.logger;
    this.client = new TavusClient(this.config.tavusApiKey!);

    const storePath = this.config.store?.trim()
      ? this.config.store
      : path.join(os.homedir(), ".openclaw", "video-calls");
    this.store = new ConversationStore(storePath);
  }

  /** Start a new Tavus video conversation */
  async startConversation(params: StartConversationParams): Promise<StartConversationResult> {
    const personaId = params.personaId ?? this.config.defaultPersonaId;
    const replicaId = params.replicaId ?? this.config.defaultReplicaId;

    if (!personaId) {
      return { success: false, error: "No persona ID provided and no default configured" };
    }
    if (!replicaId) {
      return { success: false, error: "No replica ID provided and no default configured" };
    }

    try {
      const result = await this.client.createConversation({
        persona_id: personaId,
        replica_id: replicaId,
        conversation_name: params.name,
        conversational_context: params.context,
        custom_greeting: params.greeting,
        properties: {
          max_call_duration: this.config.defaults.maxCallDuration,
          enable_recording: this.config.defaults.enableRecording,
          enable_closed_captions: this.config.defaults.enableClosedCaptions,
          language: this.config.defaults.language,
        },
      });

      // Persist to store
      const record: ConversationRecord = {
        conversationId: result.conversation_id,
        conversationUrl: result.conversation_url,
        personaId,
        replicaId,
        agentId: this.config.agentId,
        status: "active",
        context: params.context,
        greeting: params.greeting,
        name: params.name,
        createdAt: result.created_at,
      };
      this.store.append(record);

      this.logger.info(
        `[video-call] Started conversation ${result.conversation_id}: ${result.conversation_url}`,
      );

      return {
        success: true,
        conversationId: result.conversation_id,
        conversationUrl: result.conversation_url,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(`[video-call] Failed to start conversation: ${message}`);
      return { success: false, error: message };
    }
  }

  /** End an active conversation */
  async endConversation(conversationId: string): Promise<EndConversationResult> {
    try {
      await this.client.endConversation(conversationId);

      // Update store
      const record: ConversationRecord = {
        conversationId,
        conversationUrl: "",
        personaId: "",
        replicaId: "",
        status: "ended",
        createdAt: "",
        endedAt: new Date().toISOString(),
      };

      // Try to copy data from the existing record
      const existing = this.store.findLatest(conversationId);
      if (existing) {
        record.conversationUrl = existing.conversationUrl;
        record.personaId = existing.personaId;
        record.replicaId = existing.replicaId;
        record.createdAt = existing.createdAt;
        record.agentId = existing.agentId;
        record.context = existing.context;
        record.greeting = existing.greeting;
        record.name = existing.name;
      }

      this.store.append(record);

      this.logger.info(`[video-call] Ended conversation ${conversationId}`);
      return { success: true };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(`[video-call] Failed to end conversation: ${message}`);
      return { success: false, error: message };
    }
  }

  /** Get conversation status from Tavus API */
  async getConversation(conversationId: string) {
    try {
      return await this.client.getConversation(conversationId);
    } catch {
      return null;
    }
  }

  /** Get conversation transcript from Tavus API */
  async getTranscript(conversationId: string): Promise<TavusTranscriptMessage[]> {
    try {
      const verbose = await this.client.getConversationVerbose(conversationId);
      const transcript = this.client.extractTranscript(verbose);

      // If we got a transcript, persist it to the store
      if (transcript.length > 0) {
        const existing = this.store.findLatest(conversationId);
        if (existing) {
          this.store.append({ ...existing, transcript });
        }
      }

      return transcript;
    } catch {
      return [];
    }
  }

  /** Get local record of a conversation */
  getLocalRecord(conversationId: string): ConversationRecord | undefined {
    return this.store.findLatest(conversationId);
  }

  /** List all active conversations from local store */
  listActive(): ConversationRecord[] {
    return this.store.getActive();
  }

  /** List all conversations from local store */
  listAll(): ConversationRecord[] {
    // Deduplicate by taking the latest record per conversation
    const all = this.store.readAll();
    const latest = new Map<string, ConversationRecord>();
    for (const record of all) {
      latest.set(record.conversationId, record);
    }
    return Array.from(latest.values());
  }
}
