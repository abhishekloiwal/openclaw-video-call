import type {
  TavusCreateParams,
  TavusCreateResponse,
  TavusConversation,
  TavusConversationVerbose,
  TavusTranscriptMessage,
} from "./types.js";

const TAVUS_API_BASE = "https://tavusapi.com/v2";

export class TavusClient {
  private apiKey: string;

  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  private async request<T>(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<T> {
    const url = `${TAVUS_API_BASE}${path}`;
    const res = await fetch(url, {
      method,
      headers: {
        "x-api-key": this.apiKey,
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`Tavus API ${method} ${path} failed (${res.status}): ${text}`);
    }

    // Some endpoints (like DELETE/end) may return empty body
    const text = await res.text();
    if (!text) {
      return {} as T;
    }
    return JSON.parse(text) as T;
  }

  /** Create a new conversation */
  async createConversation(params: TavusCreateParams): Promise<TavusCreateResponse> {
    return this.request<TavusCreateResponse>("POST", "/conversations", params);
  }

  /** Get conversation details */
  async getConversation(conversationId: string): Promise<TavusConversation> {
    return this.request<TavusConversation>("GET", `/conversations/${conversationId}`);
  }

  /** Get conversation details with events and transcript (verbose=true) */
  async getConversationVerbose(conversationId: string): Promise<TavusConversationVerbose> {
    return this.request<TavusConversationVerbose>(
      "GET",
      `/conversations/${conversationId}?verbose=true`,
    );
  }

  /** End an active conversation */
  async endConversation(conversationId: string): Promise<void> {
    await this.request<unknown>("POST", `/conversations/${conversationId}/end`);
  }

  /** List all conversations */
  async listConversations(): Promise<{ data: TavusConversation[]; total_count: number }> {
    return this.request<{ data: TavusConversation[]; total_count: number }>(
      "GET",
      "/conversations",
    );
  }

  /**
   * Extract the transcript from a verbose conversation response.
   * Filters out system messages, keeping only user and assistant turns.
   */
  extractTranscript(verbose: TavusConversationVerbose): TavusTranscriptMessage[] {
    if (!verbose.events) return [];

    const transcriptionEvent = verbose.events.find(
      (e) => e.event_type === "application.transcription_ready",
    );
    if (!transcriptionEvent) return [];

    const rawTranscript = (
      transcriptionEvent.properties as { transcript?: TavusTranscriptMessage[] }
    ).transcript;
    if (!Array.isArray(rawTranscript)) return [];

    // Filter to only user and assistant messages (skip system prompts)
    return rawTranscript.filter((m) => m.role === "user" || m.role === "assistant");
  }
}
