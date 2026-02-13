import { z } from "zod";

// -----------------------------------------------------------------------------
// Conversation Defaults
// -----------------------------------------------------------------------------

export const VideoCallDefaultsSchema = z
  .object({
    /** Maximum call duration in seconds (default: 3600 = 1 hour) */
    maxCallDuration: z.number().int().positive().default(3600),
    /** Enable conversation recording */
    enableRecording: z.boolean().default(false),
    /** Enable closed captions */
    enableClosedCaptions: z.boolean().default(true),
    /** Conversation language (e.g. "english", "multilingual") */
    language: z.string().default("english"),
  })
  .strict()
  .default({
    maxCallDuration: 3600,
    enableRecording: false,
    enableClosedCaptions: true,
    language: "english",
  });
export type VideoCallDefaults = z.infer<typeof VideoCallDefaultsSchema>;

// -----------------------------------------------------------------------------
// Main Video Call Configuration
// -----------------------------------------------------------------------------

export const VideoCallConfigSchema = z
  .object({
    /** Enable video call functionality */
    enabled: z.boolean().default(true),

    /** Tavus API key */
    tavusApiKey: z.string().min(1).optional(),

    /** Default Tavus persona ID */
    defaultPersonaId: z.string().min(1).optional(),

    /** Default Tavus replica ID */
    defaultReplicaId: z.string().min(1).optional(),

    /**
     * Public URL where Tavus can reach OpenClaw's gateway for BYO LLM mode.
     * Not needed if using Tavus's own LLM (Approach A).
     * Example: "https://mynode.tail1234.ts.net"
     */
    gatewayPublicUrl: z.string().url().optional(),

    /** OpenClaw agent ID for BYO LLM mode (default: "main") */
    agentId: z.string().default("main"),

    /** Default conversation properties */
    defaults: VideoCallDefaultsSchema,

    /** Store path for conversation logs */
    store: z.string().optional(),
  })
  .strict();

export type VideoCallConfig = z.infer<typeof VideoCallConfigSchema>;

// -----------------------------------------------------------------------------
// Configuration Helpers
// -----------------------------------------------------------------------------

/**
 * Resolves the configuration by merging environment variables into missing fields.
 */
export function resolveVideoCallConfig(config: VideoCallConfig): VideoCallConfig {
  const resolved = JSON.parse(JSON.stringify(config)) as VideoCallConfig;

  // Tavus API key from env
  resolved.tavusApiKey = resolved.tavusApiKey ?? process.env.TAVUS_API_KEY;

  return resolved;
}

/**
 * Validate that the configuration has all required fields.
 */
export function validateVideoCallConfig(config: VideoCallConfig): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];

  if (!config.enabled) {
    return { valid: true, errors: [] };
  }

  if (!config.tavusApiKey) {
    errors.push(
      "plugins.entries.video-call.config.tavusApiKey is required (or set TAVUS_API_KEY env)",
    );
  }

  if (!config.defaultPersonaId) {
    errors.push("plugins.entries.video-call.config.defaultPersonaId is required");
  }

  if (!config.defaultReplicaId) {
    errors.push("plugins.entries.video-call.config.defaultReplicaId is required");
  }

  return { valid: errors.length === 0, errors };
}
