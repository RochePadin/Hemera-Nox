"use client";

import { animate } from "motion/mini";
import { usePathname } from "next/navigation";
import { useLayoutEffect, useRef, useState } from "react";
import {
  useExperience,
  useSystemReduction,
  selectExperience,
} from "@/scene/experience";

const preference = "hn-page-transitions";
function isStore(path: string) {
  return (
    path === "/" ||
    /^\/(fragrances|finder|collections|brands|wishlist|cart|compare)(\/|$)/.test(
      path,
    )
  );
}

export function PageTransitions() {
  const path = usePathname();
  const previous = useRef(path);
  const eclipse = useRef<HTMLDivElement>(null);
  const experience = useExperience();
  const system = useSystemReduction();
  const reduce = experience === "reduced";
  const [enabled, setEnabled] = useState(() => {
    if (typeof window === "undefined") return true;
    try {
      return localStorage.getItem(preference) !== "off";
    } catch {
      return true;
    }
  });
  const active = enabled && !reduce;
  useLayoutEffect(() => {
    document.documentElement.dataset.motion = experience;
    return () => {
      delete document.documentElement.dataset.motion;
    };
  }, [experience]);

  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = path;
    const element = eclipse.current;
    if (!element || from === path || !isStore(from) || !isStore(path)) return;
    element.dataset.play = "true";
    const arc = element.querySelector("svg");
    if (!arc) return;
    const motion = animate(
      arc,
      {
        transform: [
          "rotate(-48deg) scale(.72)",
          "rotate(0deg) scale(1)",
          "rotate(12deg) scale(1.08)",
        ],
      },
      { duration: 0.44, ease: "easeOut" },
    );
    return () => motion.cancel();
  }, [path, active]);

  return (
    <>
      <label className="experience-choice">
        Motion
        <select
          value={experience}
          disabled={system}
          title={
            system ? "Reduced motion is enabled on this device" : undefined
          }
          onChange={(event) => selectExperience(event.currentTarget.value)}
        >
          <option value="full">Full</option>
          <option value="simplified">Simplified</option>
          <option value="reduced">Reduced</option>
        </select>
      </label>
      <button
        className="motion-switch"
        type="button"
        role="switch"
        aria-label="Page transitions"
        aria-checked={active}
        disabled={reduce}
        title={reduce ? "Reduced motion is enabled" : undefined}
        onClick={() => {
          setEnabled(!enabled);
          try {
            localStorage.setItem(preference, enabled ? "off" : "on");
          } catch {
            /* Keep the preference for this session when storage is unavailable. */
          }
        }}
      >
        Page transitions <span aria-hidden="true" />
      </button>
      {active && isStore(path) && (
        <div
          key={path}
          ref={eclipse}
          className="eclipse"
          aria-hidden="true"
          onAnimationEnd={(event) => {
            if (event.target === event.currentTarget)
              delete event.currentTarget.dataset.play;
          }}
        >
          <svg
            width="138"
            height="138"
            viewBox="0 0 140 140"
            fill="none"
            stroke="currentColor"
          >
            <circle
              cx="70"
              cy="70"
              r="52"
              strokeDasharray="1 5"
              opacity=".65"
            />
            <circle cx="70" cy="70" r="39" />
            <path d="M70 14v112M14 70h112M31 31l78 78m0-78-78 78" />
            <circle cx="70" cy="70" r="27" fill="#191b2d" />
            <path d="M70 43a27 27 0 0 0 0 54q-29-27 0-54" fill="currentColor" />
            <ellipse
              cx="70"
              cy="70"
              rx="69"
              ry="23"
              transform="rotate(-28 70 70)"
              strokeWidth=".7"
            />
          </svg>
        </div>
      )}
    </>
  );
}
