import { GoogleGenAI } from "@google/genai";
import fs from "fs/promises";
import path from "path";

async function main() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY required");
  
  const client = new GoogleGenAI({ apiKey });
  
  const tinyPng = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  
  try {
    const res = await client.models.embedContent({
      model: "gemini-embedding-2",
      contents: [{
        inlineData: {
          mimeType: "image/png",
          data: tinyPng
        }
      }]
    });
    console.log("embedContent inline SUCCESS! Dimensions:", res.embeddings?.[0]?.values?.length);
  } catch (err: any) {
    console.error("embedContent inline FAILED:", err?.message || err);
  }
}

main();
