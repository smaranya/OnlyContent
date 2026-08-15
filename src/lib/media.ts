import fs from "fs/promises";
import path from "path";
import { create } from "youtube-dl-exec";
import ffmpeg from "fluent-ffmpeg";

// Fix for Next.js Webpack messing up __dirname for internal binary paths:
// We explicitly point to the binary installed by the package postinstall script.
const ytDlpPath = path.resolve(process.cwd(), "node_modules/youtube-dl-exec/bin/yt-dlp");
const youtubedl = create(ytDlpPath);

/**
 * Downloads a video from YouTube (or supported platforms) to the specified directory.
 * Optimizes for smaller file size (480p max) since Gemini only samples at 1fps anyway.
 */
export async function downloadVideo(url: string, outputDir: string, videoId: string): Promise<string> {
  await fs.mkdir(outputDir, { recursive: true });
  const outputPath = path.join(outputDir, `${videoId}.%(ext)s`);

  console.log(`[media] Downloading video from ${url}...`);
  await youtubedl(url, {
    // best video up to 480p + best audio, merge into mp4
    format: "bestvideo[height<=480][ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best",
    output: outputPath,
    noCheckCertificates: true,
    noWarnings: true,
    addHeader: ["referer:youtube.com", "user-agent:Mozilla/5.0"],
  });

  // youtube-dl-exec doesn't return the exact final filename if it had to merge,
  // so we scan the directory for the file starting with videoId.
  const files = await fs.readdir(outputDir);
  const downloadedFile = files.find((f) => f.startsWith(videoId));
  if (!downloadedFile) {
    throw new Error(`Failed to find downloaded file for videoId ${videoId}`);
  }

  return path.join(outputDir, downloadedFile);
}

/**
 * Gets the exact duration of a video file in seconds.
 */
function getVideoDuration(filePath: string): Promise<number> {
  return new Promise((resolve, reject) => {
    ffmpeg.ffprobe(filePath, (err, metadata) => {
      if (err) return reject(err);
      const duration = metadata.format.duration;
      if (typeof duration === "number") resolve(duration);
      else reject(new Error("Could not determine video duration"));
    });
  });
}

/**
 * Splits a video into segments of `chunkDurationSec` without re-encoding (-c copy).
 * This is extremely fast but relies on keyframes, so chunk times are approximate.
 * Returns an array of paths to the generated chunks.
 */
export async function splitVideo(filePath: string, chunkDurationSec: number = 60): Promise<string[]> {
  const duration = await getVideoDuration(filePath);
  
  // If the video is shorter than the max chunk size, no need to split.
  if (duration <= chunkDurationSec) {
    return [filePath];
  }

  console.log(`[media] Video is ${duration}s, splitting into ${chunkDurationSec}s chunks...`);
  
  const parsedPath = path.parse(filePath);
  const outPattern = path.join(parsedPath.dir, `${parsedPath.name}_part%03d${parsedPath.ext}`);

  await new Promise<void>((resolve, reject) => {
    ffmpeg(filePath)
      .outputOptions([
        "-c copy", // stream copy (no re-encode, super fast)
        "-f segment",
        `-segment_time ${chunkDurationSec}`,
        "-reset_timestamps 1",
      ])
      .output(outPattern)
      .on("end", () => resolve())
      .on("error", (err) => reject(err))
      .run();
  });

  // Find all generated parts
  const files = await fs.readdir(parsedPath.dir);
  const partFiles = files
    .filter((f) => f.startsWith(`${parsedPath.name}_part`))
    .sort()
    .map((f) => path.join(parsedPath.dir, f));

  if (partFiles.length === 0) {
    throw new Error("FFmpeg completed but no part files were found.");
  }

  return partFiles;
}

/**
 * Clean up downloaded media files from a directory.
 */
export async function cleanupMediaDir(dirPath: string): Promise<void> {
  try {
    await fs.rm(dirPath, { recursive: true, force: true });
  } catch (error) {
    console.error(`[media] Failed to clean up ${dirPath}:`, error);
  }
}
