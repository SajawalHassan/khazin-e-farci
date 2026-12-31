export const CUSTOM_PROVIDER = "gemini" as const;
export const CUSTOM_PROMPT_VERSION = "khazin-custom-en-v1";
export const CUSTOM_SCRIPT_CONVERSION_PROMPT_VERSION = "khazin-script-conversion-fa-v2";

export const CUSTOM_TEXT_CREDITS = 1;

export const MAX_CUSTOM_TEXT_INPUT_CHARS = 30_000;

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
