import { processContentItem } from "./pipeline";
import { pool } from "./db";

async function main() {
  const res = await pool.query(`SELECT id, creator_id FROM content_items WHERE ingestion_status = 'failed' LIMIT 1`);
  if (res.rows.length === 0) {
    console.log("No failed items.");
    return;
  }
  const item = res.rows[0];
  console.log(`Processing item ${item.id}...`);
  await processContentItem(item.creator_id, item.id, "extract");
  console.log("Done.");
  process.exit(0);
}

main();
