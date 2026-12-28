/** The server keeps the pictures of the form as small data URLs, so a chosen file is scaled down here first. */
export const PICTURE_LIMIT = 45_000;

export async function smallPicture(file: File, maxWidth = 480, maxHeight = 200): Promise<string> {
  if (!/^image\/(png|jpe?g)$/.test(file.type)) throw new Error('type');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('read'));
      image.src = url;
    });
    let scale = Math.min(1, maxWidth / image.width, maxHeight / image.height);
    for (let attempt = 0; attempt < 8; attempt += 1, scale *= 0.75) {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const context = canvas.getContext('2d');
      if (!context) break;
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      // PNG keeps the transparent background of a signature.
      const data = canvas.toDataURL('image/png');
      if (data.length <= PICTURE_LIMIT) return data;
    }
    throw new Error('large');
  } finally {
    URL.revokeObjectURL(url);
  }
}
