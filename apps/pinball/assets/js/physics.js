import {
  BALL_RADIUS,
  BALL_RESTITUTION,
  FLIPPER_RADIUS,
  FLIPPER_RESTITUTION,
  FLIPPER_SWING_TIME,
  MAX_SPEED,
  MAX_SUBSTEPS,
  WALL_FRICTION
} from './config.js';

export function createBall(x, y, vx = 0, vy = 0, id = 1) {
  return {
    id,
    x,
    y,
    vx,
    vy,
    r: BALL_RADIUS,
    inPlay: true,
    inPlunger: false,
    captured: null,
    rolloverCooldowns: {},
    rampCooldowns: {},
    spinnerCooldowns: {},
    kickerCooldowns: {},
    slingChain: 0,
    slingChainTimer: 0
  };
}

/**
 * Maps real table incline (6.5–7.5 deg) into crisp 400x800 playfield gravity (px/s^2).
 */
export function gravityFromDeg(deg) {
  const rad = (deg * Math.PI) / 180;
  return 6000 * Math.sin(rad);
}

export function createFlipperStates(tableFlippers) {
  return {
    left: {
      side: 'left',
      x: tableFlippers.left.x,
      y: tableFlippers.left.y,
      length: tableFlippers.left.length,
      r: tableFlippers.left.r ?? FLIPPER_RADIUS,
      restAngle: tableFlippers.left.restAngle,
      activeAngle: tableFlippers.left.activeAngle,
      angle: tableFlippers.left.restAngle,
      omega: 0,
      active: false
    },
    right: {
      side: 'right',
      x: tableFlippers.right.x,
      y: tableFlippers.right.y,
      length: tableFlippers.right.length,
      r: tableFlippers.right.r ?? FLIPPER_RADIUS,
      restAngle: tableFlippers.right.restAngle,
      activeAngle: tableFlippers.right.activeAngle,
      angle: tableFlippers.right.restAngle,
      omega: 0,
      active: false
    }
  };
}

export function getFlipperTip(flipper) {
  return {
    x: flipper.x + Math.cos(flipper.angle) * flipper.length,
    y: flipper.y + Math.sin(flipper.angle) * flipper.length
  };
}

export function updateFlippers(flippers, input, dt, tilted = false) {
  const list = [flippers.left, flippers.right];
  for (let i = 0; i < list.length; i += 1) {
    const f = list[i];
    const wantActive = !tilted && (f.side === 'left' ? !!input.left : !!input.right);
    f.active = wantActive;
    const target = wantActive ? f.activeAngle : f.restAngle;
    const span = Math.abs(f.activeAngle - f.restAngle);
    const maxRate = wantActive ? span / FLIPPER_SWING_TIME : span / (FLIPPER_SWING_TIME * 1.4);
    const diff = target - f.angle;
    if (Math.abs(diff) <= 1e-4) {
      f.angle = target;
      f.omega = 0;
    } else {
      const step = Math.sign(diff) * Math.min(Math.abs(diff), maxRate * dt);
      f.angle += step;
      f.omega = dt > 0 ? step / dt : 0;
    }
  }
}

export function isBallOnPlunger(ball, plunger) {
  if (!plunger || !ball.inPlay || !ball.inPlunger || ball.captured) return false;
  const restBallY = plunger.restY - ball.r;
  return ball.y >= restBallY - 6 && ball.y <= restBallY + 2;
}

export function applyNudge(balls, dx, dy) {
  for (let i = 0; i < balls.length; i += 1) {
    const b = balls[i];
    if (!b.inPlay || b.captured) continue;
    b.vx += dx;
    b.vy += dy;
    clampSpeed(b);
  }
}

export function clampSpeed(ball, maxSpeed = MAX_SPEED) {
  const s2 = ball.vx * ball.vx + ball.vy * ball.vy;
  if (s2 > maxSpeed * maxSpeed) {
    const scale = maxSpeed / Math.sqrt(s2);
    ball.vx *= scale;
    ball.vy *= scale;
  }
}

function closestPointOnSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-8) {
    return { x: x1, y: y1, t: 0 };
  }
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return { x: x1 + t * dx, y: y1 + t * dy, t };
}

function resolveCirclePoint(ball, cx, cy, cr, restitution = BALL_RESTITUTION, extraKick = 0) {
  let dx = ball.x - cx;
  let dy = ball.y - cy;
  let distSq = dx * dx + dy * dy;
  const minDist = ball.r + cr;
  if (distSq >= minDist * minDist) return null;

  let dist = Math.sqrt(distSq);
  let nx = 0;
  let ny = -1;
  if (dist > 1e-6) {
    nx = dx / dist;
    ny = dy / dist;
  } else {
    dist = 0;
  }

  const overlap = minDist - dist;
  ball.x += nx * overlap;
  ball.y += ny * overlap;

  const vn = ball.vx * nx + ball.vy * ny;
  if (vn < 0) {
    const tx = -ny;
    const ty = nx;
    const vt = (ball.vx * tx + ball.vy * ty) * WALL_FRICTION;
    const newVn = -vn * restitution;
    ball.vx = nx * newVn + tx * vt;
    ball.vy = ny * newVn + ty * vt;
  }

  if (extraKick > 0) {
    const curVn = ball.vx * nx + ball.vy * ny;
    if (curVn < extraKick) {
      ball.vx += nx * (extraKick - Math.max(0, curVn));
      ball.vy += ny * (extraKick - Math.max(0, curVn));
    }
    clampSpeed(ball);
  }

  return { nx, ny, impact: Math.abs(Math.min(0, vn)) };
}

function resolveSegment(ball, seg, restitution = BALL_RESTITUTION, extraKick = 0) {
  const cp = closestPointOnSegment(ball.x, ball.y, seg.x1, seg.y1, seg.x2, seg.y2);
  return resolveCirclePoint(ball, cp.x, cp.y, seg.thickness ?? 0, restitution, extraKick);
}

function normalizeAngle(a) {
  while (a < -Math.PI) a += Math.PI * 2;
  while (a > Math.PI) a -= Math.PI * 2;
  return a;
}

function angleInArc(angle, start, end) {
  const a = normalizeAngle(angle);
  const s = normalizeAngle(start);
  const e = normalizeAngle(end);
  if (s <= e) return a >= s && a <= e;
  return a >= s || a <= e;
}

function resolveArc(ball, arc, restitution = BALL_RESTITUTION) {
  const dx = ball.x - arc.cx;
  const dy = ball.y - arc.cy;
  const dist = Math.sqrt(dx * dx + dy * dy);
  if (dist < 1e-6) return null;

  const ang = Math.atan2(dy, dx);
  if (!angleInArc(ang, arc.start, arc.end)) return null;

  const side = arc.side || 'inner';
  const r = arc.r;
  let nx = dx / dist;
  let ny = dy / dist;

  if (side === 'inner') {
    const maxR = r - ball.r;
    if (dist <= maxR || dist > r + ball.r) return null;
    nx = -nx;
    ny = -ny;
    const overlap = dist - maxR;
    ball.x += nx * overlap;
    ball.y += ny * overlap;
  } else {
    const minR = r + ball.r;
    if (dist >= minR || dist < r - ball.r) return null;
    const overlap = minR - dist;
    ball.x += nx * overlap;
    ball.y += ny * overlap;
  }

  const vn = ball.vx * nx + ball.vy * ny;
  if (vn < 0) {
    const tx = -ny;
    const ty = nx;
    const vt = (ball.vx * tx + ball.vy * ty) * WALL_FRICTION;
    const newVn = -vn * restitution;
    ball.vx = nx * newVn + tx * vt;
    ball.vy = ny * newVn + ty * vt;
    return { nx, ny, impact: -vn };
  }
  return null;
}

