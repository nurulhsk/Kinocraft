import test from 'node:test';
import assert from 'node:assert/strict';
import { VECTOR_GRAPHICS, drawVectorMotion, vectorFlowAlpha, vectorMechanismTime, vectorStatusGlow, conveyorRollerAngle, soilRainDrop, SOIL_RAIN_SPEED, SOIL_RAIN_STREAK, SOIL_CLOUD_LEFT, SOIL_CLOUD_RIGHT, soilSurfaceY, soilTreeBase, SOIL_TREE_COUNT, portTruckWheelAngle, PORT_TRUCK_SPEED, PORT_TRUCK_WHEEL_RADIUS, portTruckX, PORT_TRUCK_WIDTH, PORT_TRUCK_TRAVEL, PORT_QUAY_TOP, PORT_TRUCK_Y, containerPortCranePose, PORT_CRANE_LEG_X, PORT_CRANE_LEG_WIDTH, assemblyBoxX, ASSEMBLY_BOX_WIDTH, ASSEMBLY_BOX_TRAVEL, ASSEMBLY_BOX_SPACING, ASSEMBLY_STATION_CENTRE, ASSEMBLY_CYCLE_SECONDS, ASSEMBLY_BOX_Y, ASSEMBLY_BOX_HEIGHT, ASSEMBLY_ROLLER_RADIUS, ASSEMBLY_ROLLER_CENTRE_Y, assemblyBoxDisplacement, assemblyRollerAngle, assemblyRobotPose, ASSEMBLY_GRIPPER_CLOSED, ASSEMBLY_GRIPPER_OPEN, ASSEMBLY_LID_HALF_WIDTH, bloodCapillaryDot, BLOOD_CAPILLARY_TOP, BLOOD_CAPILLARY_BOTTOM, BLOOD_CAPILLARY_SPEED, BLOOD_CAPILLARY_COUNT, POWER_TURBINE_HOUSING, POWER_TURBINE_CASING_PAD, POWER_TURBINE_ROTORS, waterAeratorAngle, waterAeratorBubble, WATER_AERATOR_RATE, WATER_BUBBLE_COUNT, WATER_BUBBLE_BOTTOM, WATER_BUBBLE_RISE } from './vectorMotion';

test('vector flow elements are invisible at the wrap, full through the middle', () => {
  assert.equal(vectorFlowAlpha(0), 0);
  assert.equal(vectorFlowAlpha(1), 0);
  assert.equal(vectorFlowAlpha(0.5), 1);
  assert.equal(vectorFlowAlpha(0.2), 1);
  assert.equal(vectorFlowAlpha(0.8), 1);
  // One 60fps frame either side of a wrap (fastest pipe rate ~0.75/s):
  // alpha barely moves, so the teleport back to the start is unseen.
  const step = 0.75 / 60;
  assert.ok(Math.abs(vectorFlowAlpha(step) - vectorFlowAlpha(1 - step)) < 0.01);
  assert.ok(vectorFlowAlpha(step) < 0.05);
  // Negative / large phases wrap the same way.
  assert.equal(vectorFlowAlpha(-0.5), 1);
  assert.ok(Math.abs(vectorFlowAlpha(7.04) - vectorFlowAlpha(0.04)) < 1e-9);
});

test('mechanism clock spins up from rest and never overspeeds', () => {
  assert.equal(vectorMechanismTime(0), 0);
  assert.equal(vectorMechanismTime(-2), 0);
  // First 60fps frame: raw mechanism time would advance a full 1/60s at
  // full speed; the spin-up clock barely moves, so rotors start from rest.
  assert.ok(vectorMechanismTime(1 / 60) < 0.0001, `first frame ${vectorMechanismTime(1 / 60)}`);
  // Rate (numeric derivative) rises monotonically 0 -> 1, never above 1.
  let prevRate = 0;
  for (let t = 0.01; t <= 2; t += 0.01) {
    const rate = (vectorMechanismTime(t) - vectorMechanismTime(t - 0.01)) / 0.01;
    assert.ok(rate >= prevRate - 1e-9, `rate fell at ${t}: ${prevRate} -> ${rate}`);
    assert.ok(rate <= 1 + 1e-9, `overspeed at ${t}: ${rate}`);
    prevRate = rate;
  }
  // End of ramp: half-ramp lag, then exact full rate with constant lag.
  assert.ok(Math.abs(vectorMechanismTime(0.9) - 0.45) < 1e-12);
  assert.ok(Math.abs(vectorMechanismTime(5) - 4.55) < 1e-12);
  assert.ok(Math.abs((vectorMechanismTime(5) - vectorMechanismTime(4)) - 1) < 1e-12);
  // Monotonic and never ahead of raw time.
  for (let t = 0; t <= 3; t += 1 / 60) {
    assert.ok(vectorMechanismTime(t) <= t + 1e-12);
    assert.ok(vectorMechanismTime(t + 1 / 60) >= vectorMechanismTime(t));
  }
});

test('assembly status lights crossfade instead of hard-swapping', () => {
  // Slot centres: exactly one light at full glow, the others dark.
  for (let i = 0; i < 3; i++) {
    const phase = (i + 0.5) / 3;
    assert.ok(Math.abs(vectorStatusGlow(phase, i) - 1) < 1e-12);
    assert.ok(Math.abs(vectorStatusGlow(phase, (i + 1) % 3)) < 1e-12);
  }
  // Slot boundary: outgoing and incoming both at half glow, no hard swap.
  assert.ok(Math.abs(vectorStatusGlow(1 / 3, 0) - 0.5) < 1e-12);
  assert.ok(Math.abs(vectorStatusGlow(1 / 3, 1) - 0.5) < 1e-12);
  // One 60fps frame at the status rate (0.5 cycles/s): glow step bounded,
  // where the old colour swap was a full 0 -> 1 jump in one frame.
  const step = 0.5 / 60;
  for (let phase = 0; phase < 1; phase += step) {
    for (let i = 0; i < 3; i++) {
      assert.ok(Math.abs(vectorStatusGlow(phase + step, i) - vectorStatusGlow(phase, i)) < 0.05);
    }
  }
});

