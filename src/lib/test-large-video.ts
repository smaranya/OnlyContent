import { GoogleGenAI } from "@google/genai";
import fs from "fs/promises";
import { execSync } from "child_process";

async function main() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY required");
  
  const client = new GoogleGenAI({ apiKey });
  
  // Generate a large dummy file with random data
  console.log("Generating 15MB dummy video file (using random data)...");
  // dd to create 15MB file
  execSync("dd if=/dev/urandom of=dummy15.mp4 bs=1024 count=15000", { stdio: 'ignore' });
  
  const data = await fs.readFile("dummy15.mp4");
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
