"use client";
import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { MathUtils, Mesh, MeshBasicMaterial, PerspectiveCamera, Quaternion, Raycaster, RingGeometry, Vector2, Vector3, Matrix4, Euler } from "three";
import { PLANS } from "@/data/plans";
import { floorY, toLocal, toWorld, UNITS, type Unit } from "@/data/tower";
import { getBlockers } from "@/geometry/walls";
import { held, pose, useStore, walkTo } from "@/lib/store";
import { flatReady } from "./Flats";
import { Walker } from "./walker";
import { onTexture, reveal } from "./materials";
import { loadFlat, type Flat } from "./flat";

const EYE = 1.58;
const rad = MathUtils.degToRad;
/** Drawing scales: sharpest when still, stepping down while moving if the machine cannot keep up. */
const STEPS = [1.5, 1.25, 1, 0.85, 0.7, 0.58];
/** One camera: looks down into the opened storey, then walks a flat. */
export function Rig() {
  const { gl, camera, size, invalidate } = useThree();
  const cam = camera as PerspectiveCamera;
  const mode = useStore((s) => s.mode);
  const floor = useStore((s) => s.floor);
  const unitId = useStore((s) => s.unit);
  const unit = useMemo(() => UNITS.find((u) => u.id === unitId) ?? null, [unitId]);

  const r = useRef({
    yaw: 0, yawTo: 0, pitch: 0.05, pitchTo: 0, dist: 60, distTo: 60, target: new Vector3(), targetTo: new Vector3(),
    fov: 34, shift: 0, shiftY: 0, ready: false, since: 0, fresh: true,
    // Walking, in tower coordinates.
    x: 0, z: 0, look: 0, tilt: 0, lookTo: 0, tiltTo: 0, path: [] as [number, number][], arrived: false, bob: 0, face: false, end: null as number | null,
  }).current;
  const pace = useRef({ step: -1, slow: 0, quick: 0, moving: false, timer: 0, at: 0, cell: -2 }).current;
  const flat = useRef<Flat | null>(null);
  const walker = useMemo(() => (unit ? new Walker(PLANS[unit.plan]) : null), [unit]);
  const wallRects = useMemo(() => (unit ? getBlockers(PLANS[unit.plan]) : []), [unit]);
  const live = useRef<{ unit: Unit | null; walker: Walker | null }>({ unit, walker });
  live.current = { unit, walker };
  const reduce = useMemo(() => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches, []);
  const ring = useMemo(() => {
    const g = new RingGeometry(0.13, 0.17, 40);
    g.rotateX(-Math.PI / 2);
    const m = new Mesh(g, new MeshBasicMaterial({ color: "#ffb52e", toneMapped: false, transparent: true, opacity: 0.9, depthTest: true }));
    m.visible = false;
    return m;
  }, []);

  useEffect(() => { onTexture.current = invalidate; }, [invalidate]);

  // Where the camera should settle for each view.
  useEffect(() => {
    const wide = size.width >= 900;
    const aspect = size.width / size.height;
    ring.visible = false;
    if (mode === "tower") {
      r.fresh = true;
    } else if (mode === "floor") {
      const span = wide ? 41 : 43;
      const visible = wide ? aspect * 0.66 : aspect;
      r.distTo = Math.max(30, span / 2 / Math.tan(rad(17)) / Math.max(visible, 0.3) * 0.98);
      r.targetTo.set(0, floorY(floor) + 0.6, 0.5);
      r.pitchTo = 0.92;
      r.yawTo = 0.42;
      if (r.fresh) {
        // Arrive square-on, as the photograph left off, then swing up over the plan.
        r.fresh = false; r.since = 0; r.yaw = 0; r.pitch = 0.16; r.dist = r.distTo * 0.8; r.shift = 0; r.shiftY = 0;
        reveal.value = reduce ? 1 : 0;
      }
      if (r.target.distanceTo(r.targetTo) > 1) r.target.copy(r.targetTo);
    } else if (unit) {
      const plan = PLANS[unit.plan];
      const s = live.current.walker!.nearest(plan.start.x, plan.start.z)!;
      [r.x, r.z] = toWorld(unit.place, ...s);
      const h = rad(plan.start.heading);
      r.look = r.lookTo = Math.atan2(Math.sin(h) * unit.place.sx, Math.cos(h) * unit.place.sz);
      r.tilt = r.tiltTo = -0.06;
      r.path = [];
      r.arrived = false;
    }
    r.ready = false;
    if (mode !== "tower") {
      let on = true;
      flat.current = null;
      pace.cell = -2;
      flatReady(floor).then((f) => { if (on) { flat.current = f; r.ready = true; invalidate(); } }, () => {});
      invalidate();
      return () => { on = false; };
    }
    invalidate();
  }, [mode, floor, unit, size, r, cam, invalidate, ring, reduce, pace]);

  useEffect(() => {
    walkTo.current = (x, z, room) => {
      const { unit, walker } = live.current;
      if (!unit || !walker) return;
      const v = room ? walker.view(x, z) : null;
      r.end = v && Math.atan2(Math.sin(v.heading) * unit.place.sx, Math.cos(v.heading) * unit.place.sz);
      r.path = walker.path(toLocal(unit.place, r.x, r.z), v ? [v.x, v.z] : [x, z]).map(([a, b]) => toWorld(unit.place, a, b));
      r.face = true;
      invalidate();
    };
    return () => { walkTo.current = null; };
  }, [r, invalidate]);

  // Pointer input. Taps select, drags look around.
  useEffect(() => {
    if (mode === "tower") return;
    const el = gl.domElement;
    const ray = new Raycaster();
    const ndc = new Vector2();
    let down: { x: number; y: number; id: number; moved: boolean } | null = null;
    el.style.touchAction = "none";
    el.style.cursor = "grab";

    const aim = (e: PointerEvent) => {
      const b = el.getBoundingClientRect();
      ndc.set(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1);
      ray.setFromCamera(ndc, cam);
      return ray.ray;
    };
    const unitAt = (e: PointerEvent) => {
      const { origin: o, direction: d } = aim(e);
      const t = (floorY(floor) + 1 - o.y) / d.y;
      if (t < 0) return null;
      const [x, z] = [o.x + d.x * t, o.z + d.z * t];
      return UNITS.find((u) => {
        const p = PLANS[u.plan];
        const [a, b] = toLocal(u.place, x, z);
        return u.floor === floor && a > 0 && a < p.width && b > 0 && b < p.depth;
      }) ?? null;
    };
    /** Follows the pointer across the floor until a wall stops it. */
    const spotAt = (e: PointerEvent): [number, number] | null => {
      const { unit, walker } = live.current;
      if (!unit || !walker) return null;
      const { direction: d } = aim(e);
      const flat = Math.hypot(d.x, d.z);
      const reach = Math.min(9, d.y < -0.02 ? (EYE / -d.y) * flat : 9);
      const [px, pz] = toLocal(unit.place, r.x, r.z);
      const [ux, uz] = [(d.x / flat) * unit.place.sx, (d.z / flat) * unit.place.sz];
      let s = 0;
      for (; s < reach; s += 0.08) {
        const [x, z] = [px + ux * (s + 0.08), pz + uz * (s + 0.08)];
        if (wallRects.some(([a, b, c, q]) => x > a && x < c && z > b && z < q)) break;
      }
      return walker.nearest(px + ux * s, pz + uz * s);
    };

    const onDown = (e: PointerEvent) => {
      if (e.button) return;
      down = { x: e.clientX, y: e.clientY, id: e.pointerId, moved: false };
      el.setPointerCapture(e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      if (down && e.pointerId === down.id) {
        const [dx, dy] = [e.clientX - down.x, e.clientY - down.y];
        if (!down.moved && Math.hypot(dx, dy) < 7) return;
        down.moved = true;
        down.x = e.clientX; down.y = e.clientY;
        if (mode === "walk") {
          const k = e.pointerType === "touch" ? 0.0052 : 0.0036;
          r.lookTo += dx * k;
          r.tiltTo = MathUtils.clamp(r.tiltTo + dy * k, -1.1, 1);
          r.face = false;
          el.style.cursor = "grabbing";
        } else {
          r.yawTo -= dx * 0.006;
          r.pitchTo = MathUtils.clamp(r.pitchTo + dy * 0.004, 0.42, 1.5);
        }
        invalidate();
        return;
      }
      if (e.pointerType === "touch") return;
      if (mode === "walk") {
        const p = spotAt(e);
        ring.visible = !!p;
        if (p && live.current.unit) { const [x, z] = toWorld(live.current.unit.place, ...p); ring.position.set(x, floorY(floor) + 0.02, z); }
        invalidate();
      }
    };
    const onUp = (e: PointerEvent) => {
      const tap = down && !down.moved && e.pointerId === down.id;
      down = null;
      el.style.cursor = "grab";
      if (!tap) return;
      const s = useStore.getState();
      if (mode === "floor") { const u = unitAt(e); if (u) s.set({ unit: u.id }); }
      else { const p = spotAt(e); if (p) { walkTo.current?.(...p); r.face = false; } }
    };
    const onLeave = () => { ring.visible = false; invalidate(); };
    const onCancel = () => { down = null; };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (mode === "floor") r.distTo = MathUtils.clamp(r.distTo * (1 + e.deltaY * 0.0008), 18, 150);
      else r.fov = MathUtils.clamp(r.fov + e.deltaY * 0.02, 38, 74);
      invalidate();
    };
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onCancel);
    el.addEventListener("pointerleave", onLeave);
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onCancel);
      el.removeEventListener("pointerleave", onLeave);
      el.removeEventListener("wheel", onWheel);
    };
  }, [gl, cam, mode, floor, r, invalidate, ring, wallRects]);

  useEffect(() => {
    if (mode !== "walk") return;
    const MOVE = ["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];
    const typing = (e: KeyboardEvent) => (e.target as HTMLElement)?.closest?.("input,textarea,select");
    const kd = (e: KeyboardEvent) => { if (MOVE.includes(e.code) && !typing(e)) { e.preventDefault(); held.add(e.code); r.path = []; invalidate(); } };
    const ku = (e: KeyboardEvent) => held.delete(e.code);
    const clear = () => held.clear();
    addEventListener("keydown", kd);
    addEventListener("keyup", ku);
    addEventListener("blur", clear);
    return () => { clear(); removeEventListener("keydown", kd); removeEventListener("keyup", ku); removeEventListener("blur", clear); };
  }, [mode, r, invalidate]);

  const tmp = useMemo(() => ({ pos: new Vector3(), q: new Quaternion(), m: new Matrix4(), e: new Euler(0, 0, 0, "YXZ"), }), []);

  useFrame((_, raw) => {
    if (mode === "tower") return;
    const dt = Math.min(raw, 0.1);
    const ease = (k: number) => (reduce ? 1 : 1 - Math.exp(-dt * k));
    let busy = false;
    const go = (a: number, b: number, k: number, eps: number) => { if (Math.abs(b - a) < eps) return b; busy = true; return a + (b - a) * ease(k); };

    // The storey arrives as a white model and takes on its colours.
    if (r.ready) r.since += dt;
    if (mode === "walk") reveal.value = 1;
    else if (reveal.value < 1) { reveal.value = MathUtils.clamp((r.since - 0.7) / 1.3, 0, 1); busy = true; }

    const wide = size.width >= 900;
    let shift = 0, shiftY = 0;
    if (mode === "floor") { shift = wide ? 0.17 : 0; shiftY = wide ? 0 : 0.24; }
    r.shift = go(r.shift, shift, 3, 0.0005);
    r.shiftY = go(r.shiftY, shiftY, 3, 0.0005);

    if (mode !== "walk") {
      const k = r.since < 2.5 ? 2 : 3.2;
      r.yaw = go(r.yaw, r.yawTo, r.since < 2.5 ? 2 : 6, 0.0004);
      r.pitch = go(r.pitch, r.pitchTo, k, 0.0004);
      r.dist = go(r.dist, r.distTo, k, 0.02);
      if (r.target.distanceTo(r.targetTo) > 0.01) { r.target.lerp(r.targetTo, ease(k)); busy = true; } else r.target.copy(r.targetTo);
      cam.position.set(Math.sin(r.yaw) * Math.cos(r.pitch), Math.sin(r.pitch), Math.cos(r.yaw) * Math.cos(r.pitch)).multiplyScalar(r.dist).add(r.target);
      cam.lookAt(r.target);
      cam.fov = 34;
      r.fov = size.width > size.height ? 60 : 72;
    } else if (unit && walker) {
      const pl = unit.place;
      let moving = 0;
      const turnTo = (h: number) => { r.lookTo = r.look + MathUtils.euclideanModulo(h - r.look + Math.PI, Math.PI * 2) - Math.PI; };
      const fwd = +(held.has("KeyW") || held.has("ArrowUp")) - +(held.has("KeyS") || held.has("ArrowDown"));
      const side = +held.has("KeyD") - +held.has("KeyA");
      const turn = +held.has("ArrowRight") - +held.has("ArrowLeft");
      if (turn) { r.lookTo -= turn * dt * 1.7; busy = true; }
      if (fwd || side) {
        const n = Math.hypot(fwd, side);
        const v = (2 * dt) / n;
        // Heading 0 looks to +z, and a viewer's right is then -x.
        const wx = (Math.sin(r.look) * fwd - Math.cos(r.look) * side) * v;
        const wz = (Math.cos(r.look) * fwd + Math.sin(r.look) * side) * v;
        r.end = null;
        const [lx, lz] = toLocal(pl, r.x, r.z);
        [r.x, r.z] = toWorld(pl, ...walker.slide(lx, lz, wx * pl.sx, wz * pl.sz));
        moving = 1; busy = true;
      } else if (r.path.length) {
        let left = r.path.reduce((s, p, i) => s + Math.hypot(p[0] - (i ? r.path[i - 1][0] : r.x), p[1] - (i ? r.path[i - 1][1] : r.z)), 0);
        const speed = MathUtils.clamp(left * 1.1, 0.7, 3.4);
        let step = speed * dt;
        while (step > 0 && r.path.length) {
          const [tx, tz] = r.path[0];
          const d = Math.hypot(tx - r.x, tz - r.z);
          if (d <= step) { r.x = tx; r.z = tz; r.path.shift(); step -= d; }
          else { r.x += ((tx - r.x) / d) * step; r.z += ((tz - r.z) / d) * step; step = 0; }
        }
        left -= speed * dt;
        if (r.face && r.path.length && left > 0.5) {
          const [tx, tz] = r.path[0];
          const h = Math.atan2(tx - r.x, tz - r.z);
          turnTo(h);
          r.tiltTo = -0.06;
        }
        moving = 1; busy = true;
        if (r.face && r.end !== null && left < 1.1) turnTo(r.end);
      } else if (r.end !== null) {
        if (r.face) { turnTo(r.end); r.tiltTo = -0.1; busy = true; } else r.end = null;
        if (r.end !== null && Math.abs(r.look - r.lookTo) < 0.004) { r.end = null; r.face = false; }
      }
      r.look = go(r.look, r.lookTo, r.face && (r.path.length || r.end !== null) ? 3.5 : 16, 0.0004);
      r.tilt = go(r.tilt, r.tiltTo, 14, 0.0004);
      r.bob += moving * dt * 8;
      const bob = reduce ? 0 : Math.sin(r.bob) * 0.008 * moving;
      tmp.pos.set(r.x, floorY(floor) + EYE + bob, r.z);
      tmp.e.set(r.tilt, r.look + Math.PI, 0);
      tmp.q.setFromEuler(tmp.e);
      cam.position.copy(tmp.pos);
      cam.quaternion.copy(tmp.q);
      cam.fov = r.arrived ? go(cam.fov, r.fov, 8, 0.02) : r.fov;
      if (!r.arrived) { r.arrived = true; r.shift = r.shiftY = 0; busy = true; }
      const [lx, lz] = toLocal(pl, r.x, r.z);
      const { rooms } = PLANS[unit.plan];
      const cell = rooms.findIndex((q) => lx >= q.x0 && lx <= q.x1 && lz >= q.z0 && lz <= q.z1);
      if (cell !== pace.cell && flat.current) { pace.cell = cell; flat.current.viewFrom(cell < 0 ? rooms.length : cell); }
      const room = rooms[cell]?.name ?? "Terrace";
      if (room !== useStore.getState().room) useStore.getState().set({ room });
      pose.x = r.x; pose.z = r.z; pose.heading = r.look;
      pose.listeners.forEach((f) => f());
    }
    cam.near = mode === "walk" ? 0.05 : 2;
    cam.far = 1000;
    cam.setViewOffset(size.width, size.height, r.shift * size.width, r.shiftY * size.height, size.width, size.height);

    if (busy || held.size) invalidate();

    // Pick the drawing scale. Two late frames in a row step down; a long smooth run steps back up.
    const top = Math.min(devicePixelRatio, STEPS[0]);
    if (pace.step < 0) pace.step = STEPS.findIndex((v) => v <= Math.min(top, 1.25));
    const now = performance.now(), ms = now - pace.at;
    pace.at = now;
    if (r.ready && r.since > 0.4 && ms < 250) {
      if (ms > 24) { pace.quick = 0; if (++pace.slow >= 3 && pace.step < STEPS.length - 1) { pace.step++; pace.slow = 0; } }
      else { pace.slow = Math.max(0, pace.slow - 0.34); if (++pace.quick > 150 && pace.step > 0 && STEPS[pace.step - 1] <= top) { pace.step--; pace.quick = 0; } }
    }
    clearTimeout(pace.timer);
    // Once everything is still, one last frame at full sharpness.
    const settle = !busy && !held.size && pace.moving;
    if (busy || held.size) pace.moving = true;
    if (settle) pace.timer = window.setTimeout(() => { pace.moving = false; invalidate(); }, 140);
    const want = pace.moving ? STEPS[pace.step] : Math.max(1, top);
    if (Math.abs(gl.getPixelRatio() - want) > 0.01) gl.setPixelRatio(want);
  });
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") Object.assign(window, { __tour: { store: useStore, rig: r, invalidate, cam, gl } });
  }, [r, invalidate, cam]);
  return <primitive object={ring} />;
}