test('every vector schematic actually masks its looping flow with the alpha ramp', () => {
  for (const [kind] of VECTOR_GRAPHICS) {
    const alphas: number[] = [];
    const ctx = new Proxy({ globalAlpha: 1 }, {
      get(o, k) { return k in o ? (o as any)[k] : () => {}; },
      set(o, k, v) { if (k === 'globalAlpha') alphas.push(v); (o as any)[k] = v; return true; },
    }) as unknown as CanvasRenderingContext2D;
    // Sample several scene times; at any moment some flow element is near
    // its wrap, so a masked schematic must draw at reduced alpha.
    for (const t of [0.3, 1.7, 4.2]) drawVectorMotion(ctx, kind, t, {});
    assert.ok(alphas.some(a => a < 0.5), `${kind} never fades flow at wrap`);
    assert.ok(alphas.every(a => a >= 0 && a <= 1), kind);
  }
});

test('conveyor rollers roll at load speed instead of slipping under it', () => {
  // Assembly boxes travel 240 units per cycle at 0.12 cycles per flow
  // second = 28.8 units/s; rollers (radius 5) used to spin at a flat
  // 4 rad/s = 20 units/s surface speed, so boxes slid 44% faster
  // than the rollers under them. Angle now derives from load travel.
  const surfaceSpeed = (conveyorRollerAngle(2, 240, .12, 5) - conveyorRollerAngle(1, 240, .12, 5)) * 5;
  assert.ok(Math.abs(surfaceSpeed - 28.8) < 1e-9, `roller surface ${surfaceSpeed} = box speed`);
  assert.equal(conveyorRollerAngle(0, 240, .12, 5), 0);
  assert.equal(conveyorRollerAngle(NaN, 240, .12, 5), 0);
  assert.equal(conveyorRollerAngle(1, 240, .12, 0), 0);
  // Wiring: first assembly roller spoke endpoint at t=2 sits at the
  // indexed-load angle (displacement/radius on the mechanism clock),
  // resting with the load during the dwell, not spinning flat.
  const segments: number[][][] = [];
  let pending: number[] | null = null;
  const ctx = new Proxy({ globalAlpha: 1 }, {
    get(o, k) {
      if (k in o) return (o as any)[k];
      return (...a: number[]) => {
        if (k === 'moveTo') pending = [a[0], a[1]];
        if (k === 'lineTo' && pending) { segments.push([pending, [a[0], a[1]]]); pending = [a[0], a[1]]; }
      };
    },
    set(o, k, v) { (o as any)[k] = v; return true; },
  }) as unknown as CanvasRenderingContext2D;
  drawVectorMotion(ctx, 'vm-assembly-robot', 2, {});
  const spoke = segments.find(([a]) => a[0] === 15 && a[1] === ASSEMBLY_ROLLER_CENTRE_Y);
  assert.ok(spoke, 'first roller spoke drawn');
  const angle = assemblyRollerAngle(vectorMechanismTime(2));
  assert.ok(Math.abs(spoke[1][0] - (15 + 4 * Math.cos(angle))) < 1e-9, `spoke x ${spoke[1][0]}`);
  assert.ok(Math.abs(spoke[1][1] - (ASSEMBLY_ROLLER_CENTRE_Y + 4 * Math.sin(angle))) < 1e-9, `spoke y ${spoke[1][1]}`);
});

test('soil-erosion rain falls at one speed over the whole slope', () => {
  // Old shared cycle rate over unequal falls: 22.6 units/s over the
  // high ground, 42.2 over the low. Every drop now falls at the
  // shipped speed, measured frame to frame at 60fps away from wraps.
  for (let i = 0; i < 20; i++) {
    for (let t = 0; t < 4; t += 1 / 60) {
      const a = soilRainDrop(i, t), b = soilRainDrop(i, t + 1 / 60);
      assert.ok(a.y >= 33 && a.y <= a.bottom, `drop ${i} in fall band`);
      if (b.q > a.q) assert.ok(Math.abs((b.y - a.y) * 60 - SOIL_RAIN_SPEED) < 1e-9,
        `drop ${i} speed ${(b.y - a.y) * 60}`);
    }
    // Invisible at cloud (q=0) and ground (q=1) wraps, full mid-fall.
    const fall = soilRainDrop(i, 0).bottom - 33;
    const at = (q: number) => soilRainDrop(i, (fall / SOIL_RAIN_SPEED) * (q - i / 20 + 1));
    assert.ok(Math.abs(at(0).alpha) < 1e-12, `drop ${i} cloud alpha`);
    assert.ok(Math.abs(at(0.5).alpha - 1) < 1e-12, `drop ${i} mid alpha`);
    assert.ok(at(0.999).alpha < 0.01, `drop ${i} ground alpha`);
    // Landing line is the drawn slope, not a straight approximation:
    // the old 74+(x-77)*.24 bottom left eight streaks ending up to
    // 4.7 units above the surface (fading in mid-air) and speared
    // the rest up to 6 units into the hillside.
    const d = soilRainDrop(i, 0);
    assert.ok(Math.abs(d.bottom - soilSurfaceY(d.x)) < 1e-9, `drop ${i} bottom on slope`);
    // Streak bottom touches the slope, never spears under it: the
    // fixed 5-unit streak below y crossed up to 2.2 units into the
    // hillside at alpha 0.73. Full streak mid-fall, shortening
    // over the last 5 units of fall as the drop lands.
    assert.equal(at(0.5).streak, SOIL_RAIN_STREAK, `drop ${i} full streak mid-fall`);
    for (let q = 0; q < 1; q += 0.001) {
      const s = at(q);
      assert.ok(s.y + s.streak <= s.bottom + 1e-9, `drop ${i} streak above slope at q=${q}`);
      assert.ok(s.streak >= 0 && s.streak <= SOIL_RAIN_STREAK, `drop ${i} streak bounded at q=${q}`);
    }
    assert.ok(Math.abs(at(0.999).y + at(0.999).streak - d.bottom) < 0.1, `drop ${i} streak lands on slope`);
  }
  // Surface anchors from the drawn polyline, interpolated between.
  assert.equal(soilSurfaceY(83), 75);
  assert.equal(soilSurfaceY(134), 94);
  assert.equal(soilSurfaceY(190), 111);
  assert.ok(Math.abs(soilSurfaceY(157) - (94 + 23 * 17 / 56)) < 1e-9);
  assert.equal(soilSurfaceY(0), 74);
  assert.equal(soilSurfaceY(240), 112);
  // Rain falls from the drawn cloud: columns used to span x=77..226
  // against a cloud at x=80..190, so seven of twenty rained out of
  // clear sky over the bare right slope. Every column now sits
  // under the cloud, all twenty distinct.
  const columns = Array.from({ length: 20 }, (_, i) => soilRainDrop(i, 0).x);
  for (const x of columns) assert.ok(x >= SOIL_CLOUD_LEFT && x <= SOIL_CLOUD_RIGHT, `column ${x} under cloud`);
  assert.equal(new Set(columns).size, 20, 'twenty distinct rain columns');
  // Wiring: painter streaks are vertical segments at helper positions.
  const segments: number[][][] = [];
  const arcs: number[][] = [];
  let pending: number[] | null = null;
  const ctx = new Proxy({ globalAlpha: 1 }, {
    get(o, k) {
      if (k in o) return (o as any)[k];
      return (...a: number[]) => {
        if (k === 'moveTo') pending = [a[0], a[1]];
        if (k === 'lineTo' && pending) { segments.push([pending, [a[0], a[1]]]); pending = [a[0], a[1]]; }
        if (k === 'arc') arcs.push([a[0], a[1], a[2]]);
      };
    },
    set(o, k, v) { (o as any)[k] = v; return true; },
  }) as unknown as CanvasRenderingContext2D;
  drawVectorMotion(ctx, 'vm-soil-erosion', 1.3, {});
  // The drawn cloud itself spans exactly the constants the rain
  // columns are bounded by: five r=15 puffs, left edge to right edge.
  const puffs = arcs.filter(([, y, r]) => r === 15 && y <= 27);
  assert.equal(puffs.length, 5, 'five cloud puffs drawn');
  assert.equal(Math.min(...puffs.map(([x, , r]) => x - r)), SOIL_CLOUD_LEFT);
  assert.equal(Math.max(...puffs.map(([x, , r]) => x + r)), SOIL_CLOUD_RIGHT);
  for (let i = 0; i < 20; i++) {
    const d = soilRainDrop(i, 1.3);
    assert.ok(segments.some(([a, b]) => Math.abs(a[0] - d.x) < 1e-9 && Math.abs(a[1] - d.y) < 1e-9
      && Math.abs(b[0] - d.x) < 1e-9 && Math.abs(b[1] - (d.y + d.streak)) < 1e-9), `drop ${i} streak drawn`);
  }
});

