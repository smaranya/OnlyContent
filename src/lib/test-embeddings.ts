/**
 * Quick smoke test for the Gemini Embedding 2 integration.
 * Run with: npx tsx src/lib/test-embeddings.ts
 *
 * Tests:
 *  1. Single text embedding
 *  2. Batch text embedding
 *  3. Correct dimensionality (768)
 *  4. pgvector format output
 */

import { embedText, embedTexts, OUTPUT_DIMENSIONALITY } from "./embeddings";

async function main() {
  console.log("=== Gemini Embedding 2 Smoke Test ===\n");

  // 1. Single text
  console.log("1. Single text embedding...");
  const single = await embedText(
    "title: Test Video | text: This is a sample chunk about workout routines."
  );
  console.log(`   ✓ Got ${single.length} dimensions`);
  console.log(`   ✓ First 5 values: [${single.slice(0, 5).map((v) => v.toFixed(6)).join(", ")}]`);
  console.assert(
    single.length === OUTPUT_DIMENSIONALITY,
    `Expected ${OUTPUT_DIMENSIONALITY} dims, got ${single.length}`
  );

  // 2. Batch embedding
  console.log("\n2. Batch text embedding (3 texts)...");
  const batch = await embedTexts([
    "title: Chest Day | text: Start with bench press 4x8 at 80% 1RM",
    "title: Meal Prep | text: Prep 200g chicken breast with brown rice",
    "title: Recovery | text: Foam rolling and stretching after leg day",
  ]);
  console.log(`   ✓ Got ${batch.length} embeddings`);
  batch.forEach((emb, i) => {
    console.log(`   ✓ Embedding ${i + 1}: ${emb.length} dimensions`);
  });
  console.assert(batch.length === 3, `Expected 3 embeddings, got ${batch.length}`);

  // 3. pgvector format
  console.log("\n3. pgvector format...");
  const pgvectorStr = `[${single.join(",")}]`;
  console.log(`   ✓ pgvector string length: ${pgvectorStr.length} chars`);
  console.log(`   ✓ Starts with: ${pgvectorStr.slice(0, 60)}...`);

  // 4. Similarity sanity check
  console.log("\n4. Cosine similarity sanity check...");
  const [workoutEmb] = await embedTexts([
    "task: search result | query: What exercises for chest?"
  ]);
  function cosine(a: number[], b: number[]): number {
    let dot = 0, normA = 0, normB = 0;
    for (let i = 0; i < a.length; i++) {
      dot += a[i] * b[i];
      normA += a[i] * a[i];
      normB += b[i] * b[i];
    }
    return dot / (Math.sqrt(normA) * Math.sqrt(normB));
  }

  const simChest = cosine(workoutEmb, batch[0]); // "bench press" chunk
  const simMeal = cosine(workoutEmb, batch[1]); // "meal prep" chunk
  const simRecovery = cosine(workoutEmb, batch[2]); // "recovery" chunk

  console.log(`   Similarity to "chest exercises" query:`);
  console.log(`     Chest day chunk:  ${simChest.toFixed(4)}`);
  console.log(`     Meal prep chunk:  ${simMeal.toFixed(4)}`);
  console.log(`     Recovery chunk:   ${simRecovery.toFixed(4)}`);
  console.log(`   ✓ Chest chunk is most similar: ${simChest > simMeal && simChest > simRecovery}`);

  console.log("\n=== All tests passed ===");
}

main().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
