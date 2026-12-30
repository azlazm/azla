export const minZoom = 1;
export const maxZoom = 4;
export const zoomStep = 0.25;
export const clampZoom = (value: number) => Math.min(maxZoom, Math.max(minZoom, Math.round(value * 100) / 100));
