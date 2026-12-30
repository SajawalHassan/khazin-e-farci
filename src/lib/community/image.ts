import {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_IMAGE_BYTES,
  type AllowedImageMimeType,
} from "./config";

export type ImageValidationError = "empty" | "too_large" | "invalid_type" | "invalid_content";

export type ImageValidationResult =
  | { ok: true; mimeType: AllowedImageMimeType }
  | { ok: false; error: ImageValidationError };

const JPEG_MAGIC = [0xff, 0xd8, 0xff];
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const HEIC_BRANDS = new Set(["heic", "heix", "hevc", "hevx", "heim", "heis", "hevm", "hevs"]);
const HEIF_BRANDS = new Set(["mif1", "msf1"]);

function ascii(bytes: Uint8Array, start: number, length: number): string {
  return String.fromCharCode(...bytes.slice(start, start + length));
}

export function sniffImageMime(bytes: Uint8Array): AllowedImageMimeType | null {
  if (bytes.length >= JPEG_MAGIC.length && JPEG_MAGIC.every((b, i) => bytes[i] === b)) {
    return "image/jpeg";
  }
  if (bytes.length >= PNG_MAGIC.length && PNG_MAGIC.every((b, i) => bytes[i] === b)) {
    return "image/png";
  }
  if (
    bytes.length >= 12 &&
    ascii(bytes, 0, 4) === "RIFF" &&
    ascii(bytes, 8, 4) === "WEBP"
  ) {
    return "image/webp";
  }
  if (bytes.length >= 12 && ascii(bytes, 4, 4) === "ftyp") {
    const brand = ascii(bytes, 8, 4).toLowerCase();
    if (HEIC_BRANDS.has(brand)) return "image/heic";
    if (HEIF_BRANDS.has(brand)) return "image/heif";
  }
  return null;
}

function family(mime: string): "jpeg" | "png" | "webp" | "heif" | "unknown" {
  if (mime === "image/jpeg") return "jpeg";
  if (mime === "image/png") return "png";
  if (mime === "image/webp") return "webp";
  if (mime === "image/heic" || mime === "image/heif") return "heif";
  return "unknown";
}

export function validateImageUpload(
  bytes: Uint8Array,
  declaredType: string | null | undefined,
  byteLength = bytes.byteLength,
): ImageValidationResult {
  if (byteLength <= 0 || bytes.byteLength === 0) return { ok: false, error: "empty" };
  if (byteLength > MAX_IMAGE_BYTES) return { ok: false, error: "too_large" };

  const declared = (declaredType ?? "").trim().toLowerCase();
  const declaredAllowed =
    declared.length > 0 && (ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(declared);
  if (declared.length > 0 && !declaredAllowed) {
    return { ok: false, error: "invalid_type" };
  }
  const sniffed = sniffImageMime(bytes);
  if (!sniffed) return { ok: false, error: "invalid_content" };
  if (declaredAllowed && family(sniffed) !== family(declared)) {
    return { ok: false, error: "invalid_content" };
  }
  return { ok: true, mimeType: sniffed };
}
