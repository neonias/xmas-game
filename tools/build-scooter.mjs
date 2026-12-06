import { readFile, writeFile } from 'node:fs/promises';

const materials = [];
function material(name, color, roughness, metallic = 0, options = {}) {
  const baseColorFactor = [...color].map(channel => {
    const s = channel / 255;
    return s <= .04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4;
  });
  const index = materials.length;
  materials.push({
    name,
    pbrMetallicRoughness: { baseColorFactor: [...baseColorFactor, options.opacity ?? 1], roughnessFactor: roughness, metallicFactor: metallic },
    ...(options.opacity && { alphaMode: 'BLEND' }),
    ...(options.doubleSided && { doubleSided: true }),
    ...(options.emissive && { emissiveFactor: options.emissive }),
  });
  return index;
}

const silver = material('Matte mineral silver', [156, 169, 179], .48, .46);
const upperSilver = material('Silver highlight', [183, 194, 201], .43, .48);
const graphite = material('Satin graphite', [44, 49, 56], .52, .22);
const composite = material('Black molded plastic', [25, 30, 36], .64);
const inset = material('Recesses and rubber trim', [12, 16, 20], .75);
const tire = material('Rubber', [24, 27, 30], .94);
const tread = material('Tread grooves', [14, 17, 20], .96);
const leather = material('Charcoal upholstery', [37, 43, 48], .84);
const stitch = material('Seat piping', [97, 108, 116], .78);
const blue = material('Cobalt wheels', [43, 64, 170], .34, .57);
const blueLip = material('Cobalt rim edges', [58, 89, 205], .32, .55);
const blueBadge = material('Blue XMAX lettering', [50, 77, 188], .35, .25, { doubleSided: true });
const alloy = material('Brushed alloy', [154, 168, 180], .36, .72);
const brakeSteel = material('Brake rotor steel', [111, 121, 133], .53, .69);
const mirror = material('Mirror glass', [184, 209, 229], .15, .55);
const lens = material('Smoked headlight housing', [51, 65, 75], .30, .30, { doubleSided: true });
const led = material('White LED signature', [210, 235, 250], .27, .16, { emissive: [.20, .25, .31], doubleSided: true });
const bulb = material('Projector glass', [114, 148, 173], .23, .42);
const amber = material('Amber reflectors', [220, 112, 30], .42, .24);
const red = material('Red tail light lenses', [175, 30, 37], .33, .21, { emissive: [.13, .009, .014], doubleSided: true });
const redLED = material('Tail light signature', [250, 76, 67], .34, .19, { emissive: [.35, .025, .02] });
const glass = material('Tall smoke-tinted windshield', [121, 160, 181], .18, .16, { opacity: .31, doubleSided: true });
const visor = material('Tinted wind deflector', [116, 144, 163], .22, .18, { opacity: .51, doubleSided: true });
const glassEdge = material('Windshield edge', [120, 151, 167], .35, .24);
const dash = material('Instrument panel', [45, 99, 131], .26, .2, { emissive: [.03, .10, .16] });
const plate = material('Plate blank', [199, 205, 211], .62);

const body = { name: 'Yamaha XMAX', children: [], surfaces: new Map() };
function node(parent, name, translation) {
  const part = { name, translation, children: [], surfaces: new Map() };
  parent.children.push(part);
  return part;
}
const steering = node(body, 'Steering', [0, .28, .73]);
const frontWheel = node(steering, 'Front wheel', [0, 0, 0]);
const handlebar = node(steering, 'Handlebar', [0, .82, -.28]);
const rearWheel = node(body, 'Rear wheel', [0, .275, -.79]);

const add = (a, b) => a.map((v, i) => v + b[i]);
const sub = (a, b) => a.map((v, i) => v - b[i]);
const mul = (a, k) => a.map(v => v * k);
const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => mul(a, 1 / (Math.hypot(...a) || 1));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const tau = 2 * Math.PI;

function mesh(part, materialIndex, vertices, triangles) {
  const surface = part.surfaces.get(materialIndex) ?? { positions: [], normals: [], indices: [] };
  const normals = vertices.map(() => [0, 0, 0]);
  for (const [a, b, c] of triangles) {
    const normal = cross(sub(vertices[b], vertices[a]), sub(vertices[c], vertices[a]));
    for (const index of [a, b, c]) normals[index] = add(normals[index], normal);
  }
  const offset = surface.positions.length / 3;
  for (let i = 0; i < vertices.length; i++) {
    surface.positions.push(...vertices[i]);
    surface.normals.push(...unit(normals[i]));
  }
  for (const triangle of triangles) surface.indices.push(...triangle.map(index => offset + index));
  part.surfaces.set(materialIndex, surface);
}

