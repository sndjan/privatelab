// Browser only: scales a photo from the camera, the gallery or a screenshot
// to at most 1280 px on the long side as JPEG, small enough to upload fast.

const MAX_SIDE = 1280;

const toBlob = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));

export async function preparePhoto(file: File): Promise<Blob> {
  const image = new Image();
  const url = URL.createObjectURL(file);
  try {
    image.src = url;
    await image.decode();
  } catch {
    throw new Error("Das Bild konnte nicht gelesen werden.");
  } finally {
    URL.revokeObjectURL(url);
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.naturalWidth * scale);
  canvas.height = Math.round(image.naturalHeight * scale);
  canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
  let blob = await toBlob(canvas, 0.82);
  if (blob && blob.size > 2_500_000) blob = await toBlob(canvas, 0.6);
  if (!blob) throw new Error("Das Bild konnte nicht verarbeitet werden.");
  return blob;
}
