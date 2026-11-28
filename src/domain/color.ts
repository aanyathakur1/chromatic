// RGB uses encoded sRGB bytes. Lab uses the D65 white, with L* in [0, 100].
export type Rgb = [number, number, number];
export type Lab = [number, number, number];

const white = [0.95047, 1, 1.08883];
const delta = 6 / 29;

const linearize = (byte: number) => {
  const channel = byte / 255;
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
};

const encode = (channel: number) => {
  const clipped = Math.min(1, Math.max(0, channel));
  const encoded = clipped <= 0.0031308 ? 12.92 * clipped : 1.055 * clipped ** (1 / 2.4) - 0.055;
  return Math.round(255 * encoded);
};

const labCurve = (value: number) =>
  value > delta ** 3 ? Math.cbrt(value) : value / (3 * delta ** 2) + 4 / 29;

const inverseLabCurve = (value: number) =>
  value > delta ? value ** 3 : 3 * delta ** 2 * (value - 4 / 29);

export function rgbToLab([red, green, blue]: Rgb): Lab {
  const r = linearize(red);
  const g = linearize(green);
  const b = linearize(blue);
  const x = labCurve((0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / white[0]);
  const y = labCurve((0.2126729 * r + 0.7151522 * g + 0.0721750 * b) / white[1]);
  const z = labCurve((0.0193339 * r + 0.1191920 * g + 0.9503041 * b) / white[2]);
  return [Math.min(100, 116 * y - 16), 500 * (x - y), 200 * (y - z)];
}

export function labToRgb([lightness, a, b]: Lab): Rgb {
  const light = (lightness + 16) / 116;
  const x = white[0] * inverseLabCurve(light + a / 500);
  const y = white[1] * inverseLabCurve(light);
  const z = white[2] * inverseLabCurve(light - b / 200);
  return [
    encode(3.2404542 * x - 1.5371385 * y - 0.4985314 * z),
    encode(-0.9692660 * x + 1.8760108 * y + 0.0415560 * z),
    encode(0.0556434 * x - 0.2040259 * y + 1.0572252 * z),
  ];
}

export function rgbToHex(rgb: Rgb) {
  return "#" + rgb.map((channel) => channel.toString(16).padStart(2, "0")).join("").toUpperCase();
}

export function squaredLabDistance(a: Lab, b: Lab) {
  return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
}
