import { downloadVideo } from "./media";
import path from "path";
import os from "os";

async function main() {
  const url = "https://www.youtube.com/watch?v=ainlOzmb39Q";
  const videoId = "ainlOzmb39Q";
  const outDir = path.join(os.tmpdir(), "onlycontent_test");

  try {
    console.log(`Testing yt-dlp download for ${url}...`);
    const result = await downloadVideo(url, outDir, videoId);
    console.log(`Success: ${result}`);
  } catch (error: any) {
    console.error("Test failed with error:", error);
    console.error("Error message:", error.message);
  }
}

main();