function rings(part, mat, sections, cap = true, invert = false) {
  const n = sections[0].length;
  const vertices = sections.flat();
  const triangles = [];
  for (let i = 0; i < sections.length - 1; i++) {
    for (let j = 0; j < n; j++) {
      const a = i * n + j;
      const b = i * n + (j + 1) % n;
      triangles.push([a, b, b + n], [a, b + n, a + n]);
    }
  }
  if (cap) {
    for (let j = 1; j < n - 1; j++) {
      const end = (sections.length - 1) * n;
      triangles.push([0, j + 1, j], [end, end + j, end + j + 1]);
    }
  }
  mesh(part, mat, vertices, invert ? triangles.map(([a, b, c]) => [a, c, b]) : triangles);
}

function grid(part, mat, rows, flip = false) {
  const n = rows[0].length;
  const triangles = [];
  for (let row = 0; row < rows.length - 1; row++) {
    for (let col = 0; col < n - 1; col++) {
      const a = row * n + col;
      triangles.push([a, a + 1, a + n], [a + 1, a + n + 1, a + n]);
    }
  }
  mesh(part, mat, rows.flat(), flip ? triangles.map(([a, b, c]) => [a, c, b]) : triangles);
}

function vectorBasis(axis) {
  const u = unit(cross(Math.abs(axis[1]) < .9 ? [0, 1, 0] : [1, 0, 0], axis));
  return [u, cross(axis, u)];
}

function tube(part, mat, path, radius, sides = 8) {
  const sections = path.map((point, index) => {
    const axis = unit(sub(path[Math.min(path.length - 1, index + 1)], path[Math.max(0, index - 1)]));
    const [u, v] = vectorBasis(axis);
    return Array.from({ length: sides }, (_, j) => {
      const angle = j / sides * tau;
      const r = Array.isArray(radius) ? radius[index] : radius;
      return add(point, add(mul(u, r * Math.cos(angle)), mul(v, r * Math.sin(angle))));
    });
  });
  rings(part, mat, sections);
}

function roundedBox(part, mat, center, size, radius) {
  const [width, height, depth] = size;
  const corners = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  const steps = [[-depth / 2, radius * .55], [-depth / 2 + radius * .48, 0], [depth / 2 - radius * .48, 0], [depth / 2, radius * .55]];
  rings(part, mat, steps.map(([z, shrink]) => corners.flatMap(([sx, sy], quadrant) =>
    Array.from({ length: 4 }, (_, j) => {
      const angle = (quadrant + j / 3) * Math.PI / 2;
      return add(center, [
        sx * (width / 2 - radius) + Math.cos(angle) * (radius - shrink),
        sy * (height / 2 - radius) + Math.sin(angle) * (radius - shrink),
        z,
      ]);
    })
  )));
}

// Horizontal cross-sections, ordered rear to front. Each section sets the
// width and the shape above and below the widest point independently.
function shell(part, mat, rows, facets = 16, exponent = .74) {
  // Resample the profile along the long axis so the upholstery and fairing
  // curve smoothly between the hand-shaped cross-sections.
  const stations = rows.flatMap((row, i) => {
    const next = rows[i + 1];
    if (!next) return [row];
    const previous = rows[i - 1] ?? row;
    const after = rows[i + 2] ?? next;
    return [row, ...[1 / 3, 2 / 3].map(t => row.map((a, j) => {
      if (j === 0) return a + (next[j] - a) * t;
      const b = next[j];
      const m = (b - previous[j]) * .5;
      const n = (after[j] - a) * .5;
      return (2*t**3 - 3*t**2 + 1) * a + (t**3 - 2*t**2 + t) * m
        + (-2*t**3 + 3*t**2) * b + (t**3 - t**2) * n;
    }))];
  });
  rings(part, mat, stations.map(([z, bottom, shoulder, top, width, xCenter = 0]) =>
    Array.from({ length: facets }, (_, j) => {
      const angle = j / facets * tau;
      const s = Math.sin(angle);
      const c = Math.cos(angle);
      return [
        xCenter + Math.sign(c) * Math.abs(c) ** exponent * width,
        shoulder + Math.sign(s) * Math.abs(s) ** exponent * (s < 0 ? shoulder - bottom : top - shoulder),
        z,
      ];
    })
  ));
}

function outline(part, mat, points, center) {
  const normal = cross(sub(points[1], points[0]), sub(points[2], points[1]));
  const outward = dot(normal, points[0]) >= 0;
  mesh(part, mat, [center, ...points], points.map((_, i) => {
    const next = (i + 1) % points.length + 1;
    return outward ? [0, i + 1, next] : [0, next, i + 1];
  }));
}

function sidePanel(mat, path, hub, side) {
  const project = ([z, y, x]) => [side * x, y, z];
  outline(body, mat, path.map(project), project(hub));
}

