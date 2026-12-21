import type { Card } from "@/contracts/catalog";

export type Finish = Card["imageKey"];

// Image keys select a physical design. Merchandising collections can overlap.
export const designs = {
  citrus: {
    name: "First Light",
    house: "Hemera Nox",
    width: 0.81,
    depth: 0.72,
    tint: "#ecad4b",
    power: 2.4,
  },
  rose: {
    name: "Rose Meridian",
    house: "Hemera Nox",
    width: 1.06,
    depth: 0.68,
    tint: "#dc807d",
    power: 2,
  },
  amber: {
    name: "Amber Hour",
    house: "Hemera Nox",
    width: 1.13,
    depth: 0.8,
    tint: "#b65216",
    power: 3.6,
  },
  marine: {
    name: "Salt Garden",
    house: "Isla Clara",
    width: 0.92,
    depth: 0.74,
    tint: "#67b9ac",
    power: 2.2,
  },
  cedar: {
    name: "The Reading Room",
    house: "Studio Sombra",
    width: 0.96,
    depth: 0.59,
    tint: "#965027",
    power: 9,
  },
  violet: {
    name: "Velvet Eclipse",
    house: "Studio Sombra",
    width: 1.04,
    depth: 0.67,
    tint: "#70377c",
    power: 5,
  },
  solar: {
    name: "Solar Veil",
    house: "Hemera Nox",
    width: 1.16,
    depth: 0.78,
    tint: "#dc9427",
    power: 2.6,
  },
  iris: {
    name: "Iris Halo",
    house: "Hemera Nox",
    width: 1.27,
    depth: 0.62,
    tint: "#ac86c3",
    power: 8,
  },
  oud: {
    name: "Midnight Oud",
    house: "Hemera Nox",
    width: 1.13,
    depth: 0.78,
    tint: "#194787",
    power: 8,
  },
  cove: {
    name: "Pomelo Cove",
    house: "Isla Clara",
    width: 1.39,
    depth: 0.86,
    tint: "#f57b5b",
    power: 2,
  },
  palm: {
    name: "Palm Rain",
    house: "Isla Clara",
    width: 0.98,
    depth: 0.74,
    tint: "#359272",
    power: 2.1,
  },
  vinyl: {
    name: "Vinyl Smoke",
    house: "Studio Sombra",
    width: 1.4,
    depth: 0.68,
    tint: "#9d283c",
    power: 9,
  },
} satisfies Record<
  Finish,
  {
    name: string;
    house: string;
    width: number;
    depth: number;
    tint: string;
    power: number;
  }
>;

export const house = ["citrus", "rose", "amber"] as const;
function ease(value: number) {
  const u = Math.max(0, Math.min(1, value));
  return u * u * (3 - 2 * u);
}

export function light(t: number) {
  const day = 1 - ease((t - 0.28) / 0.2),
    night = ease((t - 0.52) / 0.25);
  return { day, dusk: 1 - day - night, night };
}

// One shared clock keeps the action continuous even when scrolling back and forth.
export function eventAt(seconds: number) {
  const phase = seconds % 30;
  const index = phase < 6 ? 0 : phase < 14 ? 1 : phase < 21 ? 2 : 3;
  return {
    age: phase - [0, 6, 14, 21][index],
    cycle: Math.floor(seconds / 30) * 4 + index,
  };
}

export function current(t: number) {
  const first = t <= 0.5;
  const fraction = first ? (t - 0.25) / 0.25 : (t - 0.5) / 0.3;
  // Slow the stream around its midpoint so the cap lands alongside the incoming heading.
  const span = 0.5 + 0.38 * ease((fraction - 0.4) / 0.2);
  const progress = 0.5 + (fraction - 0.5) / span;
  return (first ? 0 : 1) + Math.min(1, Math.max(0, progress));
}

// Phase lengths also determine the release and landing time of each surface sample.
export const breakup = 0.445;
export const rebuild = 0.405;
export function dissolve(progress: number) {
  const index = Math.round(progress);
  const p = progress % 1;
  return {
    index,
    solid: Math.min(
      1,
      Math.max(0, p < 0.5 ? 1 - (p - 0.04) / breakup : (p - 0.57) / rebuild),
    ),
  };
}
export const bottleScale = (ml: number) =>
  Math.min(1.05, Math.max(0.74, Math.cbrt(ml / 50)));

// Hold at each chapter, then move the two neighbors together on one reversible arc.
export function travel(t: number) {
  const [start, end, index] = t < 0.5 ? [0.28, 0.47, 0] : [0.53, 0.77, 1];
  return index + ease((t - start) / (end - start));
}

export function pose(distance: number) {
  const scale =
    Math.abs(distance) >= 1 ? 0 : Math.cos((distance * Math.PI) / 2);
  return { scale, x: 2.15 * Math.sin(distance * 1.1), turn: -distance * 0.86 };
}
