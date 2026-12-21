import {
  CanvasTexture,
  Color,
  CylinderGeometry,
  type DirectionalLight,
  Group,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  ShaderMaterial,
  SRGBColorSpace,
  Vector2,
  Vector3,
} from "three";
import { designs, type Finish } from "./designs";
import { cap } from "./caps";
import { glassFragment, glassVertex, liquidFragment } from "./glass";

export type Inscription = { name: string; maker: string };

// Each horizontal section is a superellipse. A high exponent gives the Sombra bottles a flat face.
function radius(key: Finish, angle: number) {
  const { power } = designs[key];
  return (
    (Math.abs(Math.sin(angle)) ** power + Math.abs(Math.cos(angle)) ** power) **
    (-1 / power)
  );
}

function profile(key: Finish, y: number, angle: number) {
  const t = (y + 0.4) / 1.25;
  if (key === "solar") return 0.82 - 0.18 * Math.tanh(2.3 * (t + 0.06));
  if (key === "palm") return 0.96 - 0.105 * Math.cos((y + 0.66) * 3.55);
  if (key === "cove")
    return Math.sqrt(Math.max(0.045, 1 - ((y + 0.46) / 1.28) ** 2));
  if (key === "rose") return Math.sqrt(1 - 0.55 * t * t);
  if (key === "marine")
    return 1 - 0.18 * t * t - 0.09 * t + 0.05 * Math.sin(angle * 3 + y * 1.6);
  if (key === "amber") return 1 - 0.11 * t;
  return 1;
}

// Long, flat faces with cut corners and an inset foot, like an emerald cut.
function cutSurface(key: "oud" | "vinyl", inside: boolean) {
  const { width, depth } = designs[key];
  const oud = key === "oud";
  const sections = inside
    ? [
        [0, -1.42],
        [oud ? 0.63 : 0.77, -1.42],
        [oud ? 0.7 : 0.91, -1.27],
        [0.91, oud ? 0.12 : -0.05],
        [oud ? 0.82 : 0.7, 0.353],
        [oud ? 0.816 : 0.696, 0.37],
        [0, 0.36],
      ]
    : [
        [0, -1.65],
        [oud ? 0.59 : 0.8, -1.65],
        [oud ? 0.78 : 1, -1.39],
        [1, oud ? 0.15 : -0.04],
        [oud ? 0.83 : 0.71, oud ? 0.52 : 0.43],
        [0.28, 0.704],
        [0, 0.704],
      ];
  const geo = new LatheGeometry(
    sections.map(([r, y]) => new Vector2(r, y)),
    8,
    Math.PI / 8,
  );
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const [r, y] = sections[i % sections.length];
    const x = p.getX(i),
      z = p.getZ(i);
    const face = Math.abs(z) > Math.abs(x);
    const inset =
      y < -1.42 || y > 0.6
        ? 0.38
        : y > 0.38
          ? 0.83
          : inside && y <= -1.42
            ? 0.83
            : 1;
    p.setXYZ(
      i,
      Math.sign(x) * width * r * (face ? 0.63 : 1),
      y,
      r === 0
        ? 0
        : Math.sign(z) *
            depth *
            (face ? 1 : 0.61) *
            inset *
            (inside ? 0.88 : 1),
    );
  }
  const facets = geo.toNonIndexed();
  geo.dispose();
  facets.computeVertexNormals();
  return facets;
}

