import { pool } from "../config/db";

let initialization: Promise<void> | undefined;
export function ensureServiceActivityStore(): Promise<void> {
  initialization ??= pool.query(`
    CREATE TABLE IF NOT EXISTS ai_workflow_runs (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id varchar NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind varchar(40) NOT NULL,
      status varchar(30) NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      completed_at timestamptz
    );
    CREATE INDEX IF NOT EXISTS ai_workflow_runs_user_time ON ai_workflow_runs(user_id,created_at DESC);
    CREATE TABLE IF NOT EXISTS notification_delivery_attempts (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      channel varchar(20) NOT NULL,
      status varchar(30) NOT NULL,
      reason varchar(80),
      created_at timestamptz NOT NULL DEFAULT now(),
      completed_at timestamptz
    );
  `).then(() => undefined).catch((error: unknown) => { initialization = undefined; throw error; });
  return initialization!;
}

/** Transactional reservation bounds usage across server instances, including concurrent requests. */
export async function reserveWorkflowRun(userId: string, kind: string): Promise<string | null> {
  await ensureServiceActivityStore();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`ai-quota:${userId}`]);
    const count = await client.query(`SELECT count(*)::int AS count FROM ai_workflow_runs
      WHERE user_id=$1 AND created_at>now()-interval '24 hours'`, [userId]);
    if (Number(count.rows[0].count) >= 50) { await client.query("ROLLBACK"); return null; }
    const result = await client.query(`INSERT INTO ai_workflow_runs(user_id,kind,status)
      VALUES($1,$2,'started') RETURNING id`, [userId, kind]);
    await client.query("COMMIT");
    return result.rows[0].id;
  } catch (error) { await client.query("ROLLBACK"); throw error; }
  finally { client.release(); }
}

export async function finishWorkflowRun(id: string, status: "completed" | "unavailable" | "failed") {
  await pool.query("UPDATE ai_workflow_runs SET status=$2,completed_at=now() WHERE id=$1", [id, status]);
}

export async function listWorkflowRuns(userId: string) {
  await ensureServiceActivityStore();
  const result = await pool.query(`SELECT id,kind,status,created_at AS "createdAt"
    FROM ai_workflow_runs WHERE user_id=$1 ORDER BY created_at DESC LIMIT 20`, [userId]);
  return result.rows;
}
