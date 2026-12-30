import { openIdentityDatabase } from "@hokkam/database";
import { matchService } from "../../apps/server/dist/match-service.js";

const db = openIdentityDatabase(process.env.TEST_DATABASE_URL);
process.once("message", async ({ matchId, actor, generation, cmd, now }) => {
  const result = await matchService(db, () => now).command(
    matchId,
    actor,
    generation,
    cmd,
  );
  // Test control signal only. No application ACK is delivered to the caller.
  process.send({ committed: result.ok });
});
