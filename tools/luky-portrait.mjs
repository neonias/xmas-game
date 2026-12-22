// Orthographic sections traced from the three panels of luky-face-detail.png.
// Front row, half width, profile x at the facial plane, back of head, profile row,
// nose projection and half width. Coordinates are in reference pixels until export.
import { MathUtils } from 'three';
const { lerp, smoothstep, clamp } = MathUtils;
const sections = [
  [ 25,   1, 455, 457,  37],
  [ 33,  74, 364, 534,  43],
  [ 53, 130, 312, 576,  58],
  [ 84, 162, 256, 625,  83],
  [122, 188, 223, 661, 122],
  [161, 202, 211, 688, 163],
  [193, 210, 224, 702, 199],
  [224, 210, 219, 711, 229],
  [265, 205, 211, 717, 268],
  [297, 199, 208, 715, 295],
  [312, 195, 211, 713, 309,  1, 26],
  [340, 189, 226, 708, 337,  8, 24],
  [357, 187, 230, 704, 355, 22, 23],
  [384, 184, 231, 696, 383, 40, 25],
  [409, 182, 232, 684, 409, 56, 32],
  [424, 181, 232, 678, 425, 62, 36],
  [438, 181, 230, 672, 439, 57, 34],
  [446, 181, 225, 668, 447, 43, 26],
  [453, 180, 218, 664, 452, 14, 17],
  [462, 178, 209, 661, 460],
  [484, 174, 206, 655, 483],
  [497, 171, 215, 648, 496],
  [512, 166, 215, 637, 511],
  [529, 160, 222, 614, 524],
  [549, 152, 220, 582, 539],
  [573, 141, 216, 542, 558],
  [599, 121, 215, 493, 582],
  [621,  94, 222, 446, 603],
  [642,  63, 241, 400, 623],
  [657,  31, 282, 357, 630],
  [662,   1, 318, 320, 633],
];
const top = sections[0][0], bottom = sections.at(-1)[0];
const bell = (d, width) => Math.exp(-((d / width) ** 2));

function section(row) {
  let i = 1;
  while (sections[i][0] < row && i < sections.length - 1) i++;
  const a = sections[i - 1], b = sections[i];
  const prev = sections[Math.max(i - 2, 0)], next = sections[Math.min(i + 1, sections.length - 1)];
  const span = b[0] - a[0], t = (row - a[0]) / span;
  return Array.from({ length: 7 }, (_, k) => {
    const start = a[k] ?? 0, end = b[k] ?? 0;
    const m = (end - (prev[k] ?? 0)) * span / (b[0] - prev[0]);
    const n = ((next[k] ?? 0) - start) * span / (next[0] - a[0]);
    return lerp(start, end, t * t * (3 - 2 * t)) + t * (1 - t) * (m * (1 - t) - n * t);
  });
}

// Use the same surface for UV baking and geometry. Denser sampling towards the eyes and nose.
function point([y, width, front, back, sideY, nose, spread], u) {
  const a = (u - 0.5) * 2 * Math.PI;
  const angle = a - 0.34 * Math.sin(a);
  const c = Math.cos(angle), d = Math.abs(width * Math.sin(angle));
  let x = width * Math.sin(angle);
  const mid = lerp(front, back, 0.48);
  let z = c < 0 ? mid - (back - mid) * c : mid - (mid - front) * c ** 0.74;
  if (c > 0) {
    // Bridge, bulb and alae. The eye sockets sit behind the high points of the cheeks.
    let relief = nose * bell(x, Math.max(12, spread));
    relief += 22 * bell(d - 41, 15) * bell(y - 431, 17);
    relief -= 17 * bell(d - 85, 44) * bell(y - 340, 23);
    relief += 6 * bell(d - 86, 28) * bell(y - 340, 10);
    relief += 8 * bell(d - 82, 52) * bell(y - 305, 15);
    relief += 19 * bell(d - 115, 47) * bell(y - 406, 48);
    relief -= 5 * bell(d - 92, 23) * bell(y - 489, 16);
    z -= relief * smoothstep(c, 0.08, 0.65);
  }
  // Sculpt each ear directly under its own profile texture, including the helix and lobe.
  const py = x > 0 ? sideY + 13 * bell(sideY - 355, 104) : sideY;
  const dy = py - (x > 0 ? 401 : 379);
  const dx = z - (x > 0 ? 483 : 498) + 0.245 * dy;
  const radius = Math.hypot(dx / (42 - 0.09 * dy), dy / 80);
  const lobe = bell(dx + 3, 26) * bell(dy - 58, 24);
  const rim = bell(radius - 0.78, 0.22) * smoothstep(dx, -40, 18);
  const ear = (1 - smoothstep(radius, 0.42, 1.16)) * (26 + 0.28 * dx) + 12 * rim + 2 * lobe;
  x += Math.sign(x) * ear;
  // Shallow waves along the short sides and the lifted fringe.
  const scalp = (1 - smoothstep(y, 95, 183)) * smoothstep(y, 25, 45);
  const ripple = 4 * Math.sin(13 * angle + 0.048 * y) + 2 * Math.sin(27 * angle - 0.079 * y);
  x += scalp * ripple * Math.sin(angle);
  z -= scalp * ripple * c;
  y -= 0.4 * scalp * ripple;
  return { x, y, z, py, angle };
}