function wheel(part, radius, halfWidth, front) {
  const rim = radius * .745;
  const section = profile => profile.map(([x, r]) => Array.from({ length: 48 }, (_, j) => {
    const a = j / 48 * tau;
    return [x, Math.cos(a) * r, Math.sin(a) * r];
  }));
  const tireProfile = [
    [-.70, .744], [-.91, .807], [-1, .895], [-.89, .954], [-.60, .989],
    [0, 1], [.60, .989], [.89, .954], [1, .895], [.91, .807], [.70, .744],
  ];
  rings(part, tire, section(tireProfile.map(([x, r]) => [x * halfWidth, r * radius])), false);
  rings(part, blue, section([[-halfWidth * .76, rim * .86], [-halfWidth * .81, rim], [halfWidth * .81, rim], [halfWidth * .76, rim * .86]]), false);
  for (const sign of [-1, 1]) {
    const edge = [[sign * halfWidth * .805, rim * .937], [sign * halfWidth * .83, rim * .983], [sign * halfWidth * .76, rim * 1.003]];
    rings(part, blueLip, section(sign < 0 ? edge : edge.reverse()), false);
  }
  tube(part, blue, [[-halfWidth * .96, 0, 0], [halfWidth * .96, 0, 0]], radius * .235, 16);

  for (let j = 0; j < 5; j++) {
    const angle = j / 5 * tau;
    const at = (r, a) => [0, Math.cos(a) * radius * r, Math.sin(a) * radius * r];
    const spoke = [at(.17, angle), at(.43, angle + .10), at(.70, angle + .36)];
    rings(part, blue, spoke.map(([x, y, z], i) => {
      const width = [.027, .020, .010][i];
      const tangent = unit([0, -z, y]);
      return [[-1, -1], [-1, 1], [1, 1], [1, -1]].map(([a, b]) =>
        add([x + a * halfWidth * [.57, .51, .59][i], y, z], mul(tangent, b * width))
      );
    }), true, true);
    tube(part, blue, [at(.36, angle + .1), at(.64, angle - .05), at(.73, angle - .10)], [.014, .012, .008], 6);
  }

  if (front) {
    const x = halfWidth + .004;
    rings(part, brakeSteel, section([[x - .003, .113], [x + .004, .113], [x + .004, .160], [x - .003, .160], [x - .003, .113]]), false, true);
    for (let j = 0; j < 18; j++) {
      const a = j / 18 * tau;
      const y = Math.cos(a) * .144, z = Math.sin(a) * .144;
      tube(part, graphite, [[x + .004, y, z], [x + .005, y, z]], .006, 6);
    }
    for (let j = 0; j < 6; j++) {
      const a = j / 6 * tau;
      tube(part, brakeSteel, [[x, Math.cos(a) * .054, Math.sin(a) * .054], [x, Math.cos(a) * .12, Math.sin(a) * .12]], .010, 6);
    }
  }

  for (let j = 0; j < 22; j++) {
    for (const sign of [-1, 1]) {
      const angle = j / 22 * tau + (sign === 1 ? .12 : 0);
      grid(part, tread, [.12, .48, .72, .87].map((p, index) => {
        const a = angle + [.0, .037, .103, .14][index];
        const r = radius * [1.001, .994, .974, .959][index];
        return [-.022, .022].map(d => [sign * p * halfWidth, r * Math.cos(a + d), r * Math.sin(a + d)]);
      }), sign > 0);
    }
  }
}

wheel(frontWheel, .28, .064, true);
wheel(rearWheel, .275, .08, false);

for (const side of [-1, 1]) {
  const x = .085 * side;
  tube(steering, alloy, [[x, .15, -.055], [x, .43, -.17]], [.022, .022], 12);
  tube(steering, graphite, [[x, -.014, .005], [x, .112, -.037], [x, .203, -.072]], [.029, .028, .023], 12);
  tube(steering, alloy, [[x - .027, 0, 0], [x + .027, 0, 0]], .019, 10);
  tube(steering, amber, [[x, .109, .025], [x + side * .027, .109, .025]], .026, 16);
  tube(steering, alloy, [[x, .185, -.022], [x + side * .030, .185, -.022]], .008, 8);
}
roundedBox(steering, graphite, [.079, .092, -.143], [.042, .059, .060], .012);

const fenderRows = Array.from({ length: 19 }, (_, j) => {
  const a = (14 + j * 111 / 18) * Math.PI / 180;
  const width = .106 * Math.sin(Math.PI * (.12 + j / 18 * .78)) ** .45;
  return Array.from({ length: 11 }, (_, i) => {
    const u = (i - 5) / 5;
    const r = .326 - Math.abs(u) ** 1.9 * .028;
    return [u * width, r * Math.sin(a), r * Math.cos(a)];
  });
});
grid(steering, graphite, fenderRows);
grid(steering, composite, fenderRows.map(row => row.map(([x, y, z]) => [x, y * .98, z * .98])), true);
for (const i of [0, 10]) {
  tube(steering, graphite, fenderRows.map(row => row[i]), .005, 6);
}

