import { google } from "googleapis";

const youtube = google.youtube({
  version: "v3",
  auth: process.env.YOUTUBE_API_KEY,
});

export interface YouTubeVideoItem {
  platformContentId: string;
  title: string;
  description: string;
  sourceUrl: string;
  publishedAt: string | null;
  thumbnailUrl: string;
}

export async function fetchChannelVideos(
  channelId: string,
  maxResults = 25
): Promise<YouTubeVideoItem[]> {
  const channelRes = await youtube.channels.list({
    part: ["contentDetails"],
    id: [channelId],
  });

  const uploadsPlaylistId =
    channelRes.data.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;

  if (!uploadsPlaylistId) {
    throw new Error(`Could not find uploads playlist for channel ${channelId}`);
  }

  const playlistRes = await youtube.playlistItems.list({
    part: ["snippet", "contentDetails"],
    playlistId: uploadsPlaylistId,
    maxResults,
  });

  const items = playlistRes.data.items ?? [];

  return items
    .filter((item) => item.contentDetails?.videoId)
    .map((item) => ({
      platformContentId: item.contentDetails!.videoId!,
      title: item.snippet?.title ?? "Untitled",
      description: item.snippet?.description ?? "",
      sourceUrl: `https://www.youtube.com/watch?v=${item.contentDetails!.videoId}`,
      publishedAt: item.snippet?.publishedAt ?? null,
      thumbnailUrl:
        item.snippet?.thumbnails?.medium?.url ??
        item.snippet?.thumbnails?.default?.url ??
        "",
    }));
}

export function chunkText(text: string, chunkSize = 800, overlap = 100): string[] {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return [];

  const chunks: string[] = [];
  let start = 0;

  while (start < normalized.length) {
    const end = Math.min(start + chunkSize, normalized.length);
    chunks.push(normalized.slice(start, end));
    if (end >= normalized.length) break;
    start = Math.max(end - overlap, start + 1);
  }

  return chunks;
}