test('container-port truck wheels roll at truck speed instead of sliding', () => {
  // Truck travels 75 units/cycle at 0.14 cycles/flow-second = 10.5
  // units/s; wheels were concentric circles with no rotation at all.
  // Rim surface speed (angular rate x radius) now equals truck speed
  // at every 60fps step, including across the travel wrap.
  for (let t = 0; t < 20; t += 1 / 60) {
    const rim = (portTruckWheelAngle(t + 1 / 60) - portTruckWheelAngle(t)) * 60 * PORT_TRUCK_WHEEL_RADIUS;
    assert.ok(Math.abs(rim - PORT_TRUCK_SPEED) < 1e-9, `rim speed ${rim} at ${t}`);
  }
  assert.equal(portTruckWheelAngle(0), 0);
  assert.equal(portTruckWheelAngle(NaN), 0);
  // The truck used to fade in at x=145..152 fully inside the frame
  // (alpha 0.5 at x~149) and fade out from x=212.5 with 27 units
  // still visible — a solid truck as a ghost. Travel is now
  // offscreen-to-offscreen at the same speed: wrap only where the
  // whole 39-wide truck is out of frame, speed never changes.
  assert.equal(portTruckX(0), -PORT_TRUCK_WIDTH);
  assert.ok(Math.abs(portTruckX(PORT_TRUCK_TRAVEL / PORT_TRUCK_SPEED) + PORT_TRUCK_WIDTH) < 1e-9);
  for (let t = 0; t < 60; t += 1 / 60) {
    const dx = portTruckX(t + 1 / 60) - portTruckX(t);
    if (dx > 0) assert.ok(Math.abs(dx * 60 - PORT_TRUCK_SPEED) < 1e-9, `truck speed at ${t}`);
    else assert.ok(portTruckX(t) >= 240 - PORT_TRUCK_SPEED / 60 && portTruckX(t + 1 / 60) <= -PORT_TRUCK_WIDTH + PORT_TRUCK_SPEED / 60,
      `wrap visible at ${t}: ${portTruckX(t)} -> ${portTruckX(t + 1 / 60)}`);
  }
  // Stance: wheel centres used to sit at y=130, exactly on the quay
  // top, burying the lower half of every wheel in the quay. Wheel
  // bottoms now rest exactly on the quay surface and the body
  // clears it, with travel/speed/wrap above unchanged.
  assert.equal(PORT_TRUCK_Y + 13 + PORT_TRUCK_WHEEL_RADIUS, PORT_QUAY_TOP);
  assert.ok(PORT_TRUCK_Y + 12 < PORT_QUAY_TOP, 'truck body clears the quay');
  // Wiring: choose t so the truck sits at x=166, first wheel centre
  // (172,126); its spoke endpoints sit at the derived angle,
  // proving the painter rolls the wheel it draws, opaque, and the
  // body/quay rects sit at the stance constants.
  const segments: number[][][] = [];
  const rects: number[][] = [];
  let pending: number[] | null = null;
  const ctx = new Proxy({ globalAlpha: 1 }, {
    get(o, k) {
      if (k in o) return (o as any)[k];
      return (...a: number[]) => {
        if (k === 'moveTo') pending = [a[0], a[1]];
        if (k === 'lineTo' && pending) { segments.push([pending, [a[0], a[1]]]); pending = [a[0], a[1]]; }
        if (k === 'fillRect') rects.push(a);
      };
    },
    set(o, k, v) { (o as any)[k] = v; return true; },
  }) as unknown as CanvasRenderingContext2D;
  const truckT = (166 + PORT_TRUCK_WIDTH) / PORT_TRUCK_SPEED;
  drawVectorMotion(ctx, 'vm-container-port', truckT, {});
  const angle = portTruckWheelAngle(truckT);
  const wheelCentreY = PORT_QUAY_TOP - PORT_TRUCK_WHEEL_RADIUS;
  const spoke = segments.find(([a, b]) =>
    Math.abs((a[0] + b[0]) / 2 - 172) < 1e-9 && Math.abs((a[1] + b[1]) / 2 - wheelCentreY) < 1e-9
    && Math.abs(Math.hypot(b[0] - a[0], b[1] - a[1]) - 6) < 1e-9);
  assert.ok(spoke, 'first truck wheel spoke drawn');
  assert.ok(Math.abs(spoke[1][0] - (172 + 3 * Math.cos(angle))) < 1e-9, `spoke x ${spoke[1][0]}`);
  assert.ok(Math.abs(spoke[1][1] - (wheelCentreY + 3 * Math.sin(angle))) < 1e-9, `spoke y ${spoke[1][1]}`);
  assert.ok(rects.some(([x, y, w, h]) => x === 166 && y === PORT_TRUCK_Y && w === 27 && h === 12),
    'truck body drawn at stance height');
  assert.ok(rects.some(([x, y, w, h]) => x === 0 && y === PORT_QUAY_TOP && w === 240 && h === 14),
    'quay drawn at the surface the wheels rest on');
});