shell(body, composite, [
  [-.82, .33, .43, .56, .11], [-.62, .225, .397, .65, .19],
  [-.43, .15, .335, .625, .220], [-.16, .146, .345, .596, .230],
  [.10, .153, .335, .55, .243], [.34, .169, .36, .57, .219],
  [.49, .212, .40, .65, .195], [.58, .26, .42, .58, .137],
]);
shell(body, graphite, [
  [-.62, .38, .52, .59, .119], [-.40, .30, .55, .649, .198],
  [-.22, .304, .513, .587, .208], [-.045, .34, .468, .534, .194],
  [.12, .333, .48, .55, .181], [.32, .31, .49, .613, .176],
  [.48, .35, .54, .69, .125],
]);
for (const side of [-1, 1]) {
  shell(body, graphite, [
    [-.54, .23, .28, .335, .016, side * .174], [-.38, .20, .304, .348, .055, side * .206],
    [-.12, .197, .335, .365, .060, side * .210], [.16, .206, .33, .365, .060, side * .206],
    [.34, .23, .35, .405, .057, side * .176], [.46, .32, .436, .46, .029, side * .166],
  ]);
  shell(body, inset, [
    [-.46, .302, .321, .341, .028, side * .200], [-.27, .304, .329, .348, .054, side * .207],
    [.06, .306, .337, .356, .061, side * .206], [.27, .329, .353, .375, .042, side * .195],
    [.39, .361, .403, .419, .025, side * .182],
  ]);
  for (let j = 0; j < 11; j++) {
    const z = -.29 + j * .056;
    const y = .348 + (z > .12 ? (z - .12) * .115 : (z + .29) * .023);
    tube(body, graphite, [[side * .178, y, z + .009], [side * .238, y + .001, z]], .0025, 5);
  }
  tube(body, graphite, [
    [side*.187,.243,-.495],[side*.238,.249,-.399],[side*.265,.258,-.22],
    [side*.267,.275,.055],[side*.249,.298,.257],[side*.221,.36,.404],
  ], .006, 7);
}

shell(body, graphite, [
  [-1.028, .538, .642, .708, .050], [-.969, .494, .655, .741, .124],
  [-.842, .46, .639, .755, .195], [-.65, .448, .597, .746, .22],
  [-.43, .434, .567, .688, .215], [-.235, .432, .553, .629, .172],
  [-.092, .472, .532, .592, .114],
]);
shell(body, silver, [
  [-1.019, .603, .654, .715, .045], [-.944, .586, .669, .747, .137],
  [-.812, .552, .667, .766, .202], [-.624, .514, .619, .74, .230],
  [-.433, .506, .56, .687, .236], [-.263, .515, .565, .635, .211],
  [-.146, .50, .539, .59, .101],
]);
shell(body, leather, [
  [-.976, .722, .755, .788, .058], [-.896, .732, .777, .821, .137],
  [-.742, .696, .772, .834, .176], [-.592, .648, .74, .811, .191],
  [-.485, .62, .694, .758, .195], [-.387, .585, .669, .719, .191],
  [-.237, .554, .66, .709, .178], [-.116, .54, .64, .690, .136], [-.041, .528, .588, .647, .058],
], 24, .64);
shell(body, leather, [
  [-.566, .73, .765, .805, .086], [-.535, .724, .786, .827, .129],
  [-.48, .713, .769, .813, .126], [-.448, .707, .745, .782, .094],
], 16, .56);

for (const side of [-1, 1]) {
  tube(body, stitch, [
    [side * .052, .605, -.042], [side * .13, .628, -.12], [side * .173, .642, -.237],
    [side * .184, .65, -.38], [side * .187, .68, -.485], [side * .183, .725, -.60],
    [side * .166, .757, -.742], [side * .126, .768, -.898], [side * .054, .754, -.968],
  ], .0018, 6);
  tube(body, alloy, [
    [side * .172, .647, -.48], [side * .197, .677, -.546], [side * .207, .731, -.66],
    [side * .203, .768, -.785], [side * .164, .788, -.904], [side * .103, .793, -.96],
  ], [.008, .015, .016, .015, .013, .010], 10);
  tube(body, graphite, [[side * .091, .76, -.912], [side * .096, .836, -.947], [side * .079, .892, -.951]], .021, 10);
}
shell(body, leather, [
  [-.994, .851, .926, .993, .067], [-.978, .81, .926, 1.042, .112],
  [-.934, .802, .932, 1.058, .123], [-.886, .826, .945, 1.049, .114],
  [-.867, .86, .945, 1.018, .086],
], 24, .66);

