// Bundled by Wrangler after `opennextjs-cloudflare build`. Not part of the Next app.
// The import below only exists after the OpenNext build, so it cannot be
// @ts-expect-error: that would fail once the file is there.
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore `.open-next/worker.js` is generated at build time.
import { default as handler } from "../.open-next/worker.js";
import { useScheduledD1 } from "./lib/db";
import { lapseEndedMemberships } from "./lib/memberships/lapse";
import { settleHouseholds } from "./lib/memberships/settle-households";
import { runClassSync } from "./lib/sync/run";
import { prunePinRows } from "./lib/workstation/pin-throttle";

type WorkerEnv = { DB?: Parameters<typeof useScheduledD1>[0] };

const worker = {
  fetch: handler.fetch,

  async scheduled(
    _event: unknown,
    env: WorkerEnv,
    ctx: { waitUntil: (promise: Promise<unknown>) => void },
  ) {
    ctx.waitUntil(
      (async () => {
        useScheduledD1(env.DB ?? null);
        try {
          // Never throws: a failed prune must not stop the class sync.
          const pruned = await prunePinRows();
          if (pruned > 0) console.info(JSON.stringify({ cron: "pin-rows", pruned }));
          // Never throws either. Gifted memberships that have run out.
          const lapsed = await lapseEndedMemberships();
          if (lapsed > 0) console.info(JSON.stringify({ cron: "memberships", lapsed }));
          const result = await runClassSync();
          console.info(JSON.stringify({ cron: "zeffy-classes", ...result }));
          // After the payments are in. Never throws.
          const settled = await settleHouseholds();
          if (settled > 0) console.info(JSON.stringify({ cron: "households", settled }));
        } finally {
          useScheduledD1(null);
        }
      })(),
    );
  },
};

export default worker;

// Required when the app uses the DO queue or tag cache.
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore generated at build time
export { DOQueueHandler, DOShardedTagCache } from "../.open-next/worker.js";
