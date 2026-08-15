import { downloadVideo, splitVideo, cleanupMediaDir } from "./media";
import { uploadMediaToGemini, embedMedia } from "./embeddings";
import path from "path";
import fs from "fs/promises";

async function main() {
  const videoId = "jNQXAC9IVRw"; // "Me at the zoo" - shortest video on YouTube
  const url = `https://www.youtube.com/watch?v=${videoId}`;
  const outDir = path.join(process.cwd(), "tmp_media", videoId);

  console.log("=== Testing Media Pipeline ===");
  try {
    // 1. Download
    console.log(`\n1. Downloading ${url}...`);
    const filePath = await downloadVideo(url, outDir, videoId);
    console.log(`   ✓ Downloaded to: ${filePath}`);

    // 2. Split (with a short 10s chunk duration for testing)
    console.log(`\n2. Splitting video (10s chunks)...`);
    const parts = await splitVideo(filePath, 10);
    console.log(`   ✓ Split into ${parts.length} parts:`);
    parts.forEach((p, i) => console.log(`     - Part ${i + 1}: ${path.basename(p)}`));

    // 3. Upload & Embed first part
    if (parts.length > 0) {
      console.log(`\n3. Uploading ${parts[0]} to Gemini...`);
      const uri = await uploadMediaToGemini(parts[0], "video/mp4", `${videoId}_part1`);
      console.log(`   ✓ Uploaded! URI: ${uri}`);

      console.log(`\n4. Generating embeddings...`);
      const vector = await embedMedia(uri, "video/mp4", "Me at the zoo part 1");
      console.log(`   ✓ Got embedding vector of length ${vector.length}`);
      console.log(`   ✓ Sample: [${vector.slice(0, 3).map(v => v.toFixed(4)).join(", ")} ...]`);
    }

    console.log("\n=== Test completed successfully ===");
  } catch (error) {
    console.error("\n❌ Test failed:", error);
  } finally {
    console.log(`\nCleaning up ${outDir}...`);
    await cleanupMediaDir(outDir);
  }
}

main();
