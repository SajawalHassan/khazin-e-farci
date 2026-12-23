import "dotenv/config";
import { rebuildSearchIndex } from "@/lib/search/indexer";
import { conn } from "@/lib/db/client";

rebuildSearchIndex()
  .then(async () => {
    await conn.end({ timeout: 5 });
    console.log("Search index rebuilt");
  })
  .catch(async (e) => {
    console.error(e);
    await conn.end({ timeout: 5 });
    process.exit(1);
  });