test('container-port crane travels between its gantry legs, never through them', () => {
  // Old trolley travel 112..186 put the 32-wide container's left edge
  // at 96, straight through the left leg (x=105..112): up to 98 sq
  // units of overlap for ~29% of every cycle, trolley included.
  // Travel is now bounded so trolley and container clear both legs
  // at every 60fps frame, at any intensity.
  const overlaps = (x: number, w: number, leg: number) =>
    Math.min(x + w, leg + PORT_CRANE_LEG_WIDTH) - Math.max(x, leg) > 0;
  for (const intensity of [0, 0.5, 1]) {
    for (let m = 0; m < 20; m += 1 / 60) {
      const { trolley, container } = containerPortCranePose(m, intensity);
      for (const leg of PORT_CRANE_LEG_X) {
        assert.ok(!overlaps(container.x, container.w, leg),
          `container x=${container.x} hits leg ${leg} at m=${m}`);
        assert.ok(!overlaps(trolley - 9, 18, leg),
          `trolley x=${trolley - 9} hits leg ${leg} at m=${m}`);
      }
      // Container stays above the truck lane (y=113) and clear of
      // the ship stack (right edge 102).
      assert.ok(container.y + container.h <= 107, `container bottom ${container.y + container.h}`);
      // Sway eats into the old 114..202 box but never reaches a leg:
      // left leg ends at 112, right leg starts at 205.
      assert.ok(container.x > 112 && container.x + container.w < 205,
        `container ${container.x}..${container.x + container.w} at m=${m}`);
    }
  }
  // Travel extremes exact: wave trough/peak of the 0.16 cycles/s run.
  assert.ok(Math.abs(containerPortCranePose(4.6875).trolley - 130) < 1e-9);
  assert.ok(Math.abs(containerPortCranePose(1.5625).trolley - 186) < 1e-9);
  assert.equal(containerPortCranePose(NaN).trolley, containerPortCranePose(0).trolley);
  // Wiring: painter draws the container rect at the helper pose
  // (t chosen so mechanism time sits at the travel peak).
  const rects: number[][] = [];
  const ctx = new Proxy({ globalAlpha: 1 }, {
    get(o, k) {
      if (k in o) return (o as any)[k];
      return (...a: number[]) => { if (k === 'fillRect') rects.push(a); };
    },
    set(o, k, v) { (o as any)[k] = v; return true; },
  }) as unknown as CanvasRenderingContext2D;
  const t = 1.5625 + 0.45; // mechanism clock lag after spin-up ramp
  drawVectorMotion(ctx, 'vm-container-port', t, {});
  const { container } = containerPortCranePose(vectorMechanismTime(t), 1);
  assert.ok(rects.some(([x, y, w, h]) =>
    Math.abs(x - container.x) < 1e-9 && Math.abs(y - container.y) < 1e-9
    && w === container.w && h === container.h),
    `container rect drawn at ${container.x},${container.y}`);
});

test('container-port load sways outward at travel extremes, cables stay attached', () => {
  // Trolley 158+28*sin(w*m) accelerates toward centre hardest at the
  // extremes; a cable-hung load lags outward there and hangs true at
  // centre. Old pose tracked the trolley exactly, cables vertical.
  const right = containerPortCranePose(1.5625); // trolley peak 186
  const left = containerPortCranePose(4.6875); // trolley trough 130
  assert.ok(right.sway > 1.2 && right.sway < 1.3, `right sway ${right.sway}`);
  assert.ok(left.sway < -1.2 && left.sway > -1.3, `left sway ${left.sway}`);
  assert.ok(Math.abs(containerPortCranePose(0).sway) < 1e-12);
  assert.ok(Math.abs(containerPortCranePose(3.125).sway) < 1e-9);
  // Longer cable (intensity raises the drop) sways more at same phase.
  assert.ok(Math.abs(containerPortCranePose(1, 1).sway)
    > Math.abs(containerPortCranePose(1, 0).sway));
  // Cable length exact on the arc, sway continuous frame to frame,
  // and bounded so the legs stay clear (checked in the travel test).
  let prev = containerPortCranePose(0).sway;
  for (let m = 1 / 60; m < 20; m += 1 / 60) {
    const pose = containerPortCranePose(m);
    const dy = pose.container.y - 43;
    assert.ok(Math.abs(dy * dy + pose.sway * pose.sway - pose.drop * pose.drop) < 1e-9,
      `cable length at m=${m}`);
    assert.ok(Math.abs(pose.sway) < 1.5, `sway bound ${pose.sway} at m=${m}`);
    assert.ok(Math.abs(pose.sway - prev) < 0.05, `sway step at m=${m}`);
    prev = pose.sway;
  }
  // Wiring: painter cables run trolley -> swayed container top, not
  // straight down from the trolley.
  const lines: number[][][] = [];
  let current: number[][] = [];
  const ctx = new Proxy({ globalAlpha: 1 }, {
    get(o, k) {
      if (k in o) return (o as any)[k];
      return (...a: number[]) => {
        if (k === 'beginPath') current = [];
        if (k === 'moveTo' || k === 'lineTo') current.push(a);
        if (k === 'stroke') lines.push(current);
      };
    },
    set(o, k, v) { (o as any)[k] = v; return true; },
  }) as unknown as CanvasRenderingContext2D;
  const t = 1.5625 + 0.45; // mechanism time at the travel peak
  drawVectorMotion(ctx, 'vm-container-port', t, {});
  const pose = containerPortCranePose(vectorMechanismTime(t), 1);
  const cx = pose.container.x + 16;
  assert.ok(Math.abs(pose.sway) > 1);
  assert.ok(lines.some((pts) => pts.length === 4
    && Math.abs(pts[0][0] - (pose.trolley - 6)) < 1e-9 && pts[0][1] === 43
    && Math.abs(pts[1][0] - (cx - 6)) < 1e-9
    && Math.abs(pts[1][1] - pose.container.y) < 1e-9
    && Math.abs(pts[2][0] - (cx + 6)) < 1e-9),
    'cable polyline lands on the swayed container');
});

