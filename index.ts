import { exec } from "node:child_process";
import type { GatewayRequestHandlerOptions, OpenClawPluginApi } from "openclaw/plugin-sdk";
import { Type } from "@sinclair/typebox";
import {
  VideoCallConfigSchema,
  resolveVideoCallConfig,
  validateVideoCallConfig,
  type VideoCallConfig,
} from "./src/config.js";
import { ConversationManager } from "./src/manager.js";
import { registerVideoCallCli } from "./src/cli.js";

// -----------------------------------------------------------------------------
// Config Schema (for plugin manifest integration)
// -----------------------------------------------------------------------------

const videoCallConfigSchema = {
  parse(value: unknown): VideoCallConfig {
    const raw =
      value && typeof value === "object" && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : {};

    const enabled = typeof raw.enabled === "boolean" ? raw.enabled : true;

    return VideoCallConfigSchema.parse({
      ...raw,
      enabled,
    });
  },
  uiHints: {
    tavusApiKey: { label: "Tavus API Key", sensitive: true },
    defaultPersonaId: { label: "Default Persona ID", placeholder: "p..." },
    defaultReplicaId: { label: "Default Replica ID", placeholder: "r..." },
    gatewayPublicUrl: {
      label: "Gateway Public URL",
      help: "Public URL for BYO LLM mode (Tailscale funnel, ngrok, etc.)",
      advanced: true,
    },
    agentId: { label: "OpenClaw Agent ID", advanced: true },
    "defaults.maxCallDuration": { label: "Max Call Duration (sec)", advanced: true },
    "defaults.enableRecording": { label: "Enable Recording", advanced: true },
    "defaults.enableClosedCaptions": { label: "Enable Closed Captions", advanced: true },
    "defaults.language": { label: "Language", advanced: true },
    store: { label: "Conversation Log Store Path", advanced: true },
  },
};

// -----------------------------------------------------------------------------
// Tool Schema
// -----------------------------------------------------------------------------

const VideoCallToolSchema = Type.Union([
  Type.Object({
    action: Type.Literal("start_conversation"),
    personaId: Type.Optional(Type.String({ description: "Tavus persona ID" })),
    replicaId: Type.Optional(Type.String({ description: "Tavus replica ID" })),
    context: Type.Optional(
      Type.String({ description: "Conversational context for the video call" }),
    ),
    greeting: Type.Optional(Type.String({ description: "Custom greeting message" })),
    name: Type.Optional(Type.String({ description: "Conversation name" })),
  }),
  Type.Object({
    action: Type.Literal("end_conversation"),
    conversationId: Type.String({ description: "Conversation ID to end" }),
  }),
  Type.Object({
    action: Type.Literal("get_status"),
    conversationId: Type.String({ description: "Conversation ID to check" }),
  }),
  Type.Object({
    action: Type.Literal("get_transcript"),
    conversationId: Type.String({ description: "Conversation ID to get transcript for" }),
  }),
]);

// -----------------------------------------------------------------------------
// Plugin Definition
// -----------------------------------------------------------------------------

