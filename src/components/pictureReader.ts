'use client';

/** Reads the user's image into a small PNG: a photo as it is, a line drawing as its ink only, which the plan colours. */
const MOST_PX = 512;
const MOST_BYTES = 20e6;

export type PictureRead = { ok: true; url: string; line: boolean; w: number; h: number } | { ok: false; error: string };

export const isPictureName = (name: string): boolean => /\.(svg|png|jpe?g|webp|gif|bmp|avif)$/i.test(name);

export async function readPicture(name: string, file: Blob): Promise<PictureRead> {
  if (file.size > MOST_BYTES) return { ok: false, error: `${name} is larger than ${MOST_BYTES / 1e6} MB.` };
  // An SVG is only ever drawn as an image, so nothing in it can run.
  const svg = /\.svg$/i.test(name);
  const address = URL.createObjectURL(svg ? new Blob([file], { type: 'image/svg+xml' }) : file);
  try {
    const image = new Image();
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = reject;
      image.src = address;
    });
    const W = image.naturalWidth || 256;
    const H = image.naturalHeight || 256;
    const scale = svg ? MOST_PX / Math.max(W, H) : Math.min(1, MOST_PX / Math.max(W, H));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(W * scale));
    canvas.height = Math.max(1, Math.round(H * scale));
    const pen = canvas.getContext('2d', { willReadFrequently: true })!;
    pen.drawImage(image, 0, 0, canvas.width, canvas.height);
    const pixels = pen.getImageData(0, 0, canvas.width, canvas.height);
    const data = pixels.data;
    // A line drawing: hardly any colour, and either mostly clear or mostly white paper.
    let seen = 0;
    let coloured = 0;
    let middle = 0;
    let ink = 0;
    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3] / 255;
      if (a < 0.05) continue;
      seen += 1;
      const light = Math.max(data[i], data[i + 1], data[i + 2]);
      const dark = Math.min(data[i], data[i + 1], data[i + 2]);
      if (light - dark > 40) coloured += 1;
      if (light > 70 && light < 225) middle += 1;
      if (light < 128) ink += 1;
    }
    const total = data.length / 4;
    const line = seen > 0 && coloured < seen * 0.02 && middle < Math.max(seen * 0.12, ink * 1.2) && ink > 0 && ink < total * 0.5;
    if (line) {
      for (let i = 0; i < data.length; i += 4) {
        const paper = (data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11) / 255;
        data[i + 3] = Math.round(data[i + 3] * (1 - paper));
        data[i] = data[i + 1] = data[i + 2] = 0;
      }
      pen.putImageData(pixels, 0, 0);
    }
    if (seen === 0) return { ok: false, error: `${name} is empty.` };
    return { ok: true, url: canvas.toDataURL('image/png'), line, w: canvas.width, h: canvas.height };
  } catch {
    return { ok: false, error: `${name} could not be opened as an image. Use SVG, PNG or JPG.` };
  } finally {
    URL.revokeObjectURL(address);
  }
}
