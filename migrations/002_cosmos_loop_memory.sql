-- Append-only memory records for COSMOS loop/harness feedback.
-- Apply through the approved Neon migration workflow before enabling this adapter.
CREATE TABLE IF NOT EXISTS cosmos_loop_memory (
  memory_ref TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL,
  phase TEXT NOT NULL CHECK (phase IN (
    'DISCOVERY', 'ARCHITECTURE', 'BUILD', 'LOAD',
    'VALIDATION', 'RELEASE', 'OPERATIONS', 'LIFECYCLE'
  )),
  task_id TEXT NOT NULL,
  attempt INTEGER NOT NULL CHECK (attempt > 0),
  generated JSONB NOT NULL,
  evaluation JSONB NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL,
  CONSTRAINT cosmos_loop_memory_generated_object CHECK (jsonb_typeof(generated) = 'object'),
  CONSTRAINT cosmos_loop_memory_evaluation_object CHECK (jsonb_typeof(evaluation) = 'object')
);
CREATE INDEX IF NOT EXISTS cosmos_loop_memory_campaign_phase_idx
  ON cosmos_loop_memory (campaign_id, phase, recorded_at);
