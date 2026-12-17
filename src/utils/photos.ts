import { z } from 'zod';

export const PhotoType = z.enum(['image/webp', 'image/jpeg']);
export type PhotoType = z.infer<typeof PhotoType>;

export const PHOTO_EXTENSIONS: Record<PhotoType, string> = {
  [PhotoType.enum['image/webp']]: 'webp',
  [PhotoType.enum['image/jpeg']]: 'jpg',
};

const createCanvas = (width: number, height: number, quality: number) => {
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(width, height);
    return {
      context: canvas.getContext('2d'),
      toBlob: (type: PhotoType) => canvas.convertToBlob({ type, quality }),
    };
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return {
    context: canvas.getContext('2d'),
    toBlob: (type: PhotoType) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality)),
  };
};

const halve = (bitmap: ImageBitmap) =>
  createImageBitmap(bitmap, {
    resizeWidth: Math.round(bitmap.width * 0.5),
    resizeHeight: Math.round(bitmap.height * 0.5),
    resizeQuality: 'high',
  });

// One big drawImage step aliases badly in some browsers, so shrink in halves first.
export const shrinkBitmap = async (bitmap: ImageBitmap, edge: number) => {
  let current = bitmap;
  while (Math.max(current.width, current.height) > edge * 2) {
    const next = await halve(current);
    const stuck = next.width >= current.width;
    current.close();
    current = next;
    if (stuck) break;
  }
  return current;
};

type Size = { width: number; height: number; quality: number };

export const encodeBitmap = async (bitmap: ImageBitmap, { width, height, quality }: Size) => {
  const { context, toBlob } = createCanvas(width, height, quality);
  if (!context) return null;
  context.imageSmoothingQuality = 'high';
  context.drawImage(bitmap, 0, 0, width, height);
  const webp = await toBlob(PhotoType.enum['image/webp']);
  if (webp?.type === PhotoType.enum['image/webp']) return { blob: webp, type: PhotoType.enum['image/webp'] };
  // Safari can't encode webp and hands back a png instead.
  context.globalCompositeOperation = 'destination-over';
  context.fillStyle = '#fff';
  context.fillRect(0, 0, width, height);
  const jpeg = await toBlob(PhotoType.enum['image/jpeg']);
  return jpeg && { blob: jpeg, type: PhotoType.enum['image/jpeg'] };
};
