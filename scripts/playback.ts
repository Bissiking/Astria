import "dotenv/config";
import { env } from "../src/lib/env";
import { inspectReporting, PlaybackError } from "../src/modules/wrapped/reporting";
import { schedulePlayback } from "../src/modules/wrapped/schedule";

async function main() {
  const { version, earliest } = await inspectReporting();
  console.info("Playback Reporting", { version, earliest });
  if (process.argv.includes("--schedule")) {
    const { AION_URL, AION_NODE_ID } = env();
    const next = await schedulePlayback(AION_URL, AION_NODE_ID, process.env.AION_SCHEDULE_API_KEY ?? "");
    console.info("Prochain passage Aion", next);
  }
}

main().catch((error: unknown) => {
  const code = error instanceof PlaybackError || (error instanceof Error && /^AION_[A-Z_0-9]+$/.test(error.message))
    ? error.message : "Vérifiez la configuration et le contrat des API.";
  console.error(code);
  process.exitCode = 1;
});
