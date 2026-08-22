import { google, youtube_v3 } from "googleapis";

const youtube = google.youtube({
  version: "v3",
  auth: process.env.YOUTUBE_API_KEY,
});

export interface YouTubeChannelInfo {
  platformId: string;
  displayName: string;
  platformUrl: string;
  description: string;
  thumbnailUrl: string;
  subscriberCount: string;
  videoCount: string;
}

/**
 * Resolves a YouTube input (channel URL, handle, or channel ID) to channel metadata.
 *
 * Supported input formats:
 *   - https://www.youtube.com/channel/UC...
 *   - https://www.youtube.com/@handle
 *   - @handle
 *   - UC... (raw channel ID)
 */
export async function resolveYouTubeChannel(
  input: string
): Promise<YouTubeChannelInfo> {
  const trimmed = input.trim();

  // Try to extract channel ID from a /channel/ URL
  const channelIdMatch = trimmed.match(
    /youtube\.com\/channel\/(UC[a-zA-Z0-9_-]+)/
  );
  if (channelIdMatch) {
    return fetchChannelById(channelIdMatch[1]);
  }

  // Try to extract a handle from a /@handle URL or bare @handle
  const handleMatch = trimmed.match(
    /(?:youtube\.com\/)?\@([a-zA-Z0-9._-]+)/
  );
  if (handleMatch) {
    return fetchChannelByHandle(handleMatch[1]);
  }

  // Treat as raw channel ID if it starts with UC
  if (trimmed.startsWith("UC") && trimmed.length >= 20) {
    return fetchChannelById(trimmed);
  }

  throw new Error(
    'Could not parse input. Please provide a YouTube channel URL (e.g. https://youtube.com/@handle), a @handle, or a channel ID starting with "UC".'
  );
}

async function fetchChannelById(
  channelId: string
): Promise<YouTubeChannelInfo> {
  const response = await youtube.channels.list({
    part: ["snippet", "statistics"],
    id: [channelId],
  });

  const channel = response.data.items?.[0];
  if (!channel) {
    throw new Error(`No YouTube channel found for ID: ${channelId}`);
  }

  return mapChannelToInfo(channel);
}

async function fetchChannelByHandle(
  handle: string
): Promise<YouTubeChannelInfo> {
  const response = await youtube.channels.list({
    part: ["snippet", "statistics"],
    forHandle: handle,
  });

  const channel = response.data.items?.[0];
  if (!channel) {
    throw new Error(`No YouTube channel found for handle: @${handle}`);
  }

  return mapChannelToInfo(channel);
}

function mapChannelToInfo(
  channel: youtube_v3.Schema$Channel
): YouTubeChannelInfo {
  return {
    platformId: channel.id!,
    displayName: channel.snippet?.title ?? "Unknown",
    platformUrl: `https://www.youtube.com/channel/${channel.id}`,
    description: channel.snippet?.description ?? "",
    thumbnailUrl:
      channel.snippet?.thumbnails?.high?.url ??
      channel.snippet?.thumbnails?.default?.url ??
      "",
    subscriberCount:
      channel.statistics?.subscriberCount ?? "0",
    videoCount: channel.statistics?.videoCount ?? "0",
  };
}
