import sharp from "sharp";

const ALLOWED_MIMES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const ALLOWED_EXT = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif"]);

export function isAllowedImageUpload(fileName: string, mime: string) {
  const ext = fileName.includes(".") ? fileName.slice(fileName.lastIndexOf(".")).toLowerCase() : "";
  const type = (mime || "").split(";")[0].trim().toLowerCase();
  const extOk = ALLOWED_EXT.has(ext);
  const mimeOk = ALLOWED_MIMES.has(type);
  if (extOk) {
    if (type && type !== "application/octet-stream" && !mimeOk) return false;
    return true;
  }
  return mimeOk;
}

export async function convertImageToWebp(
  input: Buffer,
  opts: { maxWidth: number; quality?: number }
): Promise<Buffer> {
  return sharp(input, { failOn: "truncated" })
    .rotate()
    .resize({
      width: opts.maxWidth,
      height: opts.maxWidth,
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality: opts.quality ?? 80, effort: 4, alphaQuality: 85 })
    .toBuffer();
}
