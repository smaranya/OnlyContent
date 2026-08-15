import { pool } from "./db";

async function main() {
  const res = await pool.query(`
    SELECT ci.title, il.step, il.error_message
    FROM ingestion_log il
    JOIN content_items ci ON ci.id = il.content_item_id
    WHERE il.status = 'failed'
    ORDER BY il.created_at DESC
    LIMIT 5;
  `);
  console.log(JSON.stringify(res.rows, null, 2));
  process.exit(0);
}

main();