function resolveFlipper(ball, flipper) {
  const tip = getFlipperTip(flipper);
  const cp = closestPointOnSegment(ball.x, ball.y, flipper.x, flipper.y, tip.x, tip.y);
  const dx = ball.x - cp.x;
  const dy = ball.y - cp.y;
  const distSq = dx * dx + dy * dy;
  const minDist = ball.r + flipper.r;
  if (distSq >= minDist * minDist) return false;

  const dist = Math.sqrt(distSq);
  const nx = dist > 1e-6 ? dx / dist : 0;
  const ny = dist > 1e-6 ? dy / dist : -1;

  // Push out of penetration
  ball.x += nx * (minDist - dist);
  ball.y += ny * (minDist - dist);

  // Surface velocity from angular rotation: omega x r
  const rx = cp.x - flipper.x;
  const ry = cp.y - flipper.y;
  const fvx = -flipper.omega * ry;
  const fvy = flipper.omega * rx;

  const rvx = ball.vx - fvx;
  const rvy = ball.vy - fvy;
  const rvn = rvx * nx + rvy * ny;

  if (rvn < 0) {
    const j = -(1 + FLIPPER_RESTITUTION) * rvn;
    ball.vx += nx * j;
    ball.vy += ny * j;

    // Extra crisp arcade punch when actively swinging into the ball
    const isUpwardHit = (fvx * nx + fvy * ny) > 30;
    if (isUpwardHit) {
      const leverage = 0.55 + 0.65 * cp.t;
      const boost = Math.min(460, Math.abs(flipper.omega) * flipper.length * 0.42) * leverage;
      const cur = ball.vx * nx + ball.vy * ny;
      if (cur < boost) {
        ball.vx += nx * (boost - Math.max(0, cur));
        ball.vy += ny * (boost - Math.max(0, cur));
      }
    }
    clampSpeed(ball);
    return true;
  }
  return false;
}

function tickCooldownMap(map, dt) {
  for (const key in map) {
    map[key] -= dt;
    if (map[key] <= 0) delete map[key];
  }
}

function pointCrossesSegment(px, py, ox, oy, seg) {
  const s1x = seg.x2 - seg.x1;
  const s1y = seg.y2 - seg.y1;
  const s2x = px - ox;
  const s2y = py - oy;
  const denom = -s2x * s1y + s1x * s2y;
  if (Math.abs(denom) < 1e-6) return false;
  const s = (-s1y * (ox - seg.x1) + s1x * (oy - seg.y1)) / denom;
  const t = (s2x * (oy - seg.y1) - s2y * (ox - seg.x1)) / denom;
  return s >= 0 && s <= 1 && t >= 0 && t <= 1;
}

