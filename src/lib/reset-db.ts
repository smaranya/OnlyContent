import { pool } from "./db";

async function main() {
  console.log("Resetting database tables...");
  
  try {
    // Truncating creators CASCADE will also truncate content_items, content_chunks, and ingestion_log
    // due to ON DELETE CASCADE constraints.
    // If the creators table doesn't have CASCADE for everything, we list them explicitly to be safe.
    await pool.query(`
      TRUNCATE TABLE 
        content_chunks, 
        ingestion_log, 
        content_items, 
        creators 
      CASCADE;
    `);
    console.log("✅ All tables truncated successfully.");
    process.exit(0);
  } catch (error) {
    console.error("❌ Error truncating tables:", error);
    process.exit(1);
  }
}

main();
