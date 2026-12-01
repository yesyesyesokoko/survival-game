// The screenshot scenes behind ?shot=start|play|night|end. Each one plays the
// real rules forward from a fresh world for a fixed stretch, steered by a
// simple autopilot (walk to the nearest thing it needs, gather it, build by
// the fire, fight what comes close), so the frame is what a short game
// really looks like and the same seed always gives the same frame.
import { CAMPFIRE, DAY_SECONDS, STEP } from './config.js';
import { EVENT_OVER, EVENT_WIN } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE, SCREEN_WIN } from './render.js';

/** Steer toward a point; returns {mx, my} and whether we are there. */
function steerTo(state, x, y, arrive) {
  const dx = x - state.player.x;
  const dy = y - state.player.y;
  const dist = Math.hypot(dx, dy);
  if (dist < arrive) return { mx: 0, my: 0, arrived: true };
  return { mx: dx / dist, my: dy / dist, arrived: false };
}

function nearestByKind(state, kind) {
  let best = null;
  let bestDist = Infinity;
  for (const resource of state.resources) {
    if (resource.kind !== kind) continue;
    const dist = Math.hypot(resource.x - state.player.x, resource.y - state.player.y);
    if (dist < bestDist) {
      best = resource;
      bestDist = dist;
    }
  }
  return best;
}

/**
 * One autopilot decision. `plan` is the autopilot's own memory (what it has
 * built, whether it fights); it is fresh for every staged scene.
 * If the player barely moves while trying to walk (wedged against a rock or
 * the campfire), it sidesteps sideways for a moment to slide around it.
 */
function autopilot(state, plan) {
  const input = { mx: 0, my: 0, gather: false, attack: false, eat: false, build: 0 };
  const player = state.player;
  const night = state.phase === 'night';

  if (plan.detourT > 0) {
    plan.detourT -= STEP;
    input.mx = plan.detourX;
    input.my = plan.detourY;
    return input;
  }
  const moved = Math.hypot(player.x - plan.lastX, player.y - plan.lastY);
  const trying = Math.hypot(plan.lastMx || 0, plan.lastMy || 0) > 0.1;
  plan.stuckT = trying && moved < 1.5 ? plan.stuckT + STEP : 0;
  plan.lastX = player.x;
  plan.lastY = player.y;
  if (plan.stuckT > 1.5) {
    plan.stuckT = 0;
    plan.detourT = 0.7;
    // Step sideways to the way we were heading (or north if we were still).
    const hx = plan.lastMx || 0;
    const hy = plan.lastMy || -1;
    plan.detourX = -hy;
    plan.detourY = hx;
  }

  // At night: hunt what is close, otherwise hold by the fire.
  if (night) {
    if (plan.idle) return input;
    let wolf = null;
    let wolfDist = Infinity;
    for (const w of state.wolves) {
      const dist = Math.hypot(w.x - player.x, w.y - player.y);
      if (dist < wolfDist) {
        wolf = w;
        wolfDist = dist;
      }
    }
    if (wolf && wolfDist < 90) {
      const move = steerTo(state, wolf.x, wolf.y, 40);
      input.mx = move.mx;
      input.my = move.my;
      if (wolfDist < 62) input.attack = true;
      return input;
    }
    const hold = steerTo(state, CAMPFIRE.x, CAMPFIRE.y + 70, 12);
    input.mx = hold.mx;
    input.my = hold.my;
    if (wolf && wolfDist < 62) input.attack = true;
    return input;
  }

  // By day: gather, then build by the fire, then top up berries.
  const inv = state.inv;
  if (inv.wood < 10) {
    const tree = nearestByKind(state, 'tree');
    if (tree) {
      const move = steerTo(state, tree.x, tree.y, 44);
      input.mx = move.mx;
      input.my = move.my;
      input.gather = move.arrived;
      return input;
    }
  }
  if (inv.stone < 6) {
    const rock = nearestByKind(state, 'rock');
    if (rock) {
      const move = steerTo(state, rock.x, rock.y, 44);
      input.mx = move.mx;
      input.my = move.my;
      input.gather = move.arrived;
      return input;
    }
  }
  if (plan.build) {
    if (!plan.wall) {
      const spot = steerTo(state, CAMPFIRE.x + 100, CAMPFIRE.y + 20, 14);
      input.mx = spot.mx;
      input.my = spot.my;
      if (spot.arrived) {
        input.build = 1;
        plan.wall = true;
      }
      return input;
    }
    if (!plan.torch) {
      const spot = steerTo(state, CAMPFIRE.x - 90, CAMPFIRE.y + 30, 14);
      input.mx = spot.mx;
      input.my = spot.my;
      if (spot.arrived) {
        input.build = 2;
        plan.torch = true;
      }
      return input;
    }
    if (!plan.spike && inv.wood >= 3 && inv.stone >= 2) {
      const spot = steerTo(state, CAMPFIRE.x + 40, CAMPFIRE.y + 110, 14);
      input.mx = spot.mx;
      input.my = spot.my;
      if (spot.arrived) {
        input.build = 3;
        plan.spike = true;
      }
      return input;
    }
  }
  if (inv.berry < 4) {
    const bush = nearestByKind(state, 'bush');
    if (bush) {
      const move = steerTo(state, bush.x, bush.y, 44);
      input.mx = move.mx;
      input.my = move.my;
      input.gather = move.arrived;
      return input;
    }
  }
  // Everything done: keep gathering the nearest tree so the frame stays alive.
  const tree = nearestByKind(state, 'tree');
  if (tree) {
    const move = steerTo(state, tree.x, tree.y, 44);
    input.mx = move.mx;
    input.my = move.my;
    input.gather = move.arrived;
  }
  return input;
}

