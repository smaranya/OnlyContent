import { GoogleGenAI } from "@google/genai";
import fs from "fs/promises";

/**
 * Gemini Embedding 2 integration for the ingestion pipeline.
 *
 * Handles:
 *  - Single and batch text embedding via `embedContent`
 *  - Configurable output dimensionality (768 for MVP, up to 3072)
 *  - Exponential backoff for rate-limit (429) and transient errors
 *
 * Model limits (Gemini Embedding 2):
 *  - Text: 8,192 tokens per request (~6,000 English words)
 *  - Output dims: 128–3,072 (default 3,072; we use 768 for MVP)
 *  - Supports batch: multiple texts in one `embedContent` call
 */

// ---------------------------------------------------------------------------
// Client (lazy singleton)
// ---------------------------------------------------------------------------

let _client: GoogleGenAI | null = null;

function getClient(): GoogleGenAI {
  if (!_client) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error(
        "GEMINI_API_KEY is not set. Add it to .env.local to enable the embedding pipeline."
      );
    }
    _client = new GoogleGenAI({ apiKey });
  }
  return _client;
}

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

const EMBEDDING_MODEL = "gemini-embedding-2";

/**
 * MVP uses 768 dimensions (fast, small storage, still high quality via MRL).
 * Upgrade to 1536 or 3072 for production quality — just change this value
 * and re-embed. The schema in schema.ts uses VECTOR(768) to match.
 */
const OUTPUT_DIMENSIONALITY = 768;

/**
 * Max texts to batch in a single embedContent call.
 * The API supports multiple contents per request. We cap at 100 to stay
 * well within payload size limits and keep individual request latency
 * reasonable.
 */
const MAX_BATCH_SIZE = 100;

// ---------------------------------------------------------------------------
// Retry configuration
// ---------------------------------------------------------------------------

const MAX_RETRIES = 5;
const BASE_DELAY_MS = 1_000;
const MAX_DELAY_MS = 60_000;

function isRetryable(error: unknown): boolean {
  if (error instanceof Error) {
    const msg = error.message.toLowerCase();
    // 429 rate limit, 503 service unavailable, transient network errors
    return (
      msg.includes("429") ||
      msg.includes("resource_exhausted") ||
      msg.includes("rate") ||
      msg.includes("503") ||
      msg.includes("unavailable") ||
      msg.includes("econnreset") ||
      msg.includes("etimedout") ||
      msg.includes("fetch failed")
    );
  }
  return false;
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ---------------------------------------------------------------------------
// Core embedding functions
// ---------------------------------------------------------------------------

/**
 * Embed a single text string. Returns a float array of `OUTPUT_DIMENSIONALITY`
 * length. Retries with exponential backoff on transient/rate-limit errors.
 */
export async function embedText(text: string): Promise<number[]> {
  const results = await embedTexts([text]);
  return results[0];
}

/**
 * Uploads a local file to the Gemini File API and waits for it to become ACTIVE.
 * Required for video processing (which must be processed server-side).
 */
export async function uploadMediaToGemini(filePath: string, mimeType: string, displayName?: string): Promise<string> {
  const client = getClient();
  
  console.log(`[embeddings] Uploading ${filePath} to Gemini File API...`);
  let uploadedFile = await client.files.upload({
    file: filePath,
    config: {
      mimeType,
      displayName: displayName ?? filePath.split('/').pop(),
    }
  });

  console.log(`[embeddings] Uploaded ${uploadedFile.name}. Waiting for ACTIVE state...`);

  // Poll until active (videos take a few seconds to process)
  let state = (uploadedFile as any).state;
  while (state === "PROCESSING" || !state) {
    await sleep(2000);
    uploadedFile = await client.files.get({ name: uploadedFile.name! });
    state = (uploadedFile as any).state;
  }

  if (state === "FAILED") {
    throw new Error(`Gemini File API processing failed for ${uploadedFile.name}`);
  }

  console.log(`[embeddings] File ${uploadedFile.name} is ACTIVE.`);
  if (!uploadedFile.uri) {
    throw new Error(`File ${uploadedFile.name} has no URI`);
  }
  return uploadedFile.uri;
}

/**
 * Embed a local media file (Video/Audio/Image) natively using inlineData.
 * Follows the official Google Colab notebook pattern for Gemini Embedding 2.
 * Bypasses the File API Cloud Storage bug.
 */
export async function embedMedia(filePath: string, mimeType: string, fallbackText: string): Promise<number[]> {
  const client = getClient();

  console.log(`[embeddings] Reading local file ${filePath} for native multimodal embedding...`);
  const fileBuffer = await fs.readFile(filePath);
  const base64Data = fileBuffer.toString("base64");
  console.log(`[embeddings] File size: ${(fileBuffer.length / 1024 / 1024).toFixed(2)} MB. Embedding via inlineData...`);

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      const response = await client.models.embedContent({
        model: EMBEDDING_MODEL,
        contents: [
          {
            inlineData: {
              mimeType,
              data: base64Data,
            }
          }
        ],
        config: {
          outputDimensionality: OUTPUT_DIMENSIONALITY,
        },
      });

      const embeddings = response.embeddings;
      if (!embeddings || embeddings.length === 0 || !embeddings[0].values) {
        throw new Error("Empty embedding values returned from API for media");
      }
      return embeddings[0].values;
    } catch (error) {
      if (attempt < MAX_RETRIES && isRetryable(error)) {
        const delay = Math.min(
          BASE_DELAY_MS * Math.pow(2, attempt) + Math.random() * 500,
          MAX_DELAY_MS
        );
        console.warn(
          `[embeddings] Retryable error on media embed attempt ${attempt + 1}/${MAX_RETRIES + 1}, retrying in ${Math.round(delay)}ms:`,
          error instanceof Error ? error.message : error
        );
        await sleep(delay);
        continue;
      }
      throw error;
    }
  }

  throw new Error("Media embedding failed after all retries");
}