test('assembly conveyor indexes one box per arm cycle and dwells at the station', () => {
  // Boxes used to run continuously at 28.8 units/s on the flow clock
  // while the arm grasped on its 4.49s mechanism cycle: at successive
  // bottom-of-stroke moments the nearest box centre sat 19.2, 9.4,
  // 14.7, 13.9, 10.2, 18.4 units from the wrist, so the gripper
  // closed on air or a lid edge every cycle. Now one box is centred
  // exactly under the wrist at every grasp, for six cycles.
  const period = ASSEMBLY_CYCLE_SECONDS;
  for (let cycle = 0; cycle < 6; cycle++) {
    const m = (cycle + 0.198) * period;
    const wrist = assemblyRobotPose(m).wrist;
    const centres = [0, 1, 2, 3, 4].map(i => assemblyBoxX(i, m) + ASSEMBLY_BOX_WIDTH / 2);
    const nearest = Math.min(...centres.map(c => Math.abs(c - wrist[0])));
    assert.ok(nearest < 0.05, `cycle ${cycle} nearest box centre ${nearest} from wrist`);
    assert.ok(Math.abs(ASSEMBLY_STATION_CENTRE - wrist[0]) < 0.05, 'station is the wrist x');
  }
  // Dwell: displacement is flat from phase .95 through the next
  // cycle's release (.60) — descent, grasp, lift, release all meet
  // a still box — and steps exactly one spacing in .60-.95 with
  // zero velocity at both joins (60fps steps bounded, no teleport).
  for (let cycle = 0; cycle < 3; cycle++) {
    const dwell = assemblyBoxDisplacement((cycle + 0.198) * period);
    for (const phase of [0.05, 0.198, 0.35, 0.45, 0.60]) {
      const m = (cycle + phase) * period;
      assert.ok(Math.abs(assemblyBoxDisplacement(m) - dwell) < 1e-9,
        `dwell phase ${phase} cycle ${cycle}`);
    }
    if (cycle > 0) {
      assert.ok(Math.abs(assemblyBoxDisplacement((cycle - 1 + 0.95) * period) - dwell) < 1e-9,
        `dwell already set at previous index end, cycle ${cycle}`);
    }
    const stepped = assemblyBoxDisplacement((cycle + 0.95) * period)
      - assemblyBoxDisplacement((cycle + 0.60) * period);
    assert.ok(Math.abs(stepped - ASSEMBLY_BOX_SPACING) < 1e-9, `one spacing per cycle: ${stepped}`);
  }
  let prev = assemblyBoxDisplacement(0);
  for (let m = 1 / 60; m < 20; m += 1 / 60) {
    const d = assemblyBoxDisplacement(m);
    assert.ok(d >= prev, 'displacement never reverses');
    assert.ok((d - prev) * 60 < 55, `index speed bounded at m=${m}: ${(d - prev) * 60}`);
    prev = d;
  }
  // Rollers rest during the dwell and roll by displacement/radius
  // while indexing, so surface and load speeds match throughout.
  assert.equal(assemblyRollerAngle(0.198 * period), assemblyRollerAngle(0.45 * period));
  assert.ok(Math.abs((assemblyRollerAngle(0.95 * period) - assemblyRollerAngle(0.60 * period)) * 5
    - ASSEMBLY_BOX_SPACING) < 1e-9, 'roller surface travels one spacing');
  // Spacing stays travel/5 and every box stays in the offscreen-to-
  // offscreen travel range, opaque, wrap hidden at both ends.
  for (let i = 0; i < 5; i++) {
    for (let m = 0; m < 20; m += 1 / 60) {
      const a = assemblyBoxX(i, m);
      assert.ok(a >= -ASSEMBLY_BOX_WIDTH && a < 240, `box ${i} in travel range`);
    }
    const gap = ((assemblyBoxX(i + 1, 3) - assemblyBoxX(i, 3)) % ASSEMBLY_BOX_TRAVEL
      + ASSEMBLY_BOX_TRAVEL) % ASSEMBLY_BOX_TRAVEL;
    assert.ok(Math.abs(gap - ASSEMBLY_BOX_TRAVEL / 5) < 1e-9, `spacing ${gap}`);
  }
  // Wiring: painter draws every box at the helper x (mechanism
  // clock) with alpha 1, including the one just entering the frame.
  const rects: { x: number; y: number; w: number; h: number; alpha: number }[] = [];
  const ctx = new Proxy({ globalAlpha: 1 }, {
    get(o, k) {
      if (k in o) return (o as any)[k];
      return (...a: number[]) => {
        if (k === 'fillRect') rects.push({ x: a[0], y: a[1], w: a[2], h: a[3], alpha: (o as any).globalAlpha });
      };
    },
    set(o, k, v) { (o as any)[k] = v; return true; },
  }) as unknown as CanvasRenderingContext2D;
  drawVectorMotion(ctx, 'vm-assembly-robot', 0.4, {});
  const boxes = rects.filter(r => r.y === 109 && r.w === ASSEMBLY_BOX_WIDTH && r.h === 14);
  assert.equal(boxes.length, 5);
  for (let i = 0; i < 5; i++) {
    assert.ok(Math.abs(boxes[i].x - assemblyBoxX(i, vectorMechanismTime(0.4))) < 1e-9, `box ${i} x ${boxes[i].x}`);
    assert.equal(boxes[i].alpha, 1, `box ${i} opaque`);
  }
});

