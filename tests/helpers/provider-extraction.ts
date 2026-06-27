import type { DatabaseRuntime } from "@persona-agent/db";

export async function seedProviderExtractionWorkspace(database: DatabaseRuntime, input: { workspaceId: string }): Promise<void> {
  const now = new Date("2026-06-27T00:00:00.000Z");
  await database.pool.query(
    `
      insert into workspaces (id, name, created_at, updated_at)
      values ($1, $1, $2, $2)
      on conflict (id) do nothing
    `,
    [input.workspaceId, now]
  );
}

export async function seedProviderExtractionSource(
  database: DatabaseRuntime,
  input: { workspaceId: string; sourceDocumentId: string; messageId: string }
): Promise<void> {
  const now = new Date("2026-06-27T00:00:00.000Z");
  await seedProviderExtractionWorkspace(database, { workspaceId: input.workspaceId });
  await database.pool.query(
    `
      insert into source_documents (
        id, workspace_id, filename, import_format, raw_text, raw_text_hash, created_at,
        language, parse_status, merge_status, merged_commit_id
      )
      values ($1, $2, 'provider.txt', 'jsonl', 'Evidence first.', 'sha256:provider', $3, 'zh', 'ready', 'staged', null)
      on conflict (id) do nothing
    `,
    [input.sourceDocumentId, input.workspaceId, now]
  );
  await database.pool.query(
    `
      insert into canonical_timeline_messages (
        id, workspace_id, source_document_id, source_message_id, order_index, timestamp,
        source_speaker_label, text, reply_to, source_span, parser_quality, thread_id, message_type
      )
      values ($1, $2, $3, 'source_1', 0, $4, 'Speaker A', 'Evidence first.', '[]'::jsonb,
        '{"startOffset":0,"endOffset":15}'::jsonb, 'exact', null, 'human_message')
      on conflict (id) do nothing
    `,
    [input.messageId, input.workspaceId, input.sourceDocumentId, now]
  );
}

export async function seedProviderExtractionLens(
  database: DatabaseRuntime,
  input: { workspaceId: string; lensId: string; personId: string }
): Promise<void> {
  const now = new Date("2026-06-27T00:00:00.000Z");
  await database.pool.query(
    `
      insert into analysis_lenses (
        id, workspace_id, name, purpose, perspective_person_id, target_person_ids, context_person_ids,
        excluded_person_ids, created_at, updated_at
      )
      values ($1, $2, 'Self lens', 'learn_self', $3, $4, '[]'::jsonb, '[]'::jsonb, $5, $5)
      on conflict (id) do nothing
    `,
    [input.lensId, input.workspaceId, input.personId, JSON.stringify([input.personId]), now]
  );
}

export async function seedProviderExtractionWindow(
  database: DatabaseRuntime,
  input: {
    workspaceId: string;
    sourceDocumentId: string;
    windowId: string;
    messageId: string;
    personId: string;
  }
): Promise<void> {
  const now = new Date("2026-06-27T00:00:00.000Z");
  await database.pool.query(
    `
      insert into evidence_windows (
        id, workspace_id, source_document_id, policy_version, message_ids, participant_person_ids,
        unresolved_speaker_labels, start_timestamp, end_timestamp, build_reason, overlap_group_id, created_at
      )
      values ($1, $2, $3, 'window_policy_v1', $4, $5, '[]'::jsonb, $6, $6, 'max_messages', null, $6)
      on conflict (id) do nothing
    `,
    [
      input.windowId,
      input.workspaceId,
      input.sourceDocumentId,
      JSON.stringify([input.messageId]),
      JSON.stringify([input.personId]),
      now
    ]
  );
}