function surface(key: Finish, inside: boolean) {
  if (key === "oud" || key === "vinyl") return cutSurface(key, inside);
  const { width, depth } = designs[key];
  const square = key === "cedar" || key === "violet";
  const shoulders: [number, number][] =
    key === "iris"
      ? [
          [0.99, 0.405],
          [0.958, 0.432],
          [0.817, 0.432],
          [0.8, 0.457],
          [0.79, 0.54],
          [0.763, 0.55],
          [0.49, 0.55],
          [0.475, 0.59],
          [0.463, 0.64],
        ]
      : square
        ? [
            [1, 0.49],
            [0.985, 0.56],
            [0.95, 0.59],
            [0.89, 0.62],
          ]
        : [
            [0.988, 0.46],
            [0.949, 0.53],
            [0.865, 0.593],
            [0.725, 0.642],
          ];
  const contour: [number, number][] = inside
    ? [
        [0, -1.42],
        [0.68, -1.42],
        [0.835, -1.405],
        [0.895, -1.38],
        [0.91, -1.34],
        [0.91, -1.23],
        [0.91, -1.05],
        [0.91, -0.85],
        [0.91, -0.63],
        [0.91, -0.4],
        [0.91, -0.18],
        [0.91, 0.04],
        [0.91, 0.19],
        [0.91, 0.32],
        [0.91, 0.36],
        [0.907, 0.375],
        [0.894, 0.363],
        [0.872, 0.357],
        [0, 0.357],
      ]
    : [
        [0, -1.595],
        [0.5, -1.609],
        [0.72, -1.64],
        [0.84, -1.65],
        [0.935, -1.644],
        [0.974, -1.621],
        [0.997, -1.58],
        [1, -1.535],
        [1, -1.478],
        [1, -1.43],
        [1, -1.39],
        [1, -1.3],
        [1, -1.16],
        [1, -0.87],
        [1, -0.47],
        [1, -0.11],
        [1, 0.2],
        [1, 0.37],
        ...shoulders,
        [0.407, 0.69],
        [0.31, 0.72],
        [0.264, 0.79],
        [0.213, 0.79],
        [0.206, 0.7],
        [0, 0.65],
      ];
  if (key === "cove" || key === "palm" || key === "solar") {
    for (let i = contour.length - 1; i > 0; i--) {
      const [r, y] = contour[i];
      const [lastR, lastY] = contour[i - 1];
      if (r === lastR && y - lastY > 0.1)
        contour.splice(
          i,
          0,
          ...[0.25, 0.5, 0.75].map((step): [number, number] => [
            r,
            lastY + (y - lastY) * step,
          ]),
        );
    }
  }
  const geo = new LatheGeometry(
    contour.map(([r, y]) => new Vector2(r, y)),
    key === "violet" ? 20 : key === "iris" ? 320 : 160,
  );
  const { position } = geo.attributes;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i);
    const a = Math.atan2(x, z);
    let curve = profile(key, y, a);
    if (key === "citrus" && !inside) curve += 0.002 * Math.cos(a * 40);
    const shape = curve * radius(key, a);
    const ribs =
      !inside && key === "iris" && Math.abs(x * shape) > 0.56
        ? 1 + 0.017 * Math.cos(a * 80)
        : 1;
    position.setXYZ(i, x * width * shape, y, z * depth * shape * ribs);
  }
  geo.computeVertexNormals();
  if (key !== "violet") {
    const normal = geo.attributes.normal;
    for (let i = 0; i < contour.length; i++) {
      const end = normal.count - contour.length + i;
      const a = new Vector3().fromBufferAttribute(normal, i);
      const b = new Vector3().fromBufferAttribute(normal, end);
      a.add(b).normalize();
      normal.setXYZ(i, a.x, a.y, a.z);
      normal.setXYZ(end, a.x, a.y, a.z);
    }
    return geo;
  }
  const facets = geo.toNonIndexed();
  geo.dispose();
  facets.computeVertexNormals();
  return facets;
}