for (const side of [-1, 1]) {
  const tail = [
    [-1.033, .667, .041], [-1.015, .717, .095], [-.947, .729, .150], [-.843, .691, .199],
    [-.757, .615, .230], [-.843, .621, .208], [-.962, .641, .140],
  ];
  sidePanel(inset, tail.map(([z,y,x]) => [z - .016, y - .005, x + .008]), [-.980, .67, .193], side);
  sidePanel(red, tail.map(([z,y,x]) => [z - .020, y, x + .013]), [-.986, .680, .202], side);
  tube(body, redLED, tail.slice(0, 5).map(([z, y, x]) => [side * (x + .016), y + .002, z - .022]), .0035, 6);

  const low = [side * .139, .287, -.765], high = [side * .158, .533, -.856];
  tube(body, alloy, [low, high], .016, 10);
  const coil = Array.from({ length: 81 }, (_, i) => {
    const t = i / 80, a = t * tau * 8;
    return add(mix(low, high, t), [.023 * Math.cos(a), 0, .023 * Math.sin(a)]);
  });
  tube(body, graphite, coil, .0045, 6);

  shell(body, graphite, [
    [-1.005, .238, .289, .327, .039, side * .101], [-.90, .199, .309, .383, .048, side * .13],
    [-.69, .21, .321, .396, .053, side * .15], [-.49, .207, .302, .368, .068, side * .168],
    [-.36, .217, .302, .366, .042, side * .172],
  ]);
}
shell(body, composite, [
  [-1.02, .285, .342, .39, .025, -.148], [-.957, .253, .337, .426, .061, -.166],
  [-.798, .232, .339, .44, .072, -.173], [-.621, .231, .337, .429, .071, -.18],
  [-.489, .256, .335, .401, .055, -.175], [-.411, .275, .336, .377, .025, -.165],
], 18, .67);
tube(body, alloy, [[-.155, .341, -.992], [-.155, .341, -1.019]], .030, 14);
tube(body, inset, [[-.155, .341, -1.018], [-.155, .341, -1.022]], .020, 14);
shell(body, graphite, [
  [-.997, .18, .248, .29, .039, .135], [-.92, .17, .261, .31, .048, .149],
  [-.74, .168, .254, .347, .061, .160], [-.52, .169, .254, .349, .061, .163],
  [-.409, .19, .247, .31, .044, .154],
]);
tube(body, graphite, [[0, .624, -.971], [0, .521, -1.037], [0, .385, -1.076]], [.053,.076,.073], 10);
roundedBox(body, plate, [0, .456, -1.133], [.147, .080, .012], .005);
roundedBox(body, blue, [-.061, .456, -1.141], [.018, .071, .003], .002);
roundedBox(body, red, [0, .394, -1.147], [.081, .015, .008], .004);

// Front apron: [height, half width, center nose, shoulder, back].
const apron = [
  [.357, .121, .520, .458, .254], [.448, .173, .555, .451, .225],
  [.553, .215, .650, .492, .251], [.655, .214, .758, .559, .281],
  [.752, .235, .826, .578, .300], [.85, .247, .848, .601, .308],
  [.944, .247, .817, .601, .322], [1.029, .240, .750, .577, .348],
  [1.104, .202, .673, .536, .370], [1.151, .151, .616, .494, .400],
];

function apronDepth(row, u) {
  const [, , front, shoulder] = row;
  return front + (shoulder - front) * Math.abs(u) ** 1.53;
}

function noseAt(x, y, clearance = 0) {
  const j = apron.findIndex(row => row[0] >= y);
  const a = apron[Math.max(j - 1, 0)], b = apron[j < 0 ? apron.length - 1 : j];
  const row = a === b ? b : mix(a, b, (y - a[0]) / (b[0] - a[0]));
  const [, width] = row;
  return apronDepth(row, x / width) + clearance;
}

const frontRows = apron.map(row => {
  const [y, width] = row;
  return Array.from({ length: 25 }, (_, j) => {
    const u = (j - 12) / 12;
    return [width * u, y, apronDepth(row, u)];
  });
});
for (let i = 0; i < frontRows.length - 1; i++) {
  for (const [from, to, mat] of [[0, 3, graphite], [3, 10, i < 3 ? composite : silver], [10, 14, i < 3 ? composite : upperSilver], [14, 21, i < 3 ? composite : silver], [21, 24, graphite]]) {
    grid(body, mat, [frontRows[i].slice(from, to + 1), frontRows[i + 1].slice(from, to + 1)]);
  }
}
rings(body, composite, apron.map(row => {
  const [y, width, , shoulder, back] = row;
  return Array.from({ length: 24 }, (_, i) => {
    const a = i / 24 * tau, s = Math.sin(a), c = Math.cos(a);
    return [s * width * .997, y, c > 0 ? apronDepth(row, s) - .007 : shoulder + c * (shoulder - back)];
  });
}));

