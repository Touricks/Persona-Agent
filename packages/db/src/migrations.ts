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

  await database.pool.query(`
    create table if not exists people (
      id text primary key,
      workspace_id text not null,
      display_name text not null,
      aliases jsonb not null,
      person_type text not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
  `);

  await database.pool.query(`
    create table if not exists analysis_lenses (
      id text primary key,
      workspace_id text not null,
      name text not null,
      purpose text not null,
      perspective_person_id text,
      target_person_ids jsonb not null,
      context_person_ids jsonb not null,
      excluded_person_ids jsonb not null,
      created_at timestamptz not null,
      updated_at timestamptz not null
    );
  `);

  await database.pool.query(`
    create table if not exists evidence_windows (
      id text primary key,
      workspace_id text not null,
      source_document_id text not null,
      policy_version text not null,
      message_ids jsonb not null,
      participant_person_ids jsonb not null,
      unresolved_speaker_labels jsonb not null,
      start_timestamp timestamptz not null,
      end_timestamp timestamptz not null,
      build_reason text not null,
      overlap_group_id text,
      created_at timestamptz not null
    );
  `);
  await database.pool.query("create index if not exists evidence_windows_workspace_idx on evidence_windows (workspace_id);");

  await database.pool.query(`
    create table if not exists provider_traces (
      id text primary key,
      workspace_id text not null,
      provider text not null,
      model text not null,
      request_id text not null,
      provider_response_id text,
      domain text not null,
      schema_version text not null,
      policy_version text,
      evidence_window_id text not null,
      request_body jsonb not null,
      raw_output jsonb,
      validation_status text not null,
      trace_status text not null default 'parsed',
      parse_status text not null default 'schema_valid',
      raw_output_audit_status text not null default 'raw_stored',
      redacted_error jsonb,
      retry_count integer not null default 0,
      token_cost integer,
      latency_ms integer,
      created_at timestamptz not null
    );
  `);
  await database.pool.query("alter table provider_traces add column if not exists provider_response_id text;");
  await database.pool.query("alter table provider_traces add column if not exists policy_version text;");
  await database.pool.query("alter table provider_traces add column if not exists trace_status text not null default 'parsed';");
  await database.pool.query("alter table provider_traces add column if not exists parse_status text not null default 'schema_valid';");
  await database.pool.query(
    "alter table provider_traces add column if not exists raw_output_audit_status text not null default 'raw_stored';"
  );
  await database.pool.query("alter table provider_traces add column if not exists redacted_error jsonb;");
  await database.pool.query("alter table provider_traces add column if not exists latency_ms integer;");
  await database.pool.query(
    "create index if not exists provider_traces_workspace_created_idx on provider_traces (workspace_id, created_at desc);"
  );

  await database.pool.query(`
    create table if not exists evidence_refs (
      id text primary key,
      workspace_id text not null,
      source_document_id text not null,
      evidence_window_id text,
      canonical_message_id text not null,
      source_message_id text not null,
      speaker_person_id text,
      timestamp timestamptz not null,
      quote text not null,
      source_span jsonb not null,
      quote_match_status text not null,
      dedupe_key text not null,
      created_at timestamptz not null
    );
  `);

  await database.pool.query(`
    create table if not exists observation_records (
      id text primary key,
      workspace_id text not null,
      person_id text not null,
      source_document_id text not null,
      evidence_window_id text not null,
      domain text not null,
      pattern_key jsonb not null,
      claim text not null,
      evidence_ref_ids jsonb not null,
      counter_evidence_ref_ids jsonb not null,
      scope jsonb,
      first_observed_at timestamptz not null,
      last_observed_at timestamptz not null,
      validation_status text not null,
      rejection_reason text,
      created_at timestamptz not null
    );
  `);
  await database.pool.query(
    "create index if not exists observation_records_workspace_person_idx on observation_records (workspace_id, person_id);"
  );

  await database.pool.query(`
    create table if not exists person_evidence_index (
      id text primary key,
      workspace_id text not null,
      person_id text not null,
      evidence_ref_id text not null,
      observation_record_id text,
      evidence_window_id text not null,
      domain text,
      pattern_key jsonb,
      scope jsonb,
      evidence_role text not null,
      dedupe_key text not null,
      binding_status text not null,
      created_at timestamptz not null
    );
  `);

  await database.pool.query(`
    create table if not exists persona_repository_commits (
      id text primary key,
      workspace_id text not null,
      parent_commit_id text,
      commit_number integer not null,
      trigger text not null,
      commit_hash text not null,
      source_manifest jsonb not null,
      pipeline_manifest jsonb not null,
      affected_person_ids jsonb not null,
      snapshot_refs jsonb not null,
      change_summary jsonb not null,
      created_at timestamptz not null
    );
  `);
  await database.pool.query(
    "create unique index if not exists persona_commits_workspace_number_idx on persona_repository_commits (workspace_id, commit_number);"
  );
  await database.pool.query(
    "create unique index if not exists persona_commits_workspace_hash_idx on persona_repository_commits (workspace_id, commit_hash);"
  );
  await database.pool.query(
    "create index if not exists persona_commits_workspace_created_idx on persona_repository_commits (workspace_id, created_at desc);"
  );

  await database.pool.query(`
    create table if not exists persona_snapshots (
      id text primary key,
      workspace_id text not null,
      commit_id text not null,
      person_id text not null,
      core_profile jsonb not null,
      dialogue_profile jsonb not null,
      decision_profile jsonb not null,
      relationship_memories jsonb not null,
      topic_memories jsonb not null,
      evidence_gaps jsonb not null,
      dynamic_context jsonb,
      generated_at timestamptz not null
    );
  `);
  await database.pool.query(
    "create unique index if not exists persona_snapshots_workspace_commit_person_idx on persona_snapshots (workspace_id, commit_id, person_id);"
  );

  await database.pool.query(`
    create table if not exists persona_heads (
      workspace_id text primary key,
      active_commit_id text,
      active_commit_number integer,
      updated_at timestamptz not null
    );
  `);

  await database.pool.query(`
    create table if not exists persona_documents (
      id text primary key,
      workspace_id text not null,
      person_id text not null,
      persona_commit_id text not null,
      commit_number integer not null,
      core_profile jsonb not null,
      dialogue_profile jsonb not null,
      decision_profile jsonb not null,
      relationship_memories jsonb not null,
      topic_memories jsonb not null,
      evidence_gaps jsonb not null,
      dynamic_context jsonb,
      generated_at timestamptz not null
    );
  `);
  await database.pool.query(
    "create unique index if not exists persona_documents_workspace_commit_person_idx on persona_documents (workspace_id, persona_commit_id, person_id);"
  );
}
