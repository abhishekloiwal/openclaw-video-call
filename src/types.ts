// -----------------------------------------------------------------------------
// Tavus API Types
// -----------------------------------------------------------------------------

/** Parameters for creating a Tavus conversation */
export interface TavusCreateParams {
  persona_id: string;
  replica_id: string;
  conversation_name?: string;
  conversational_context?: string;
  custom_greeting?: string;
  callback_url?: string;
  properties?: {
    max_call_duration?: number;
    enable_recording?: boolean;
    enable_closed_captions?: boolean;
    language?: string;
    participant_left_timeout?: number;
    participant_absent_timeout?: number;
  };
}

/** Response from Tavus create conversation endpoint */
export interface TavusCreateResponse {
  conversation_id: string;
  conversation_name: string;
  conversation_url: string;
  status: string;
  callback_url?: string;
  created_at: string;
  meeting_token?: string;
}

/** Response from Tavus get conversation endpoint */
export interface TavusConversation {
  conversation_id: string;
  conversation_name: string;
  conversation_url: string;
  conversational_context: string;
  callback_url: string;
  status: "active" | "ended";
  replica_id: string;
  persona_id: string;
  created_at: string;
  updated_at: string;
}

/** Transcript message in a Tavus conversation */
export interface TavusTranscriptMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

/** Event from a verbose Tavus conversation response */
export interface TavusEvent {
  created_at: string;
  updated_at: string;
  event_type: string;
  message_type: string;
  properties: Record<string, unknown>;
  timestamp: string;
}

/** Verbose conversation response with events and transcript */
export interface TavusConversationVerbose extends TavusConversation {
  events?: TavusEvent[];
}

// -----------------------------------------------------------------------------
// Plugin Internal Types
// -----------------------------------------------------------------------------

/** Record persisted to JSONL store */
export interface ConversationRecord {
  conversationId: string;
  conversationUrl: string;
  personaId: string;
  replicaId: string;
  agentId?: string;
  status: "active" | "ended" | "error";
  context?: string;
  greeting?: string;
  name?: string;
  createdAt: string;
  endedAt?: string;
  transcript?: TavusTranscriptMessage[];
}

/** Parameters for starting a conversation via the plugin */
export interface StartConversationParams {
  personaId?: string;
  replicaId?: string;
  context?: string;
  greeting?: string;
  name?: string;
}

/** Result of starting a conversation */
export interface StartConversationResult {
  success: boolean;
  conversationId?: string;
  conversationUrl?: string;
  error?: string;
}

/** Result of ending a conversation */
export interface EndConversationResult {
  success: boolean;
  error?: string;
}
