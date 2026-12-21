"use client";
import { useSyncExternalStore } from "react";

const key = "hn-experience";
const reduced = "(prefers-reduced-motion: reduce)";
export type Experience = "full" | "simplified" | "reduced";
let choice: Experience | undefined;
function current(): Experience {
  if (matchMedia(reduced).matches) return "reduced";
  if (choice) return choice;
  try {
    const saved = localStorage.getItem(key);
    if (saved === "simplified" || saved === "reduced") return saved;
  } catch {
    /* Private browsing can disable storage. */
  }
  return "full";
}

function subscribe(update: () => void) {
  const media = matchMedia(reduced);
  media.addEventListener("change", update);
  window.addEventListener(key, update);
  return () => {
    media.removeEventListener("change", update);
    window.removeEventListener(key, update);
  };
}
export function selectExperience(next: string) {
  if (next !== "full" && next !== "simplified" && next !== "reduced") return;
  choice = next;
  try {
    localStorage.setItem(key, next);
  } catch {
    /* Keep the in-memory choice. */
  }
  window.dispatchEvent(new Event(key));
}
export function useExperience() {
  return useSyncExternalStore(subscribe, current, () => "reduced" as const);
}
export function useSystemReduction() {
  return useSyncExternalStore(
    subscribe,
    () => matchMedia(reduced).matches,
    () => true,
  );
}