/** Run the world forward with the autopilot until `until` returns true. */
function runUntil(world, plan, until, maxSeconds) {
  plan.lastX = world.state.player.x;
  plan.lastY = world.state.player.y;
  plan.stuckT = 0;
  plan.detourT = 0;
  plan.detourX = 0;
  plan.detourY = 0;
  plan.lastMx = 0;
  plan.lastMy = 0;
  const maxSteps = Math.floor(maxSeconds / STEP);
  for (let i = 0; i < maxSteps; i += 1) {
    const input = autopilot(world.state, plan);
    plan.lastMx = input.mx;
    plan.lastMy = input.my;
    const events = world.step(STEP, input);
    if (events & EVENT_OVER || events & EVENT_WIN) break;
    if (until(world.state)) break;
  }
}

/**
 * Set `world` to the named scene (start, play, night or end) and return the
 * screen to draw over it and the best score to show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name === 'end') {
    // Build a camp by day, then stand in the open at night and let the wolves win.
    const plan = { build: true, idle: true };
    runUntil(world, plan, (state) => state.time >= DAY_SECONDS - 2 && state.phase === 'day', 200);
    runUntil(world, plan, (state) => state.over, 400);
    return { screen: SCREEN_OVER, best: 0 };
  }
  if (name === 'night') {
    const plan = { build: true, idle: false };
    runUntil(world, plan, (state) => state.phase === 'night' && state.time >= DAY_SECONDS + 25, 300);
    return { screen: SCREEN_PLAY, best: 1 };
  }
  if (name === 'play') {
    const plan = { build: true, idle: false };
    runUntil(world, plan, (state) => state.time >= DAY_SECONDS - 7, 200);
    return { screen: SCREEN_PLAY, best: 0 };
  }
  // start: dusk, title screen over a lived-in camp.
  const plan = { build: true, idle: false };
  runUntil(world, plan, (state) => state.time >= DAY_SECONDS - 5, 200);
  return { screen: SCREEN_TITLE, best: 0 };
}

export { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE, SCREEN_WIN };