// The silver cheek panels fold around the sides of the nose.
const cheekAngles = [[78,93],[72,113],[69,123],[64,129],[64,125],[68,103],[74,79]];
for (const side of [-1, 1]) {
  const panel = apron.slice(3).map((row, i) => {
    const [y, width, , shoulder, back] = row;
    const [from,to] = cheekAngles[i];
    return Array.from({ length: 15 }, (_, j) => {
      const angle = (from + (to - from) * j / 14) * Math.PI / 180;
      const sine = Math.sin(angle), cosine = Math.cos(angle);
      const z = cosine >= 0 ? apronDepth(row, sine) : shoulder + cosine * (shoulder - back);
      return [side * (width * sine + .004), y, z + .004];
    });
  });
  grid(body, silver, panel, side < 0);
}

function frontPatch(mat, side, path, center, clearance) {
  const point = ([x, y]) => [side * x, y, noseAt(x, y, clearance)];
  const subdivided = path.flatMap((p, i) => [p, mix(p, path[(i + 1) % path.length], .5)]);
  const vertices = [point(center), ...subdivided.map(point)];
  const triangles = subdivided.map((_, i) => [0, i + 1, (i + 1) % subdivided.length + 1]);
  if (cross(sub(vertices[1], vertices[0]), sub(vertices[2], vertices[0]))[2] < 0) {
    for (const triangle of triangles) [triangle[1], triangle[2]] = [triangle[2], triangle[1]];
  }
  mesh(body, mat, vertices, triangles);
}

for (const side of [-1, 1]) {
  const socket = [[.025,.799],[.051,.826],[.108,.848],[.172,.918],[.196,.955],[.18,.867],[.131,.800],[.057,.778]];
  const lamp = [[.037,.804],[.058,.823],[.118,.852],[.176,.921],[.184,.936],[.167,.863],[.124,.812],[.060,.79]];
  frontPatch(inset, side, socket, [.099,.831], .009);
  frontPatch(lens, side, lamp, [.098,.830], .014);
  const signature = [[.042,.808],[.074,.832],[.120,.851],[.153,.890],[.181,.931]];
  tube(body, led, signature.map(([x, y]) => [side * x, y, noseAt(x, y, .020)]), [.003,.005,.006,.006,.003], 7);
  const projectorX = .094, projectorY = .825;
  const projector = [side * projectorX, projectorY, noseAt(projectorX, projectorY, .021)];
  tube(body, bulb, [sub(projector, [0,0,.005]), add(projector,[side*.005,0,.007])], [.020,.017], 14);

  const marker = [[.123,.628],[.174,.618],[.197,.636],[.159,.644]];
  frontPatch(inset, side, marker, [.163,.632], .030);
  tube(body, amber, marker.slice(0, 2).map(([x, y]) => [side * x, y + .003, noseAt(x, y + .003, .034)]), .0045, 6);
  const badge = [side * .204, .734, noseAt(.204,.734,.013)];
  const axis = [side * .71, 0, .70];
  tube(body, inset, [sub(badge,mul(axis,.004)), badge], .022, 16);
  tube(body, alloy, [badge, add(badge,mul(axis,.002))], .0185, 16);
  const u = [.70, 0, -side * .71];
  tube(body, graphite, [badge, add(badge,mul(axis,.003))], .0156, 16);
  for (let i = 0; i < 3; i++) {
    const a = tau * i / 3;
    const c = add(badge, mul(axis,.004));
    const stem = add(mul(u,Math.sin(a)), [0,Math.cos(a),0]);
    const fork = add(mul(u,Math.cos(a)), [0,-Math.sin(a),0]);
    tube(body, alloy, [c, add(c,mul(stem,.012))], .001, 5);
    for (const sign of [-1, 1]) {
      tube(body, alloy, [add(c,mul(stem,.005)), add(add(c,mul(stem,.010)),mul(fork,sign*.0025))], .0009, 5);
    }
  }
}

for (let j = 0; j < 5; j++) {
  const y = .483 + j * .024, width = .098 + j * .010;
  const row = [-1,-.5,0,.5,1].map(u => [u * width,y,noseAt(u * width,y,.020)]);
  tube(body, inset, row, .006, 6);
}

