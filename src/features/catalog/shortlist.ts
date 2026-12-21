"use client";

import { useSyncExternalStore } from "react";
import { change, shortlist, type Picked } from "./comparison-model";

const key = "hn-compare";
let current: Picked[] | undefined;

function snapshot() {
  if (current) return current;
  try {
    current = shortlist.parse(JSON.parse(sessionStorage.getItem(key) ?? "[]"));
  } catch {
    current = [];
  }
  return current;
}

function subscribe(update: () => void) {
  window.addEventListener(key, update);
  return () => window.removeEventListener(key, update);
}

export function useShortlist() {
  return useSyncExternalStore(subscribe, snapshot, () => undefined);
}

export function choose(next?: Picked, replaceId?: string) {
  const changed = change(snapshot(), next, replaceId);
  if (changed === current) return;
  current = changed;
  try {
    if (current.length) sessionStorage.setItem(key, JSON.stringify(current));
    else sessionStorage.removeItem(key);
  } catch {
    // Keep the shortlist through client navigation when storage is unavailable.
  }
  window.dispatchEvent(new Event(key));
}
