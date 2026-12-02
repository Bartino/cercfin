import {
  getSchedulerConfig,
  saveSchedulerConfig,
  type SchedulerConfig,
} from "./db";
import { runMilanFinanceSync } from "./sync";

class LocalSyncScheduler {
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  getStatus(): SchedulerConfig & { isSyncRunning: boolean } {
    return {
      ...getSchedulerConfig(),
      isSyncRunning: this.running,
    };
  }

  configure(enabled: boolean, intervalHours: number): SchedulerConfig {
    const safeHours = Math.max(1, Math.min(168, Math.round(intervalHours)));
    const nextRunAt = enabled
      ? new Date(Date.now() + safeHours * 3600 * 1000).toISOString()
      : null;

    const cfg = saveSchedulerConfig({
      enabled,
      intervalHours: safeHours,
      nextRunAt,
    });

    this.armTimer(cfg);
    return cfg;
  }

  private armTimer(cfg: SchedulerConfig): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (!cfg.enabled) return;

    const ms = cfg.intervalHours * 3600 * 1000;
    this.timer = setInterval(() => {
      void this.triggerScheduledRun();
    }, ms);
    if (typeof this.timer.unref === "function") {
      this.timer.unref();
    }
  }

  async triggerScheduledRun(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await runMilanFinanceSync();
      const cfg = getSchedulerConfig();
      const now = new Date();
      saveSchedulerConfig({
        lastRunAt: now.toISOString(),
        nextRunAt: cfg.enabled
          ? new Date(now.getTime() + cfg.intervalHours * 3600 * 1000).toISOString()
          : null,
      });
    } finally {
      this.running = false;
    }
  }
}

const globalForSched = globalThis as unknown as {
  __cercfinScheduler?: LocalSyncScheduler;
};

export const localScheduler =
  globalForSched.__cercfinScheduler ?? new LocalSyncScheduler();

if (process.env.NODE_ENV !== "production") {
  globalForSched.__cercfinScheduler = localScheduler;
}
