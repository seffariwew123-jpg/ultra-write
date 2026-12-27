export async function compressImageFile(
  file: File,
  maxDim = 512,
  quality = 0.82,
): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    return await renderToCompressedJpeg(objectUrl, maxDim, quality);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function compressImageSource(
  src: string,
  maxDim = 512,
  quality = 0.82,
): Promise<string> {
  const trimmed = src.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("https://") && trimmed.length <= 1000) {
    return trimmed;
  }
  try {
    return await renderToCompressedJpeg(trimmed, maxDim, quality);
  } catch {
    return trimmed.slice(0, 340000);
  }
}

function renderToCompressedJpeg(
  src: string,
  maxDim: number,
  quality: number,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const w = img.naturalWidth || img.width || maxDim;
      const h = img.naturalHeight || img.height || maxDim;
      const scale = Math.min(1, maxDim / Math.max(w, h));
      const targetW = Math.max(1, Math.round(w * scale));
      const targetH = Math.max(1, Math.round(h * scale));

      const canvas = document.createElement("canvas");
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        reject(new Error("Canvas not available."));
        return;
      }
      ctx.drawImage(img, 0, 0, targetW, targetH);

      let out = canvas.toDataURL("image/jpeg", quality);
      if (out.length > 260000) {
        out = canvas.toDataURL("image/jpeg", 0.68);
      }
      resolve(out);
    };
    img.onerror = () => reject(new Error("Failed to read image file."));
    img.src = src;
  });
}