/**
 * Embed multiple texts in batches. Returns an array of float arrays,
 * one per input text, in the same order.
 *
 * Texts are batched into groups of MAX_BATCH_SIZE and each batch is sent
 * as a single API call. Rate-limit errors trigger exponential backoff.
 */
export async function embedTexts(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];

  const allEmbeddings: number[][] = [];

  for (let i = 0; i < texts.length; i += MAX_BATCH_SIZE) {
    const batch = texts.slice(i, i + MAX_BATCH_SIZE);
    const batchEmbeddings = await embedBatchWithRetry(batch);
    allEmbeddings.push(...batchEmbeddings);
  }

  return allEmbeddings;
}

/**
 * Internal: send one batch to the API with retry logic.
 */
async function embedBatchWithRetry(texts: string[]): Promise<number[][]> {
  const client = getClient();

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      const response = await client.models.embedContent({
        model: EMBEDDING_MODEL,
        contents: texts,
        config: {
          outputDimensionality: OUTPUT_DIMENSIONALITY,
        },
      });

      const embeddings = response.embeddings;
      if (!embeddings || embeddings.length !== texts.length) {
        throw new Error(
          `Embedding count mismatch: expected ${texts.length}, got ${embeddings?.length ?? 0}`
        );
      }

      return embeddings.map((e) => {
        if (!e.values || e.values.length === 0) {
          throw new Error("Empty embedding values returned from API");
        }
        return e.values;
      });
    } catch (error) {
      if (attempt < MAX_RETRIES && isRetryable(error)) {
        const delay = Math.min(
          BASE_DELAY_MS * Math.pow(2, attempt) + Math.random() * 500,
          MAX_DELAY_MS
        );
        console.warn(
          `[embeddings] Retryable error on attempt ${attempt + 1}/${MAX_RETRIES + 1}, ` +
            `retrying in ${Math.round(delay)}ms:`,
          error instanceof Error ? error.message : error
        );
        await sleep(delay);
        continue;
      }
      throw error;
    }
  }

  // Unreachable, but TypeScript needs it
  throw new Error("Embedding failed after all retries");
}

// ---------------------------------------------------------------------------
// Exported constants (useful for callers that need to know config)
// ---------------------------------------------------------------------------

export { EMBEDDING_MODEL, OUTPUT_DIMENSIONALITY, MAX_BATCH_SIZE };
