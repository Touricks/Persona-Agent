ALTER TABLE persona_chat_traces
  ADD COLUMN IF NOT EXISTS strategy text CHECK (strategy IN ('fixed','langchain')),
  ADD COLUMN IF NOT EXISTS fallback_reason text,
  ADD COLUMN IF NOT EXISTS rounds integer CHECK (rounds IS NULL OR rounds >= 0),
  ADD COLUMN IF NOT EXISTS stop_reason text CHECK (stop_reason IN ('completed','max_rounds','fallback','already_completed'));
