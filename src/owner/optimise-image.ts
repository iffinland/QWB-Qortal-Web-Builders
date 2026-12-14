/**
 * Makes a photo or screenshot fit for a web page: at most 1920 pixels wide or high,
 * as WebP. The original is kept when that would not save space, when the browser
 * cannot do it, and for formats that would lose something (animation, vectors).
 */

const MAX_EDGE = 1920;
const QUALITY = 0.86;
const CONVERTIBLE = new Set(['image/png', 'image/jpeg', 'image/webp']);

export async function optimiseImage(file: File): Promise<File> {
  if (!CONVERTIBLE.has(file.type) || typeof createImageBitmap !== 'function') return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (context === null) return file;
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/webp', QUALITY),
    );
    if (blob === null || blob.type !== 'image/webp' || blob.size >= file.size) return file;
    return new File([blob], `${file.name.replace(/\.[^.]+$/, '')}.webp`, { type: blob.type });
  } catch {
    return file;
  }
}
