/* Collectible character sculpts. Built once per species, shared by every instance. */
(() => {
  'use strict';

  let T;
  const PI = Math.PI;
  const TAU = 2 * PI;
  const templates = new Map();
  const shapes = new Map();
  const finishes = new Map();
  const palette = new Map();
  const pieces = new WeakMap();
  const rigs = new WeakMap();
  const kinds = ['mallow', 'gummy', 'mint', 'carrot', 'broccoli', 'eggplant'];
  let serial = 0;

  function geom(id, build) {
    if (!shapes.has(id)) shapes.set(id, build());
    return shapes.get(id);
  }

  function material(name) {
    if (!finishes.has(name)) {
      const settings = { vertexColors: true, roughness: 0.64, metalness: 0 };
      if (name === 'glaze') Object.assign(settings, { roughness: 0.22, metalness: 0.035 });
      if (name === 'foil') Object.assign(settings, { roughness: 0.29, metalness: 0.35 });
      const m = name === 'glint' ? new T.MeshBasicMaterial({ vertexColors: true }) : new T.MeshStandardMaterial(settings);
      m.name = 'Figurines · ' + name;
      finishes.set(name, m);
    }
    return finishes.get(name);
  }

  function group(parent, name, x = 0, y = 0, z = 0) {
    const g = new T.Group();
    g.name = name;
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  }

  function part(owner, shape, color, surface, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0, orientation) {
    let groups = pieces.get(owner);
    if (!groups) pieces.set(owner, (groups = new Map()));
    if (!groups.has(surface)) groups.set(surface, []);
    const quat = orientation || new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz));
    const matrix = new T.Matrix4().compose(new T.Vector3(x, y, z), quat, new T.Vector3(sx, sy, sz));
    if (!palette.has(color)) palette.set(color, new T.Color(color));
    groups.get(surface).push({ shape, matrix, color: palette.get(color) });
  }

  // Bake each rigid joint into one indexed mesh per finish. All six templates
  // reuse the same four materials, including their painted details.
  function bake(owner) {
    const groups = pieces.get(owner);
    if (!groups) return;
    const v = new T.Vector3();
    const n = new T.Vector3();
    const normalTransform = new T.Matrix3();
    for (const [surface, items] of groups) {
      const positions = [],
        normals = [],
        colors = [],
        indices = [];
      for (const item of items) {
        const { shape, matrix, color } = item;
        const p = shape.getAttribute('position'),
          q = shape.getAttribute('normal');
        const offset = positions.length / 3;
        normalTransform.getNormalMatrix(matrix);
        for (let i = 0; i < p.count; i++) {
          v.fromBufferAttribute(p, i).applyMatrix4(matrix);
          n.fromBufferAttribute(q, i).applyMatrix3(normalTransform).normalize();
          positions.push(v.x, v.y, v.z);
          normals.push(n.x, n.y, n.z);
          const tone = surface === 'glint' ? 1 : 0.935 + 0.065 * (0.5 + 0.5 * n.y);
          colors.push(color.r * tone, color.g * tone, color.b * tone);
        }
        if (shape.index) {
          for (let i = 0; i < shape.index.count; i++) indices.push(offset + shape.index.getX(i));
        } else {
          for (let i = 0; i < p.count; i++) indices.push(offset + i);
        }
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
      g.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
      g.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
      g.setIndex(indices);
      g.computeBoundingSphere();
      const mesh = new T.Mesh(g, material(surface));
      mesh.name = owner.name + '-' + surface;
      mesh.castShadow = surface !== 'glint';
      owner.add(mesh);
    }
    pieces.delete(owner);
  }

  const sphere = () => geom('sphere', () => new T.SphereGeometry(1, 18, 12));
  const bead = () => geom('bead', () => new T.SphereGeometry(1, 10, 7));
  const cylinder = () => geom('rod', () => new T.CylinderGeometry(1, 1, 1, 12, 1));

  function oval(g, x, y, z, w, h, d, color, surface = 'soft', rz = 0, ry = 0, rx = 0) {
    const shape = Math.max(w, h, d) < 0.16 ? bead() : sphere();
    part(g, shape, color, surface, x, y, z, w, h, d, rx, ry, rz);
  }

  function rod(g, from, to, radius, color, surface = 'soft') {
    const a = new T.Vector3(...from),
      b = new T.Vector3(...to);
    const direction = b.clone().sub(a);
    const length = direction.length();
    const q = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), direction.normalize());
    a.lerp(b, 0.5);
    part(g, cylinder(), color, surface, a.x, a.y, a.z, radius, length, radius, 0, 0, 0, q);
  }

  function line(g, points, radius, color, surface = 'soft', detail = 13, caps = false) {
    const path = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)));
    part(g, new T.TubeGeometry(path, detail, radius, 6, false), color, surface);
    if (caps) {
      for (const p of [points[0], points[points.length - 1]]) oval(g, ...p, radius, radius, radius, color, surface);
    }
  }

  // Radius samples from bottom to top. Squared superellipse rings produce a
  // rounded pillow for Mallow; circular rings give the eggplant its pear profile.
  function profile(rows, n = 30, power = 1) {
    const pos = [],
      ix = [];
    for (let j = 0; j < rows.length; j++) {
      const [y, r] = rows[j];
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU,
          s = Math.sin(a),
          c = Math.cos(a);
        pos.push(r * Math.sign(s) * Math.pow(Math.abs(s), power), y, r * Math.sign(c) * Math.pow(Math.abs(c), power));
        if (j < rows.length - 1) {
          const l = j * n + i,
            k = j * n + ((i + 1) % n);
          ix.push(l, k, l + n, k, k + n, l + n);
        }
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setIndex(ix);
    g.computeVertexNormals();
    return g;
  }

  function shell(g, rows, depth, color, surface = 'soft', power = 1) {
    part(g, profile(rows, 32, power), color, surface, 0, 0, 0, 1, 1, depth);
  }

  function blade(g, points, widths, thickness, axis, color, surface = 'soft') {
    const path = new T.CatmullRomCurve3(points.map((v) => new T.Vector3(...v)));
    const slices = 12,
      sides = 8,
      pos = [],
      ix = [];
    const basis = new T.Vector3(...axis).normalize();
    for (let j = 0; j <= slices; j++) {
      const f = j / slices,
        center = path.getPoint(f),
        tangent = path.getTangent(f);
      const u = basis.clone().addScaledVector(tangent, -basis.dot(tangent)).normalize();
      const v = tangent.clone().cross(u).normalize();
      const at = f * (widths.length - 1),
        k = Math.min(widths.length - 2, Math.floor(at));
      const w = T.MathUtils.lerp(widths[k], widths[k + 1], at - k);
      for (let i = 0; i < sides; i++) {
        const a = (TAU * i) / sides;
        const p = center
          .clone()
          .addScaledVector(u, w * Math.cos(a))
          .addScaledVector(v, Math.min(thickness, w) * Math.sin(a));
        pos.push(p.x, p.y, p.z);
        if (j < slices) {
          const l = j * sides + i,
            r = j * sides + ((i + 1) % sides);
          ix.push(l, r, l + sides, r, r + sides, l + sides);
        }
      }
    }
    const geom = new T.BufferGeometry();
    geom.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    geom.setIndex(ix);
    geom.computeVertexNormals();
    part(g, geom, color, surface);
  }

  function star(g, x, y, z, r, color, tilt = 0) {
    const geometry = geom('star', () => {
      const s = new T.Shape();
      for (let i = 0; i < 10; i++) {
        const a = PI / 2 + (i * PI) / 5,
          rad = i % 2 ? 0.46 : 1;
        if (i) s.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
        else s.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      s.closePath();
      const result = new T.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: true, bevelSize: 0.065, bevelThickness: 0.06, bevelSegments: 1 });
      result.translate(0, 0, -0.15);
      return result;
    });
    part(g, geometry, color, 'foil', x, y, z, r, r, r, 0, 0, tilt);
  }

  function buildRig(kind, shoulder, hip) {
    const root = new T.Group();
    root.name = 'Figurine-' + kind;
    const motion = group(root, 'motion');
    const upper = group(motion, 'upper');
    const eyes = group(upper, 'eyes');
    const trail = group(upper, 'trail');
    const arms = [],
      legs = [];
    for (const sign of [-1, 1]) {
      arms.push(group(upper, 'arm' + sign, sign * shoulder[0], shoulder[1], 0));
      legs.push(group(motion, 'leg' + sign, sign * hip[0], hip[1], 0));
    }
    return { root, motion, upper, eyes, trail, arms, legs, hip: hip[1] };
  }

  function eyesAt(rig, { y, z, spread, h, w, pupil = 0x341e39, whites, ang = 0 }) {
    const g = rig.eyes;
    g.position.y = y;
    for (const s of [-1, 1]) {
      const x = s * spread;
      if (whites) {
        oval(g, x, 0, z, w, h, 0.044, whites, 'glaze', s * ang, s * 0.23);
        oval(g, x - s * 0.012, -0.004, z + 0.036, w * 0.53, h * 0.72, 0.024, pupil, 'glaze', s * ang, s * 0.16);
      } else {
        oval(g, x, 0, z, w, h, 0.039, pupil, 'glaze', s * ang, s * 0.18);
      }
      oval(g, x - w * 0.21, h * 0.3, z + (whites ? 0.058 : 0.037), w * 0.245, h * 0.16, 0.008, 0xfff8f2, 'glint');
    }
  }

  function brows(g, s, x, y, z, color, stern = false) {
    const dy = stern ? 0.048 : 0.01;
    line(
      g,
      [
        [s * (x - 0.062), y - dy, z + 0.013],
        [s * x, y + 0.009, z + 0.006],
        [s * (x + 0.066), y + dy, z - 0.012]
      ],
      0.024,
      color,
      'soft',
      8,
      true
    );
  }

  function smile(g, y, z, w, color) {
    line(
      g,
      [
        [-w, y + 0.021, z - 0.017],
        [-w * 0.57, y - 0.012, z + 0.002],
        [w * 0.1, y - 0.025, z + 0.012],
        [w * 0.64, y - 0.006, z + 0.001],
        [w, y + 0.033, z - 0.014]
      ],
      0.014,
      color,
      'soft',
      12,
      true
    );
  }

  function scarf(rig, y, radius, depth, main, dark, power = 1) {
    shell(
      rig.upper,
      [
        [y - 0.084, radius * 0.975],
        [y - 0.064, radius],
        [y, radius * 1.035],
        [y + 0.071, radius],
        [y + 0.08, radius * 0.965]
      ],
      depth,
      main,
      'soft',
      power
    );
    line(
      rig.upper,
      [
        [-0.68 * radius, y + 0.04, depth * radius * 0.8],
        [-0.21 * radius, y - 0.019, depth * radius * 1.025],
        [0.3 * radius, y - 0.045, depth * radius],
        [0.73 * radius, y + 0.018, depth * radius * 0.72]
      ],
      0.014,
      dark
    );
    const tail = rig.trail;
    tail.position.set(-radius * 0.69, y + 0.035, -radius * depth * 0.78);
    oval(tail, 0, 0, 0, 0.1, 0.081, 0.085, main);
    blade(
      tail,
      [
        [-0.01, 0, 0],
        [-0.13, -0.03, -0.09],
        [-0.27, 0.02, -0.23],
        [-0.34, 0.095, -0.36]
      ],
      [0.043, 0.105, 0.083, 0.013],
      0.035,
      [0, 1, 0.1],
      main
    );
    blade(
      tail,
      [
        [0.015, 0, 0],
        [0.035, -0.09, -0.1],
        [0.085, -0.14, -0.24],
        [0.06, -0.095, -0.32]
      ],
      [0.038, 0.068, 0.065, 0.01],
      0.024,
      [1, 0, 0],
      dark
    );
  }

  function boots(r, primary, sole, trim, leg, chunky = 1) {
    for (let i = 0; i < 2; i++) {
      const g = r.legs[i],
        y = -r.hip,
        s = i * 2 - 1;
      oval(g, 0, -0.105, -0.008, 0.102, 0.178, 0.11, leg);
      oval(g, 0, y + 0.226, -0.014, 0.147 * chunky, 0.165, 0.16 * chunky, primary, 'glaze');
      oval(g, 0, y + 0.142, 0.065, 0.171 * chunky, 0.115, 0.217 * chunky, primary, 'glaze');
      oval(g, 0, y + 0.059, 0.054, 0.18 * chunky, 0.059, 0.221 * chunky, sole);
      oval(g, 0, y + 0.089, 0.07, 0.181 * chunky, 0.038, 0.223 * chunky, trim);
      for (let j = 0; j < 2; j++) oval(g, 0, y + 0.213 + j * 0.045, 0.174 - j * 0.039, 0.071, 0.01, 0.013, trim, 'soft', s * (j ? 0.09 : -0.09));
      oval(g, 0, y + 0.187, -0.151, 0.048, 0.055, 0.02, trim);
    }
  }

  function gloves(r, skin, cuff, mitt, metal) {
    for (let i = 0; i < 2; i++) {
      const s = 2 * i - 1,
        g = r.arms[i];
      oval(g, s * 0.036, -0.085, 0, 0.098, 0.153, 0.103, skin, 'soft', s * 0.18);
      oval(g, s * 0.083, -0.195, 0.018, 0.112, 0.073, 0.116, cuff, 'soft', s * 0.15);
      oval(g, s * 0.104, -0.281, 0.044, 0.129, 0.133, 0.123, mitt, 'glaze');
      oval(g, s * 0.032, -0.254, 0.119, 0.061, 0.082, 0.062, mitt, 'glaze', s * -0.42);
      oval(g, s * 0.118, -0.19, 0.115, 0.03, 0.021, 0.01, metal, 'foil');
    }
  }

  function lollipop(hand) {
    const sweet = group(hand, 'lollipop', 0.081, -0.31, 0.123);
    sweet.rotation.z = -0.37;
    rod(sweet, [0, -0.14, 0], [0, 0.64, 0], 0.032, 0xffdbac, 'soft');
    for (let i = 0; i < 4; i++) oval(sweet, 0, i * 0.112 + 0.105, 0, 0.034, 0.012, 0.034, 0xed7285, 'glaze');
    oval(sweet, 0, 0.77, 0, 0.255, 0.255, 0.081, 0xec4074, 'glaze');
    for (const side of [-1, 1]) {
      const points = [];
      for (let j = 0; j <= 39; j++) {
        const f = j / 39,
          a = f * TAU * 1.72 + 0.35,
          radius = 0.008 + f * 0.228;
        points.push([Math.cos(a) * radius, 0.77 + Math.sin(a) * radius, side * 0.08 * Math.sqrt(1 - (radius / 0.256) ** 2)]);
      }
      line(sweet, points, 0.021, 0xffe6c6, 'glaze', 62, true);
    }
  }

  function mallow() {
    const r = buildRig('mallow', [0.405, 0.92], [0.216, 0.525]);
    const b = r.upper;
    shell(
      b,
      [
        [0.495, 0.012],
        [0.514, 0.25],
        [0.552, 0.366],
        [0.638, 0.449],
        [0.79, 0.468],
        [1.01, 0.481],
        [1.34, 0.493],
        [1.51, 0.487],
        [1.606, 0.46],
        [1.665, 0.399],
        [1.694, 0.279],
        [1.701, 0.005]
      ],
      0.85,
      0xffe8dd,
      'soft',
      0.78
    );
    scarf(r, 0.826, 0.49, 0.89, 0x1ebfb9, 0x11858f, 0.78);
    star(b, 0.065, 0.826, 0.457, 0.066, 0xffc15a, -0.18);
    shell(
      b,
      [
        [1.467, 0.484],
        [1.482, 0.499],
        [1.584, 0.491],
        [1.598, 0.472]
      ],
      0.862,
      0x852d55,
      'soft',
      0.78
    );
    for (const s of [-1, 1]) {
      oval(b, s * 0.203, 1.539, 0.393, 0.174, 0.134, 0.072, 0x73223e, 'soft', s * -0.075, s * 0.18);
      oval(b, s * 0.203, 1.548, 0.426, 0.161, 0.117, 0.061, 0xf0517b, 'glaze', s * -0.075, s * 0.18);
      oval(b, s * 0.203, 1.55, 0.457, 0.128, 0.086, 0.05, 0xf6b858, 'foil', s * -0.075, s * 0.18);
      oval(b, s * 0.203, 1.55, 0.475, 0.104, 0.068, 0.038, 0xa73762, 'glaze', s * -0.075, s * 0.18);
      oval(b, s * 0.203 - 0.024, 1.572, 0.508, 0.049, 0.015, 0.008, 0xffe2d6, 'glint', 0.48);
      oval(b, s * 0.469, 1.525, 0.08, 0.043, 0.063, 0.05, 0xf6b858, 'foil');
      oval(b, s * 0.302, 1.087, 0.371, 0.078, 0.031, 0.018, 0xf99ba4, 'soft', s * 0.1, s * 0.33);
      brows(b, s, 0.172, 1.357, 0.407, 0x583241);
    }
    oval(b, 0, 1.54, 0.425, 0.078, 0.027, 0.039, 0xf5bd70, 'foil');
    eyesAt(r, { y: 1.236, z: 0.405, spread: 0.17, w: 0.057, h: 0.092 });
    smile(b, 1.075, 0.409, 0.095, 0x623647);
    // The scarf knot, brass buckle and sole details remain visible from behind.
    oval(b, 0, 1.528, -0.422, 0.089, 0.057, 0.02, 0xf5bc68, 'foil');
    oval(b, 0, 1.53, -0.441, 0.055, 0.033, 0.011, 0x71304b, 'soft');
    // A small travel pack gives the rear-facing in-game silhouette its clasp.
    for (const s of [-1, 1]) {
      line(
        b,
        [
          [s * 0.164, 1.208, -0.401],
          [s * 0.18, 1.124, -0.419],
          [s * 0.135, 0.966, -0.423]
        ],
        0.022,
        0xa96068,
        'soft',
        10
      );
    }
    oval(b, 0, 1.016, -0.424, 0.168, 0.146, 0.069, 0xa64564);
    oval(b, 0, 1.04, -0.461, 0.158, 0.117, 0.052, 0xe4757e);
    oval(b, 0, 1.086, -0.475, 0.16, 0.065, 0.044, 0xf28d8c);
    oval(b, 0, 1.048, -0.518, 0.033, 0.027, 0.014, 0xffcb76, 'foil');
    boots(r, 0xe94070, 0x633352, 0xffd5bd, 0xefd1cf);
    gloves(r, 0xffe6da, 0xa95372, 0xf56b8b, 0xffbe64);
    lollipop(r.arms[1]);
    return r;
  }

  function gummy() {
    const r = buildRig('gummy', [0.353, 0.906], [0.219, 0.49]),
      b = r.upper;
    oval(b, 0, 0.809, 0, 0.415, 0.465, 0.332, 0xffae24, 'glaze');
    oval(b, 0, 0.782, 0.254, 0.266, 0.258, 0.113, 0xffc443, 'glaze');
    oval(b, 0, 1.292, 0.01, 0.454, 0.427, 0.368, 0xffb52b, 'glaze');
    for (const s of [-1, 1]) {
      oval(b, s * 0.322, 1.617, -0.024, 0.171, 0.179, 0.137, 0xffa623, 'glaze');
      oval(b, s * 0.336, 1.642, 0.077, 0.098, 0.101, 0.048, 0xffc956, 'glaze');
      oval(b, s * 0.341 - 0.018, 1.681, 0.118, 0.043, 0.013, 0.008, 0xffedb5, 'glint', 0.54);
    }
    shell(
      b,
      [
        [1.46, 0.414],
        [1.469, 0.425],
        [1.534, 0.384],
        [1.55, 0.358]
      ],
      0.863,
      0xc9324d
    );
    r.trail.position.set(-0.31, 1.499, -0.184);
    oval(r.trail, 0, 0, 0, 0.079, 0.077, 0.066, 0xe94b50);
    blade(
      r.trail,
      [
        [0, 0, 0],
        [-0.09, 0.025, -0.06],
        [-0.19, 0.007, -0.15],
        [-0.25, 0.04, -0.23]
      ],
      [0.015, 0.071, 0.061, 0.009],
      0.018,
      [0, 1, 0],
      0xe34c50
    );
    blade(
      r.trail,
      [
        [0, 0, 0],
        [-0.025, -0.066, -0.088],
        [-0.055, -0.095, -0.18],
        [-0.045, -0.065, -0.25]
      ],
      [0.018, 0.054, 0.047, 0.006],
      0.017,
      [1, 0, 0],
      0xab2749
    );
    for (const s of [-1, 1]) {
      oval(b, s * 0.079, 1.18, 0.333, 0.115, 0.084, 0.085, 0xffcf5a, 'glaze');
      brows(b, s, 0.174, 1.415, 0.308, 0x934626);
      oval(b, s * 0.28, 1.187, 0.288, 0.053, 0.025, 0.014, 0xf59a30, 'soft', s * 0.12, s * 0.35);
    }
    oval(b, 0, 1.227, 0.406, 0.063, 0.044, 0.035, 0x884022, 'glaze');
    smile(b, 1.145, 0.408, 0.069, 0x99512c);
    eyesAt(r, { y: 1.333, z: 0.34, spread: 0.166, w: 0.048, h: 0.072, pupil: 0x552a25 });
    shell(
      b,
      [
        [0.612, 0.374],
        [0.625, 0.394],
        [0.7, 0.408],
        [0.718, 0.405]
      ],
      0.835,
      0x8c4a31
    );
    oval(b, 0, 0.669, 0.352, 0.093, 0.069, 0.026, 0xfbd482, 'foil');
    star(b, 0, 0.668, 0.377, 0.043, 0xba6737);
    oval(b, 0.09, 0.833, -0.314, 0.044, 0.065, 0.013, 0xffc752, 'glaze', -0.42);
    oval(b, 0.155, 0.906, -0.293, 0.026, 0.034, 0.01, 0xffbd3f, 'glaze');
    for (let i = 0; i < 2; i++) {
      const s = 2 * i - 1,
        a = r.arms[i],
        l = r.legs[i];
      oval(a, s * 0.045, -0.073, -0.005, 0.13, 0.163, 0.123, 0xffad27, 'glaze', s * 0.3);
      oval(a, s * 0.09, -0.196, 0.047, 0.142, 0.146, 0.139, 0xffba39, 'glaze');
      oval(a, s * 0.025, -0.163, 0.126, 0.069, 0.078, 0.066, 0xffc54b, 'glaze', s * -0.4);
      oval(l, 0, -0.076, 0, 0.123, 0.15, 0.13, 0xffac20, 'glaze');
      oval(l, 0, -0.246, -0.005, 0.14, 0.158, 0.15, 0xffb42c, 'glaze');
      oval(l, 0, -0.361, 0.052, 0.164, 0.129, 0.198, 0xffbc36, 'glaze');
      oval(l, 0, -0.389, 0.091, 0.119, 0.078, 0.15, 0xffc94a, 'glaze');
    }
    return r;
  }

  function mint() {
    const r = buildRig('mint', [0.412, 0.919], [0.213, 0.511]),
      b = r.upper;
    shell(
      b,
      [
        [0.562, 0.005],
        [0.578, 0.245],
        [0.65, 0.397],
        [0.736, 0.475],
        [0.86, 0.513],
        [0.94, 0.518],
        [0.994, 0.474],
        [1.012, 0.02]
      ],
      0.845,
      0x75cca4
    );
    shell(
      b,
      [
        [0.985, 0.03],
        [0.991, 0.455],
        [1.019, 0.499],
        [1.072, 0.514],
        [1.144, 0.505],
        [1.177, 0.469],
        [1.183, 0.02]
      ],
      0.864,
      0xffe4b7
    );
    shell(
      b,
      [
        [1.153, 0.016],
        [1.16, 0.479],
        [1.193, 0.527],
        [1.284, 0.537],
        [1.404, 0.501],
        [1.513, 0.409],
        [1.594, 0.239],
        [1.617, 0.01]
      ],
      0.841,
      0x94dfb1
    );
    for (let j = 0; j < 21; j++) {
      const a = (j * TAU) / 21,
        d = Math.sin(j * 1.72);
      for (const row of [0, 1]) {
        const x = Math.sin(a) * 0.496,
          z = Math.cos(a) * 0.416;
        oval(
          b,
          x,
          (row ? 1.199 : 0.948) + 0.011 * d,
          z,
          0.052 + 0.012 * d,
          0.034 + 0.006 * Math.cos(j),
          0.046,
          row ? 0x7dcca3 : 0x6abf99,
          'soft',
          0.1 * d,
          -a
        );
      }
    }
    for (const s of [-1, 1]) {
      const leaf = s > 0;
      blade(
        b,
        [
          [0, 1.593, -0.07],
          [s * 0.078, 1.664, -0.07],
          [s * 0.141, leaf ? 1.735 : 1.69, -0.091],
          [s * 0.202, leaf ? 1.761 : 1.697, -0.101]
        ],
        [0.012, 0.068, 0.046, 0.004],
        0.02,
        [0, 0, 1],
        leaf ? 0x3eaaa1 : 0x69c090
      );
      brows(b, s, 0.162, 1.408, 0.397, 0x34716c);
      for (const [x, y] of [
        [0.28, 1.342],
        [0.315, 1.325],
        [0.297, 1.307]
      ])
        oval(b, s * x, y, 0.375, 0.013, 0.012, 0.008, 0x58a887, 'soft', 0, s * 0.25);
    }
    eyesAt(r, { y: 1.33, z: 0.424, spread: 0.16, w: 0.043, h: 0.068, pupil: 0x2a484c });
    smile(b, 1.084, 0.443, 0.081, 0x826656);
    scarf(r, 0.733, 0.483, 0.83, 0x997de6, 0x745ab5);
    star(b, 0.03, 0.732, 0.414, 0.061, 0xffcd6c, 0.12);
    oval(b, 0, 0.573, -0.014, 0.263, 0.102, 0.164, 0x76c4a0);
    boots(r, 0x3bada6, 0x396a70, 0xd4f2c7, 0x75c9a1, 0.91);
    gloves(r, 0x91d9ad, 0x9075cb, 0x58bea9, 0xffd489);
    star(r.arms[0], -0.124, -0.219, 0.172, 0.158, 0xffda73, -0.22);
    star(r.arms[1], 0.14, -0.24, 0.15, 0.118, 0xfaa3be, 0.3);
    return r;
  }

  function carrot() {
    const r = buildRig('carrot', [0.323, 0.99], [0.16, 0.506]),
      b = r.upper;
    shell(
      b,
      [
        [0.472, 0.006],
        [0.495, 0.071],
        [0.585, 0.113],
        [0.742, 0.184],
        [0.91, 0.261],
        [1.132, 0.359],
        [1.329, 0.415],
        [1.474, 0.416],
        [1.539, 0.376],
        [1.573, 0.243],
        [1.579, 0.015]
      ],
      0.88,
      0xf18936,
      'glaze'
    );
    // Broad mask follows the taper rather than intersecting the orange sides.
    shell(
      b,
      [
        [1.164, 0.365],
        [1.189, 0.383],
        [1.304, 0.419],
        [1.373, 0.424],
        [1.385, 0.417]
      ],
      0.902,
      0x563468
    );
    for (const s of [-1, 1]) {
      oval(b, s * 0.17, 1.278, 0.332, 0.131, 0.083, 0.045, 0x442849, 'soft', s * 0.25, s * 0.26);
      brows(b, s, 0.169, 1.331, 0.366, 0x58304e, true);
    }
    eyesAt(r, { y: 1.27, z: 0.362, spread: 0.165, w: 0.098, h: 0.055, pupil: 0x493346, whites: 0xffe6a1, ang: 0.27 });
    line(
      b,
      [
        [-0.137, 1.059, 0.279],
        [-0.086, 1.045, 0.3],
        [-0.016, 1.045, 0.31],
        [0.04, 1.076, 0.311]
      ],
      0.012,
      0x923f29,
      'soft',
      12,
      true
    );
    const grooves = [
      [
        [0.149, 1.49, 0.334],
        [0.24, 1.482, 0.278],
        [0.31, 1.473, 0.21]
      ],
      [
        [-0.19, 1.1, 0.253],
        [-0.23, 1.093, 0.218],
        [-0.264, 1.09, 0.176]
      ],
      [
        [0.081, 0.89, 0.214],
        [0.124, 0.875, 0.194],
        [0.177, 0.867, 0.146]
      ],
      [
        [-0.07, 0.693, 0.14],
        [-0.103, 0.69, 0.113],
        [-0.13, 0.683, 0.084]
      ],
      [
        [-0.219, 1.485, -0.298],
        [-0.104, 1.48, -0.357],
        [0.002, 1.469, -0.367]
      ],
      [
        [0.105, 1.025, -0.261],
        [0.164, 1.016, -0.23],
        [0.201, 1.011, -0.199]
      ]
    ];
    for (const pts of grooves) line(b, pts, 0.009, 0xc96b33, 'soft', 8, true);
    // Palm-shaped carrot foliage, varied in length and staggered in depth.
    for (let j = 0; j < 7; j++) {
      const a = (j * TAU) / 7 + 0.18,
        ca = Math.cos(a),
        sa = Math.sin(a);
      const extension = 0.21 + 0.076 * Math.cos(j * 2.08),
        height = 1.84 + 0.105 * Math.sin(j * 2.17);
      const end = [ca * extension, height, sa * extension];
      const points = [
        [ca * 0.035, 1.546, sa * 0.035],
        [ca * 0.06, 1.66, sa * 0.06],
        [ca * extension * 0.62, height - 0.062, sa * extension * 0.62],
        end
      ];
      const green = [0x4aa85f, 0x76bd55, 0x398d54][j % 3];
      blade(b, points, [0.017, 0.034, 0.079, 0.003], 0.022, [-sa, 0, ca], green);
      if (j % 2 === 0) line(b, [points[0], points[1], points[2]], 0.012, 0x51984a, 'soft', 7);
    }
    r.trail.position.set(-0.318, 1.281, -0.219);
    oval(r.trail, 0, 0, 0, 0.086, 0.073, 0.08, 0x66376b);
    blade(
      r.trail,
      [
        [0, 0, 0],
        [-0.113, -0.035, -0.07],
        [-0.207, -0.05, -0.164],
        [-0.287, -0.012, -0.232]
      ],
      [0.018, 0.066, 0.059, 0.006],
      0.02,
      [0, 1, 0],
      0x725089
    );
    blade(
      r.trail,
      [
        [0, 0, 0],
        [-0.014, -0.073, -0.079],
        [-0.07, -0.136, -0.126],
        [-0.139, -0.143, -0.191]
      ],
      [0.02, 0.054, 0.047, 0.005],
      0.016,
      [1, 0, 0],
      0x49305e
    );
    shell(
      b,
      [
        [0.789, 0.209],
        [0.798, 0.222],
        [0.847, 0.242],
        [0.859, 0.239]
      ],
      0.905,
      0x69416e
    );
    oval(b, 0.066, 0.823, 0.202, 0.036, 0.027, 0.014, 0xf4bc6b, 'foil');
    oval(b, 0, 0.535, -0.049, 0.208, 0.096, 0.137, 0x674372);
    boots(r, 0x673c77, 0x443049, 0xb286a1, 0x80547d, 0.82);
    gloves(r, 0xe68c42, 0x92617f, 0x633e78, 0xffcd6b);
    return r;
  }

  function floretShape() {
    return geom('broccoli-bud', () => {
      const shape = new T.IcosahedronGeometry(1, 2);
      const p = shape.getAttribute('position'),
        v = new T.Vector3();
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).normalize();
        const noise = Math.sin(9 * v.x + 3 * v.y) * Math.cos(8 * v.z - 2 * v.y) + 0.5 * Math.sin(13 * (v.x + v.z) + v.y);
        v.multiplyScalar(1 + 0.036 * noise);
        p.setXYZ(i, v.x, v.y, v.z);
      }
      // The unperturbed smooth normals retain soft lobes at this small scale.
      return shape;
    });
  }

  function broccoli() {
    const r = buildRig('broccoli', [0.395, 0.98], [0.228, 0.507]),
      b = r.upper;
    shell(
      b,
      [
        [0.496, 0.01],
        [0.512, 0.236],
        [0.644, 0.322],
        [0.818, 0.345],
        [1.04, 0.331],
        [1.265, 0.298],
        [1.423, 0.321],
        [1.493, 0.19],
        [1.51, 0.01]
      ],
      0.92,
      0x8ac75a
    );
    oval(b, 0, 1.203, 0.015, 0.326, 0.28, 0.28, 0x91ce67);
    for (const s of [-1, 1]) {
      line(
        b,
        [
          [s * 0.113, 1.354, -0.08],
          [s * 0.227, 1.408, -0.104],
          [s * 0.316, 1.498, -0.107]
        ],
        0.068,
        0x72aa4e,
        'soft',
        10,
        true
      );
      line(
        b,
        [
          [s * 0.086, 1.074, -0.298],
          [s * 0.105, 1.249, -0.273],
          [s * 0.176, 1.408, -0.199]
        ],
        0.018,
        0xa0ca67,
        'soft',
        10,
        true
      );
    }
    // Several stalks carry one continuous cluster. Small buds sit on the
    // outer silhouette where the camera can actually resolve them in play.
    const lobes = [
      [0, 1.661, -0.025, 0.288, 0.248, 0.251],
      [-0.243, 1.556, -0.042, 0.245, 0.201, 0.21],
      [0.235, 1.578, -0.056, 0.238, 0.221, 0.209],
      [-0.105, 1.584, 0.176, 0.214, 0.187, 0.178],
      [0.127, 1.602, 0.17, 0.208, 0.186, 0.173],
      [-0.136, 1.582, -0.221, 0.199, 0.189, 0.174],
      [0.128, 1.589, -0.226, 0.216, 0.188, 0.166]
    ];
    const forest = [0x388353, 0x44935a, 0x31794c, 0x53a557, 0x408e51, 0x367f53, 0x4e9a54];
    lobes.forEach(([x, y, z, w, h, d], j) => {
      part(b, floretShape(), forest[j], 'soft', x, y, z, w, h, d, 0, j * 0.84, j * 0.42);
      for (let k = 0; k < 4; k++) {
        const a = (k * TAU) / 4 + j * 0.81,
          t = 0.66 + 0.11 * Math.sin(j * 2 + k);
        const shade = [0x51a35e, 0x539d54, 0x488b55, 0x60a95e][(j + k) % 4];
        const px = x + Math.sin(a) * w * t,
          pz = z + Math.cos(a) * d * t;
        const py = y + h * (0.48 + 0.09 * Math.cos(k * 2 - j));
        part(b, bead(), shade, 'soft', px, py, pz, w * 0.39, h * 0.37, d * 0.42);
      }
    });
    eyesAt(r, { y: 1.269, z: 0.252, spread: 0.141, w: 0.083, h: 0.061, whites: 0xffedb5, pupil: 0x314941, ang: 0.22 });
    for (const s of [-1, 1]) brows(b, s, 0.151, 1.338, 0.257, 0x3e6641, true);
    oval(b, 0, 1.178, 0.311, 0.06, 0.045, 0.052, 0x86b752);
    line(
      b,
      [
        [-0.096, 1.1, 0.286],
        [-0.043, 1.115, 0.305],
        [0.04, 1.114, 0.305],
        [0.105, 1.095, 0.286]
      ],
      0.014,
      0x496a43,
      'soft',
      12,
      true
    );
    shell(
      b,
      [
        [0.579, 0.29],
        [0.601, 0.334],
        [0.791, 0.364],
        [0.944, 0.367],
        [1.007, 0.328]
      ],
      0.97,
      0x65517d
    );
    shell(
      b,
      [
        [0.624, 0.339],
        [0.64, 0.35],
        [0.692, 0.357],
        [0.706, 0.346]
      ],
      0.982,
      0x3f3a5b
    );
    shell(
      b,
      [
        [0.951, 0.36],
        [0.974, 0.36],
        [1.005, 0.34],
        [1.017, 0.33]
      ],
      0.96,
      0xab9cb1
    );
    oval(b, 0, 0.831, 0.303, 0.254, 0.149, 0.079, 0x74618e, 'foil');
    star(b, 0, 0.852, 0.385, 0.073, 0xc3c793);
    oval(b, 0, 0.666, 0.354, 0.068, 0.041, 0.013, 0xbfb894, 'foil');
    r.trail.position.set(0, 0.965, -0.254);
    blade(
      r.trail,
      [
        [0, 0, 0],
        [0, -0.116, -0.05],
        [0, -0.249, -0.104],
        [0, -0.365, -0.157]
      ],
      [0.175, 0.254, 0.267, 0.207],
      0.032,
      [1, 0, 0],
      0x504567
    );
    for (let i = 0; i < 2; i++) {
      const s = i * 2 - 1,
        g = r.arms[i];
      oval(g, s * 0.032, -0.012, 0, 0.187, 0.105, 0.169, 0xa395ad, 'foil');
      oval(g, s * 0.037, 0.033, 0, 0.193, 0.111, 0.177, 0x685785, 'foil');
      oval(g, s * 0.042, 0.069, 0.023, 0.155, 0.077, 0.14, 0x82719a, 'foil');
      oval(g, s * 0.148, 0.033, 0.12, 0.028, 0.028, 0.021, 0xdac98b, 'foil');
      oval(g, s * 0.046, -0.119, 0, 0.114, 0.157, 0.126, 0x79ac54);
      oval(g, s * 0.072, -0.201, 0.01, 0.135, 0.082, 0.13, 0x60526e, 'foil');
      oval(g, s * 0.09, -0.296, 0.036, 0.164, 0.145, 0.154, 0x82b95d);
      for (let j = 0; j < 3; j++) oval(g, s * 0.085 + (j - 1) * 0.056, -0.29, 0.168, 0.034, 0.038, 0.023, 0x97c66d);
    }
    boots(r, 0x655779, 0x36374e, 0x9290a6, 0x74a852, 1.04);
    return r;
  }

  function crown(b) {
    const gold = 0xffcb65;
    part(
      b,
      profile(
        [
          [0, 0.122],
          [0.015, 0.157],
          [0.042, 0.154],
          [0.057, 0.145]
        ],
        22
      ),
      gold,
      'foil',
      0,
      1.659,
      -0.006
    );
    for (let i = 0; i < 5; i++) {
      const a = (TAU * i) / 5,
        sa = Math.sin(a),
        ca = Math.cos(a);
      const p0 = [sa * 0.136, 1.695, ca * 0.136 - 0.006];
      const p1 = [sa * 0.153, 1.745, ca * 0.153 - 0.006];
      const p2 = [sa * 0.16, 1.804 + 0.018 * (i % 2), ca * 0.16 - 0.006];
      blade(b, [p0, p1, p2], [0.076, 0.048, 0.009], 0.016, [ca, 0, -sa], gold, 'foil');
      oval(b, ...p2, 0.018, 0.021, 0.018, 0xffdc7b, 'foil');
    }
    oval(b, 0, 1.694, 0.151, 0.034, 0.031, 0.013, 0xe86a93, 'glaze');
  }

  function eggplant() {
    const r = buildRig('eggplant', [0.36, 0.898], [0.209, 0.482]),
      b = r.upper;
    shell(
      b,
      [
        [0.443, 0.006],
        [0.467, 0.19],
        [0.52, 0.309],
        [0.64, 0.414],
        [0.794, 0.467],
        [0.953, 0.449],
        [1.083, 0.388],
        [1.235, 0.332],
        [1.379, 0.275],
        [1.491, 0.225],
        [1.574, 0.192],
        [1.63, 0.133],
        [1.642, 0.017]
      ],
      0.904,
      0x925191,
      'glaze'
    );
    oval(b, 0, 1.582, -0.005, 0.205, 0.077, 0.162, 0x689455);
    for (let j = 0; j < 7; j++) {
      const a = (TAU * j) / 7,
        x = Math.sin(a),
        z = Math.cos(a);
      blade(
        b,
        [
          [0.045 * x, 1.636, 0.04 * z],
          [0.157 * x, 1.604, 0.142 * z],
          [0.212 * x, 1.53, 0.195 * z],
          [0.275 * x, 1.438, 0.25 * z]
        ],
        [0.027, 0.087, 0.068, 0.004],
        0.024,
        [z, 0, -x],
        j % 2 ? 0x659951 : 0x79ab5f
      );
    }
    crown(b);
    eyesAt(r, { y: 1.209, z: 0.275, spread: 0.142, w: 0.084, h: 0.063, whites: 0xffdeb7, pupil: 0x51304f, ang: 0.23 });
    for (const s of [-1, 1]) {
      line(
        b,
        [
          [s * 0.068, 1.259, 0.293],
          [s * 0.14, 1.277, 0.265],
          [s * 0.197, 1.289, 0.224],
          [s * 0.239, 1.324, 0.192]
        ],
        0.018,
        0x613658,
        'soft',
        10,
        true
      );
      oval(b, s * 0.259, 1.103, 0.251, 0.049, 0.025, 0.014, 0xbd6e99, 'soft', s * 0.14, s * 0.56);
    }
    line(
      b,
      [
        [-0.087, 1.055, 0.34],
        [-0.041, 1.039, 0.356],
        [0.012, 1.04, 0.36],
        [0.068, 1.072, 0.346]
      ],
      0.016,
      0x7b355e,
      'soft',
      10,
      true
    );
    oval(b, -0.129, 1.061, 0.329, 0.013, 0.012, 0.008, 0x643152, 'soft', 0, -0.18);
    shell(
      b,
      [
        [0.864, 0.457],
        [0.875, 0.468],
        [0.933, 0.459],
        [0.948, 0.448]
      ],
      0.918,
      0xc09a56,
      'foil'
    );
    r.trail.position.set(0, 1.114, -0.216);
    for (let j = -2; j <= 2; j++) {
      const t = j / 2,
        z = -0.188 * (1 - t * t),
        color = j % 2 ? 0x9c487b : 0x904374;
      const pts = [
        [t * 0.235, 0, 0.07 * t * t],
        [t * 0.324, -0.187, z * 0.53],
        [t * 0.417, -0.429, z - 0.035],
        [t * 0.433, -0.674 + 0.068 * t * t, z - 0.138]
      ];
      blade(r.trail, pts, [0.094, 0.139, 0.152, 0.093], 0.029, [1, 0, -0.4 * t], color);
      if (Math.abs(j) === 2) line(r.trail, pts, 0.014, 0xe5b86b, 'foil', 12, true);
    }
    for (const s of [-1, 1]) {
      line(
        b,
        [
          [s * 0.374, 1.018, -0.033],
          [s * 0.32, 0.997, 0.169],
          [s * 0.188, 0.965, 0.343],
          [0, 0.952, 0.409]
        ],
        0.024,
        0xefbf6a,
        'foil',
        14
      );
    }
    oval(b, 0, 0.956, 0.418, 0.063, 0.071, 0.02, 0xffce73, 'foil');
    oval(b, 0, 0.957, 0.436, 0.041, 0.051, 0.016, 0xce548d, 'glaze');
    boots(r, 0x8d527e, 0x4e3552, 0xe6be78, 0x875185, 0.85);
    gloves(r, 0x965494, 0xcb9b65, 0x8b527d, 0xfacb79);
    const staff = group(r.arms[1], 'sceptre', 0.115, -0.282, 0.12);
    staff.rotation.z = -0.2;
    rod(staff, [0, -0.2, 0], [0, 0.622, 0], 0.024, 0xdcae61, 'foil');
    oval(staff, 0, 0.598, 0, 0.071, 0.072, 0.062, 0xf8c66c, 'foil');
    part(
      staff,
      geom('gem', () => new T.OctahedronGeometry(1)),
      0xd98ad1,
      'glaze',
      0,
      0.688,
      0,
      0.078,
      0.115,
      0.071
    );
    return r;
  }

  const builders = { mallow, gummy, mint, carrot, broccoli, eggplant };

  function template(kind) {
    if (templates.has(kind)) return templates.get(kind);
    const r = builders[kind]();
    const joints = [];
    r.root.traverse((node) => joints.push(node));
    joints.forEach(bake);
    const bounds = new T.Box3().setFromObject(r.root);
    const height = kind === 'broccoli' ? 1.96 : 1.84;
    const scale = height / (bounds.max.y - bounds.min.y);
    const fit = new T.Group();
    fit.name = 'size';
    fit.scale.setScalar(scale);
    fit.position.y = -bounds.min.y * scale;
    r.root.add(fit);
    fit.add(r.motion);
    templates.set(kind, r.root);
    return r.root;
  }

  function create(kind = 'mallow', options = {}) {
    T = window.THREE;
    if (!T) throw new Error('Three.js est nécessaire pour les figurines.');
    if (!kinds.includes(kind)) kind = 'mallow';
    options = options || {};
    const model = template(kind).clone(true);
    const get = (name) => model.getObjectByName(name);
    const phase = Number.isFinite(options.phase) ? options.phase : serial++ * 2.399963;
    rigs.set(model, {
      kind,
      phase,
      motion: get('motion'),
      upper: get('upper'),
      eyes: get('eyes'),
      trail: get('trail'),
      arms: [get('arm-1'), get('arm1')],
      legs: [get('leg-1'), get('leg1')]
    });
    if (Number.isFinite(options.scale) && options.scale > 0) model.scale.setScalar(options.scale);
    if (options.shadows === false)
      model.traverse((o) => {
        if (o.isMesh) o.castShadow = false;
      });
    return model;
  }

  function pose(model, state = {}) {
    const r = rigs.get(model);
    if (!r) return;
    const t = Number.isFinite(state.time) ? state.time : 0;
    const run = Math.min(1, Math.max(0, Math.abs(state.speed || 0)));
    const hit = Math.min(1, Math.max(0, Number(state.hurt) || 0));
    const attack = Math.min(1, Math.max(0, Number(state.attack) || 0));
    const jump = state.airborne ? 1 : 0;
    const heavy = r.kind === 'broccoli';
    const cycle = t * (heavy ? 8.3 : 10.4) + r.phase;
    const stride = Math.sin(cycle) * run;
    const breath = Math.sin(t * 2.5 + r.phase);
    const stepLift = Math.abs(Math.cos(cycle)) * run;
    r.motion.position.y = 0.008 * (breath + 1) * (1 - run) + 0.056 * stepLift * (1 - jump);
    r.motion.rotation.z = 0.029 * stride + hit * 0.082 * Math.sin(t * 31);
    r.motion.scale.y = 1 + 0.008 * breath * (1 - run) + jump * 0.025 - hit * 0.032;
    r.upper.rotation.x = 0.055 * run - 0.075 * jump - 0.13 * hit + 0.055 * attack;
    r.upper.rotation.y = -0.055 * stride - 0.15 * attack;
    for (let i = 0; i < 2; i++) {
      const s = i * 2 - 1,
        arm = r.arms[i],
        leg = r.legs[i];
      leg.rotation.x = s * stride * (heavy ? 0.48 : 0.73) * (1 - jump) + jump * (i === 0 ? -0.46 : 0.36);
      leg.position.z = jump ? (i === 0 ? 0.025 : -0.015) : 0;
      arm.rotation.x =
        -s * stride * (heavy ? 0.39 : 0.54) * (1 - jump) +
        0.05 * breath * (1 - run) -
        jump * (i === 0 ? 0.64 : 0.43) -
        attack * (i === 1 ? 1.27 : 0.29);
      arm.rotation.z = s * (0.1 + 0.034 * breath * (1 - run) + jump * 0.41 + attack * (i === 1 ? 0.26 : 0.15));
    }
    r.trail.rotation.x = 0.1 * Math.sin(t * 4.2 + r.phase) + run * (0.17 + 0.115 * Math.sin(cycle * 0.8)) + jump * 0.16;
    r.trail.rotation.y = 0.095 * Math.sin(t * 3.1 + r.phase) + 0.09 * stride;
    const blink = (t + r.phase) % 3.73;
    r.eyes.scale.y = blink < 0.13 ? 1 - 0.9 * Math.sin((blink / 0.13) * PI) : 1;
  }

  window.CandyFigures = Object.freeze({ create, pose });
})();
