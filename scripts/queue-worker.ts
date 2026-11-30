import "dotenv/config";
import { processFavoriteQueue } from "../src/modules/requests/queue";
import { db } from "../src/lib/db";

// À superviser avec systemd, Docker, PM2 ou le gestionnaire de services Windows.
let stopped = false;
let wake: (() => void) | undefined;
function stop(): void { stopped = true; wake?.(); }
process.on("SIGINT", stop);
process.on("SIGTERM", stop);

async function main(): Promise<void> {
  while (!stopped) {
    try {
      const result = await processFavoriteQueue();
      console.info("[queue]", JSON.stringify(result));
    } catch (error) {
      console.error("[queue]", error instanceof Error ? error.name : "UnknownError");
    }
    if (stopped || process.argv.includes("--once")) break;
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, 60_000);
      wake = () => { clearTimeout(timer); resolve(); };
    });
    wake = undefined;
  }
}
main().finally(() => db.$disconnect()).catch(() => { process.exitCode = 1; });
