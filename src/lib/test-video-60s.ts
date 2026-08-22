import { GoogleGenAI } from "@google/genai";
import fs from "fs/promises";
import { execSync } from "child_process";

async function main() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY required");
  
  const client = new GoogleGenAI({ apiKey });
  
  console.log("Generating 60-second real video file (using ffmpeg testsrc)...");
  execSync("ffmpeg -y -f lavfi -i testsrc=duration=60:size=854x480:rate=30 -c:v libx264 -crf 28 dummy60.mp4", { stdio: 'ignore' });
  
  const data = await fs.readFile("dummy60.mp4");
  console.log(`Video size: ${(data.length / 1024 / 1024).toFixed(2)} MB`);
  console.log(`Base64 length: ${data.toString("base64").length} chars`);
  
  try {
    const res = await client.models.embedContent({
      model: "gemini-embedding-2",
      contents: [{
        inlineData: {
          mimeType: "video/mp4",
          data: data.toString("base64")
        }
      }]
    });
    console.log("embedContent inline SUCCESS! Dimensions:", res.embeddings?.[0]?.values?.length);
  } catch (err: any) {
    console.error("embedContent inline FAILED:", err?.message || err);
  }
}

main();
