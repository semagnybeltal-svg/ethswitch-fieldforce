import type { SupabaseClient } from '@supabase/supabase-js';

export const PROOF_BUCKET = 'field-proofs';

export interface CompressedPhoto {
  dataUrl: string;
  sizeKb: number;
  width: number;
  height: number;
}

/**
 * Resizes and compresses a phone camera photo on-device to a lightweight JPEG
 * (~80–180 KB) for fast uploads on Ethiopian 3G/4G networks.
 */
export function compressImageFile(
  file: File,
  maxDimension = 1024,
  quality = 0.72
): Promise<CompressedPhoto> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please select a valid photo (JPG, PNG, or WebP).'));
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      try {
        let width = img.naturalWidth || img.width;
        let height = img.naturalHeight || img.height;

        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          reject(new Error('Browser canvas unavailable for image compression.'));
          return;
        }

        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        const base64Bytes = Math.round(((dataUrl.length - 'data:image/jpeg;base64,'.length) * 3) / 4);
        const sizeKb = Math.max(1, Math.round(base64Bytes / 1024));

        URL.revokeObjectURL(objectUrl);
        resolve({ dataUrl, sizeKb, width, height });
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err instanceof Error ? err : new Error('Could not compress photo.'));
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not read the selected photo.'));
    };

    img.src = objectUrl;
  });
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const parts = dataUrl.split(',');
  const mimeMatch = parts[0]?.match(/:(.*?);/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const binary = atob(parts[1] ?? '');
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export async function uploadCompressedProofPhoto(
  supabase: SupabaseClient,
  userId: string,
  folder: 'visits' | 'issues',
  dataUrl: string
): Promise<string> {
  const blob = dataUrlToBlob(dataUrl);
  const filePath = `${userId}/${folder}/${Date.now()}-${crypto.randomUUID()}.jpg`;

  const { error: uploadError } = await supabase.storage
    .from(PROOF_BUCKET)
    .upload(filePath, blob, {
      contentType: 'image/jpeg',
      upsert: false,
    });

  if (uploadError) {
    throw new Error(uploadError.message);
  }

  const { data } = supabase.storage.from(PROOF_BUCKET).getPublicUrl(filePath);
  return data.publicUrl;
}