test('assembly gripper grasps at the bottom of the arm stroke, every cycle', () => {
  // Arm period 2*pi/1.4 ~ 4.49s; wrist lowest at phase 0.198,
  // highest at 0.604. Old gap wave(m*.45) ran on a 2.22s clock, so
  // gap at successive bottom moments drifted 7.97, 7.71, 7.43...
  // nearly open where it should grasp.
  const period = 2 * Math.PI / 1.4;
  const at = (phase: number, cycle = 0) => assemblyRobotPose((cycle + phase) * period);
  for (let cycle = 0; cycle < 5; cycle++) {
    assert.ok(Math.abs(at(0.198, cycle).gap - ASSEMBLY_GRIPPER_CLOSED) < 0.01,
      `closed at bottom, cycle ${cycle}: ${at(0.198, cycle).gap}`);
    assert.ok(Math.abs(at(0.604, cycle).gap - ASSEMBLY_GRIPPER_OPEN) < 0.01,
      `open at top, cycle ${cycle}: ${at(0.604, cycle).gap}`);
  }
  // Held shut through the whole lift, open through the descent.
  for (const phase of [0.25, 0.35, 0.44]) {
    assert.equal(at(phase).gap, ASSEMBLY_GRIPPER_CLOSED, `lift phase ${phase}`);
  }
  for (const phase of [0.7, 0.85, 0.95, 0.05]) {
    assert.equal(at(phase).gap, ASSEMBLY_GRIPPER_OPEN, `descent phase ${phase}`);
  }
  // Wrist really is lowest/highest where the schedule assumes, and
  // gap never teleports frame to frame at 60fps.
  assert.ok(at(0.198).wrist[1] > at(0.604).wrist[1] + 50);
  let prev = assemblyRobotPose(0).gap;
  for (let m = 1 / 60; m < 20; m += 1 / 60) {
    const { gap } = assemblyRobotPose(m);
    assert.ok(gap >= ASSEMBLY_GRIPPER_CLOSED && gap <= ASSEMBLY_GRIPPER_OPEN);
    assert.ok(Math.abs(gap - prev) < 0.2, `gap step at m=${m}`);
    prev = gap;
  }
  // Finger geometry fits the station box: closed gap frames the
  // 15-wide lid (half 7.5) instead of driving through it (old
  // closed gap 4), and finger tips (wrist+11) end level with the
  // box top y109 at the bottom of the stroke, not 3 units inside
  // the body (old wrist+14 = y112).
  assert.ok(ASSEMBLY_GRIPPER_CLOSED > ASSEMBLY_LID_HALF_WIDTH,
    `closed gap ${ASSEMBLY_GRIPPER_CLOSED} clears lid half ${ASSEMBLY_LID_HALF_WIDTH}`);
  assert.ok(ASSEMBLY_GRIPPER_OPEN > ASSEMBLY_GRIPPER_CLOSED);
  assert.ok(Math.abs(at(0.198).wrist[1] + 11 - 109) < 0.1,
    `finger tip y ${at(0.198).wrist[1] + 11} at box top`);
  // Intensity 0 freezes the arm and the gripper shut, as before.
  assert.equal(assemblyRobotPose(3, 0).gap, ASSEMBLY_GRIPPER_CLOSED);
  // Wiring: painter gripper fingers sit at wrist +/- helper gap.
  const lines: number[][][] = [];
  let current: number[][] = [];
  const ctx = new Proxy({ globalAlpha: 1 }, {
    get(o, k) {
      if (k in o) return (o as any)[k];
      return (...a: number[]) => {
        if (k === 'beginPath') current = [];
        if (k === 'moveTo' || k === 'lineTo') current.push(a);
        if (k === 'stroke') lines.push(current);
      };
    },
    set(o, k, v) { (o as any)[k] = v; return true; },
  }) as unknown as CanvasRenderingContext2D;
  const t = 0.198 * period + 0.45; // mechanism time at bottom of stroke
  drawVectorMotion(ctx, 'vm-assembly-robot', t, {});
  const pose = assemblyRobotPose(vectorMechanismTime(t), 1);
  assert.ok(Math.abs(pose.gap - ASSEMBLY_GRIPPER_CLOSED) < 0.01);
  assert.ok(lines.some((pts) => pts.length === 4
    && Math.abs(pts[0][0] - (pose.wrist[0] - pose.gap)) < 1e-9
    && Math.abs(pts[0][1] - (pose.wrist[1] + 11)) < 1e-9
    && Math.abs(pts[3][0] - (pose.wrist[0] + pose.gap)) < 1e-9),
    'gripper polyline at helper wrist/gap');
});

