/** Append-only transition log. Never updated, never deleted. */
export async function logTransition(base44, entry) {
  const now = new Date().toISOString();
  return base44.entities.ActivityLog.create({
    entity_type: entry.entityType,
    entity_id: entry.entityId,
    action: entry.action,
    payload: entry.payload ?? {},
    performed_at: now,
    actor: entry.actor ?? "system",
    actor_name: entry.actorName ?? "system",
    detail: entry.detail ?? "",
    claim_id: entry.claimId,
    denial_id: entry.denialId,
    appeal_id: entry.appealId,
    occurred_at: now,
  });
}