// The glass bends across the scooter and rakes backward toward the rider.
const windRows = [
  [.971,.035,.757,.019], [1.021,.123,.724,.045], [1.113,.168,.653,.062],
  [1.208,.169,.610,.062], [1.348,.159,.556,.056], [1.466,.146,.509,.043],
  [1.530,.122,.486,.034], [1.560,.079,.477,.018], [1.572,.024,.474,.003],
];
function windshield(rows, mat, edgeMat) {
  const shape = rows.map(([y,w,z,curve]) => Array.from({ length: 19 }, (_, j) => {
    const u = (j - 9) / 9;
    return [u * w, y, z - curve * u * u];
  }));
  grid(body, mat, shape);
  const edge = [...shape.map(row => row[0]), ...shape.at(-1).slice(1), ...shape.slice(0, -1).reverse().map(row => row.at(-1)), ...shape[0].slice(0, -1).reverse()];
  tube(body, edgeMat, edge, .0024, 6);
}
windshield(windRows, glass, glassEdge);
windshield([
  [1.485,.091,.536,.024], [1.505,.139,.528,.043], [1.550,.141,.517,.040],
  [1.604,.127,.493,.033], [1.637,.094,.480,.019], [1.653,.049,.474,.006], [1.658,.014,.472,.001],
], visor, glassEdge);

for (const side of [-1,1]) {
  const mount = [[side*.038,.979,.747],[side*.101,1.052,.699],[side*.136,1.158,.602],[side*.141,1.214,.566]];
  tube(body, graphite, mount, [.016,.024,.019,.010], 8);
  for (const p of mount.slice(1,3)) {
    const [x,y,z] = p;
    tube(body, alloy, [[x,y,z+.014],[x,y,z+.020]], .007, 10);
  }
  const bracket = [[side*.101,1.481,.505],[side*.106,1.518,.504],[side*.109,1.562,.491]];
  tube(body, graphite, bracket, .009, 8);
  tube(body, alloy, [bracket[1], add(bracket[1],[0,0,.012])], .005, 8);
}

shell(body, graphite, [[.310,.909,.988,1.045,.066],[.375,.929,1.041,1.107,.145],[.445,.934,1.068,1.155,.157],[.505,.959,1.058,1.13,.114],[.541,.971,1.050,1.103,.054]], 16, .60);
const housing = [[-.091,1.101,.385],[.091,1.101,.385],[.064,1.142,.448],[-.064,1.142,.448]];
grid(body, inset, [housing.slice(0,2), [housing[3], housing[2]]], true);
for (const side of [-1, 1]) {
  tube(body, dash, [[side*.065,1.112,.4],[side*.031,1.112,.4]], .005, 6);
}

// Handlebar positions are local to the steering assembly.
shell(handlebar, graphite, [
  [-.085,-.073,-.018,.027,.085], [-.043,-.092,-.005,.044,.137],
  [.019,-.080,.011,.058,.135], [.093,-.064,.010,.042,.087],
]);
for (const side of [-1, 1]) {
  const at = (x,y,z) => [side*x,y,z];
  tube(handlebar, graphite, [at(.072,.014,.06),at(.191,.004,.004),at(.297,.004,-.027)], .016, 12);
  tube(handlebar, inset, [at(.209,.004,-.005),at(.296,.004,-.029),at(.322,.004,-.033)], [.023,.021,.022], 14);
  tube(handlebar, alloy, [at(.320,.004,-.033),at(.328,.004,-.034)], .018, 12);
  for (let j = 0; j < 8; j++) {
    const p = mix(at(.224,.004,-.009),at(.310,.004,-.031),j / 7);
    tube(handlebar, graphite, [p,add(p,at(.002,0,0))], .022, 12);
  }
  tube(handlebar, alloy, [at(.176,-.006,.027),at(.231,-.020,.069),at(.295,-.023,.053)], [.008,.006,.005], 8);
  shell(handlebar, composite, [[.036,-.018,.006,.042,.079,side*.243],[.064,-.037,.011,.058,.082,side*.242],[.098,-.027,.007,.052,.054,side*.246]], 12);
  tube(handlebar, graphite, [at(.177,.024,-.016),at(.202,.134,-.060),at(.290,.218,-.079),at(.318,.229,-.097)], [.010,.010,.009,.012], 10);
  shell(handlebar, graphite, [[-.126,.193,.227,.268,.044,side*.327],[-.112,.188,.230,.279,.074,side*.329],[-.079,.193,.235,.282,.076,side*.331],[-.055,.205,.237,.263,.059,side*.334]], 16, .64);
  shell(handlebar, mirror, [[-.129,.202,.232,.264,.051,side*.331],[-.122,.199,.232,.269,.061,side*.331]], 16, .61);
}
roundedBox(handlebar, graphite, [.115,.040,.026], [.024,.077,.023], .008);
roundedBox(handlebar, alloy, [.115,.101,.027], [.081,.066,.053], .012);
roundedBox(handlebar, composite, [.115,.101,.056], [.065,.052,.010], .008);
tube(handlebar, lens, [[.103,.101,.059],[.103,.101,.068]], .015, 14);
tube(handlebar, mirror, [[.103,.101,.068],[.103,.101,.070]], .009, 14);

