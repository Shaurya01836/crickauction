/**
 * Dry-run-only, resumable historical cleanup planner for terminal DO rooms.
 * NEVER deletes production data.
 */
const AVG_ROOM_BYTES = 23_600; // measured 2026-12-31: 3.21 GB / 135,837 rooms

export function classifyRoomForCleanup(row, now = Date.now(), retentionMs = 24 * 60 * 60 * 1000) {
  if (!row || !row.id) return 'failed';
  if (row.status !== 'completed' && row.status !== 'cancelled') return 'protected';
  if (Number.isFinite(row.created_at) && now - row.created_at < retentionMs) return 'skipped';
  if (row.status === 'cancelled') return 'eligible';
  try {
    const settings = row.settings ? (typeof row.settings === 'string' ? JSON.parse(row.settings) : row.settings) : null;
    if (Array.isArray(settings?.finalTeams) && settings.finalTeams.length > 0) return 'eligible';
    return 'protected';
  } catch {
    return 'failed';
  }
}

export async function planHistoricalCleanup(db, {
  batchSize = 500,
  maxBatches = Infinity,
  delayMs = 0,
  cursor = '',
  now = Date.now(),
  retentionMs = 24 * 60 * 60 * 1000,
} = {}) {
  const report = {
    dryRun: true,
    cursor,
    batches: 0,
    eligible: 0,
    protected: 0,
    skipped: 0,
    failed: 0,
    estimatedBytesReclaimed: 0,
    estimatedCleanupAlarms: 0,
  };
  let lastId = cursor;
  while (report.batches < maxBatches) {
    const { results = [] } = await db.prepare(
      `SELECT id, status, created_at, settings FROM auctions WHERE id > ?1 ORDER BY id ASC LIMIT ?2`
    ).bind(lastId, batchSize).all();
    if (!results.length) break;
    report.batches += 1;
    for (const row of results) {
      const bucket = classifyRoomForCleanup(row, now, retentionMs);
      report[bucket] += 1;
      lastId = row.id;
    }
    if (delayMs > 0 && results.length === batchSize) {
      await new Promise(resolve => setTimeout(resolve, delayMs));
    }
    if (results.length < batchSize) break;
  }
  report.cursor = lastId;
  report.estimatedBytesReclaimed = report.eligible * AVG_ROOM_BYTES;
  report.estimatedCleanupAlarms = report.eligible;
  return report;
}

