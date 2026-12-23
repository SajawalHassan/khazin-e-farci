import "dotenv/config";
import { importGanjoor } from "@/lib/import/import-ganjoor";
import { conn } from "@/lib/db/client";

const dataDir = process.argv[2] ?? process.env.GANJOOR_DATA_DIR ?? "./data/ganjoor-data";
const limit = process.argv[3] ? Number(process.argv[3]) : undefined;

importGanjoor({
  dataDir,
  limitPoems: Number.isFinite(limit) ? limit : undefined,
  sourceCommitSha: process.env.GANJOOR_DATA_COMMIT,
})
  .then(async () => {
    await conn.end({ timeout: 5 });
  })
  .catch(async (e) => {
    console.error(e);
    await conn.end({ timeout: 5 });
    process.exit(1);
  });