function paper(key: Finish, { name, maker }: Inscription) {
  const canvas = document.createElement("canvas");
  canvas.width = 768;
  canvas.height = 540;
  const c = canvas.getContext("2d");
  if (!c) throw new Error("Missing label canvas");
  const dark =
    key === "cedar" ||
    key === "violet" ||
    key === "amber" ||
    key === "oud" ||
    key === "vinyl";
  const oval = key === "marine" || key === "cove" || key === "palm";
  const paper = c.createLinearGradient(0, 0, 768, 0);
  paper.addColorStop(0, dark ? "#18131c" : "#dfd1ba");
  paper.addColorStop(0.48, dark ? "#322935" : "#fff8e8");
  paper.addColorStop(1, dark ? "#14121d" : "#e6d7c1");
  if (oval) {
    c.beginPath();
    c.ellipse(384, 270, 384, 270, 0, 0, 2 * Math.PI);
    c.clip();
  }
  c.fillStyle = oval ? "#e0eadb" : paper;
  c.fillRect(0, 0, 768, 540);
  // Subtle paper grain remains visible when zooming in to inspect the label.
  c.fillStyle = dark ? "#fff5db18" : "#25160810";
  for (let i = 0; i < 18000; i++) {
    c.fillRect((i * 487.37) % 768, (i * 279.73) % 540, 2, 1);
  }
  const gold = c.createLinearGradient(0, 0, 768, 120);
  gold.addColorStop(0, "#87532b");
  gold.addColorStop(0.36, dark ? "#ffde94" : "#c39652");
  gold.addColorStop(0.74, "#926136");
  gold.addColorStop(1, "#e5bf74");
  c.fillStyle = c.strokeStyle = gold;
  c.lineWidth = 4;
  if (oval) {
    c.beginPath();
    c.ellipse(384, 270, 366, 252, 0, 0, 2 * Math.PI);
    c.strokeStyle = "#688982";
    c.stroke();
  } else c.strokeRect(16, 16, 736, 508);
  c.beginPath();
  c.moveTo(384, 66);
  for (let i = 0; i < 4; i++) {
    const a = ((i + 1) * Math.PI) / 2;
    c.quadraticCurveTo(
      384,
      103,
      384 + 37 * Math.sin(a),
      103 - 37 * Math.cos(a),
    );
  }
  c.fill();
  c.fillStyle = dark ? "#f1d9ae" : "#241a23";
  c.textAlign = "center";
  c.letterSpacing = "3px";
  c.font = '600 78px "Cormorant Garamond Variable", Georgia, serif';
  c.fillText(maker.toUpperCase(), 384, 273, 665);
  c.letterSpacing = "0px";
  c.font = 'italic 600 82px "Cormorant Garamond Variable", Georgia, serif';
  c.fillText(name, 384, 405, 660);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function label(key: Finish, text: Inscription) {
  const { width, depth } = designs[key];
  const geometry = new CylinderGeometry(1, 1, 0.86, 48, 8, true, -0.75, 1.5);
  const { position, uv } = geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    const x = (uv.getX(i) - 0.5) * (key === "vinyl" ? 1.4 : 1.22);
    const y = position.getY(i) - 0.44;
    const curve = profile(key, y, Math.asin(x / width));
    const p = designs[key].power;
    const z =
      key === "oud" || key === "vinyl"
        ? depth
        : depth * (curve ** p - Math.abs(x / width) ** p) ** (1 / p);
    position.setXYZ(i, x, y, z + (key === "marine" ? 0.04 : 0.013));
  }
  const mesh = new Mesh(
    geometry,
    new MeshBasicMaterial({
      map: paper(key, text),
      toneMapped: false,
      alphaTest: 0.5,
    }),
  );
  mesh.name = "label";
  return mesh;
}

export function bottle(key: Finish, text?: Inscription) {
  const group = new Group();
  const color = new Color(designs[key].tint);
  const sweep = { value: 0 };
  const slosh = { value: 0 };
  const liquid = new Mesh(
    surface(key, true),
    new ShaderMaterial({
      defines: { LIQUID: 1 },
      uniforms: { tint: { value: color }, slosh },
      vertexShader: glassVertex,
      fragmentShader: liquidFragment,
      transparent: true,
    }),
  );
  const glass = new Mesh(
    surface(key, false),
    new ShaderMaterial({
      defines:
        key === "oud" || key === "vinyl"
          ? { CUT: 1 }
          : key === "iris"
            ? { RIBS: 1 }
            : {},
      uniforms: { tint: { value: color }, sweep },
      vertexShader: glassVertex,
      fragmentShader: glassFragment,
      depthWrite: false,
      transparent: true,
    }),
  );
  liquid.name = "liquid";
  glass.name = "glass";
  glass.renderOrder = 1;
  group.add(liquid, glass, cap(key));
  if (text) group.add(label(key, text));
  return Object.assign(group, { sweep, slosh });
}

export type Bottle = ReturnType<typeof bottle>;

export function illuminate(
  models: Bottle[],
  lamp: DirectionalLight | null,
  sweep: number,
  slosh = 0,
  finish?: Finish,
) {
  for (const model of models) {
    model.sweep.value = sweep;
    model.slosh.value = model.visible ? slosh : 0;
  }
  if (!lamp) return;
  const side = finish === "cedar" ? -1 : 1;
  const arc = Math.PI * sweep;
  const rim = finish === "violet";
  lamp.position.set(
    rim ? Math.cos(arc) * 5 : side * (sweep * 12 - 6),
    finish === "amber"
      ? 1.2 - 2 * Math.sin(arc)
      : rim
        ? Math.sin(arc) * 5
        : finish === "marine"
          ? Math.sin(sweep * 13) * 3
          : 4,
    rim ? -2 : 3,
  );
  if (finish === "rose")
    lamp.color.setRGB(
      1,
      0.74 + 0.25 * Math.sin(arc * 2),
      0.8 - 0.18 * Math.sin(arc * 2),
    );
  lamp.intensity = Math.sin(arc) * (finish ? 4 : 1.6);
}

export function disposeBottle(group: Group) {
  group.traverse((object) => {
    if (object instanceof Mesh) {
      object.geometry.dispose();
      object.material.map?.dispose();
      object.material.dispose();
    }
  });
}
