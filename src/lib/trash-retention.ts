export const DEFAULT_TRASH_RETENTION_DAYS = 30;

export function trashRetentionDays() {
  const raw = process.env.TRASH_RETENTION_DAYS;
  const n = raw != null && raw !== "" ? Number(raw) : NaN;
  if (Number.isFinite(n) && n >= 1) return Math.min(3650, Math.floor(n));
  return DEFAULT_TRASH_RETENTION_DAYS;
}

export function trashPurgeCutoff(now = new Date(), days = trashRetentionDays()) {
  return new Date(now.getTime() - days * 86_400_000);
}

export function daysUntilTrashPurge(deletedAt?: string | null, holdDays = DEFAULT_TRASH_RETENTION_DAYS) {
  if (!deletedAt) return null;
  const at = new Date(deletedAt).getTime();
  if (!Number.isFinite(at)) return null;
  return Math.max(0, holdDays - Math.floor((Date.now() - at) / 86_400_000));
}
