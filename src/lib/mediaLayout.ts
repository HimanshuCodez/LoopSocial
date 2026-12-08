export function mediaAspectRatio(width?: number, height?: number): number | undefined {
  if (!width || !height || !Number.isFinite(width) || !Number.isFinite(height)) return;
  if (width <= 0 || height <= 0) return;
  return width / height;
}

export function mediaDisplayHeight(width: number, ratio: number | undefined, maxHeight: number) {
  const safeRatio = ratio && Number.isFinite(ratio) && ratio > 0 ? ratio : 1;
  return Math.min(width / safeRatio, maxHeight);
}
