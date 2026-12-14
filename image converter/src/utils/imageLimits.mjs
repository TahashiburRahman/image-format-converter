export const MAX_BATCH_FILES = 20;
export const MAX_FILE_BYTES = 64 * 1024 * 1024;

export function validateImageDimensions(width, height, label) {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) ||
      width < 1 || height < 1 || width > 8192 || height > 8192 || width * height > 40_000_000) {
    throw new Error(`${label} must be between 1 and 8,192 px per side and at most 40 megapixels.`);
  }
}
