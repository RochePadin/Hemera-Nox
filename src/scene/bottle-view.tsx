"use client";

import { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment } from "@react-three/drei";
import type { DirectionalLight, Group } from "three";
import { particles } from "./particles";
import { bottle, disposeBottle, illuminate } from "./model";
import { bottleScale, current, designs, house, pose, travel } from "./designs";
import { studio } from "./studio";
import type { View } from "./view";

type Props = { view: View; onReady: () => void };

function Scene({ view, onReady }: Props) {
  const { gl, invalidate, setDpr } = useThree();
  const item = "finish" in view ? view : null;
  const finish = item?.finish,
    name = item?.name,
    maker = item?.maker;
  const head = "playhead" in view ? view.playhead.current : null;
  const environment = useMemo(() => studio(), []);
  const lamp = useRef<DirectionalLight>(null);
  const display = useRef<Group>(null);
  const entrance = useRef({ started: 0, progress: 1 });
  const full = "full" in view && view.full;
  // The sampler installs material hooks. Keep them paired with their own uniforms on Strict Mode retries.
  const { models, dust } = useMemo(() => {
    if (finish && name && maker)
      return { models: [bottle(finish, { name, maker })], dust: null };
    const models = house.map((k) =>
      bottle(k, { name: designs[k].name, maker: designs[k].house }),
    );
    return { models, dust: full ? particles(models) : null };
  }, [finish, name, maker, full]);
  useEffect(() => () => dust?.dispose(), [dust]);
  useEffect(() => () => models.forEach(disposeBottle), [models]);
  useEffect(() => () => environment.dispose(), [environment]);
  const timing = useRef({ previous: 0, slow: 0, reduced: false });
  const firstFrame = useRef(true);
  useEffect(() => {
    let visible = true;
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) invalidate();
    });
    observer.observe(gl.domElement);
    const draw = () => {
      if (visible) invalidate();
    };
    const onVisibility = () => {
      if (head?.paused || !head?.visible) dust?.cancel();
      draw();
    };
    head?.frames.addEventListener("draw", draw);
    head?.frames.addEventListener("visibility", onVisibility);
    invalidate();
    return () => {
      observer.disconnect();
      head?.frames.removeEventListener("draw", draw);
      head?.frames.removeEventListener("visibility", onVisibility);
    };
  }, [gl, invalidate, head, dust]);

  useEffect(() => invalidate(), [invalidate, view]);
  useFrame(({ camera, scene, size }) => {
    if (!display.current) return;
    if (firstFrame.current) {
      firstFrame.current = false;
      // Prepare the hidden bottles and streams before the shopper reaches the first handoff.
      if (dust) void gl.compileAsync(scene, camera);
      const previous = scene.onAfterRender;
      scene.onAfterRender = function (...args) {
        scene.onAfterRender = previous;
        previous.apply(this, args);
        onReady();
      };
    }
    const bottles = display.current.children;
    const t = head?.value ?? 0;
    const perf = timing.current;
    const now = performance.now();
    const cameraMove = entrance.current;
    if (item?.intro === "play") {
      cameraMove.started ||= now;
      cameraMove.progress = Math.min(1, (now - cameraMove.started) / 850);
      if (cameraMove.progress < 1) invalidate();
    }
    const intro = item && item.intro !== "off" ? cameraMove.progress : 1;
    const pulse = Math.sin(intro * Math.PI);
    if (dust && head) {
      const pixels = size.width * gl.getPixelRatio();
      if (dust.frame(head, pixels, perf.reduced, lamp.current, now))
        invalidate();
    } else {
      const sweep = head?.glint ?? (intro < 1 ? intro : 0);
      illuminate(models, lamp.current, sweep, 0, finish);
    }
    const elevated = item?.elevated;
    const zoom =
      (Math.min(size.height, size.width) / 4.4) *
      (item?.zoom ?? 1) *
      (elevated ? 1.5 : 1) *
      (1 + 0.105 * pulse * pulse);
    if (camera.zoom !== zoom) {
      camera.zoom = zoom;
      camera.updateProjectionMatrix();
    }
    camera.position.set(
      0,
      elevated ? 8.8 : 0.8 + 0.85 * pulse,
      elevated ? 5.2 : 10,
    );
    camera.lookAt(0, elevated ? 0.67 : 0, 0);
    scene.environmentIntensity = 1.45 - 0.18 * t;
    if (item) {
      bottles[0].rotation.y =
        (item.rotation * Math.PI) / 180 +
        pulse * pulse * (item.finish === "rose" ? -0.54 : 0.37);
      const scale = bottleScale(item.size);
      bottles[0].scale.setScalar(scale);
      bottles[0].position.y = elevated ? 0 : -1.65 * (1 - scale);
    } else if (dust) {
      scene.environmentIntensity += 0.26 * Math.sin(current(t) * Math.PI) ** 2;
    } else {
      const progress = travel(t);
      bottles.forEach((model, index) => {
        const { x, turn, scale } = pose(index - progress);
        model.visible = scale > 0;
        model.position.set(x, 0.22 * (1 - scale), 0);
        model.rotation.y = turn + 0.17 * Math.sin(t * Math.PI * 4);
        model.scale.setScalar(scale);
      });
    }
    const delta = now - perf.previous;
    perf.previous = now;
    if (delta > 100 || delta < 37) perf.slow = 0;
    else if (!perf.reduced && ++perf.slow >= 10) {
      perf.reduced = true;
      setDpr(1);
    }
  });
  return (
    <>
      <Environment map={environment} />
      <hemisphereLight intensity={0.82} color="#fff4de" groundColor="#efd3a5" />
      <directionalLight position={[-4, 6, 3]} color="#fff7e5" intensity={2} />
      <directionalLight
        ref={lamp}
        color={
          finish === "marine"
            ? "#8fe9ff"
            : finish === "rose"
              ? "#ffccdf"
              : "#ffdb93"
        }
        intensity={0}
      />
      {dust && <primitive object={dust.points} />}
      <group ref={display}>
        {models.map((model) => (
          <primitive key={model.uuid} object={model} />
        ))}
      </group>
    </>
  );
}

export default function BottleView(props: Props) {
  return (
    <Canvas
      orthographic
      resize={{ offsetSize: true }}
      frameloop="demand"
      gl={{ alpha: true, antialias: true, powerPreference: "low-power" }}
      dpr={[1, 1.5]}
      camera={{ near: 0.1, far: 30, position: [0, 0.8, 10] }}
    >
      <Scene {...props} />
    </Canvas>
  );
}
