// The ONE persona_chat_messages row interface + SELECT column list + row→DTO mapper (problem-survey
// direction C). Every repository that reads chat message rows shares this shape and mapper so the
// contract union parse and the column projection stay in a single place.
import {
  personaChatMessageSchema,
  type PersonaChatChannel,
  type PersonaChatMessage,
  type PersonaChatSender,
  type PersonaReplyStatus
} from "@persona-memory/contracts";

export interface PersonaChatMessageDbRow {
  id: string;
  sessionId: string;
  sender: PersonaChatSender;
  channel: PersonaChatChannel;
  contentKind: "text" | "tool_use" | "tool_result";
  text: string | null;
  payload: unknown; // jsonb; validated by the contract schema in the mapper
  replyStatus: PersonaReplyStatus | null;
  turnIndex: number;
  createdAt: Date;
}

// Shared SELECT fragment (camelCase aliased) for reads that hydrate a full PersonaChatMessageDbRow.
export const personaChatMessageSelectColumns = `
  id,
  session_id AS "sessionId",
  sender,
  channel,
  content_kind AS "contentKind",
  text,
  payload,
  reply_status AS "replyStatus",
  turn_index AS "turnIndex",
  created_at AS "createdAt"`;

// Rebuilds the content union carrier from the row's content_kind + text/payload columns. The value
// is a candidate object; personaChatMessageSchema.parse in the mapper enforces the union shape.
function toMessageContent(row: PersonaChatMessageDbRow): unknown {
  if (row.contentKind === "text") {
    return { kind: "text", text: row.text ?? "" };
  }
  if (row.contentKind === "tool_use") {
    return {
      kind: "tool_use",
      ...(row.text === null ? {} : { text: row.text }),
      ...parseRecord(row.payload)
    };
  }

  return { kind: "tool_result", ...parseRecord(row.payload) };
}

// Maps a persona_chat_messages row into the public DTO, validating the content union via the schema.
export function mapPersonaChatMessageDbRow(row: PersonaChatMessageDbRow): PersonaChatMessage {
  return personaChatMessageSchema.parse({
    id: row.id,
    sessionId: row.sessionId,
    sender: row.sender,
    channel: row.channel,
    content: toMessageContent(row),
    ...(row.replyStatus === null ? {} : { replyStatus: row.replyStatus }),
    createdAt: row.createdAt.toISOString()
  });
}

// Parses a jsonb value from pg into a plain record.
function parseRecord(value: unknown): Record<string, unknown> {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }

  return {};
}
