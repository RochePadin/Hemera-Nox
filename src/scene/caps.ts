import {
  CanvasTexture,
  CatmullRomCurve3,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  LatheGeometry,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
  type BufferGeometry,
  type Material,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import type { Finish } from "./designs";

function star(radius: number) {
  const shape = new Shape();
  shape.moveTo(0, radius);
  for (let i = 1; i <= 4; i++) {
    const a = (i * Math.PI) / 2;
    shape.quadraticCurveTo(0, 0, Math.sin(a) * radius, Math.cos(a) * radius);
  }
  return new ExtrudeGeometry(shape, {
    depth: 0.035,
    bevelSize: 0.008,
    bevelThickness: 0.009,
    bevelSegments: 2,
  });
}

function fan(shell: boolean) {
  // Fold the front and back of a lathed disc along the same radial pleats.
  const folds = shell ? 11 : 27;
  const rim = shell ? 0.76 : 0.79;
  const geometry = new LatheGeometry(
    [
      new Vector2(0, -0.04),
      new Vector2(0.12, -0.1),
      new Vector2(0.55, -0.13),
      new Vector2(0.967, -0.07),
      new Vector2(1, 0),
      new Vector2(0.967, 0.07),
      new Vector2(0.55, 0.13),
      new Vector2(0.12, 0.1),
      new Vector2(0, 0.04),
    ],
    folds * 12,
    0,
    2,
  );
  const { position: p, uv } = geometry.attributes;
  for (let i = 0; i < p.count; i++) {
    const u = uv.getX(i);
    const a = (u - 0.5) * (shell ? 2.45 : 2.05);
    const r = Math.hypot(p.getX(i), p.getZ(i));
    const fold = Math.abs(Math.sin(Math.PI * u * folds));
    const edge = shell ? 1 + 0.095 * fold - 0.2 * a * a : 1 + 0.016 * fold;
    const length = r * rim * edge;
    const thickness =
      -p.getY(i) *
      (1 + 0.5 * fold) *
      (1 - 0.5 * a * a) *
      Math.min(1, u * 60, (1 - u) * 60);
    p.setXYZ(
      i,
      Math.sin(a) * length * (shell ? 1.18 : 1.14),
      Math.cos(a) * length,
      thickness + 0.055 * r * fold,
    );
  }
  geometry.computeVertexNormals();
  return geometry;
}

function walnut() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Missing wood texture canvas");
  ctx.fillStyle = "#44211b";
  ctx.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 580; i++) {
    ctx.strokeStyle = i % 3 ? "#e7a05b44" : "#160609ae";
    ctx.lineWidth = 0.2 + (i % 7) * 0.18;
    ctx.beginPath();
    for (let y = 0; y <= 256; y += 4) {
      const x = i - 34;
      ctx.lineTo(
        x +
          6 * Math.sin(x * 0.026 + y * 0.028) +
          2 * Math.sin(i * 32 + y * 0.062),
        y,
      );
    }
    ctx.stroke();
  }
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  return new MeshStandardMaterial({ map, roughness: 0.41 });
}

