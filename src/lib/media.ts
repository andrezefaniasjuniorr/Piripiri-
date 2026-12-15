import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { storage } from './backend';

export type ImageUploadPreset = 'product' | 'category' | 'cover' | 'logo';

const PRESET_MAX_DIM: Record<ImageUploadPreset, number> = {
  logo: 420,
  category: 560,
  product: 780,
  cover: 1200,
};

function compressToBlob(
  file: File,
  maxDim: number,
  quality: number
): Promise<{ blob: Blob; dataUrl: string }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        if (width >= height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Falha ao comprimir imagem'));
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);

      const mimeType = 'image/jpeg';
      const dataUrl = canvas.toDataURL(mimeType, quality);
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new Error('Falha ao gerar imagem'));
            return;
          }
          resolve({ blob, dataUrl });
        },
        mimeType,
        quality
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Formato de imagem inválido'));
    };

    img.src = objectUrl;
  });
}

export async function compressAndUploadImage(
  file: File,
  folder: string,
  preset: ImageUploadPreset = 'product'
): Promise<string> {
  const maxDim = PRESET_MAX_DIM[preset];
  const { blob, dataUrl } = await compressToBlob(file, maxDim, 0.72);

  const fileName = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}.jpg`;
  const storageRef = ref(storage, `${folder}/${fileName}`);

  try {
    const uploadPromise = uploadBytes(storageRef, blob, {
      contentType: 'image/jpeg',
      cacheControl: 'public, max-age=31536000',
    }).then((snap) => getDownloadURL(snap.ref));

    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('timeout')), 9000)
    );

    const url = await Promise.race([uploadPromise, timeoutPromise]);
    return url;
  } catch {
    // Graceful ultra-compact fallback if Storage bucket rules/CORS block browser upload
    if (dataUrl.length < 320_000) {
      return dataUrl;
    }
    const smaller = await compressToBlob(file, Math.min(maxDim, 520), 0.58);
    return smaller.dataUrl;
  }
}
