import { startWorker } from "./worker.js";

const runtime = await startWorker();

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    runtime
      .shutdown()
      .then((report) => {
        process.exit(report.forced ? 1 : 0);
      })
      .catch(() => {
        process.exit(1);
      });
  });
}
