import { purgeExpiredTrash, trashRetentionDays } from "@/lib/trash-service";

const globalForTrashPurge = globalThis as unknown as {
  __rusinvestTrashPurgeStarted?: boolean;
  __rusinvestTrashPurgeTimer?: ReturnType<typeof setInterval>;
};

const INTERVAL_MS = Number(process.env.TRASH_PURGE_INTERVAL_MS) || 6 * 60 * 60 * 1000;
const START_DELAY_MS = Number(process.env.TRASH_PURGE_START_DELAY_MS) || 90_000;

function shouldStartTrashPurge() {
  if (process.env.TRASH_AUTO_PURGE === "0") return false;
  if (process.env.NODE_ENV === "production") return true;
  return process.env.TRASH_AUTO_PURGE === "1";
}

export function startTrashPurgeScheduler() {
  if (!shouldStartTrashPurge()) {
    if (process.env.TRASH_AUTO_PURGE === "0") {
      console.info("[trash-purge] отключена (TRASH_AUTO_PURGE=0)");
    }
    return;
  }
  if (globalForTrashPurge.__rusinvestTrashPurgeStarted) return;
  globalForTrashPurge.__rusinvestTrashPurgeStarted = true;

  const run = () => {
    void purgeExpiredTrash()
      .then((result) => {
        if (result.deleted || result.skipped || result.errors) {
          console.info("[trash-purge]", JSON.stringify(result));
        }
      })
      .catch((error) => {
        console.error("[trash-purge] сбой", error);
      });
  };

  const startTimer = setTimeout(() => {
    run();
    const timer = setInterval(run, INTERVAL_MS);
    timer.unref?.();
    globalForTrashPurge.__rusinvestTrashPurgeTimer = timer;
  }, START_DELAY_MS);
  startTimer.unref?.();

  console.info(
    `[trash-purge] автоочистка включена: срок ${trashRetentionDays()} дн., интервал ${Math.round(INTERVAL_MS / 3_600_000)} ч.`
  );
}
