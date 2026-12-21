"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { BottleStill } from "@/features/catalog/flacon";
import {
  designs,
  house,
  travel,
  pose,
  light,
  dissolve,
  current,
} from "./designs";
import { Icon } from "@/components/icon";
import { useExperience } from "./experience";
import { landscape } from "./landscape";
import { ambience } from "./ambience";
import { useBottleDisplay, type Playhead } from "./view";

// Nox is the fourth of five equally spaced chapters, at 80% of the lighting cycle.
function chapterTime(t: number) {
  return t <= 0.5
    ? t
    : t <= 0.75
      ? 0.5 + 1.2 * (t - 0.5)
      : 0.8 + 0.8 * (t - 0.75);
}

function Dial() {
  return (
    <svg
      className="dial"
      viewBox="0 0 600 600"
      fill="none"
      stroke="currentColor"
    >
      <circle cx="300" cy="300" r="254" strokeWidth=".85" />
      <circle
        cx="300"
        cy="300"
        r="227"
        strokeWidth=".7"
        strokeDasharray="1 6.132"
      />
      <ellipse
        cx="300"
        cy="300"
        rx="298"
        ry="115"
        transform="rotate(-31 300 300)"
        strokeWidth=".8"
      />
      {Array.from({ length: 60 }, (_, i) => (
        <path
          key={i}
          transform={"rotate(" + i * 6 + " 300 300)"}
          d={i % 5 ? "M300 46v5" : "M300 40v17"}
          strokeWidth=".8"
        />
      ))}
      <path
        d="M300 23Q302 44 315 46Q302 48 300 69Q298 48 285 46Q298 44 300 23Z"
        fill="currentColor"
      />
      <path d="M518 155v26m-13-13h26M98 409v18m-9-9h18" />
      <circle cx="518" cy="168" r="4" fill="currentColor" />
      <circle cx="98" cy="418" r="3" fill="currentColor" />
    </svg>
  );
}

function Sound({ playhead }: { playhead: RefObject<Playhead> }) {
  const [sound, setSound] = useState<ReturnType<typeof ambience> | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!sound) return;
    const head = playhead.current;
    let id: number | undefined;
    const fail = () => {
      setFailed(true);
      setSound(null);
    };
    const refresh = () => {
      clearInterval(id);
      if (!head.visible || document.hidden) {
        void sound.audio.suspend().catch(fail);
      } else {
        void sound.audio.resume().catch(fail);
        sound.update(head.value);
        id = window.setInterval(() => sound.update(head.value), 200);
      }
    };
    refresh();
    head.frames.addEventListener("visibility", refresh);
    return () => {
      clearInterval(id);
      head.frames.removeEventListener("visibility", refresh);
      void sound.audio.close();
    };
  }, [playhead, sound]);
  return (
    <button
      type="button"
      aria-label="Ambient sound"
      title={
        failed
          ? "Sound unavailable"
          : sound
            ? "Mute sound"
            : "Play ambient sound"
      }
      aria-pressed={!!sound && !failed}
      disabled={failed}
      onClick={() => {
        try {
          setSound(sound ? null : ambience());
        } catch {
          setFailed(true);
        }
      }}
    >
      <Icon name={sound && !failed ? "sound" : "mute"} size={18} />
    </button>
  );
}