export function cap(key: Finish) {
  const group = new Group();
  const gold = new MeshStandardMaterial({
    color: "#eabe78",
    metalness: 0.98,
    roughness: 0.19,
  });
  const black = new MeshPhysicalMaterial({
    color: "#140e18",
    roughness: 0.24,
    clearcoat: 0.85,
    clearcoatRoughness: 0.13,
  });
  function add(geometry: BufferGeometry, material: Material, y: number, z = 0) {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(0, y, z);
    group.add(mesh);
    return mesh;
  }
  function band(r: number, h: number, y: number, material: Material = gold) {
    const half = h / 2,
      bevel = Math.min(0.012, h * 0.2);
    const profile = [
      new Vector2(0, -half),
      new Vector2(r - bevel, -half),
      new Vector2(r, -half + bevel),
      new Vector2(r, -half + bevel * 1.5),
      new Vector2(r, half - bevel * 1.5),
      new Vector2(r, half - bevel),
      new Vector2(r - bevel, half),
      new Vector2(0, half),
    ];
    return add(new LatheGeometry(profile, 96), material, y);
  }
  function ring(r: number, tube: number, y: number, material: Material = gold) {
    return add(new TorusGeometry(r, tube, 12, 96), material, y);
  }
  band(0.35, 0.07, 0.729);
  band(0.265, 0.225, 0.84, key === "cedar" || key === "violet" ? black : gold);
  band(0.27, 0.023, 0.86, black);
  band(0.269, 0.012, 0.809);
  band(0.287, 0.035, 0.924);

  switch (key) {
    case "solar":
    case "cove": {
      const shell = key === "cove";
      const ivory = new MeshPhysicalMaterial({
        color: shell ? "#ffe5cf" : "#bd6424",
        roughness: 0.21,
        iridescence: 0.25,
        clearcoat: 1,
      });
      add(fan(shell), shell ? ivory : gold, 0.92);
      const bead = add(
        new SphereGeometry(shell ? 0.15 : 0.115, 40, 24),
        shell
          ? new MeshPhysicalMaterial({
              color: "#fff5ea",
              roughness: 0.14,
              iridescence: 0.5,
              clearcoat: 1,
            })
          : ivory,
        1.045,
        0.185,
      );
      bead.name = "finial";
      if (!shell) ring(0.116, 0.019, 1.045).position.z = 0.205;
      break;
    }
    case "iris": {
      const silver = new MeshStandardMaterial({
        color: "#f3edf9",
        metalness: 0.92,
        roughness: 0.14,
      });
      ring(0.422, 0.068, 1.307, silver);
      ring(0.385, 0.014, 1.307).position.z = 0.054;
      add(star(0.39), gold, 1.307, -0.018);
      add(
        new SphereGeometry(0.099, 32, 24),
        new MeshPhysicalMaterial({
          color: "#ae77bd",
          roughness: 0.19,
          clearcoat: 1,
        }),
        1.307,
        0.046,
      ).name = "finial";
      break;
    }
    case "oud": {
      const sapphire = new MeshPhysicalMaterial({
        color: "#102450",
        clearcoat: 1,
        roughness: 0.16,
        metalness: 0.45,
        flatShading: true,
      });
      const gem = new LatheGeometry(
        [
          new Vector2(0, 0),
          new Vector2(0.26, 0),
          new Vector2(0.466, 0.22),
          new Vector2(0.466, 0.564),
          new Vector2(0, 0.86),
        ],
        8,
        Math.PI / 8,
      );
      add(gem, sapphire, 0.937);
      add(star(0.179), gold, 1.327, 0.433).name = "finial";
      ring(0.192, 0.008, 1.327).position.z = 0.434;
      break;
    }
    case "palm": {
      const jade = new MeshPhysicalMaterial({
        color: "#267258",
        clearcoat: 0.8,
        roughness: 0.25,
        sheen: 0.35,
      });
      const leaf = new SphereGeometry(1, 64, 40);
      const p = leaf.attributes.position;
      function point(t: number, angle: number) {
        const r = Math.sqrt(4 * t * (1 - t));
        const x =
          r * Math.sin(angle) * 0.46 * (1.28 - 0.5 * t) * Math.sqrt(1 - t);
        return new Vector3(
          0.78 * t - 0.28 + x,
          0.84 * t - 0.46 * x,
          0.23 *
            r *
            Math.cos(angle) *
            (1 - Math.abs(x)) *
            Math.sin(t * Math.PI) ** 0.67,
        );
      }
      for (let i = 0; i < p.count; i++) {
        const t = (1 + p.getY(i)) / 2;
        const pos = point(t, Math.atan2(p.getX(i), p.getZ(i)));
        p.setXYZ(i, pos.x, pos.y, pos.z);
      }
      leaf.computeVertexNormals();
      add(leaf, jade, 0.926);
      const veins = Array.from({ length: 33 }, (_, i) => point(i / 32, 0));
      add(
        new TubeGeometry(new CatmullRomCurve3(veins), 48, 0.018, 8),
        gold,
        0.926,
      );
      const vein = new MeshStandardMaterial({
        color: "#a3c78d",
        metalness: 0.58,
        roughness: 0.25,
      });
      for (const sign of [-1, 1])
        for (const base of [0.17, 0.38, 0.59]) {
          const branch = [];
          for (let i = 0; i <= 12; i++) {
            const u = i / 12,
              t = base + u * 0.215;
            branch.push(point(t, sign * u * 1.15));
          }
          add(
            new TubeGeometry(new CatmullRomCurve3(branch), 16, 0.006, 5),
            vein,
            0.926,
          );
        }
      break;
    }
    case "vinyl": {
      const brass = new MeshStandardMaterial({
        color: "#d39756",
        metalness: 0.9,
        roughness: 0.24,
      });
      for (const [i, r] of [
        0.435, 0.545, 0.615, 0.657, 0.657, 0.615, 0.545, 0.435,
      ].entries())
        band(r, 0.08, 0.973 + i * 0.082, black);
      band(0.663, 0.028, 1.26, brass);
      band(0.24, 0.026, 1.594, brass);
      band(0.081, 0.023, 1.615, black);
      break;
    }
    case "citrus": {
      // The rays follow the curvature of the rising sun.
      const sun = new SphereGeometry(
        0.61,
        256,
        36,
        0,
        Math.PI * 2,
        0,
        Math.PI / 2,
      );
      const { position } = sun.attributes;
      for (let i = 0; i < position.count; i++) {
        const x = position.getX(i),
          z = position.getZ(i);
        const groove = Math.pow(0.5 + 0.5 * Math.cos(Math.atan2(x, z) * 64), 3);
        const r = 1 - 0.026 * groove;
        position.setXYZ(i, x * r, position.getY(i), z * r);
      }
      sun.computeVertexNormals();
      add(sun, gold, 1.01).scale.set(1, 1.04, 0.74);
      band(0.61, 0.072, 0.976).scale.z = 0.74;
      band(0.575, 0.018, 0.95, black).scale.z = 0.74;
      band(0.095, 0.022, 1.644);
      break;
    }
    case "rose": {
      const silver = new MeshStandardMaterial({
        color: "#e1dbe5",
        metalness: 0.9,
        roughness: 0.21,
      });
      const pearl = new MeshPhysicalMaterial({
        color: "#cf8074",
        roughness: 0.27,
        iridescence: 0.38,
        clearcoat: 1,
        sheen: 0.5,
      });
      band(0.095, 0.11, 0.995);
      add(new SphereGeometry(0.27, 64, 40), pearl, 1.284).name = "finial";
      for (const side of [-1, 1]) {
        const orbit = ring(
          0.52,
          0.051,
          1.271,
          side === 1 ? gold.clone() : silver,
        );
        orbit.name = side === 1 ? "gold-orbit" : "silver-orbit";
        orbit.scale.y = 0.625;
        orbit.rotation.set(0.24 * side, 0.26 * side, side * 0.58);
        orbit.position.z = side * 0.065;
      }
      break;
    }
    case "amber": {
      band(0.503, 0.081, 0.99);
      add(
        new SphereGeometry(0.511, 80, 44, 0, Math.PI * 2, 0, Math.PI * 0.54),
        black,
        1.087,
      ).scale.y = 1.09;
      band(0.508, 0.059, 1.048, black);
      // A tilted crescent cradles the obsidian dome.
      const arc = new TorusGeometry(0.552, 0.05, 16, 100, Math.PI * 1.05);
      const p = arc.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const a = arc.attributes.uv.getX(i);
        const angle = a * Math.PI * 1.05;
        const r =
          0.552 +
          0.05 *
            Math.cos(arc.attributes.uv.getY(i) * Math.PI * 2) *
            Math.sin(Math.PI * a);
        p.setXYZ(
          i,
          r * Math.cos(angle),
          r * Math.sin(angle),
          p.getZ(i) * Math.sin(Math.PI * a),
        );
      }
      arc.computeVertexNormals();
      const crescent = add(arc, gold.clone(), 1.41, 0.085);
      crescent.name = "finial";
      crescent.rotation.set(-0.86, 0, Math.PI * 0.91);
      break;
    }
    case "marine": {
      const pebble = new SphereGeometry(0.52, 72, 42);
      const p = pebble.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i),
          y = p.getY(i),
          z = p.getZ(i);
        p.setXYZ(
          i,
          x * 1.14 + y * 0.12,
          y * (0.65 - x * 0.2) + x * 0.08,
          z * (0.81 + 0.15 * x),
        );
      }
      pebble.computeVertexNormals();
      add(
        pebble,
        new MeshPhysicalMaterial({
          color: "#89bdb4",
          roughness: 0.46,
          clearcoat: 0.38,
          iridescence: 0.2,
        }),
        1.24,
      );
      ring(0.305, 0.024, 0.963).rotation.x = Math.PI / 2;
      break;
    }
    case "cedar": {
      const wood = walnut();
      add(new RoundedBoxGeometry(1.04, 0.697, 0.73, 4, 0.067), wood, 1.29);
      add(
        new RoundedBoxGeometry(0.062, 0.706, 0.743, 3, 0.016),
        gold,
        1.29,
      ).position.x = -0.294;
      add(new RoundedBoxGeometry(0.99, 0.033, 0.68, 2, 0.014), gold, 0.948);
      break;
    }
    case "violet": {
      const metal = new MeshStandardMaterial({
        color: "#16101d",
        roughness: 0.53,
        metalness: 0.3,
      });
      const disk = band(0.434, 0.295, 1.318, metal);
      disk.rotation.x = Math.PI / 2;
      for (const side of [-1, 1]) {
        ring(0.426, 0.015, 1.318).position.z = 0.137 * side;
        add(
          new CylinderGeometry(0.367, 0.367, 0.017, 80),
          black,
          1.324,
          0.15 * side,
        ).rotation.x = Math.PI / 2;
        ring(0.363, 0.008, 1.324).position.set(0.048, 1.324, 0.16 * side);
      }
      break;
    }
  }
  return group;
}