test('blood capillary dots descend artery to vein instead of sloshing sideways', () => {
  // Arterial route ends at the top of each side vessel, venous route
  // starts at the bottom; old dots held fixed y=64..112 and only
  // oscillated x +/-5, so nothing travelled through the bed.
  const span = BLOOD_CAPILLARY_BOTTOM - BLOOD_CAPILLARY_TOP;
  for (let i = 0; i < BLOOD_CAPILLARY_COUNT; i++) {
    // Steady descent at the shipped speed, frame to frame at 60fps
    // away from the wrap; x offset fixed inside the 8-wide vessel.
    for (let t = 0; t < 6; t += 1 / 60) {
      const a = bloodCapillaryDot(i, t), b = bloodCapillaryDot(i, t + 1 / 60);
      assert.ok(Math.abs(a.xOffset) + 1.6 <= 4, `dot ${i} inside vessel`);
      assert.equal(b.xOffset, a.xOffset);
      if (b.q > a.q) {
        assert.ok(Math.abs((b.y - a.y) * 60 - BLOOD_CAPILLARY_SPEED) < 1e-9,
          `dot ${i} descent ${(b.y - a.y) * 60} at t=${t}`);
      } else {
        // Wrap: dot is back at the top, invisible at both ends.
        assert.ok(a.alpha < 0.05 && b.alpha < 0.05, `wrap masked dot ${i} t=${t}`);
        assert.ok(b.y < a.y);
      }
      assert.ok(a.y >= BLOOD_CAPILLARY_TOP && a.y <= BLOOD_CAPILLARY_BOTTOM);
    }
    // Full traverse takes span/speed seconds (old peak sideways
    // speed 15 units/s, now pointed the way blood actually goes).
    const start = bloodCapillaryDot(i, 0);
    const later = bloodCapillaryDot(i, span / BLOOD_CAPILLARY_SPEED);
    assert.ok(Math.abs(later.y - start.y) < 1e-9, `dot ${i} full cycle`);
  }
  // Five dots evenly spaced down the bed at any instant.
  const ys = Array.from({ length: BLOOD_CAPILLARY_COUNT }, (_, i) => bloodCapillaryDot(i, 1.3).y)
    .sort((a, b) => a - b);
  for (let i = 1; i < ys.length; i++) {
    assert.ok(Math.abs(ys[i] - ys[i - 1] - span / BLOOD_CAPILLARY_COUNT) < 1e-9, 'even spacing');
  }
  // Wiring: painter draws 5 capillary dots per side vessel at the
  // helper positions (r=1.6 arcs near x=35 and x=205).
  const arcs: { x: number; y: number; r: number; alpha: number }[] = [];
  const alphaStack: number[] = [];
  const ctx = new Proxy({ globalAlpha: 1 }, {
    get(o, k) {
      if (k in o) return (o as any)[k];
      return (...a: number[]) => {
        if (k === 'save') alphaStack.push((o as any).globalAlpha);
        if (k === 'restore') (o as any).globalAlpha = alphaStack.pop() ?? 1;
        if (k === 'arc') arcs.push({ x: a[0], y: a[1], r: a[2], alpha: (o as any).globalAlpha });
      };
    },
    set(o, k, v) { (o as any)[k] = v; return true; },
  }) as unknown as CanvasRenderingContext2D;
  drawVectorMotion(ctx, 'vm-blood-circulation', 1.3, {});
  for (const vx of [35, 205]) {
    const dots = arcs.filter(d => d.r === 1.6 && Math.abs(d.x - vx) <= 2);
    assert.equal(dots.length, BLOOD_CAPILLARY_COUNT, `capillary dots at x=${vx}`);
    for (let i = 0; i < BLOOD_CAPILLARY_COUNT; i++) {
      const want = bloodCapillaryDot(i, 1.3);
      assert.ok(dots.some(d => Math.abs(d.x - (vx + want.xOffset)) < 1e-9
        && Math.abs(d.y - want.y) < 1e-9
        && Math.abs(d.alpha - want.alpha) < 1e-9), `dot ${i} at x=${vx} helper pose`);
    }
  }
});

test('soil-erosion trees stand on the slope surface, not buried or hovering', () => {
  // Old bases y=74-sin(i*.8)*10: tree 0 ended 3.55 under the
  // surface, tree 3 hovered 1.42 above it. Base now equals the
  // surface the rain lands on, at every tree.
  for (let i = 0; i < SOIL_TREE_COUNT; i++) {
    const base = soilTreeBase(i);
    assert.equal(base.x, 13 + i * 17);
    assert.ok(Math.abs(base.y - soilSurfaceY(base.x)) < 1e-9, `tree ${i} grounded`);
  }
  assert.deepEqual(soilTreeBase(SOIL_TREE_COUNT), soilTreeBase(0));
  // Wiring: painter trunk rects end exactly at the helper base
  // (rect y+18) and canopies sit 22 above it.
  const rects: number[][] = [], arcs: number[][] = [];
  const ctx = new Proxy({ globalAlpha: 1 }, {
    get(o, k) {
      if (k in o) return (o as any)[k];
      return (...a: number[]) => {
        if (k === 'fillRect') rects.push(a);
        if (k === 'arc') arcs.push(a);
      };
    },
    set(o, k, v) { (o as any)[k] = v; return true; },
  }) as unknown as CanvasRenderingContext2D;
  drawVectorMotion(ctx, 'vm-soil-erosion', 1.3, {});
  for (let i = 0; i < SOIL_TREE_COUNT; i++) {
    const { x, y } = soilTreeBase(i);
    assert.ok(rects.some(r => r[0] === x - 2 && Math.abs(r[1] + r[3] - y) < 1e-9 && r[2] === 4),
      `trunk ${i} ends on surface`);
    assert.ok(arcs.some(a => a[0] === x && Math.abs(a[1] - (y - 22)) < 1e-9 && a[2] === 10),
      `canopy ${i} above grounded trunk`);
  }
});

test('power-station turbine stages clear each other and their housing', () => {
  // Old stages x=112 r=18 and x=139 r=12: centres 27 apart against
  // blade radii summing to 30, so blade polygons interpenetrated
  // in ~28% of sampled frames, the second casing disc clipped the
  // first stage's blade tips, and the first casing stuck out of
  // the housing. Blade and casing discs are now disjoint and the
  // casings sit inside the housing, so no angle can collide.
  const [a, b] = POWER_TURBINE_ROTORS;
  const centreGap = Math.hypot(b.x - a.x, b.y - a.y);
  assert.ok(centreGap > a.r + b.r, `blade discs clear: ${centreGap} vs ${a.r + b.r}`);
  assert.ok(centreGap > a.r + b.r + 2 * POWER_TURBINE_CASING_PAD,
    `casing discs clear: ${centreGap} vs ${a.r + b.r + 2 * POWER_TURBINE_CASING_PAD}`);
  for (const stage of POWER_TURBINE_ROTORS) {
    const casing = stage.r + POWER_TURBINE_CASING_PAD;
    assert.ok(stage.x - casing >= POWER_TURBINE_HOUSING.x, 'casing inside housing left');
    assert.ok(stage.x + casing <= POWER_TURBINE_HOUSING.x + POWER_TURBINE_HOUSING.w,
      'casing inside housing right');
    assert.ok(stage.y - casing >= POWER_TURBINE_HOUSING.y, 'casing inside housing top');
    assert.ok(stage.y + casing <= POWER_TURBINE_HOUSING.y + POWER_TURBINE_HOUSING.h,
      'casing inside housing bottom');
  }
  // Spin rates unchanged from the shipped graphic.
  assert.deepEqual(POWER_TURBINE_ROTORS.map(s => s.rate), [4, 5]);
  // Wiring: painter draws the housing rect and each stage's casing
  // and blade-outline arcs at the constants, not the old geometry.
  const rects: number[][] = [], arcs: number[][] = [];
  const ctx = new Proxy({ globalAlpha: 1 }, {
    get(o, k) {
      if (k in o) return (o as any)[k];
      return (...args: number[]) => {
        if (k === 'fillRect') rects.push(args);
        if (k === 'arc') arcs.push(args);
      };
    },
    set(o, k, v) { (o as any)[k] = v; return true; },
  }) as unknown as CanvasRenderingContext2D;
  drawVectorMotion(ctx, 'vm-power-station', 1.3, {});
  assert.ok(rects.some(r => r[0] === POWER_TURBINE_HOUSING.x && r[1] === POWER_TURBINE_HOUSING.y
    && r[2] === POWER_TURBINE_HOUSING.w && r[3] === POWER_TURBINE_HOUSING.h),
    'housing drawn at constants');
  for (const stage of POWER_TURBINE_ROTORS) {
    assert.ok(arcs.some(([x, y, r]) => x === stage.x && y === stage.y
      && r === stage.r + POWER_TURBINE_CASING_PAD), `casing arc at ${stage.x}`);
    assert.ok(arcs.some(([x, y, r]) => x === stage.x && y === stage.y && r === stage.r),
      `blade outline arc at ${stage.x}`);
  }
  assert.ok(!arcs.some(([x, y, r]) => x === 139 && y === 93 && r === 15),
    'old overlapping second casing gone');
});

