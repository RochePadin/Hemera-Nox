"use client";

import {
  Component,
  useLayoutEffect,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import type { Finish } from "./designs";
import type { Experience } from "./experience";

export type Playhead = {
  value: number;
  frames: EventTarget;
  visible: boolean;
  paused: boolean;
  glint: number;
};
export type View =
  | { playhead: RefObject<Playhead>; full: boolean }
  | {
      finish: Finish;
      maker: string;
      name: string;
      size: number;
      rotation: number;
      zoom: number;
      elevated: boolean;
      intro: "play" | "hold" | "off";
    };

class SceneGuard extends Component<{
  children: ReactNode;
  onError: () => void;
}> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function hasGraphics() {
  const probe = document.createElement("canvas").getContext("webgl2");
  if (!probe) return false;
  probe.getExtension("WEBGL_lose_context")?.loseContext();
  return true;
}

type Display = {
  BottleView: typeof import("./bottle-view").default;
  status: "loading" | "ready";
  onError: () => void;
  onReady: () => void;
};

export function useBottleDisplay(mode: Experience | "inspection") {
  const [display, setDisplay] = useState<Display | "lost" | null>(null);
  const lost = display === "lost";
  useLayoutEffect(() => {
    if (lost || mode === "reduced") return;
    let active = true;
    function onError() {
      if (!active) return;
      active = false;
      setDisplay("lost");
    }
    void document.fonts.ready
      .then(async () => {
        if (!active) return;
        if (!hasGraphics()) return onError();
        // A rejected lazy component would cache the failure across visits.
        const { default: BottleView } = await import("./bottle-view");
        if (!active) return;
        const onReady = () => {
          if (active)
            setDisplay({ status: "ready", BottleView, onReady, onError });
        };
        setDisplay({ status: "loading", BottleView, onReady, onError });
      })
      .catch(onError);
    return () => {
      active = false;
      setDisplay((current) => (current === "lost" ? current : null));
    };
  }, [mode, lost]);

  function render(view: View) {
    if (!display || display === "lost") return null;
    const { status, BottleView, onError, onReady } = display;
    return (
      <SceneGuard onError={onError}>
        <div
          className={"render " + status}
          ref={(node) => {
            if (!node) return;
            // Context loss does not bubble and can precede the first scene frame.
            node.addEventListener("webglcontextlost", onError, true);
            return () =>
              node.removeEventListener("webglcontextlost", onError, true);
          }}
        >
          <BottleView view={view} onReady={onReady} />
        </div>
      </SceneGuard>
    );
  }
  return { status: lost ? "lost" : (display?.status ?? "loading"), render };
}