export function stepPhysics(balls, table, flippers, dt, events = [], stateFlags = null) {
  const gravity = gravityFromDeg(table.gravityDeg);
  let maxSpeed = 0;
  for (let i = 0; i < balls.length; i += 1) {
    const b = balls[i];
    if (!b.inPlay || b.captured) continue;
    const s = Math.hypot(b.vx, b.vy);
    if (s > maxSpeed) maxSpeed = s;
  }

  // Ensure displacement per substep stays below ~0.4 * BALL_RADIUS to prevent tunnelling
  const maxStepDisp = BALL_RADIUS * 0.4;
  const needed = Math.ceil((maxSpeed * dt) / maxStepDisp);
  const substeps = Math.max(1, Math.min(MAX_SUBSTEPS, needed || 1));
  const subDt = dt / substeps;

  for (let i = 0; i < balls.length; i += 1) {
    const b = balls[i];
    if (!b.inPlay) continue;
    tickCooldownMap(b.rolloverCooldowns, dt);
    tickCooldownMap(b.rampCooldowns, dt);
    tickCooldownMap(b.spinnerCooldowns, dt);
    if (!b.captured) {
      tickCooldownMap(b.kickerCooldowns, dt);
      if (b.slingChainTimer > 0) {
        b.slingChainTimer = Math.max(0, b.slingChainTimer - dt);
        if (b.slingChainTimer === 0) b.slingChain = 0;
      }
    }
  }

  const hitTargets = new Set();
  for (let step = 0; step < substeps; step += 1) {
    for (let bi = 0; bi < balls.length; bi += 1) {
      const b = balls[bi];
      if (!b.inPlay || b.captured) continue;

      const prevX = b.x;
      const prevY = b.y;

      // Semi-implicit Euler integration
      b.vy += gravity * subDt;
      clampSpeed(b);
      b.x += b.vx * subDt;
      b.y += b.vy * subDt;

      // Walls (lines, arcs, one-way gates)
      const walls = table.walls || [];
      for (let wi = 0; wi < walls.length; wi += 1) {
        const w = walls[wi];
        if (w.type === 'line') {
          if (w.oneWay) {
            // Only collide if the ball approaches from the blocked side
            const bx = w.blockNormal.x;
            const by = w.blockNormal.y;
            const dot = b.vx * bx + b.vy * by;
            if (dot < 0) {
              const cp = closestPointOnSegment(b.x, b.y, w.x1, w.y1, w.x2, w.y2);
              const side = (prevX - cp.x) * bx + (prevY - cp.y) * by;
              if (side >= -2) {
                resolveSegment(b, w, w.restitution ?? BALL_RESTITUTION);
              }
            }
          } else {
            resolveSegment(b, w, w.restitution ?? BALL_RESTITUTION);
          }
        } else if (w.type === 'arc') {
          resolveArc(b, w, w.restitution ?? BALL_RESTITUTION);
        }
      }

      // Posts
      const posts = table.posts || [];
      for (let pi = 0; pi < posts.length; pi += 1) {
        const p = posts[pi];
        resolveCirclePoint(b, p.x, p.y, p.r, p.restitution ?? 0.65);
      }

      // Bumpers
      const bumpers = table.bumpers || [];
      for (let i = 0; i < bumpers.length; i += 1) {
        const bmp = bumpers[i];
        const hit = resolveCirclePoint(b, bmp.x, bmp.y, bmp.r, 0.7, bmp.kick ?? 420);
        if (hit && hit.impact > 30) {
          b.slingChain = 0;
          b.slingChainTimer = 0;
          events.push({ type: 'bumperHit', id: bmp.id, x: bmp.x, y: bmp.y, score: bmp.score ?? 500, ball: b });
        }
      }

      // Slingshots (decay kick across rapid back-to-back hits to prevent infinite ping-pong)
      const slings = table.slings || [];
      for (let i = 0; i < slings.length; i += 1) {
        const sl = slings[i];
        const baseKick = sl.kick ?? 380;
        const chain = b.slingChain || 0;
        const kickScale = chain === 0 ? 1 : (chain === 1 ? 0.58 : (chain === 2 ? 0.25 : 0));
        const effKick = baseKick * kickScale;
        const hit = resolveSegment(b, sl, chain >= 2 ? 0.45 : 0.6, effKick);
        if (hit && hit.impact > 20) {
          b.slingChain = Math.min(6, chain + 1);
          b.slingChainTimer = 1.4;
          if (effKick > 0) {
            // Add slight upward lift on active kicks so the ball escapes the slingshot channel.
            b.vy -= Math.min(95, effKick * 0.22);
            clampSpeed(b);
          }
          events.push({
            type: 'slingHit',
            id: sl.id,
            x: (sl.x1 + sl.x2) * 0.5,
            y: (sl.y1 + sl.y2) * 0.5,
            score: sl.score ?? 100,
            ball: b
          });
        }
      }

      // Drop targets
      const targets = table.targets || [];
      for (let i = 0; i < targets.length; i += 1) {
        const tg = targets[i];
        const isDown = stateFlags?.targetsDown?.[tg.id];
        if (isDown || hitTargets.has(tg.id)) continue;
        const hit = resolveSegment(b, tg, 0.65, 160);
        if (hit && hit.impact > 15) {
          hitTargets.add(tg.id);
          events.push({
            type: 'targetHit',
            id: tg.id,
            bank: tg.bank,
            x: (tg.x1 + tg.x2) * 0.5,
            y: (tg.y1 + tg.y2) * 0.5,
            score: tg.score ?? 300,
            ball: b
          });
        }
      }

      // Spinners (pass-through trigger)
      const spinners = table.spinners || [];
      for (let i = 0; i < spinners.length; i += 1) {
        const sp = spinners[i];
        if (b.spinnerCooldowns[sp.id]) continue;
        if (pointCrossesSegment(b.x, b.y, prevX, prevY, sp)) {
          const speed = Math.hypot(b.vx, b.vy);
          if (speed > 80) {
            b.spinnerCooldowns[sp.id] = 0.14;
            events.push({
              type: 'spinnerHit',
              id: sp.id,
              x: (sp.x1 + sp.x2) * 0.5,
              y: (sp.y1 + sp.y2) * 0.5,
              speed,
              score: sp.score ?? 100,
              ball: b
            });
          }
        }
      }

      // Ramp / orbit sensors (pass-through)
      const ramps = table.ramps || [];
      for (let i = 0; i < ramps.length; i += 1) {
        const rm = ramps[i];
        if (b.rampCooldowns[rm.id]) continue;
        if (pointCrossesSegment(b.x, b.y, prevX, prevY, rm)) {
          const upwardOk = !rm.minUpSpeed || b.vy < -rm.minUpSpeed;
          if (upwardOk) {
            b.rampCooldowns[rm.id] = 0.7;
            events.push({
              type: 'rampHit',
              id: rm.id,
              label: rm.label,
              x: (rm.x1 + rm.x2) * 0.5,
              y: (rm.y1 + rm.y2) * 0.5,
              score: rm.score ?? 2000,
              ball: b
            });
          }
        }
      }

      // Rollovers (sensors)
      const rollovers = table.rollovers || [];
      for (let i = 0; i < rollovers.length; i += 1) {
        const ro = rollovers[i];
        if (b.rolloverCooldowns[ro.id]) continue;
        const d = Math.hypot(b.x - ro.x, b.y - ro.y);
        if (d < ro.r + b.r * 0.45) {
          b.rolloverCooldowns[ro.id] = 0.35;
          events.push({
            type: 'rolloverHit',
            id: ro.id,
            group: ro.group,
            x: ro.x,
            y: ro.y,
            score: ro.score ?? 250,
            ball: b
          });
        }
      }

      // Kickers / capture holes
      const kickers = table.kickers || [];
      for (let i = 0; i < kickers.length; i += 1) {
        const kk = kickers[i];
        if (b.kickerCooldowns[kk.id]) continue;
        const d = Math.hypot(b.x - kk.x, b.y - kk.y);
        if (d < kk.r) {
          b.kickerCooldowns[kk.id] = 1.3;
          events.push({
            type: 'kickerEnter',
            id: kk.id,
            kicker: kk,
            x: kk.x,
            y: kk.y,
            score: kk.score ?? 2500,
            ball: b
          });
        }
      }

      // Flippers
      if (flippers) {
        const leftHit = resolveFlipper(b, flippers.left);
        const rightHit = resolveFlipper(b, flippers.right);
        if (leftHit || rightHit) {
          b.slingChain = 0;
          b.slingChainTimer = 0;
        }
      }

      // Track plunger lane
      if (table.plunger) {
        b.inPlunger = b.x >= table.plunger.laneX - 2 && b.y > table.plunger.topY;
        // Rest on plunger head if inside lane and not launched past restY
        const floorY = table.plunger.restY - b.r;
        if (b.inPlunger && b.y > floorY) {
          b.y = floorY;
          if (b.vy > 0) b.vy = 0;
          b.vx *= 0.9;
        }
      }

      // Hard safety boundary so a ball never leaves 400x800
      if (b.x < b.r + 4) {
        b.x = b.r + 4;
        if (b.vx < 0) b.vx = -b.vx * 0.5;
      } else if (b.x > 396 - b.r) {
        b.x = 396 - b.r;
        if (b.vx > 0) b.vx = -b.vx * 0.5;
      }
      if (b.y < b.r + 4) {
        b.y = b.r + 4;
        if (b.vy < 0) b.vy = -b.vy * 0.5;
      }

      // Drain
      if (table.drain && b.y > table.drain.y) {
        b.inPlay = false;
        events.push({ type: 'ballDrained', ball: b, x: b.x, y: b.y });
      }
    }
  }

  return events;
}
