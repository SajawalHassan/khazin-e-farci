export const CUSTOM_PROVIDER = "gemini" as const;
export const CUSTOM_PROMPT_VERSION = "khazin-custom-en-v1";
export const CUSTOM_TRANSCRIPTION_PROMPT_VERSION = "khazin-transcribe-fa-v1";

export const CUSTOM_TEXT_CREDITS = 1;
export const CUSTOM_PHOTO_CREDITS = 3;

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const ALLOWED_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
] as const;
export type AllowedImageMimeType = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];

export const MAX_CUSTOM_TEXT_INPUT_CHARS = 30_000;
export const MAX_TRANSCRIPTION_CHARS = 50_000;
export const DRAFT_LEASE_MS = 90_000;

export const COMMUNITY_PAGE_SIZE = 10;
export const NOTIFICATIONS_LIMIT = 100;
export const REPORT_DETAILS_MAX_LENGTH = 500;

export const REPORT_REASONS = [
  "spam",
  "inappropriate",
  "off_topic",
  "harassment",
  "copyright",
  "other",
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
