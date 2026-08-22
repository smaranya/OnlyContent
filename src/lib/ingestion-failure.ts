/**
 * Categorizes raw ingestion errors into a stable taxonomy the UI can render.
 * Adding a new category: extend the Category union, add a matcher, and the
 * UI auto-renders the badge + message + suggested action via categoryMeta.
 */

export type FailureCategory =
  | "transcripts_unavailable"
  | "rate_limited"
  | "region_locked"
  | "empty_input"
  | "network"
  | "unknown";

interface CategoryMeta {
  label: string;
  message: string;
  suggestedAction: string;
}

export const categoryMeta: Record<FailureCategory, CategoryMeta> = {
  transcripts_unavailable: {
    label: "Transcripts unavailable",
    message: "No captions or transcript available for this content.",
    suggestedAction:
      "Retry — captions may have been published since the last attempt.",
  },
  rate_limited: {
    label: "Rate limited",
    message: "The embedding API returned a rate-limit response.",
    suggestedAction: "Auto-retry in ~60s — no action needed.",
  },
  region_locked: {
    label: "Region-locked",
    message: "This content is not available in our server region.",
    suggestedAction: "Skip — this item cannot be ingested.",
  },
  empty_input: {
    label: "Empty input",
    message: "No extractable text was found.",
    suggestedAction:
      "Retry — a description or captions may have been added since.",
  },
  network: {
    label: "Network error",
    message: "The fetch failed due to a network error.",
    suggestedAction: "Retry from this step.",
  },
  unknown: {
    label: "Failed",
    message: "The pipeline failed at this step.",
    suggestedAction: "Retry from this step.",
  },
};

interface ClassifierInput {
  step: "extract" | "chunk" | "embed" | "upsert";
  rawError: string;
}

const TRANSCRIPT_PATTERNS = [
  /captions? (disabled|not available)/i,
  /no transcript/i,
  /transcript.*unavailable/i,
];

const RATE_LIMIT_PATTERNS = [
  /\b429\b/,
  /rate.?limit/i,
  /quota.*exceeded/i,
  /resource_exhausted/i,
];

const REGION_PATTERNS = [
  /not available in.*country/i,
  /region.?lock/i,
  /video.*blocked/i,
];

const EMPTY_PATTERNS = [/empty (input|text)/i, /no.*text.*found/i, /nothing to embed/i];

const NETWORK_PATTERNS = [
  /econnreset/i,
  /etimedout/i,
  /enotfound/i,
  /fetch failed/i,
  /network/i,
];

function matches(patterns: RegExp[], input: string): boolean {
  return patterns.some((p) => p.test(input));
}

export function classifyFailure({
  step,
  rawError,
}: ClassifierInput): FailureCategory {
  const text = rawError ?? "";

  if (step === "extract" && matches(TRANSCRIPT_PATTERNS, text)) {
    return "transcripts_unavailable";
  }
  if (matches(REGION_PATTERNS, text)) {
    return "region_locked";
  }
  if (matches(RATE_LIMIT_PATTERNS, text)) {
    return "rate_limited";
  }
  if (matches(EMPTY_PATTERNS, text) || (step === "chunk" && text.length === 0)) {
    return "empty_input";
  }
  if (matches(NETWORK_PATTERNS, text)) {
    return "network";
  }
  return "unknown";
}

export function categorizeError(
  step: "extract" | "chunk" | "embed" | "upsert",
  rawError: string | null
): FailureCategory {
  return classifyFailure({ step, rawError: rawError ?? "" });
}
