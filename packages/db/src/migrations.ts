import type { DatabaseRuntime } from "./client.js";

export async function runCoreMigrations(database: DatabaseRuntime): Promise<void> {
  await database.pool.query(`
    create table if not exists workspaces (
      id text primary key,
      name text not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
  `);

  await database.pool.query(`
    create table if not exists source_documents (
      id text primary key,
      workspace_id text not null,
      filename text,
      import_format text not null,
      raw_text text not null default '',
      raw_text_hash text not null,
      created_at timestamptz not null,
      language text,
      parse_status text not null,
      merge_status text not null,
      merged_commit_id text
    );
  `);
  await database.pool.query("alter table source_documents add column if not exists raw_text text not null default '';");
  await database.pool.query(
    "create index if not exists source_documents_workspace_created_idx on source_documents (workspace_id, created_at);"
  );

  await database.pool.query(`
    create table if not exists canonical_timeline_messages (
      id text primary key,
      workspace_id text not null,
      source_document_id text not null,
      source_message_id text not null,
      order_index integer not null,
      timestamp timestamptz not null,
      source_speaker_label text not null,
      text text not null,
      reply_to jsonb not null,
      source_span jsonb not null,
      parser_quality text,
      thread_id text,
      message_type text not null,
      unique (source_document_id, source_message_id)
    );
  `);
  await database.pool.query(
    "create index if not exists canonical_timeline_messages_workspace_source_order_idx on canonical_timeline_messages (workspace_id, source_document_id, order_index);"
  );

  await database.pool.query(`
    create table if not exists import_quality_reports (
      source_document_id text primary key,
      workspace_id text not null,
      status text not null,
      report jsonb not null,
      created_at timestamptz not null
    );
  `);

  await database.pool.query(`
    create table if not exists queue_outbox (
      id text primary key,
      workspace_id text not null,
      source_document_id text,
      queue_name text not null,
      job_id text not null unique,
      payload jsonb not null,
      status text not null,
      attempts integer not null default 0,
      last_error_code text,
      last_error_message text,
      published_at timestamptz,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
  `);
  await database.pool.query("alter table queue_outbox add column if not exists last_error_code text;");
  await database.pool.query("alter table queue_outbox add column if not exists last_error_message text;");
  await database.pool.query("alter table queue_outbox add column if not exists published_at timestamptz;");
  await database.pool.query("create index if not exists queue_outbox_status_created_idx on queue_outbox (status, created_at);");
}