export function Panorama() {
  const panel = useRef<HTMLDivElement>(null);
  const playhead = useRef<Playhead>({
    value: 0,
    frames: new EventTarget(),
    visible: true,
    paused: false,
    glint: 0,
  });
  const scenery = useRef<HTMLCanvasElement>(null);
  const [paused, setPaused] = useState(false);
  const mode = useExperience();
  const full = mode === "full";
  const display = useBottleDisplay(mode);
  const ready = display.status === "ready";
  useEffect(() => {
    const node = panel.current;
    if (!node) return;
    const head = playhead.current;
    // CSS zoom scales viewport units twice. Measure the effective scale of the sticky frame.
    const resize = new ResizeObserver(() => {
      if (!node.offsetWidth) return;
      const scale = node.getBoundingClientRect().width / node.offsetWidth;
      document.body.style.setProperty(
        "--scene-height",
        scale > 1.01 ? "calc(100svh / " + scale + ")" : "100svh",
      );
    });
    resize.observe(node);
    let inView = true;
    const update = () => {
      head.visible = inView && !document.hidden;
      head.frames.dispatchEvent(new Event("visibility"));
    };
    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      update();
    });
    observer.observe(node);
    document.addEventListener("visibilitychange", update);
    return () => {
      observer.disconnect();
      resize.disconnect();
      document.body.style.removeProperty("--scene-height");
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  useEffect(() => {
    const canvas = scenery.current;
    if (canvas) return landscape(canvas, playhead.current, full);
  }, [mode, full]);
  useLayoutEffect(() => {
    const node = panel.current;
    const story = node?.parentElement;
    const head = playhead.current;
    if (!node || !story) return;
    const posters = node.querySelectorAll<HTMLElement>(".still .bottle-still");
    const shadows = node.querySelectorAll<HTMLElement>(".contact");
    function paint(progress: number, still = false) {
      if (!node || !story) return;
      const phase = progress * 4;
      const particles = full && !still;
      const crossing = particles && phase >= 1 && phase < 3;
      story.style.setProperty("--chapter", String(phase));
      // Lift the handoff into the gap between paragraphs on portrait screens.
      const fraction = phase % 1;
      const atChapter = fraction <= 0.13 || fraction >= 0.94;
      const inGap = fraction >= 0.38 && fraction <= 0.55;
      const visibility = still
        ? Number(atChapter || inGap)
        : Math.min(
            1,
            Math.max(0, (0.735 - fraction) * 6, (fraction - 0.88) * 9),
          );
      const lift = still
        ? inGap
          ? 38
          : 0
        : fraction > 0.8
          ? 0
          : fraction * 76;
      node.style.setProperty("--lift", (crossing ? 0 : lift) + "svh");
      node.style.setProperty(
        "--bottle-visibility",
        String(crossing ? 1 : visibility),
      );
      story.style.setProperty(
        "--hint",
        String(still ? Number(!inGap) : Math.max(0, 1 - fraction * 6)),
      );
      node.style.setProperty(
        "--text-wash",
        String(
          still
            ? Number(!atChapter)
            : Math.min(1, fraction * 3, (1 - fraction) * 10),
        ),
      );
      const t = chapterTime(still ? Math.round(phase) / 4 : progress);
      const progressOnArc = particles ? current(t) : travel(t);
      node.dataset.bottle = house[Math.round(progressOnArc)];
      const { index, solid } = dissolve(progressOnArc);
      node.toggleAttribute("data-morph", particles && solid < 1);
      const distance = Math.abs(progressOnArc - index);
      node.style.setProperty(
        "--flare",
        String(
          particles && distance < 0.14
            ? Math.sin((Math.PI * distance) / 0.14)
            : 0,
        ),
      );
      node.style.setProperty(
        "--dial",
        String(particles ? 0.07 + 0.57 * solid * solid : 0.64),
      );
      posters.forEach((poster, i) => {
        const { x, scale } = pose(i - progressOnArc);
        poster.style.transform =
          "translateX(" + (100 * x) / 4.4 + "%) scale(" + scale + ")";
        shadows[i].style.transform = particles
          ? "scale(" + (index === i ? solid : 0) + ")"
          : "translate(" +
            (100 * x) / 4.4 +
            "%, " +
            -42 * (1 - scale) +
            "cqw) scale(" +
            scale +
            ")";
      });
      head.value = t;
      node.style.setProperty("--dusk", String(light(t).dusk));
      document.body.style.setProperty(
        "--twilight",
        Math.min(100, Math.max(0, (t - 0.35) * 770)) + "%",
      );
      node.style.setProperty("--time", String(t));
      node.style.setProperty(
        "--night",
        String(Math.max(0, Math.min(1, (t - 0.22) / 0.54))),
      );
      node.toggleAttribute("data-night", t >= 0.417);
      head.frames.dispatchEvent(new Event("draw"));
    }
    let live = true;
    let destroy = () => {};
    const still = () => {
      if (!story) return;
      const update = () =>
        paint(
          Math.max(
            0,
            Math.min(
              1,
              -story.getBoundingClientRect().top /
                Math.max(
                  1,
                  story.getBoundingClientRect().height - window.innerHeight,
                ),
            ),
          ),
          true,
        );
      update();
      window.addEventListener("scroll", update, { passive: true });
      window.addEventListener("resize", update);
      destroy = () => {
        window.removeEventListener("scroll", update);
        window.removeEventListener("resize", update);
      };
    };
    if (!ready) {
      still();
    } else {
      void Promise.all([import("gsap"), import("gsap/ScrollTrigger")])
        .then(([{ gsap }, { ScrollTrigger }]) => {
          if (!live) return;
          gsap.registerPlugin(ScrollTrigger);
          const trigger = ScrollTrigger.create({
            trigger: story,
            start: "top top",
            end: "bottom bottom",
            onUpdate: (self) => paint(self.progress),
            onRefresh: (self) => paint(self.progress),
          });
          paint(trigger.progress);
          destroy = () => trigger.kill();
        })
        .catch(() => {
          if (live) still();
        });
    }
    return () => {
      live = false;
      document.body.style.removeProperty("--twilight");
      story.style.removeProperty("--chapter");
      destroy();
    };
  }, [ready, full]);
  return (
    <>
      <div
        className="panorama"
        ref={panel}
        data-mode={mode}
        data-bottle="citrus"
      >
        <div className="sky" aria-hidden="true">
          {mode !== "reduced" && <canvas ref={scenery} className="landscape" />}
        </div>
        <div className="orbit" aria-hidden="true">
          <Dial />
          {house.map((key) => (
            <div key={key} className="contact" />
          ))}
          <div className="still">
            {house.map((key) => (
              <BottleStill
                key={key}
                finish={key}
                name={designs[key].name}
                maker={designs[key].house}
              />
            ))}
          </div>
          {display.render({ playhead, full })}
        </div>
        <div className="day-scale" aria-hidden="true">
          <svg viewBox="0 0 28 28" fill="none" stroke="currentColor">
            <circle cx="14" cy="14" r="6" />
            {Array.from({ length: 12 }, (_, i) => (
              <path
                key={i}
                transform={"rotate(" + i * 30 + " 14 14)"}
                d="M14 1v4"
              />
            ))}
          </svg>
          <span />
          <svg viewBox="0 0 28 28" fill="none" stroke="currentColor">
            <path d="M12 3a11 11 0 1 0 13 13A10 10 0 0 1 12 3Z" />
          </svg>
        </div>
      </div>
      <div className="story-controls">
        {mode !== "reduced" && (
          <button
            type="button"
            aria-label={paused ? "Resume scenery" : "Pause scenery"}
            title={paused ? "Resume scenery" : "Pause scenery"}
            onClick={() => {
              playhead.current.paused = !paused;
              setPaused(!paused);
              playhead.current.frames.dispatchEvent(new Event("visibility"));
            }}
          >
            <Icon name={paused ? "play" : "pause"} size={18} />
          </button>
        )}
        <Sound playhead={playhead} />
      </div>
    </>
  );
}
