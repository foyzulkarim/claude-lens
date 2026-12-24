// Builders of synthetic transcript lines, in the shape that Claude Code writes.
// Tests share them, so a change to the transcript shape needs one edit (#155).

export const FIXTURE_SESSION_ID = "11111111-1111-4111-8111-111111111111";

/** The first line of a session: the prompt `p1`, with the text "go". */
export function promptLine(): string {
  return JSON.stringify({
    type: "user",
    sessionId: FIXTURE_SESSION_ID,
    promptId: "p1",
    timestamp: "2026-07-14T00:00:00.000Z",
    message: { role: "user", content: "go" },
  });
}

export interface AssistantUsageLine {
  /** The message ID. */
  id: string;
  /** The `usage` fields as the line has them. `null` leaves `message.usage` out of the line. */
  usage: object | null;
  uuid?: string;
  sessionId?: string;
  timestamp?: string;
  model?: string;
  /** `null` leaves `message.stop_reason` out of the line. */
  stopReason?: string | null;
  content?: unknown[];
  /** Set for a line of a sub-agent file. */
  agentId?: string;
}

/** One assistant line. A field that is not given and has no default is absent from the line. */
export function assistantUsageLine({
  id,
  usage,
  uuid = `u-${id}`,
  sessionId = FIXTURE_SESSION_ID,
  timestamp = "2026-07-14T00:00:01.000Z",
  model = "claude-opus-5-5",
  stopReason = "end_turn",
  content,
  agentId,
}: AssistantUsageLine): string {
  return JSON.stringify({
    type: "assistant",
    uuid,
    sessionId,
    timestamp,
    isSidechain: agentId !== undefined,
    agentId,
    message: {
      id,
      model,
      stop_reason: stopReason ?? undefined,
      content,
      usage: usage ?? undefined,
    },
  });
}

/** The `usage` fields of a 1M-token cache write, all with one duration. */
export function cacheWriteUsage(duration: "5m" | "1h") {
  return {
    input_tokens: 0,
    output_tokens: 0,
    cache_read_input_tokens: 0,
    cache_creation_input_tokens: 1_000_000,
    cache_creation: {
      ephemeral_5m_input_tokens: duration === "5m" ? 1_000_000 : 0,
      ephemeral_1h_input_tokens: duration === "1h" ? 1_000_000 : 0,
    },
  };
}

/** A session with one prompt and one 1M-token, 1-hour cache write on `claude-opus-5-5`. */
export const WRITE_1H_LINES: string[] = [
  promptLine(),
  assistantUsageLine({ id: "msg_w", usage: cacheWriteUsage("1h") }),
];
