const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp'];

export class PhotoError extends Error {}

/** Réduit et réencode une photo en JPEG avant l'envoi : plus rapide, et sans données GPS ni EXIF. */
export async function preparePhoto(file: File, maxSide = 1600, maxBytes = 1_400_000): Promise<Blob> {
  if (!ACCEPTED.includes(file.type) || file.size > 15 * 1024 * 1024) {
    throw new PhotoError('Choisis une photo JPEG, PNG ou WebP de moins de 15 Mo.');
  }
  const bitmap = await createImageBitmap(file).catch(() => { throw new PhotoError('Cette photo est illisible.'); });
  try {
    const ratio = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
    canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
    const context = canvas.getContext('2d');
    if (!context) throw new PhotoError('Impossible de préparer cette photo.');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.82, 0.65, 0.5]) {
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (blob && blob.size <= maxBytes) return blob;
    }
    throw new PhotoError('Cette photo reste trop lourde. Choisis une photo plus petite.');
  } finally {
    bitmap.close();
  }
}
