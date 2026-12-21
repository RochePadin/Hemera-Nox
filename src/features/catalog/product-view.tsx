"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { useExperience } from "@/scene/experience";
import { Icon } from "@/components/icon";
import { useBottleDisplay } from "@/scene/view";
import { bottleScale, type Finish } from "@/scene/designs";
import { BottleStill } from "./flacon";

type Props = { finish: Finish; name: string; maker: string; size: number };
type Stage = "flight" | "reveal" | "paused" | "manual" | "reduced";

function Still(props: Props) {
  return (
    <div
      style={{
        transform: "scale(" + bottleScale(props.size) + ")",
        transformOrigin: "50% 87%",
      }}
    >
      <BottleStill {...props} />
    </div>
  );
}

function fly(dialog: HTMLDialogElement, returning: boolean) {
  const portrait = dialog.parentElement
    ?.querySelector(".portrait")
    ?.getBoundingClientRect();
  const studio = dialog.querySelector(".studio")?.getBoundingClientRect();
  if (!portrait || !studio || !studio.height) return;
  const box = dialog.getBoundingClientRect();
  const side = Math.min(studio.width, studio.height);
  const scale = portrait.width / side;
  const x = portrait.left + portrait.width / 2 - box.left - box.width / 2;
  const y =
    portrait.top +
    portrait.height / 2 -
    box.top -
    box.height / 2 -
    (studio.top + studio.height / 2 - box.top - box.height / 2) * scale;
  const crop = (box.width - side) / 2;
  const from = {
    transform: "translate(" + x + "px," + y + "px) scale(" + scale + ")",
    clipPath:
      "inset(" +
      (studio.top - box.top) +
      "px " +
      crop +
      "px " +
      (box.bottom - studio.bottom) +
      "px)",
  };
  const to = { transform: "none", clipPath: "inset(0px)" };
  return dialog.animate(returning ? [to, from] : [from, to], {
    duration: returning ? 320 : 500,
    easing: "cubic-bezier(.25,.72,.24,1)",
    fill: "both",
  });
}

export function ProductView(props: Props) {
  const modal = useRef<HTMLDialogElement>(null);
  const flight = useRef<Animation | null>(null);
  const mode = useExperience();
  const [stage, setStage] = useState<Stage | "closed">("closed");
  const open = stage !== "closed";
  const cinematic = stage === "flight" || stage === "reveal";
  const direct = stage === "reduced" || stage === "paused";
  if (open && mode !== "full" && !direct)
    setStage(stage === "reveal" ? "paused" : "reduced");
  function interrupt() {
    if (cinematic) setStage("manual");
    if (stage === "paused") setStage("reduced");
  }
  useLayoutEffect(() => {
    const dialog = modal.current;
    if (!dialog) return;
    if (direct && dialog.hasAttribute("data-returning")) {
      flight.current?.cancel();
      dialog.close();
    }
    if (stage !== "flight") return;
    const animation = fly(dialog, false);
    if (!animation) return;
    flight.current = animation;
    animation.onfinish = () =>
      setStage((current) => (current === "flight" ? "reveal" : current));
    return () => {
      animation.cancel();
      flight.current = null;
    };
  }, [stage, direct]);
  function close() {
    const dialog = modal.current;
    if (!dialog?.open) return;
    if (direct || flight.current) {
      flight.current?.cancel();
      flight.current = null;
      dialog.close();
      return;
    }
    const animation = fly(dialog, true);
    if (!animation) {
      dialog.close();
      return;
    }
    dialog.dataset.returning = "";
    flight.current = animation;
    animation.onfinish = () => dialog.close();
  }
  const { name, finish, size } = props;
  return (
    <div className="product-image">
      <div className={"portrait " + finish} aria-hidden="true">
        <Still {...props} />
      </div>
      <button
        type="button"
        className="view-bottle"
        aria-haspopup="dialog"
        onClick={() => {
          setStage(mode === "full" ? "flight" : "reduced");
          modal.current?.showModal();
        }}
      >
        <Icon name="box" size={18} /> View in 3D
      </button>
      <dialog
        className="viewer"
        data-entry={cinematic ? "cinematic" : "manual"}
        aria-label={name + " bottle"}
        ref={modal}
        onPointerDownCapture={interrupt}
        onKeyDownCapture={(event) => {
          if (
            stage === "paused" &&
            (event.key === "Tab" || event.key === "Shift")
          )
            return;
          if (event.key !== "Escape") interrupt();
        }}
        onCancel={(event) => {
          event.preventDefault();
          close();
        }}
        onClose={(event) => {
          flight.current?.cancel();
          flight.current = null;
          delete event.currentTarget.dataset.returning;
          setStage("closed");
        }}
      >
        <div className="viewer-title">
          {open && (
            <>
              <h2>{name}</h2>
              <span>{size} ml</span>
            </>
          )}
          <button
            className="icon-link"
            type="button"
            aria-label="Close viewer"
            onClick={close}
          >
            <Icon name="close" />
          </button>
        </div>
        {open && <Inspection {...props} stage={stage} />}
      </dialog>
    </div>
  );
}