// At the temples blend to each actual side of the face. The two profiles differ in
// angle, ear height and hairline. Keep the centre panel intact through the smile.
function colour({ x, y, z, py, angle }, sample) {
  const side = Math.abs(angle);
  const blend = smoothstep(side, 0.82, 1.37);
  const front = sample(1086 + x, y);
  const right = x > 0;
  const profileX = right ? 2167 - z : z;
  const profile = sample(profileX, py);
  // Continue the short hair around the unseen back with the grain from above
  // the ear. Fade it into the nape, using the same sample on both sides of the seam.
  const rear = smoothstep(side, 2.03, 2.61);
  const crown = 1 - smoothstep(y, 43, 95);
  const hair = sample(493 + 0.62 * x, 105 + 0.40 * y);
  const nape = smoothstep(y, 425 + 0.24 * Math.abs(x), 493 + 0.24 * Math.abs(x));
  const neck = [204, 148, 125];
  const background = rgb => smoothstep(Math.min(...rgb), 90, 163);
  const f = (1 - smoothstep(y, 92, 151)) * background(front);
  const p = Math.max(1 - smoothstep(y, 106, 170), smoothstep(side, 2.1, 2.47)) * background(profile);
  // Retain fine facial detail after atlas filtering and the game's WebP compression.
  const sharp = side < 1.37 ? [
    sample(1084 + x, y), sample(1088 + x, y), sample(1086 + x, y - 2), sample(1086 + x, y + 2),
  ] : null;
  return front.map((value, k) => {
    if (sharp) value += 0.52 * (value - sharp.reduce((sum, rgb) => sum + rgb[k], 0) / 4);
    const fill = lerp(hair[k], neck[k], nape);
    const tone = lerp(lerp(value, fill, f), lerp(profile[k], fill, p), blend);
    return clamp(Math.round(lerp(tone, fill, Math.max(rear, crown))), 0, 255);
  });
}

export function makePortrait({ surface, tube, hash, faceMaterial, white, sample, atlas, width, height, rows }) {
  const rowAt = t => section(lerp(top, bottom, t));
  for (let row = 0; row < rows; row++) {
    const slice = rowAt((row + 0.5) / rows);
    for (let col = 0; col < width; col++) {
      const p = point(slice, (col + 0.5) / width);
      const rgb = colour(p, sample);
      atlas.set([...rgb, 255], 4 * (row * width + col));
    }
  }
  const weights = { Head: 1 };
  const world = (x, y, z) => [x / 2640, 1.66 + (340 - y) / 2640, (465 - z) / 2640];
  const meshRows = Array.from({ length: 153 }, (_, i) => rowAt(1 - i / 152));
  surface(faceMaterial, 152, 200, (r, u) => {
    const { x, y, z } = point(meshRows[Math.round(r * 152)], u);
    return {
      p: world(x, y, z),
      uv: [u, (1 + (1 - r) * (rows - 2)) / height],
      c: white,
      w: weights,
    };
  });

  // Lift fine tapered locks off the photographed hair. Sample the colour of the
  // roots so the silhouette follows the same brown curls from every view.
  for (let i = 0; i < 135; i++) {
    const u = 0.5 + (hash(i, 1) - 0.5) * 0.76;
    const { x, y, z, angle } = point(section(31 + 88 * hash(i, 2) ** 1.5), u);
    const dx = Math.sin(angle), dz = -Math.cos(angle);
    const length = 17 + 27 * hash(i, 3);
    const lift = 3 + 9 * hash(i, 4);
    const bend = 0.6 + hash(i, 5);
    const curl = hash(i, 6) > 0.38 ? 1 : -1;
    const radius = 0.00023 + 0.00055 * hash(i, 7);
    const nodes = Array.from({ length: 6 }, (_, j) => {
      const t = j / 5;
      const across = length * Math.sin(bend * t) * curl;
      const out = -4 + 8 * t + 0.28 * lift * Math.sin(t * Math.PI);
      const h = -4 + 1.65 * lift * Math.sin(bend * t) + 5 * t;
      const p = world(x + across * dz + dx * out, y - h, z - across * dx + dz * out);
      const rx = radius * (1 - t ** 1.4) + 0.00004;
      return { p, rx, rz: rx * 0.55, w: weights };
    });
    tube(faceMaterial, nodes, {
      columns: 4, segments: 1, forward: [dx, 0.6, dz],
      color: t => white.clone().multiplyScalar(0.87 + 0.13 * t),
      uv: t => [u + 0.006 * t * curl, ((y - top) / (bottom - top)) * rows / height],
    });
  }
}
