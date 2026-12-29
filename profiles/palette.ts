type Dimensions = { width: number; height: number };
type Raster = Dimensions & { image: string; accent?: string };

const maxPixels = 32_000_000;

function rasterHeader(
  buffer: ArrayBuffer,
): { mime: string; dimensions: Dimensions } | undefined {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const tag = (at: number, text: string) =>
    [...text].every((char, index) => bytes[at + index] === char.charCodeAt(0));
  const sized = (mime: string, width: number, height: number) => ({
    mime,
    dimensions: { width, height },
  });
  if (
    bytes.length >= 24 &&
    view.getUint32(0) === 0x89504e47 &&
    view.getUint32(4) === 0x0d0a1a0a &&
    tag(12, "IHDR")
  ) {
    return sized("image/png", view.getUint32(16), view.getUint32(20));
  }
  if (bytes.length >= 25 && tag(0, "RIFF") && tag(8, "WEBP")) {
    const uint24 = (at: number) =>
      bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16);
    if (bytes.length >= 30 && tag(12, "VP8X"))
      return sized("image/webp", 1 + uint24(24), 1 + uint24(27));
    if (tag(12, "VP8L") && bytes[20] === 0x2f) {
      const packed = view.getUint32(21, true);
      return sized(
        "image/webp",
        1 + (packed & 0x3fff),
        1 + ((packed >>> 14) & 0x3fff),
      );
    }
    if (
      bytes.length >= 30 &&
      tag(12, "VP8 ") &&
      bytes[23] === 0x9d &&
      bytes[24] === 1 &&
      bytes[25] === 0x2a
    ) {
      return sized(
        "image/webp",
        view.getUint16(26, true) & 0x3fff,
        view.getUint16(28, true) & 0x3fff,
      );
    }
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    for (let at = 2; at + 3 < bytes.length && bytes[at++] === 0xff;) {
      while (bytes[at] === 0xff) at++;
      const marker = bytes[at++];
      if (marker === 0xda || marker === 0xd9 || at + 2 > bytes.length) break;
      const length = view.getUint16(at);
      if (length < 2 || at + length > bytes.length) break;
      if (
        marker >= 0xc0 &&
        marker <= 0xcf &&
        ![0xc4, 0xc8, 0xcc].includes(marker) &&
        length >= 8
      ) {
        return sized(
          "image/jpeg",
          view.getUint16(at + 5),
          view.getUint16(at + 3),
        );
      }
      at += length;
    }
  }
}

function quantizedAccent(data: Uint8ClampedArray): string | undefined {
  const bins = new Uint32Array(4096);
  const backgrounds = new Uint32Array(16);
  const binOf = (r: number, g: number, b: number) =>
    ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
  let opaque = 0;
  let chromatic = 0;
  let bestBin = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] !== 255) continue;
    opaque++;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const high = Math.max(r, g, b);
    const low = Math.min(r, g, b);
    if (high - low < 24) backgrounds[high >> 4]++;
    if (high - low < 64 || high < 72) continue;
    chromatic++;
    const bin = binOf(r, g, b);
    if (++bins[bin] > bins[bestBin]) bestBin = bin;
  }

  // In predominantly neutral UI, an accent may only cover small controls.
  // Require a much larger swatch in colorful images to avoid picking photo noise.
  const neutralBackdrop = Math.max(...backgrounds) >= opaque * 0.25;
  const count = bins[bestBin];
  if (
    count <
    Math.max(12, chromatic * 0.12, opaque * (neutralBackdrop ? 0.001 : 0.12))
  )
    return;

  // The bin histogram is no longer needed; reuse it for exact colors in the winning bin.
  bins.fill(0);
  let winner = 0;
  let repeats = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] !== 255) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    if (
      binOf(r, g, b) !== bestBin ||
      Math.max(r, g, b) < 72 ||
      Math.max(r, g, b) - Math.min(r, g, b) < 64
    )
      continue;
    const shade = ((r & 15) << 8) | ((g & 15) << 4) | (b & 15);
    const frequency = ++bins[shade];
    if (frequency > repeats) {
      winner = (r << 16) | (g << 8) | b;
      repeats = frequency;
    }
  }
  if (repeats >= Math.max(3, count * 0.04))
    return `#${winner.toString(16).padStart(6, "0")}`;
}

export async function readRaster(file: File): Promise<Raster> {
  const header = rasterHeader(await file.arrayBuffer());
  if (!header) throw new Error("Not a valid PNG, JPEG, or WebP image.");
  const { width, height } = header.dimensions;
  if (!width || !height || width * height > maxPixels)
    throw new Error("Image exceeds 32 megapixels.");
  // Trust the bytes, not the file name or browser-supplied MIME type.
  const source = await createImageBitmap(file.slice(0, file.size, header.mime));
  try {
    if (source.width * source.height > maxPixels)
      throw new Error("Image exceeds 32 megapixels.");
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx)
      throw new Error("Image previews are unavailable in this browser.");
    const sampleScale = Math.min(
      1,
      512 / Math.max(source.width, source.height),
    );
    canvas.width = Math.max(1, Math.round(source.width * sampleScale));
    canvas.height = Math.max(1, Math.round(source.height * sampleScale));
    // Sample actual source colors instead of interpolating across control edges.
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    const accent = quantizedAccent(
      ctx.getImageData(0, 0, canvas.width, canvas.height).data,
    );
    const scale = Math.min(1, 1200 / source.width, 900 / source.height);
    canvas.width = Math.max(1, Math.round(source.width * scale));
    canvas.height = Math.max(1, Math.round(source.height * scale));
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    const image = canvas.toDataURL("image/jpeg", 0.82);
    if (!image.startsWith("data:image/jpeg;base64,"))
      throw new Error("Could not encode the image preview.");
    return { image, width: canvas.width, height: canvas.height, accent };
  } finally {
    source.close();
  }
}
