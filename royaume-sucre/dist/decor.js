/* The terrain is built once per world. Repeated scenery shares instanced geometry. */
(() => {
  "use strict";

  const palettes = [
    {
      sky: ["#bd8da9", "#f7c4c0", "#ffdcc1", "#f5a9c7", "#a9c2ee"],
      water: ["#c8769d", "#efa6b3", "#ffe4cc"],
      sponge: "#edb777", filling: "#b9466d", cream: "#ffe2b3", shell: "#f794ac",
      drip: "#ffafbe", seam: "#da708f", sprinkles: ["#e76a95", "#fff3c9", "#68cfbf", "#b487cf"],
      cliffs: ["#cf8cae", "#eca5b6", "#b29dc8", "#f2bcaf", "#a9c9b8"],
      foliage: ["#e86b9c", "#ae86c9", "#80d9bf", "#ffc270", "#ee91ac"],
      cloud: "#fff2dc", light: "#ffdb87"
    },
    {
      sky: ["#8dc6c1", "#bdebc7", "#d9f3cb", "#83dfda", "#59bace"],
      water: ["#239ea5", "#68d6c3", "#c3f6d5"],
      sponge: "#c5da6d", filling: "#519a72", cream: "#f6e8aa", shell: "#a7e47b",
      drip: "#c3ef81", seam: "#75c47f", sprinkles: ["#f3ed98", "#8bcb68", "#eab2ae", "#71cda5"],
      cliffs: ["#69b69b", "#9acd9a", "#6db1b0", "#b3c998", "#81c1ab"],
      foliage: ["#81c34d", "#b7e765", "#ffcf74", "#50bca9", "#69cb7d"],
      cloud: "#f0f8d8", light: "#eaf880"
    },
    {
      sky: ["#886c98", "#c692b1", "#f3b49a", "#ac82bb", "#695888"],
      water: ["#b66050", "#df8d59", "#ffd792"],
      sponge: "#925a4b", filling: "#603748", cream: "#db9660", shell: "#ab6c57",
      drip: "#c18562", seam: "#71454b", sprinkles: ["#eab16c", "#9e5e56", "#bf8b98", "#f2d1a2"],
      cliffs: ["#996e8c", "#ab7f91", "#776683", "#ab817c", "#a58b9b"],
      foliage: ["#a26b78", "#805782", "#d19878", "#9b88a8", "#c9898c"],
      cloud: "#f7cccf", light: "#ffce7e"
    }
  ];

  function seeded(seed) {
    return () => {
      seed += 0x6d2b79f5;
      let n = Math.imul(seed ^ seed >>> 15, seed | 1);
      n ^= n + Math.imul(n ^ n >>> 7, n | 61);
      return ((n ^ n >>> 14) >>> 0) / 4294967296;
    };
  }

  function build(scene, index, platforms) {
    const T = window.THREE;
    const world = Math.max(0, Math.min(2, Math.floor(index) || 0));
    const paint = palettes[world];
    const random = seeded(19397 + world * 735);
    const range = (a, b) => a + random() * (b - a);
    const pick = values => values[Math.floor(random() * values.length)];
    const tau = Math.PI * 2;
    const root = new T.Group();
    root.name = ["Collines Guimauve", "Forêt Acidulée", "Forteresse Cacao"][world];
    const items = new Map();
    const surfaces = new Map();
    const geometries = new Map();
    const materials = new Map();
    const owned = new Set();
    const keep = resource => { owned.add(resource); return resource; };
    const basis = new T.Object3D();
    const up = new T.Vector3(0, 1, 0);
    const fractions = [0, 0.49, 0.57, 0.77, 1];
    const seaLevel = Math.min(0, ...platforms.map(p => p.y)) - 6.4;
    const front = platforms.length ? Math.max(...platforms.map(p => p.z + p.d / 2)) : 8;
    const back = platforms.length ? Math.min(...platforms.map(p => p.z - p.d / 2)) : -115;
    const mid = (front + back) / 2;
    const depth = front - back;

    function texture(width, height, paintPixel, repeat = true) {
      const pixels = new Uint8Array(width * height * 4);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const offset = (y * width + x) * 4;
          const value = paintPixel((x + 0.5) / width, (y + 0.5) / height, x, y);
          if (typeof value === "number") pixels[offset] = pixels[offset + 1] = pixels[offset + 2] = value;
          else {
            pixels[offset] = value[0];
            pixels[offset + 1] = value[1];
            pixels[offset + 2] = value[2];
          }
          pixels[offset + 3] = 255;
        }
      }
      const map = keep(new T.DataTexture(pixels, width, height, T.RGBAFormat));
      map.colorSpace = T.SRGBColorSpace;
      map.magFilter = T.LinearFilter;
      map.minFilter = T.LinearMipmapLinearFilter;
      map.generateMipmaps = true;
      if (repeat) map.wrapS = map.wrapT = T.RepeatWrapping;
      map.needsUpdate = true;
      return map;
    }

    const previousSky = scene.background;
    const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
    const skyColors = paint.sky.map(rgb);
    const sunDir = new T.Vector3(0.55, world === 2 ? 0.31 : 0.46, -0.85).normalize();
    const sky = texture(512, 256, (u, v) => {
      let band = 0;
      while (band < fractions.length - 2 && v > fractions[band + 1]) band++;
      const blend = Math.min(1, Math.max(0, (v - fractions[band]) / (fractions[band + 1] - fractions[band])));
      const k = blend * blend * (3 - 2 * blend);
      const angle = (u - 0.5) * tau;
      const pitch = (v - 0.5) * Math.PI;
      const sun = Math.cos(pitch) * (Math.cos(angle) * sunDir.x + Math.sin(angle) * sunDir.z) + Math.sin(pitch) * sunDir.y;
      const glow = Math.max(0, (sun - 0.90) / 0.10);
      const disc = Math.min(1, Math.max(0, (sun - 0.9988) / 0.00055));
      return skyColors[band].map((c, i) => {
        const base = c + (skyColors[band + 1][i] - c) * k;
        const tint = [255, 242, 197][i];
        return base + (tint - base) * Math.min(1, glow * glow * 0.47 + disc * 0.75);
      });
    }, false);
    sky.mapping = T.EquirectangularReflectionMapping;
    sky.wrapS = T.RepeatWrapping;
    scene.background = sky;

    const grain = texture(64, 64, () => {
      const n = random();
      return n > 0.93 ? 255 : n < 0.07 ? 219 : Math.floor(range(239, 254));
    });
    grain.repeat.set(0.9, 0.9);
    const crumb = texture(64, 64, (u, v) => {
      const salt = (Math.sin(tau * (u * 5 + v * 3)) + Math.cos(tau * (v * 8 - u * 2))) * 3.5;
      return Math.max(175, Math.min(255, Math.floor(range(230, 251) + salt - (random() < 0.032 ? 32 : 0))));
    });
    const caneMap = texture(256, 64, (u, v) => {
      const wave = ((u * 9.5 + v) % 1 + 1) % 1;
      if (wave < 0.36) return [224, 67, 117];
      if (wave < 0.42) return [253, 143, 166];
      return [255, 237, 209];
    });

    // Broad softboxes give the hard candy and chocolate a glossy rim in every camera view.
    const lightWidth = 128, lightHeight = 64;
    const lightPixels = new Uint16Array(lightWidth * lightHeight * 4);
    for (let y = 0; y < lightHeight; y++) for (let x = 0; x < lightWidth; x++) {
      const u = (x + 0.5) / lightWidth, v = (y + 0.5) / lightHeight;
      const wrapped = (a, b) => Math.min(Math.abs(a - b), 1 - Math.abs(a - b));
      const light = (cx, cy, w, h) => Math.exp(-((wrapped(u, cx) / w) ** 4 + ((v - cy) / h) ** 4));
      const key = light(0.13, 0.77, 0.068, 0.098) * 4.9;
      const fill = light(0.60, 0.62, 0.068, 0.13) * 2.8;
      const rim = light(0.87, 0.57, 0.020, 0.12) * 3.7;
      const offset = (y * lightWidth + x) * 4;
      const skyFill = 0.055 + Math.max(0, v - 0.42) * 0.34;
      lightPixels[offset] = T.DataUtils.toHalfFloat(skyFill + key + fill * 0.68 + rim);
      lightPixels[offset + 1] = T.DataUtils.toHalfFloat(skyFill + key * 0.91 + fill * 0.88 + rim * 0.66);
      lightPixels[offset + 2] = T.DataUtils.toHalfFloat(skyFill + key * 0.79 + fill + rim * 0.76);
      lightPixels[offset + 3] = T.DataUtils.toHalfFloat(1);
    }
    const studio = keep(new T.DataTexture(lightPixels, lightWidth, lightHeight, T.RGBAFormat, T.HalfFloatType));
    studio.mapping = T.EquirectangularReflectionMapping;
    studio.magFilter = studio.minFilter = T.LinearFilter;
    studio.needsUpdate = true;

    function material(name, properties) {
      const mat = keep(new T.MeshStandardMaterial({ color: 0xffffff, ...properties }));
      materials.set(name, mat);
      return mat;
    }
    material("glaze", { roughness: 0.28, metalness: 0.035, envMap: studio, envMapIntensity: 0.43 });
    material("satin", { roughness: 0.65 });
    material("sugar", { roughness: 0.52, map: grain, bumpMap: grain, bumpScale: 0.020 });
    material("biscuit", { roughness: 0.84, map: crumb, bumpMap: crumb, bumpScale: 0.055 });
    material("sticks", { roughness: 0.25, map: caneMap, metalness: 0.035, envMap: studio, envMapIntensity: 0.42 });
    material("leaves", { roughness: 0.56, side: T.DoubleSide });
    material("glow", { roughness: 0.45, emissive: paint.light, emissiveIntensity: 0.42 });
    material("cloth", { roughness: 0.71, side: T.DoubleSide });
    const shadowSize = 32;
    const shadowPixels = new Uint8Array(shadowSize * shadowSize * 4);
    for (let y = 0; y < shadowSize; y++) for (let x = 0; x < shadowSize; x++) {
      const dx = (x + 0.5) * 2 / shadowSize - 1, dy = (y + 0.5) * 2 / shadowSize - 1;
      const falloff = Math.max(0, 1 - dx * dx - dy * dy);
      const i = (y * shadowSize + x) * 4;
      shadowPixels[i] = shadowPixels[i + 1] = shadowPixels[i + 2] = 255;
      shadowPixels[i + 3] = Math.floor(falloff * falloff * 126);
    }
    const contactMap = keep(new T.DataTexture(shadowPixels, shadowSize, shadowSize, T.RGBAFormat));
    contactMap.magFilter = contactMap.minFilter = T.LinearFilter;
    contactMap.needsUpdate = true;
    materials.set("contact", keep(new T.MeshBasicMaterial({
      color: 0xffffff, transparent: true, depthWrite: false, map: contactMap, opacity: 0.64,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1
    })));

    function roundedBlock(w, h, d, radius, bevelLimit = 0.10) {
      const bevel = Math.min(h * 0.21, radius * 0.55, bevelLimit);
      const a = w / 2 - bevel;
      const b = d / 2 - bevel;
      const r = Math.max(0.012, Math.min(radius - bevel, a * 0.85, b * 0.85));
      const shape = new T.Shape();
      shape.moveTo(-a + r, -b);
      shape.lineTo(a - r, -b);
      shape.quadraticCurveTo(a, -b, a, -b + r);
      shape.lineTo(a, b - r);
      shape.quadraticCurveTo(a, b, a - r, b);
      shape.lineTo(-a + r, b);
      shape.quadraticCurveTo(-a, b, -a, b - r);
      shape.lineTo(-a, -b + r);
      shape.quadraticCurveTo(-a, -b, -a + r, -b);
      const innerHeight = h - 2 * bevel;
      const geo = new T.ExtrudeGeometry(shape, {
        depth: innerHeight, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel,
        bevelSegments: 2, curveSegments: 3, steps: 1
      });
      return geo.translate(0, 0, -innerHeight / 2).rotateX(-Math.PI / 2);
    }

    function meshData(vertices, indices, uvs) {
      const geo = new T.BufferGeometry();
      geo.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
      if (uvs) geo.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      return geo;
    }

    function spiral() {
      const v = [], ind = [];
      const rings = 20;
      for (const face of [-1, 1]) {
        for (let arm = 0; arm < 3; arm++) {
          const start = v.length / 3;
          for (let j = 0; j <= rings; j++) {
            const r = 0.025 + 0.965 * j / rings;
            for (let w = 0; w <= 2; w++) {
              const a = tau * arm / 3 + r * 4.65 + w * 0.47;
              v.push(r * Math.cos(a), r * Math.sin(a), face * (0.25 * Math.sqrt(1 - r * r) + 0.014));
            }
          }
          for (let j = 0; j < rings; j++) for (let w = 0; w < 2; w++) {
            const a = start + j * 3 + w, b = a + 3;
            if (face > 0) ind.push(a, b, a + 1, a + 1, b, b + 1);
            else ind.push(a, a + 1, b, a + 1, b + 1, b);
          }
        }
      }
      return meshData(v, ind);
    }

    function citrusSegments() {
      const v = [], ids = [];
      for (let i = 0; i < 8; i++) {
        const base = v.length / 3;
        for (let j = 0; j <= 4; j++) {
          const a = tau * i / 8 + 0.045 + (Math.PI / 4 - 0.09) * j / 4;
          for (const r of [0.105, 0.82]) v.push(r * Math.cos(a), r * Math.sin(a), 0.109);
        }
        for (let j = 0; j < 4; j++) {
          const a = base + j * 2;
          ids.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
        }
      }
      return meshData(v, ids);
    }

    function leafBlade() {
      const v = [], ids = [];
      const widths = [0.018, 0.17, 0.243, 0.225, 0.116, 0.006];
      for (let i = 0; i < widths.length; i++) {
        const t = i / (widths.length - 1);
        const y = t - 0.40 * t * t, z = t * t * 0.89;
        v.push(-widths[i], y, z, 0, y + widths[i] * 0.34, z - widths[i] * 0.40, widths[i], y, z);
        if (i) {
          const a = (i - 1) * 3;
          ids.push(a, a + 1, a + 3, a + 3, a + 1, a + 4, a + 1, a + 2, a + 4, a + 4, a + 2, a + 5);
        }
      }
      return meshData(v, ids);
    }

    function archWindow() {
      const s = new T.Shape();
      s.moveTo(-0.5, 0); s.lineTo(0.5, 0); s.lineTo(0.5, 0.55);
      s.bezierCurveTo(0.5, 1.15, -0.5, 1.15, -0.5, 0.55);
      s.closePath();
      return new T.ShapeGeometry(s, 7);
    }

    function cane() {
      const pts = [[0, 0], [0, 0.78], [0, 1.33], [0.08, 1.62], [0.31, 1.74], [0.55, 1.65], [0.63, 1.41]];
      return new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(([x, y]) => new T.Vector3(x, y, 0))), 28, 0.11, 9, false);
    }

    function meringue() {
      const v = [], ids = [], sides = 26, rings = 10;
      for (let j = 0; j <= rings; j++) {
        const t = j / rings;
        const radius = Math.max(0.012, (1 - t) ** 0.74 * (0.75 + 0.21 * Math.sin(Math.PI * Math.min(1, t * 2.8))));
        for (let i = 0; i < sides; i++) {
          const a = i * tau / sides;
          const rib = radius * (1 + 0.15 * Math.cos(a * 6 + 4.5 * t));
          v.push(rib * Math.cos(a) + 0.28 * t ** 3, 1.13 * t, rib * Math.sin(a) - 0.05 * t ** 2);
          if (j) {
            const prev = (j - 1) * sides + i, next = (j - 1) * sides + (i + 1) % sides;
            ids.push(prev, prev + sides, next, next, prev + sides, next + sides);
          }
        }
      }
      return meshData(v, ids);
    }

    function paperTail() {
      const v = [], ids = [], sides = 16;
      const xs = [0.71, 0.87, 1.12, 1.45], radii = [0.25, 0.13, 0.30, 0.48];
      for (let j = 0; j < xs.length; j++) for (let i = 0; i < sides; i++) {
        const a = i * tau / sides + j * 0.12;
        const r = radii[j] * (1 + 0.24 * Math.cos(5 * a + j * 0.21));
        v.push(xs[j] + (j === 3 ? 0.075 * Math.cos(5 * a) : 0), r * Math.cos(a), r * Math.sin(a));
        if (j) {
          const prev = (j - 1) * sides + i, next = (j - 1) * sides + (i + 1) % sides;
          ids.push(prev, next, prev + sides, prev + sides, next, next + sides);
        }
      }
      return meshData(v, ids);
    }

    const lathe = points => new T.LatheGeometry(points.map(([x, y]) => new T.Vector2(x, y)), 20);

    const generators = {
      ball: () => new T.SphereGeometry(1, 16, 11),
      hill: () => new T.SphereGeometry(1, 20, 12),
      pebble: () => new T.IcosahedronGeometry(1, 0),
      tile: () => roundedBlock(1, 1, 1, 0.13, 0.06),
      tablet: () => roundedBlock(1, 0.43, 1, 0.148, 0.11).scale(1, 1 / 0.43, 1),
      stick: () => new T.CylinderGeometry(1, 1, 1, 12),
      hex: () => new T.CylinderGeometry(0.93, 1, 1, 8),
      tip: () => new T.ConeGeometry(1, 1, 12),
      coin: () => new T.CylinderGeometry(1, 1, 0.17, 28).rotateX(Math.PI / 2),
      spiral, citrus: citrusSegments, leaf: leafBlade, window: archWindow, cane,
      shadow: () => new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
      meringue, tail: paperTail,
      berry: () => lathe([[0.02,0], [0.15,0.07], [0.35,0.27], [0.53,0.53], [0.55,0.68], [0.48,0.81], [0.27,0.89], [0.015,0.87]]),
      macaron: () => lathe([[0.02,0], [0.85,0], [0.96,0.065], [0.97,0.15], [0.91,0.25], [0.76,0.32], [0.45,0.38], [0.01,0.40]]),
      flag: () => meshData([0, 0, 0, 0.58, -0.035, 0.15, 1.16, -0.18, 0.03, 0.62, -0.33, 0.13, 0, -0.55, 0],
        [0, 1, 4, 4, 1, 3, 3, 1, 2]),
      drop: () => new T.LatheGeometry([[0.01, 0], [0.56, 0], [0.74, 0.07], [0.77, 0.20],
        [0.67, 0.55], [0.51, 0.83], [0.29, 0.99], [0.01, 1.045]].map(([x, y]) => new T.Vector2(x, y)), 16)
    };

    function primitive(name) {
      if (!geometries.has(name)) geometries.set(name, keep(generators[name]()));
      return geometries.get(name);
    }

    function add(shape, mat, color, x, y, z, sx = 1, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0) {
      const key = shape + "/" + mat;
      if (!items.has(key)) items.set(key, { shape, mat, matrices: [], colors: [] });
      const group = items.get(key);
      basis.position.set(x, y, z);
      basis.rotation.set(rx, ry, rz, "YXZ");
      basis.scale.set(sx, sy, sz);
      basis.updateMatrix();
      group.matrices.push(basis.matrix.clone());
      group.colors.push(color);
    }

    function beam(mat, color, ax, ay, az, bx, by, bz, radius) {
      const vector = new T.Vector3(bx - ax, by - ay, bz - az);
      const height = vector.length();
      if (height < 0.001) return;
      const angles = new T.Euler().setFromQuaternion(new T.Quaternion().setFromUnitVectors(up, vector.normalize()), "YXZ");
      add("stick", mat, color, (ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, radius, height, radius,
        angles.x, angles.y, angles.z);
    }

    function bake(mat, geo, tint) {
      if (!surfaces.has(mat)) surfaces.set(mat, { vertices: [], normals: [], uv: [], colors: [], indices: [] });
      const group = surfaces.get(mat);
      const color = new T.Color(tint);
      const offset = group.vertices.length / 3;
      const pos = geo.getAttribute("position");
      const norm = geo.getAttribute("normal");
      const uv = geo.getAttribute("uv");
      for (let i = 0; i < pos.count; i++) {
        group.vertices.push(pos.getX(i), pos.getY(i), pos.getZ(i));
        group.normals.push(norm.getX(i), norm.getY(i), norm.getZ(i));
        group.uv.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
        group.colors.push(color.r, color.g, color.b);
      }
      const ids = geo.index;
      if (ids) for (let i = 0; i < ids.count; i++) group.indices.push(offset + ids.getX(i));
      else for (let i = 0; i < pos.count; i++) group.indices.push(offset + i);
      geo.dispose();
    }

    function slab(p, mat, tint, offset, height, scale = 1, radius = 0.42) {
      const geometry = roundedBlock(p.w * scale, height, p.d * scale, radius);
      bake(mat, geometry.translate(p.x, p.y + offset, p.z), tint);
    }

    // Sample by arc length so the fondant scallops have the same size on every edge.
    function frostingSkirt(p, number) {
      const a = p.w / 2 - 0.035, b = p.d / 2 - 0.035;
      const r = Math.min(0.41, a * 0.2, b * 0.2);
      const path = new T.CurvePath();
      const corners = [[a - r, b - r], [-a + r, b - r], [-a + r, -b + r], [a - r, -b + r]];
      const edge = (ax, ay, bx, by) => path.add(new T.LineCurve(new T.Vector2(ax, ay), new T.Vector2(bx, by)));
      for (let i = 0; i < 4; i++) {
        const angle = i * Math.PI / 2;
        const c = corners[i], after = angle + Math.PI / 2;
        path.add(new T.EllipseCurve(c[0], c[1], r, r, angle, after, false, 0));
        const next = corners[(i + 1) % 4];
        edge(c[0] + r * Math.cos(after), c[1] + r * Math.sin(after),
          next[0] + r * Math.cos(after), next[1] + r * Math.sin(after));
      }
      const len = path.getLength(), steps = Math.ceil(len / 0.16);
      const v = [], uv = [], ids = [];
      for (let i = 0; i < steps; i++) {
        const f = i / steps;
        const xy = path.getPoint(f), tangent = path.getTangent(f);
        const nx = tangent.y, nz = -tangent.x;
        const wave = (1 + Math.cos(f * tau * Math.round(len / 2.0) + number * 1.6)) / 2;
        const varied = 0.56 + 0.44 * Math.sin(f * tau * 3 + number) ** 2;
        const drop = (world === 2 ? 0.21 : 0.36) + wave ** 2.2 * varied * (world === 2 ? 0.32 : 0.55);
        const profile = [[0.008, -0.12], [0.073, -0.26], [0.077, -drop], [0.018, -drop - 0.046]];
        for (const [out, y] of profile) {
          v.push(p.x + xy.x + nx * out, p.y + y, p.z + xy.y + nz * out);
          uv.push(f * len, y);
        }
      }
      for (let i = 0; i < steps; i++) {
        const a = i * 4, b0 = ((i + 1) % steps) * 4;
        for (let j = 0; j < 3; j++) ids.push(a + j, b0 + j, a + j + 1, a + j + 1, b0 + j, b0 + j + 1);
      }
      bake("glaze", meshData(v, ids, uv), paint.drip);
    }

    function pop(x, y, z, h, size, tint, angle = 0.1) {
      const lean = range(-0.085, 0.085) * h;
      beam("satin", "#ffeaca", x, y, z, x + lean, y + h, z, Math.max(0.075, size * 0.074));
      const cy = y + h + size * 0.42;
      add("ball", "glaze", tint, x + lean, cy, z, size, size, size * 0.25, 0, angle, 0.12);
      add("spiral", "satin", "#fff0cd", x + lean, cy, z, size, size, size, 0, angle, 0.12);
    }

    function citrus(x, y, z, size, skin, fruit, yaw = 0, tilt = 0) {
      add("coin", "sugar", skin, x, y, z, size, size, size, 0, yaw, tilt);
      add("coin", "satin", "#fff1bd", x, y, z, size * 0.905, size * 0.905, size * 1.17, 0, yaw, tilt);
      add("citrus", "glaze", fruit, x, y, z, size, size, size, 0, yaw, tilt);
    }

    function palm(x, y, z, size) {
      const h = size * range(2.2, 2.7), lean = range(-0.35, 0.35) * size;
      const trunk = pick(["#aad38a", "#8fba74", "#9bc58b"]);
      beam("satin", trunk, x, y, z, x + lean, y + h, z, size * 0.16);
      for (let i = 1; i < 5; i++) {
        const f = i / 5;
        add("stick", "satin", "#dbdf98", x + lean * f, y + h * f, z, size * 0.18, size * 0.07, size * 0.18);
      }
      const turn = range(0, tau);
      for (let i = 0; i < 7; i++) {
        const length = size * range(1.15, 1.81);
        add("leaf", "leaves", pick(["#50a879", "#79cb78", "#aadd71", "#69bd80"]), x + lean, y + h, z,
          length, length, length, range(0.16, 0.77), turn + i * tau / 7, 0);
      }
      add("ball", "glaze", "#bfe455", x + lean - size * 0.21, y + h * 0.93, z + size * 0.10,
        size * 0.31, size * 0.35, size * 0.28);
      citrus(x + lean + size * 0.23, y + h * 0.91, z + size * 0.13, size * 0.39, "#83bc4b", "#b4dd58", range(-0.6, 0.6));
    }

    function crystals(x, y, z, size) {
      const colors = world === 1 ? ["#a9dd72", "#8fd58e", "#c9ed90"] : ["#a981af", "#cb8fa7", "#946eab"];
      for (let i = 0; i < 4; i++) {
        const dir = i * 2.2, radius = i ? size * 0.32 : 0;
        const width = size * range(0.16, 0.26), h = size * range(0.53, 1.21);
        const cx = x + Math.cos(dir) * radius, cz = z + Math.sin(dir) * radius;
        const tint = pick(colors);
        add("hex", "glaze", tint, cx, y + h * 0.44, cz, width, h, width, 0, dir);
        add("tip", "glaze", tint, cx, y + h * 1.09, cz, width * 0.93, h * 0.33, width * 0.93, 0, dir);
      }
    }

    function sweetsAtEdge(p, number) {
      for (const side of [-1, 1]) {
        const count = Math.max(1, Math.min(3, Math.floor((p.d - 2) / 5.3)));
        for (let i = 0; i < count; i++) {
          const x = p.x + side * (p.w / 2 - (p.w > 7 ? 0.43 : 0.13));
          const z = p.z + ((i + 0.5) / count - 0.5) * (p.d * 0.69) + side * 0.32;
          const scale = range(0.48, 0.80);
          if (world === 0) {
            if ((i + number + (side > 0 ? 1 : 0)) % 3 === 0) pop(x, p.y - 0.07, z, scale * 1.38, scale * 0.66, pick(paint.foliage), side * -0.37);
            else {
              add("drop", "sugar", pick(paint.foliage), x, p.y - 0.13, z, scale, scale * 0.84, scale, 0, range(0, tau));
              add("drop", "sugar", pick(paint.foliage), x - side * 0.19, p.y - 0.075, z + scale * 0.51, scale * 0.56);
            }
          } else if (world === 1) {
            if ((number + i) % 2) {
              citrus(x, p.y + scale * 0.4, z, scale * 0.65, "#7ca94d", "#badf62", -side * 0.45, side * 0.4);
              add("leaf", "leaves", "#69bd79", x, p.y - 0.03, z - 0.12, scale, scale, scale, -0.16, side * 0.86);
            } else crystals(x, p.y - 0.065, z, scale * 0.85);
          } else if ((number + i + side) % 3) {
            const wafer = "#d49a66";
            add("tile", "biscuit", wafer, x, p.y + scale * 0.13, z, scale * 0.95, scale * 0.35, scale * 0.67, 0, 0.3);
            add("tile", "glaze", "#965a53", x, p.y + scale * 0.35, z + 0.025, scale * 0.78, scale * 0.21, scale * 0.57, 0, 0.27);
          } else crystals(x, p.y - 0.08, z, scale);
        }
      }
    }

    function platform(p, n) {
      slab(p, "biscuit", paint.sponge, -1.32, 2.28, 0.986);
      slab(p, "satin", paint.cream, -1.78, 0.15, 0.994);
      slab(p, "glaze", paint.filling, -1.10, 0.23, 0.997);
      slab(p, "satin", paint.seam, -0.50, 0.19, 0.995);
      slab(p, "sugar", paint.shell, -0.19, 0.38, 1);
      frostingSkirt(p, n);
      if (world === 2) {
        const columns = Math.max(2, Math.round(p.w / 2.15));
        const rows = Math.max(2, Math.round(p.d / 2.25));
        const stepX = (p.w - 0.21) / columns, stepZ = (p.d - 0.21) / rows;
        for (let ix = 0; ix < columns; ix++) for (let iz = 0; iz < rows; iz++) {
          const x = p.x + (ix - (columns - 1) / 2) * stepX;
          const z = p.z + (iz - (rows - 1) / 2) * stepZ;
          add("tile", "glaze", pick(["#ac6b52", "#b17357", "#a46450"]), x, p.y - 0.067, z, stepX * 0.975, 0.20, stepZ * 0.975);
        }
      }
      const count = Math.round(p.d * 2.4);
      for (let i = 0; i < count; i++) {
        const side = i % 2 ? 1 : -1;
        const x = p.x + side * (p.w / 2 - range(0.25, Math.min(1.7, p.w * 0.24)));
        const z = p.z + range(-p.d * 0.46, p.d * 0.46);
        const size = range(0.055, 0.105);
        const y = p.y + (world === 2 ? 0.043 : 0.018);
        if (world === 0 && i % 3) {
          const angle = range(0, tau);
          const dx = Math.cos(angle) * size, dz = Math.sin(angle) * size;
          beam("satin", pick(paint.sprinkles), x - dx, y, z - dz, x + dx, y, z + dz, size * 0.27);
        } else {
          add("pebble", "satin", pick(paint.sprinkles), x, y, z, size * 0.72, size * 0.32, size, 0, range(0, tau));
        }
        if (i % 3 === 0) {
          const sideX = p.x + side * (p.w * 0.493 + 0.006);
          add("pebble", "biscuit", world === 0 ? "#cb9967" : world === 1 ? "#a5ba68" : "#805044",
            sideX, p.y - range(0.7, 2.22), z, 0.035, size * 0.7, size * 1.05);
        }
      }
      sweetsAtEdge(p, n);
    }

    function flag(x, y, z, size, tint) {
      add("stick", "satin", "#f8d799", x, y + size * 0.6, z, size * 0.043, size * 1.2, size * 0.043);
      add("ball", "glaze", "#ffe1a0", x, y + size * 1.22, z, size * 0.085);
      add("flag", "cloth", tint, x, y + size * 1.16, z, size * 0.78);
    }

    function tower(x, y, z, size, fortress, height = 3.25) {
      const brick = fortress ? "#724655" : "#eed3a5";
      const trim = fortress ? "#bd8170" : "#e999a9";
      const low = size * height;
      add("hex", "biscuit", brick, x, y + low / 2, z, size, low, size, 0, Math.PI / 8);
      for (let i = 0; i < 4; i++) {
        add("hex", "satin", i === 3 ? trim : fortress ? "#97665d" : "#e9b38e",
          x, y + low * (0.10 + i * 0.29), z, size * 1.04, size * 0.13, size * 1.04, 0, Math.PI / 8);
      }
      add("window", "satin", fortress ? "#493047" : "#a2677a", x, y + low * 0.43, z + size * 0.93, size * 0.59, size * 1.14, size);
      add("window", "glow", fortress ? "#ffbd69" : "#ffe9ad", x, y + low * 0.46, z + size * 0.942, size * 0.41, size * 0.88, size);
      if (fortress) {
        add("hex", "glaze", "#8e5b61", x, y + low, z, size * 1.18, size * 0.39, size * 1.18, 0, Math.PI / 8);
        for (let i = 0; i < 8; i++) {
          const a = i * tau / 8;
          add("tile", "glaze", i % 3 ? "#80515c" : "#997065", x + Math.sin(a) * size * 0.88, y + low + size * 0.30,
            z + Math.cos(a) * size * 0.88, size * 0.43, size * 0.57, size * 0.50, 0, a);
        }
        flag(x, y + low + size * 0.19, z, size * 0.94, "#d9899d");
      } else {
        add("tip", "glaze", pick(["#eb8fa8", "#91cfc1", "#d896bb"]), x, y + low + size * 0.87, z, size * 1.26, size * 1.84, size * 1.26);
        add("stick", "satin", "#ffe6b4", x, y + low + size * 0.02, z, size * 1.23, size * 0.14, size * 1.23);
        flag(x, y + low + size * 1.73, z, size * 0.62, "#ea739b");
      }
    }

    function castle(x, y, z, size) {
      const cocoa = world === 2;
      const wall = cocoa ? "#86555a" : "#f2c99e";
      const top = cocoa ? "#a16b61" : "#f5a7ad";
      add("tile", "biscuit", wall, x, y + size * 1.10, z, size * 4, size * 2.25, size * 2);
      add("tile", "glaze", top, x, y + size * 2.17, z, size * 4.1, size * 0.28, size * 2.17);
      for (let i = -3; i <= 3; i++) {
        add("tile", "satin", top, x + i * size * 0.54, y + size * 2.40, z + size * 0.88, size * 0.31, size * 0.48, size * 0.38);
      }
      add("window", "satin", cocoa ? "#51354d" : "#aa7381", x, y, z + size * 1.025, size * 1.21, size * 1.80, size);
      add("window", "glow", cocoa ? "#edaa69" : "#f7d99a", x, y + size * 0.035, z + size * 1.037, size * 0.91, size * 1.52, size);
      for (const side of [-1, 1]) tower(x + side * size * 1.97, y, z + size * 0.39, size * 0.78, cocoa, range(3.2, 3.8));
      tower(x + size * 0.21, y + size * 1.25, z - size * 0.60, size * 0.96, cocoa, 3.65);
    }

    function landscape() {
      // Distant hills surround the route, including the view back toward the start.
      for (const side of [-1, 1]) {
        for (let z = front + 26; z >= back - 39; z -= 8.5) {
          const x = side * range(32, 56);
          const height = range(9, 20);
          add("hill", "satin", pick(paint.cliffs), x, seaLevel - 3.1, z, range(8, 15), height, range(8, 16), 0, range(0, tau), range(-0.16, 0.16));
        }
        for (let z = front + 12; z >= back - 20; z -= range(8.7, 13.2)) {
          const x = side * range(13, 23);
          const height = range(4.5, 7.3);
          const base = seaLevel - 1.68;
          const brim = base + height;
          const width = range(3.4, 6.0);
          add("hill", "sugar", pick(paint.cliffs), x, base, z, width, height, range(4.4, 8.1));
          if (world === 0) {
            pop(x, brim - 0.22, z, range(1.8, 3.3), range(1.03, 2.02), pick(paint.foliage), range(-0.75, 0.75));
            if (random() < 0.72) {
              const size = range(1.7, 2.9);
              add("cane", "sticks", "#ffffff", x - side * width * 0.39, brim - 0.85, z + 1.2,
                size, size, size, range(-0.12, 0.10), range(-0.8, 0.8), side * range(-0.13, 0.13));
            }
            add("drop", "sugar", pick(paint.foliage), x + 1.15, brim - 0.50, z + 0.48, range(1.1, 1.8));
          } else if (world === 1) {
            palm(x, brim - 0.20, z, range(1.35, 2.50));
            citrus(x - side * width * 0.42, brim - 0.23, z + 1.1, range(0.9, 1.6), "#75af4e", "#bce45a", range(-0.7, 0.7), range(-0.6, 0.65));
            if (random() < 0.68) crystals(x + side * 1.2, brim - 0.36, z - 1.0, range(1.1, 1.9));
          } else {
            if (random() < 0.38) tower(x, brim - 0.21, z, range(0.82, 1.36), true, range(2.6, 3.6));
            else {
              const bar = range(1.1, 1.9), tilt = range(-0.23, 0.23);
              for (let j = 0; j < 3; j++) for (let k = 0; k < 2; k++) {
                add("tile", "glaze", j % 2 ? "#946466" : "#a36b68", x + k * bar * 0.90 + j * tilt,
                  brim + j * bar * 0.74, z, bar * 0.96, bar * 0.89, bar * 0.64, -0.06, 0, tilt);
              }
            }
            crystals(x - side * width * 0.43, brim - 0.64, z + 1.1, range(1.0, 1.8));
          }
        }
      }
      for (const end of [back - 31, front + 34]) {
        for (let x = -26; x <= 27; x += 8.4) {
          add("hill", "satin", pick(paint.cliffs), x + range(-3.1, 3.1), seaLevel - 3.4, end + range(-3, 3),
            range(7, 12), range(7, 15), range(7, 12));
        }
      }
      for (let i = 0; i < 20; i++) {
        const side = i % 2 ? 1 : -1;
        const x = side * range(22, 61), y = range(10, 23), z = range(back - 37, front + 28);
        const scale = range(0.75, 1.55);
        for (let j = -2; j <= 2; j++) {
          const r = (2.0 - 0.24 * Math.abs(j)) * scale;
          add("ball", "satin", paint.cloud, x + j * scale * 1.52, y + (j === 0 ? scale * 0.86 : range(-0.30, 0.28)),
            z + range(-1, 1), r * 1.7, r * range(0.68, 0.99), r);
        }
      }
      if (world === 1) {
        for (let i = 0; i < 5; i++) {
          const x = (i - 2) * 4.25;
          add("hill", "sugar", pick(paint.cliffs), x, seaLevel - 1.5, back - 18, 5.2, 6.2, 5.1);
          palm(x, seaLevel + 4.30, back - 18 + range(-1, 1), range(2.7, 3.6));
        }
      } else {
        for (const [x, z, size] of [[17.5, front - 32, 1.15], [-20.5, mid - 12, 1.34], [0, back - 15, 2.05]]) {
          const foot = seaLevel + 3.3;
          add("hill", "sugar", pick(paint.cliffs), x, seaLevel - 2, z, size * 4.9, 5.5, size * 4.05);
          castle(x, foot - 0.16, z, size);
        }
      }
    }

    function assemble() {
      for (const [key, list] of items) {
        const geo = primitive(list.shape);
        const mesh = new T.InstancedMesh(geo, materials.get(list.mat), list.matrices.length);
        mesh.name = key;
        const tint = new T.Color();
        list.matrices.forEach((m, i) => {
          mesh.setMatrixAt(i, m);
          mesh.setColorAt(i, tint.set(list.colors[i]));
        });
        mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceColor.needsUpdate = true;
        mesh.computeBoundingSphere();
        mesh.castShadow = list.shape !== "hill" && list.shape !== "ball" && list.mat !== "glow";
        mesh.receiveShadow = list.mat !== "glow";
        root.add(mesh);
      }
      for (const [key, data] of surfaces) {
        const geo = keep(new T.BufferGeometry());
        geo.setAttribute("position", new T.Float32BufferAttribute(data.vertices, 3));
        geo.setAttribute("normal", new T.Float32BufferAttribute(data.normals, 3));
        geo.setAttribute("uv", new T.Float32BufferAttribute(data.uv, 2));
        geo.setAttribute("color", new T.Float32BufferAttribute(data.colors, 3));
        geo.setIndex(data.indices);
        const mat = keep(materials.get(key).clone());
        mat.vertexColors = true;
        const mesh = new T.Mesh(geo, mat);
        mesh.name = "Pâtisserie • " + key;
        mesh.receiveShadow = mesh.castShadow = true;
        root.add(mesh);
      }
      items.clear();
      surfaces.clear();
    }

    function river() {
      const uniforms = T.UniformsUtils.merge([T.UniformsLib.fog, {
        t: { value: 0 }, low: { value: new T.Color(paint.water[0]) },
        high: { value: new T.Color(paint.water[1]) }, sheen: { value: new T.Color(paint.water[2]) }
      }]);
      const mat = keep(new T.ShaderMaterial({
        uniforms, fog: true,
        vertexShader: `
          varying vec2 ground;
          #include <fog_pars_vertex>
          void main(){
            vec4 worldPosition = modelMatrix * vec4(position, 1.0);
            ground = worldPosition.xz;
            vec4 mvPosition = viewMatrix * worldPosition;
            gl_Position = projectionMatrix * mvPosition;
            #include <fog_vertex>
          }`,
        fragmentShader: `
          varying vec2 ground;
          uniform vec3 low; uniform vec3 high; uniform vec3 sheen; uniform float t;
          #include <fog_pars_fragment>
          void main(){
            vec2 p = ground;
            float flow = p.y * 0.27 + sin(p.x * 0.115 + t * 0.11) * 2.2 + sin(p.y * 0.10 - p.x * 0.06) + t * 0.15;
            float wave = 0.5 + 0.5 * sin(flow);
            float glimmer = smoothstep(0.965, 0.999, wave) * (0.5 + 0.5 * sin(p.x * 0.30 + p.y * 0.18));
            vec3 c = mix(low, high, 0.33 + wave * 0.31);
            gl_FragColor = vec4(mix(c, sheen, glimmer * 0.37), 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
            #include <fog_fragment>
          }`
      }));
      const geo = keep(new T.PlaneGeometry(340, depth + 300));
      const mesh = new T.Mesh(geo, mat);
      mesh.name = ["Rivière de grenadine", "Limonade acidulée", "Douves de caramel"][world];
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(0, seaLevel, mid);
      root.add(mesh);
      return uniforms.t;
    }

    function sugarDust() {
      const xyz = [], phase = [];
      for (const p of platforms) for (let i = 0; i < 13; i++) {
        const sign = i % 2 ? 1 : -1;
        xyz.push(p.x + sign * (p.w / 2 + range(-0.1, 5)), p.y + range(0.25, 4.6), p.z + range(-p.d / 2, p.d / 2));
        phase.push(range(0, tau));
      }
      const geo = keep(new T.BufferGeometry());
      geo.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
      geo.setAttribute("seed", new T.Float32BufferAttribute(phase, 1));
      const mat = keep(new T.ShaderMaterial({
        uniforms: { t: { value: 0 }, tint: { value: new T.Color(world === 2 ? "#ffe8a3" : "#fff3da") } },
        transparent: true, depthWrite: false,
        vertexShader: `
          attribute float seed; uniform float t; varying float intensity;
          void main(){
            vec3 p = position;
            p.x += 0.12 * sin(seed + t * 0.54); p.y += 0.20 * sin(seed * 3.0 + t * 0.67);
            vec4 mv = modelViewMatrix * vec4(p,1.0); gl_Position = projectionMatrix * mv;
            intensity = (0.2 + 0.8 * pow(0.5 + 0.5 * sin(seed + t * 1.7), 2.0)) * (1.0 - smoothstep(24.0,62.0,-mv.z));
            gl_PointSize = clamp((80.0 / max(1.0,-mv.z)) * (0.42 + intensity), 1.0, 10.0);
          }`,
        fragmentShader: `
          varying float intensity; uniform vec3 tint;
          void main(){
            vec2 p = abs(gl_PointCoord * 2.0 - 1.0);
            float star = max(0.0,1.0 - 1.16 * (p.x + p.y) - 2.4 * min(p.x, p.y));
            float alpha = intensity * star;
            if(alpha < 0.045) discard;
            gl_FragColor = vec4(tint, alpha);
            #include <colorspace_fragment>
          }`
      }));
      const points = new T.Points(geo, mat);
      points.name = "Cristaux de sucre";
      root.add(points);
      return mat.uniforms.t;
    }

    platforms.forEach(platform);
    landscape();
    assemble();
    const riverTime = river();
    const dustTime = sugarDust();
    scene.add(root);
    let disposed = false;
    return {
      update(seconds) {
        riverTime.value = seconds;
        dustTime.value = seconds;
      },
      dispose() {
        if (disposed) return;
        disposed = true;
        if (scene.background === sky) scene.background = previousSky;
        root.removeFromParent();
        root.traverse(object => { if (object.isInstancedMesh) object.dispose(); });
        for (const resource of owned) resource.dispose();
        owned.clear();
        root.clear();
      }
    };
  }

  window.CandyDecor = { build };
})();