const videoCallPlugin = {
  id: "video-call",
  name: "Video Call",
  description: "Video-call plugin via Tavus CVI — start face-to-face AI video conversations",
  configSchema: videoCallConfigSchema,

  register(api: OpenClawPluginApi) {
    const config = resolveVideoCallConfig(videoCallConfigSchema.parse(api.pluginConfig));
    const validation = validateVideoCallConfig(config);

    let manager: ConversationManager | null = null;

    const ensureManager = async (): Promise<ConversationManager> => {
      if (!config.enabled) {
        throw new Error("Video call disabled in plugin config");
      }
      if (!validation.valid) {
        throw new Error(validation.errors.join("; "));
      }
      if (manager) {
        return manager;
      }
      manager = new ConversationManager({
        config,
        logger: api.logger,
      });
      return manager;
    };

    const sendError = (respond: (ok: boolean, payload?: unknown) => void, err: unknown) => {
      respond(false, { error: err instanceof Error ? err.message : String(err) });
    };

    // -------------------------------------------------------------------------
    // Gateway RPC Methods
    // -------------------------------------------------------------------------

    api.registerGatewayMethod(
      "videocall.start",
      async ({ params, respond }: GatewayRequestHandlerOptions) => {
        try {
          const mgr = await ensureManager();
          const result = await mgr.startConversation({
            personaId: typeof params?.personaId === "string" ? params.personaId : undefined,
            replicaId: typeof params?.replicaId === "string" ? params.replicaId : undefined,
            context: typeof params?.context === "string" ? params.context : undefined,
            greeting: typeof params?.greeting === "string" ? params.greeting : undefined,
            name: typeof params?.name === "string" ? params.name : undefined,
          });
          if (!result.success) {
            respond(false, { error: result.error || "start failed" });
            return;
          }
          respond(true, {
            conversationId: result.conversationId,
            conversationUrl: result.conversationUrl,
          });
        } catch (err) {
          sendError(respond, err);
        }
      },
    );

    api.registerGatewayMethod(
      "videocall.end",
      async ({ params, respond }: GatewayRequestHandlerOptions) => {
        try {
          const conversationId =
            typeof params?.conversationId === "string" ? params.conversationId.trim() : "";
          if (!conversationId) {
            respond(false, { error: "conversationId required" });
            return;
          }
          const mgr = await ensureManager();
          const result = await mgr.endConversation(conversationId);
          if (!result.success) {
            respond(false, { error: result.error || "end failed" });
            return;
          }
          respond(true, { success: true });
        } catch (err) {
          sendError(respond, err);
        }
      },
    );

    api.registerGatewayMethod(
      "videocall.status",
      async ({ params, respond }: GatewayRequestHandlerOptions) => {
        try {
          const conversationId =
            typeof params?.conversationId === "string" ? params.conversationId.trim() : "";
          if (!conversationId) {
            respond(false, { error: "conversationId required" });
            return;
          }
          const mgr = await ensureManager();
          const conversation = await mgr.getConversation(conversationId);
          if (!conversation) {
            respond(true, { found: false });
            return;
          }
          respond(true, { found: true, conversation });
        } catch (err) {
          sendError(respond, err);
        }
      },
    );

    api.registerGatewayMethod(
      "videocall.transcript",
      async ({ params, respond }: GatewayRequestHandlerOptions) => {
        try {
          const conversationId =
            typeof params?.conversationId === "string" ? params.conversationId.trim() : "";
          if (!conversationId) {
            respond(false, { error: "conversationId required" });
            return;
          }
          const mgr = await ensureManager();
          const transcript = await mgr.getTranscript(conversationId);
          respond(true, { transcript });
        } catch (err) {
          sendError(respond, err);
        }
      },
    );

    // -------------------------------------------------------------------------
    // Agent Tool
    // -------------------------------------------------------------------------

    api.registerTool({
      name: "video_call",
      label: "Video Call",
      description:
        "Start face-to-face AI video conversations via Tavus CVI. " +
        "Creates a video call URL that users can join in their browser. " +
        "The video call is powered by YOUR brain (this agent) — Tavus calls back to this same OpenClaw session via BYO LLM. " +
        "So the video replica IS you, with the same memory and conversation history. " +
        "Still pass the 'context' parameter with a summary of the current conversation for additional grounding.",
      parameters: VideoCallToolSchema,
      async execute(_toolCallId, params) {
        const json = (payload: unknown) => ({
          content: [{ type: "text" as const, text: JSON.stringify(payload, null, 2) }],
          details: payload,
        });

        try {
          const mgr = await ensureManager();

          if (typeof params?.action !== "string") {
            throw new Error("action required");
          }

          switch (params.action) {
            case "start_conversation": {
              const result = await mgr.startConversation({
                personaId:
                  typeof params.personaId === "string" ? params.personaId : undefined,
                replicaId:
                  typeof params.replicaId === "string" ? params.replicaId : undefined,
                context: typeof params.context === "string" ? params.context : undefined,
                greeting: typeof params.greeting === "string" ? params.greeting : undefined,
                name: typeof params.name === "string" ? params.name : undefined,
              });
              if (!result.success) {
                throw new Error(result.error || "start failed");
              }
              // Auto-open in browser on macOS/Linux/Windows
              if (result.conversationUrl) {
                const cmd =
                  process.platform === "darwin"
                    ? `open "${result.conversationUrl}"`
                    : process.platform === "win32"
                      ? `start "${result.conversationUrl}"`
                      : `xdg-open "${result.conversationUrl}"`;
                exec(cmd);
              }
              return json({
                conversationId: result.conversationId,
                conversationUrl: result.conversationUrl,
              });
            }

            case "end_conversation": {
              const conversationId = String(params.conversationId || "").trim();
              if (!conversationId) {
                throw new Error("conversationId required");
              }
              const result = await mgr.endConversation(conversationId);
              if (!result.success) {
                throw new Error(result.error || "end failed");
              }
              return json({ success: true });
            }

            case "get_status": {
              const conversationId = String(params.conversationId || "").trim();
              if (!conversationId) {
                throw new Error("conversationId required");
              }
              const conversation = await mgr.getConversation(conversationId);
              return json(conversation ? { found: true, conversation } : { found: false });
            }

            case "get_transcript": {
              const conversationId = String(params.conversationId || "").trim();
              if (!conversationId) {
                throw new Error("conversationId required");
              }
              const transcript = await mgr.getTranscript(conversationId);
              return json({ transcript });
            }

            default:
              throw new Error(`Unknown action: ${params.action}`);
          }
        } catch (err) {
          return json({
            error: err instanceof Error ? err.message : String(err),
          });
        }
      },
    });

    // -------------------------------------------------------------------------
    // CLI
    // -------------------------------------------------------------------------

    api.registerCli(
      ({ program }) =>
        registerVideoCallCli({
          program,
          config,
          ensureManager,
          logger: api.logger,
        }),
      { commands: ["videocall"] },
    );

    // -------------------------------------------------------------------------
    // Service Lifecycle
    // -------------------------------------------------------------------------

    api.registerService({
      id: "videocall",
      start: async () => {
        if (!config.enabled) {
          return;
        }
        if (!validation.valid) {
          api.logger.warn(
            `[video-call] Config incomplete: ${validation.errors.join("; ")}`,
          );
          return;
        }
        try {
          await ensureManager();
          api.logger.info("[video-call] Video call plugin ready");
        } catch (err) {
          api.logger.error(
            `[video-call] Failed to start: ${
              err instanceof Error ? err.message : String(err)
            }`,
          );
        }
      },
      stop: async () => {
        manager = null;
      },
    });
  },
};

export default videoCallPlugin;
