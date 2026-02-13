import { exec } from "node:child_process";
import type { Command } from "commander";
import type { VideoCallConfig } from "./config.js";
import type { ConversationManager } from "./manager.js";

function openInBrowser(url: string): void {
  const cmd =
    process.platform === "darwin"
      ? `open "${url}"`
      : process.platform === "win32"
        ? `start "${url}"`
        : `xdg-open "${url}"`;
  exec(cmd);
}

type Logger = {
  info: (message: string) => void;
  warn: (message: string) => void;
  error: (message: string) => void;
};

export function registerVideoCallCli(params: {
  program: Command;
  config: VideoCallConfig;
  ensureManager: () => Promise<ConversationManager>;
  logger: Logger;
}) {
  const { program, ensureManager } = params;
  const root = program
    .command("videocall")
    .description("Video call utilities (Tavus CVI)")
    .addHelpText("after", () => `\nDocs: https://docs.openclaw.ai/plugins/video-call\n`);

  root
    .command("start")
    .description("Start a new video conversation")
    .option("--persona <id>", "Tavus persona ID (uses default if not set)")
    .option("--replica <id>", "Tavus replica ID (uses default if not set)")
    .option("--context <text>", "Conversational context to pass to the replica")
    .option("--greeting <text>", "Custom greeting for the replica to say")
    .option("--name <text>", "Conversation name")
    .option("--no-open", "Don't auto-open the URL in browser")
    .action(
      async (options: {
        persona?: string;
        replica?: string;
        context?: string;
        greeting?: string;
        name?: string;
        open?: boolean;
      }) => {
        const manager = await ensureManager();
        const result = await manager.startConversation({
          personaId: options.persona,
          replicaId: options.replica,
          context: options.context,
          greeting: options.greeting,
          name: options.name,
        });
        if (!result.success) {
          throw new Error(result.error || "start failed");
        }
        // eslint-disable-next-line no-console
        console.log(
          JSON.stringify(
            {
              conversationId: result.conversationId,
              conversationUrl: result.conversationUrl,
            },
            null,
            2,
          ),
        );
        if (options.open !== false && result.conversationUrl) {
          openInBrowser(result.conversationUrl);
        }
      },
    );

  root
    .command("end")
    .description("End an active video conversation")
    .requiredOption("--id <conversationId>", "Conversation ID")
    .action(async (options: { id: string }) => {
      const manager = await ensureManager();
      const result = await manager.endConversation(options.id);
      if (!result.success) {
        throw new Error(result.error || "end failed");
      }
      // eslint-disable-next-line no-console
      console.log(JSON.stringify({ success: true }, null, 2));
    });

  root
    .command("status")
    .description("Get conversation status")
    .requiredOption("--id <conversationId>", "Conversation ID")
    .action(async (options: { id: string }) => {
      const manager = await ensureManager();
      const conversation = await manager.getConversation(options.id);
      // eslint-disable-next-line no-console
      console.log(JSON.stringify(conversation ?? { found: false }, null, 2));
    });

  root
    .command("transcript")
    .description("Get conversation transcript")
    .requiredOption("--id <conversationId>", "Conversation ID")
    .action(async (options: { id: string }) => {
      const manager = await ensureManager();
      const transcript = await manager.getTranscript(options.id);
      // eslint-disable-next-line no-console
      console.log(JSON.stringify(transcript, null, 2));
    });

  root
    .command("list")
    .description("List conversations")
    .option("--active", "Only show active conversations")
    .action(async (options: { active?: boolean }) => {
      const manager = await ensureManager();
      const conversations = options.active ? manager.listActive() : manager.listAll();
      // eslint-disable-next-line no-console
      console.log(JSON.stringify(conversations, null, 2));
    });
}