test('assembly boxes rest on their rollers instead of hovering', () => {
  // Box bottom 109+14=123; roller centres used to sit at y=130
  // (radius 5, tops at 125), so every box floated 2 units above
  // the rollers carrying it. Centre now derives from the box.
  assert.equal(ASSEMBLY_ROLLER_CENTRE_Y - ASSEMBLY_ROLLER_RADIUS,
    ASSEMBLY_BOX_Y + ASSEMBLY_BOX_HEIGHT, 'roller top touches box bottom');
  assert.ok(ASSEMBLY_ROLLER_CENTRE_Y + ASSEMBLY_ROLLER_RADIUS <= 136,
    'roller bottom inside conveyor frame');
  // Wiring: painter draws 12 roller outlines at the derived centre
  // and boxes at the derived top, so the contact holds in the frame.
  const arcs: number[][] = []; const rects: number[][] = [];
  const ctx = new Proxy({ globalAlpha: 1 }, {
    get(o, k) {
      if (k in o) return (o as any)[k];
      return (...a: number[]) => {
        if (k === 'arc') arcs.push(a);
        if (k === 'fillRect') rects.push(a);
      };
    },
    set(o, k, v) { (o as any)[k] = v; return true; },
  }) as unknown as CanvasRenderingContext2D;
  drawVectorMotion(ctx, 'vm-assembly-robot', 0.4, {});
  const rollers = arcs.filter(a => a[1] === ASSEMBLY_ROLLER_CENTRE_Y && a[2] === ASSEMBLY_ROLLER_RADIUS);
  assert.equal(rollers.length, 12, 'twelve rollers at derived centre');
  assert.ok(!arcs.some(a => a[1] === 130 && a[2] === 5), 'old hovering roller row gone');
  const boxes = rects.filter(r => r[1] === ASSEMBLY_BOX_Y && r[2] === ASSEMBLY_BOX_WIDTH && r[3] === ASSEMBLY_BOX_HEIGHT);
  assert.equal(boxes.length, 5, 'five boxes at derived top');
});

test('water-treatment aerator and bubbles honour intensity', () => {
  // Rotor: half intensity is the half-speed aerator, zero stops it,
  // intensity 1 keeps the shipped 3 rad per mechanism second.
  assert.equal(waterAeratorAngle(2, 1), 2 * WATER_AERATOR_RATE);
  assert.equal(waterAeratorAngle(2, 0.5), waterAeratorAngle(2, 1) / 2);
  assert.equal(waterAeratorAngle(2, 0), 0);
  assert.equal(waterAeratorAngle(2), waterAeratorAngle(2, 1));
  // Bubbles rise on the same intensity clock: in one flow second a
  // bubble climbs half as far at half intensity, and at zero the
  // column freezes distributed instead of rising from a stopped rotor.
  const climb = (k: number) => {
    const a = waterAeratorBubble(0, 0.1, k), b = waterAeratorBubble(0, 0.6, k);
    return a.y - b.y;
  };
  assert.ok(Math.abs(climb(1) - 0.5 * 0.7 * WATER_BUBBLE_RISE) < 1e-9, `full climb ${climb(1)}`);
  assert.ok(Math.abs(climb(0.5) - climb(1) / 2) < 1e-9, `half climb ${climb(0.5)}`);
  assert.equal(climb(0), 0);
  for (let i = 0; i < WATER_BUBBLE_COUNT; i++) {
    const frozen = waterAeratorBubble(i, 5, 0);
    assert.equal(frozen.q, i / WATER_BUBBLE_COUNT, 'zero intensity freezes distributed');
    // Columns stay inside the aeration tank water (x 92..148) and the
    // bubble stays under the surface (83) even at full growth.
    for (const f of [0, 0.37, 1.9, 4.2]) {
      const b = waterAeratorBubble(i, f, 1);
      assert.ok(b.x - b.r >= 92 && b.x + b.r <= 148, `bubble ${i} x ${b.x} r ${b.r}`);
      assert.ok(b.y - b.r >= 83, `bubble ${i} top ${b.y - b.r}`);
      assert.ok(b.y <= WATER_BUBBLE_BOTTOM, `bubble ${i} y ${b.y}`);
      assert.ok(b.alpha >= 0 && b.alpha <= 1);
    }
  }
  // Wiring: the painter's bubble outlines move with intensity, so the
  // graphic no longer renders byte-identical at 0 and 1.
  const bubbleArcs = (k: number) => {
    const arcs: number[][] = [];
    const ctx = new Proxy({ globalAlpha: 1 }, {
      get(o, key) {
        if (key in o) return (o as any)[key];
        return (...a: number[]) => { if (key === 'arc') arcs.push(a); };
      },
      set(o, key, v) { (o as any)[key] = v; return true; },
    }) as unknown as CanvasRenderingContext2D;
    drawVectorMotion(ctx, 'vm-water-treatment', 0.8, { graphicIntensity: k });
    return arcs.filter(a => a[0] >= 92 && a[0] <= 148 && a[1] >= 83 && a[1] <= WATER_BUBBLE_BOTTOM && a[2] <= 3)
      .map(a => a.slice(0, 3).join(',')).sort();
  };
  assert.notDeepEqual(bubbleArcs(0), bubbleArcs(1), 'intensity changes the drawn bubbles');
  assert.ok(bubbleArcs(1).length >= WATER_BUBBLE_COUNT, 'bubbles drawn in the tank');
});
