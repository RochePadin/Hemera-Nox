import {
  CanvasTexture,
  EquirectangularReflectionMapping,
  SRGBColorSpace,
} from "three";

// A tiny wraparound studio with vertical softboxes and dark cards between them.
export function studio() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const c = canvas.getContext("2d");
  if (!c) throw new Error("Missing studio canvas");
  c.fillStyle = "#17131c";
  c.fillRect(0, 0, 512, 256);
  for (const x of [16, 118, 260, 395]) {
    const light = c.createLinearGradient(x, 0, x + 92, 0);
    light.addColorStop(0, "#100a0c");
    light.addColorStop(0.18, "#484044");
    light.addColorStop(0.77, "#fff8e4");
    light.addColorStop(0.81, "#ffffff");
    light.addColorStop(0.83, "#191720");
    light.addColorStop(0.97, "#100919");
    light.addColorStop(1, "#fff6e2");
    c.fillStyle = light;
    c.fillRect(x, 42, 92, 152);
  }
  c.fillStyle = "#fff8ed";
  c.fillRect(0, 0, 512, 42);
  c.fillRect(0, 192, 512, 9);
  c.fillStyle = "#080710";
  c.fillRect(0, 153, 512, 18);
  c.fillStyle = "#d4e1f7";
  c.fillRect(92, 32, 11, 155);
  c.fillRect(366, 45, 8, 127);
  const map = new CanvasTexture(canvas);
  map.mapping = EquirectangularReflectionMapping;
  map.colorSpace = SRGBColorSpace;
  return map;
}