function Inspection({ stage, ...props }: Props & { stage: Stage }) {
  const { status, render } = useBottleDisplay("inspection");
  const [rotation, setRotation] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [elevated, setElevated] = useState(false);
  const drag = useRef<{ x: number; start: number; id: number } | null>(null);
  function reset() {
    setRotation(0);
    setZoom(1);
    setElevated(false);
  }
  return (
    <>
      <div
        className={"studio " + props.finish}
        data-view={status}
        data-live={status === "ready" && stage !== "flight" ? "yes" : "no"}
        onPointerDown={(event) => {
          if (status !== "ready" || !event.isPrimary || event.button !== 0)
            return;
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = {
            x: event.clientX,
            start: rotation,
            id: event.pointerId,
          };
        }}
        onPointerMove={(event) => {
          const d = drag.current;
          if (!d || event.pointerId !== d.id) return;
          const angle =
            d.start +
            (360 * (event.clientX - d.x)) /
              event.currentTarget.getBoundingClientRect().width;
          setRotation(((Math.round(angle) % 360) + 360) % 360);
        }}
        onLostPointerCapture={() => {
          drag.current = null;
        }}
        aria-hidden="true"
      >
        <Still {...props} />
        {render({
          ...props,
          rotation,
          zoom,
          elevated,
          intro:
            stage === "paused"
              ? "hold"
              : stage === "reveal" && status === "ready"
                ? "play"
                : "off",
        })}
      </div>
      <div className="viewer-controls">
        <input
          type="range"
          min="0"
          max="360"
          aria-label="Rotate bottle"
          aria-valuetext={rotation + " degrees"}
          value={rotation}
          onChange={(e) => setRotation(e.currentTarget.valueAsNumber)}
        />
        <button
          type="button"
          aria-label="Zoom out"
          title="Zoom out"
          disabled={zoom === 1}
          onClick={() => setZoom(zoom - 0.25)}
        >
          <Icon name="minus" />
        </button>
        <button
          type="button"
          aria-label="Zoom in"
          title="Zoom in"
          disabled={zoom === 1.75}
          onClick={() => setZoom(zoom + 0.25)}
        >
          <Icon name="plus" />
        </button>
        <button
          type="button"
          aria-pressed={elevated}
          onClick={() => {
            setElevated(!elevated);
            setZoom(1);
          }}
        >
          Cap view
        </button>
        <button
          type="button"
          aria-label="Reset view"
          title="Reset view"
          onClick={reset}
        >
          <Icon name="reset" />
        </button>
      </div>
      {status !== "ready" && (
        <p role="status">
          {status === "lost"
            ? "3D unavailable. Showing the studio image."
            : "Preparing 3D view…"}
        </p>
      )}
    </>
  );
}