const lettering = {
  X: [[[0,0],[.75,1]],[[.72,0],[.09,1]]],
  M: [[[0,0],[0,1],[.40,.48],[.79,1],[.79,0]]],
  A: [[[0,0],[.40,1],[.80,0]],[[.15,.39],[.65,.39]]],
};
for (const side of [-1,1]) {
  const word = side > 0 ? 'XMAX' : 'XAMX';
  for (let index = 0; index < word.length; index++) {
    const startZ = -.51 - index * .062;
    for (const points of lettering[word[index]]) {
      const path = points.map(([u, v]) => {
        const z = startZ - .059 * (side > 0 ? u : 1 - u) - .012 * v;
        const y = .577 + (-z - .5) * .222 + .041 * v;
        const x = .235 - Math.max(0, -z - .61) * .125;
        return [side * x, y, z];
      });
      tube(body, blueBadge, path, .0043, 6);
    }
  }
}

// Named attachment points share the model's Y-up, +Z-forward coordinate system.
node(body, 'Rider seat anchor', [0,.712,-.25]);
node(body, 'Sidecar front mount', [.241,.27,.25]);
node(body, 'Sidecar rear mount', [.226,.298,-.39]);

function encodeModel(root) {
  const buffers = [];
  let length = 0;
  let triangleCount = 0;
  const gltf = {
    asset: { version: '2.0', generator: 'Xmas Game scooter builder' },
    scene: 0, scenes: [{ nodes: [0] }], nodes: [], meshes: [], materials, buffers: [],
    bufferViews: [], accessors: [],
  };
  function accessor(data, type, target, bounds = false) {
    const bytes = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
    const padding = (4 - bytes.length % 4) % 4;
    const bufferView = gltf.bufferViews.length;
    gltf.bufferViews.push({ buffer: 0, byteOffset: length, byteLength: bytes.length, target });
    buffers.push(bytes, Buffer.alloc(padding));
    length += bytes.length + padding;
    const count = type === 'SCALAR' ? data.length : data.length / 3;
    const spec = { bufferView, componentType: data instanceof Float32Array ? 5126 : data instanceof Uint16Array ? 5123 : 5125, type, count };
    if (bounds) {
      spec.min = [Infinity, Infinity, Infinity];
      spec.max = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < data.length; i++) {
        const axis = i % 3;
        spec.min[axis] = Math.min(spec.min[axis], data[i]);
        spec.max[axis] = Math.max(spec.max[axis], data[i]);
      }
    }
    return gltf.accessors.push(spec) - 1;
  }
  function visit(part) {
    const entry = { name: part.name };
    if (part.translation) entry.translation = part.translation;
    const index = gltf.nodes.push(entry) - 1;
    if (part.surfaces.size) {
      const primitives = [];
      for (const [material, { positions, normals, indices }] of part.surfaces) {
        const IndexArray = positions.length / 3 <= 65536 ? Uint16Array : Uint32Array;
        primitives.push({
          attributes: {
            POSITION: accessor(new Float32Array(positions), 'VEC3', 34962, true),
            NORMAL: accessor(new Float32Array(normals), 'VEC3', 34962),
          },
          indices: accessor(new IndexArray(indices), 'SCALAR', 34963),
          material,
        });
        triangleCount += indices.length / 3;
      }
      entry.mesh = gltf.meshes.push({ name: part.name, primitives }) - 1;
    }
    if (part.children.length) entry.children = part.children.map(visit);
    return index;
  }
  visit(root);
  gltf.buffers.push({ byteLength: length });
  const json = Buffer.from(JSON.stringify(gltf));
  const pad = (4 - json.length % 4) % 4;
  const header = Buffer.alloc(20);
  header.write('glTF', 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(20 + json.length + pad + 8 + length, 8);
  header.writeUInt32LE(json.length + pad, 12);
  header.write('JSON', 16);
  const binaryHeader = Buffer.alloc(8);
  binaryHeader.writeUInt32LE(length, 0);
  binaryHeader.write('BIN\0', 4);
  console.log(`Scooter mesh: ${triangleCount.toLocaleString('en-US')} triangles`);
  return Buffer.concat([header, json, Buffer.alloc(pad, 32), binaryHeader, ...buffers]);
}

const glb = encodeModel(body);
const template = await readFile(new URL('./scooter-preview.html', import.meta.url), 'utf8');
await writeFile(new URL('../assets/yamaha-xmax.glb', import.meta.url), glb);
await writeFile(new URL('../scooter-preview.html', import.meta.url), template.replace('__EMBEDDED_GLB__', glb.toString('base64')));
