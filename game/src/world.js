// The survival simulation: one player, a campfire, trees, rocks and berry
// bushes to gather from, wolves that come at night, and walls, torches and
// spikes to build. Everything here is pure state plus one fixed step; the
// renderer only paints what this module holds.

import {
  ATTACK, BUILD, CAMPFIRE, CYCLE_SECONDS, DAY_SECONDS, FIELD, GATHER,
  NIGHTS_TO_WIN, NIGHT_SECONDS, PLAYER, REGROW_SECONDS, RESOURCE, WOLF,
} from './config.js';
import { randomInt } from './random.js';

export const EVENT_HIT = 1;
export const EVENT_OVER = 2;
export const EVENT_WIN = 4;
export const EVENT_NIGHT = 8;
export const EVENT_DAY = 16;
export const EVENT_GATHER = 32;
export const EVENT_BUILD = 64;

const TAU = Math.PI * 2;

function distance(x1, y1, x2, y2) {
  return Math.hypot(x2 - x1, y2 - y1);
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/** True when a circle overlaps an axis-aligned rectangle. */
function circleHitsRect(cx, cy, radius, rect) {
  const nearestX = clamp(cx, rect.x, rect.x + rect.size);
  const nearestY = clamp(cy, rect.y, rect.y + rect.size);
  return distance(cx, cy, nearestX, nearestY) < radius;
}

/** Push a circle out of a rectangle it overlaps; returns true when it overlapped. */
function pushCircleOutOfRect(circle, rect) {
  const radius = circle.radius ?? 14;
  const nearestX = clamp(circle.x, rect.x, rect.x + rect.size);
  const nearestY = clamp(circle.y, rect.y, rect.y + rect.size);
  const dx = circle.x - nearestX;
  const dy = circle.y - nearestY;
  const dist = Math.hypot(dx, dy);
  if (dist >= radius || dist === 0) {
    if (dist === 0) {
      // Centre inside the rectangle: push out along the smallest penetration.
      const left = circle.x - rect.x;
      const right = rect.x + rect.size - circle.x;
      const top = circle.y - rect.y;
      const bottom = rect.y + rect.size - circle.y;
      const smallest = Math.min(left, right, top, bottom);
      if (smallest === left) circle.x = rect.x - radius;
      else if (smallest === right) circle.x = rect.x + rect.size + radius;
      else if (smallest === top) circle.y = rect.y - radius;
      else circle.y = rect.y + rect.size + radius;
      return true;
    }
    return false;
  }
  circle.x = nearestX + (dx / dist) * radius;
  circle.y = nearestY + (dy / dist) * radius;
  return true;
}

export function createWorld(random) {
  const state = {
    time: 0,
    day: 1,
    phase: 'day',
    player: null,
    inv: null,
    resources: [],
    wolves: [],
    builds: [],
    particles: [],
    messages: [],
    kills: 0,
    gathered: 0,
    built: 0,
    over: false,
    win: false,
    cause: '',
    regrowTimer: REGROW_SECONDS,
    elapsed: 0,
    scoutSpawned: false,
  };

  function scatter(count, minDistanceFromFire) {
    const spots = [];
    let guard = 0;
    while (spots.length < count && guard < 400) {
      guard += 1;
      const x = 50 + random() * (FIELD.width - 100);
      const y = 60 + random() * (FIELD.height - 120);
      if (distance(x, y, CAMPFIRE.x, CAMPFIRE.y) < minDistanceFromFire) continue;
      if (spots.some((spot) => distance(x, y, spot.x, spot.y) < 70)) continue;
      spots.push({ x, y });
    }
    return spots;
  }

  function spawnResources() {
    state.resources = [];
    for (const spot of scatter(10, 130)) {
      state.resources.push({ kind: 'tree', x: spot.x, y: spot.y, hp: RESOURCE.tree.hits, maxHp: RESOURCE.tree.hits, sway: random() * TAU });
    }
    for (const spot of scatter(7, 150)) {
      state.resources.push({ kind: 'rock', x: spot.x, y: spot.y, hp: RESOURCE.rock.hits, maxHp: RESOURCE.rock.hits, sway: random() * TAU });
    }
    for (const spot of scatter(6, 120)) {
      state.resources.push({ kind: 'bush', x: spot.x, y: spot.y, hp: RESOURCE.bush.hits, maxHp: RESOURCE.bush.hits, sway: random() * TAU });
    }
  }

  function addMessage(text) {
    state.messages.push({ text, ttl: 4.5 });
    if (state.messages.length > 4) state.messages.shift();
  }

  function burst(x, y, color, count, speed) {
    for (let i = 0; i < count; i += 1) {
      const angle = random() * TAU;
      const velocity = (0.3 + random() * 0.7) * speed;
      state.particles.push({
        x, y,
        vx: Math.cos(angle) * velocity,
        vy: Math.sin(angle) * velocity - 20,
        life: 0.45 + random() * 0.35,
        maxLife: 0.8,
        color,
        size: 2 + random() * 3,
      });
    }
    if (state.particles.length > 220) state.particles.splice(0, state.particles.length - 220);
  }

  function reset() {
    state.time = 0;
    state.day = 1;
    state.phase = 'day';
    state.player = {
      x: CAMPFIRE.x, y: CAMPFIRE.y + 64,
      radius: PLAYER.radius,
      facing: -Math.PI / 2,
      hp: PLAYER.maxHp,
      hunger: PLAYER.maxHunger,
      swingT: 0,
      cooldownT: 0,
      gatherT: 0,
      gatherTarget: null,
      axeUpgraded: false,
      invulnT: 0,
      sinceHit: 99,
      moving: false,
      stepT: 0,
    };
    state.inv = { wood: 0, stone: 0, berry: 2 };
    state.wolves = [];
    state.builds = [];
    state.particles = [];
    state.messages = [];
    state.kills = 0;
    state.gathered = 0;
    state.built = 0;
    state.over = false;
    state.win = false;
    state.cause = '';
    state.regrowTimer = REGROW_SECONDS;
    state.elapsed = 0;
    state.scoutSpawned = false;
    spawnResources();
    addMessage('Day 1 — gather wood, stone and berries before dark.');
  }

  function canAfford(cost) {
    return Object.entries(cost).every(([kind, amount]) => state.inv[kind] >= amount);
  }

  function pay(cost) {
    for (const [kind, amount] of Object.entries(cost)) state.inv[kind] -= amount;
  }

  function nearestResource(x, y, range) {
    let best = null;
    let bestDist = range;
    for (const resource of state.resources) {
      const dist = distance(x, y, resource.x, resource.y);
      if (dist < bestDist) {
        best = resource;
        bestDist = dist;
      }
    }
    return best;
  }

  function placeBuild(kind) {
    const player = state.player;
    const spec = BUILD[kind];
    if (!spec || !canAfford(spec.cost)) return false;
    // Place just in front of the player, in the direction they face.
    const px = player.x + Math.cos(player.facing) * 44 - spec.size / 2;
    const py = player.y + Math.sin(player.facing) * 44 - spec.size / 2;
    const x = clamp(px, 8, FIELD.width - spec.size - 8);
    const y = clamp(py, 8, FIELD.height - spec.size - 8);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
    if (distance(x + spec.size / 2, y + spec.size / 2, CAMPFIRE.x, CAMPFIRE.y) < 60) return false;
    if (state.builds.some((b) => circleHitsRect(b.x + b.size / 2, b.y + b.size / 2, b.size / 2, { x, y, size: spec.size }))) return false;
    pay(spec.cost);
    state.builds.push({ kind, x, y, size: spec.size, hp: spec.hp, flicker: random() * TAU });
    state.built += 1;
    burst(x + spec.size / 2, y + spec.size / 2, '#c9a06a', 10, 60);
    return true;
  }

  function spawnOneWolf() {
    const edge = randomInt(random, 0, 3);
    let x = 30;
    let y = 30;
    if (edge === 0) { x = random() * FIELD.width; y = 24; }
    else if (edge === 1) { x = random() * FIELD.width; y = FIELD.height - 24; }
    else if (edge === 2) { x = 24; y = random() * FIELD.height; }
    else { x = FIELD.width - 24; y = random() * FIELD.height; }
    state.wolves.push({
      x, y,
      radius: WOLF.radius,
      hp: WOLF.hp,
      speed: WOLF.speed + (state.day - 1) * WOLF.speedPerNight,
      biteT: 0,
      spikeT: 0,
      flashT: 0,
      wander: random() * TAU,
    });
  }

  function spawnNightWolves() {
    const count = state.day <= WOLF.perNight.length
      ? WOLF.perNight[state.day - 1]
      : WOLF.afterNight;
    for (let i = 0; i < count; i += 1) spawnOneWolf();
  }

  function step(dt, input) {
    if (state.over || state.win) return 0;
    let events = 0;
    const player = state.player;
    state.elapsed += dt;
    // A click aims the axe before the swing.
    if (input.aim !== null && input.aim !== undefined) player.facing = input.aim;

    // ---- clock: day into night, night into a new day (or victory) ----
    const wasPhase = state.phase;
    state.time += dt;
    if (state.time >= CYCLE_SECONDS) {
      state.time -= CYCLE_SECONDS;
      state.day += 1;
      state.scoutSpawned = false;
      if (state.day > NIGHTS_TO_WIN) {
        state.win = true;
        return EVENT_WIN;
      }
    }
    state.phase = state.time < DAY_SECONDS ? 'day' : 'night';
    // A lone scout wolf circles the treeline in the last minutes of daylight:
    // a warning of the night, and a threat the player can already see.
    if (state.phase === 'day' && state.time >= DAY_SECONDS - 8 && !state.scoutSpawned) {
      state.scoutSpawned = true;
      spawnOneWolf();
      addMessage('A scout wolf circles the treeline…');
    }
    if (state.phase !== wasPhase) {
      if (state.phase === 'night') {
        addMessage(`Night ${state.day} falls — the wolves are coming!`);
        spawnNightWolves();
        events |= EVENT_NIGHT;
      } else {
        player.hp = Math.min(PLAYER.maxHp, player.hp + 6);
        addMessage(`You survived night ${state.day - 1}. Day ${state.day} — keep building.`);
        events |= EVENT_DAY;
      }
    }

    // ---- movement: one axis at a time, so the player slides along
    // obstacles instead of stopping dead when walking straight into one ----
    const speed = PLAYER.speed;
    const pushOut = () => {
      for (const resource of state.resources) {
        const dist = distance(player.x, player.y, resource.x, resource.y);
        const min = PLAYER.radius + 18;
        if (dist < min && dist > 0) {
          player.x = resource.x + ((player.x - resource.x) / dist) * min;
          player.y = resource.y + ((player.y - resource.y) / dist) * min;
        }
      }
      {
        const dist = distance(player.x, player.y, CAMPFIRE.x, CAMPFIRE.y);
        const min = PLAYER.radius + 24;
        if (dist < min && dist > 0) {
          player.x = CAMPFIRE.x + ((player.x - CAMPFIRE.x) / dist) * min;
          player.y = CAMPFIRE.y + ((player.y - CAMPFIRE.y) / dist) * min;
        }
      }
      for (const build of state.builds) {
        if (build.kind === 'wall') pushCircleOutOfRect(player, build);
      }
    };
    player.x = clamp(player.x + input.mx * speed * dt, PLAYER.radius, FIELD.width - PLAYER.radius);
    pushOut();
    player.y = clamp(player.y + input.my * speed * dt, PLAYER.radius, FIELD.height - PLAYER.radius);
    pushOut();
    player.moving = input.mx !== 0 || input.my !== 0;
    if (player.moving) {
      player.facing = Math.atan2(input.my, input.mx);
      player.stepT += dt;
    }

    // ---- gathering ----
    const hitSeconds = player.axeUpgraded ? GATHER.hitSecondsUpgraded : GATHER.hitSeconds;
    if (input.gather) {
      const target = nearestResource(player.x, player.y, GATHER.range + 18);
      if (target) {
        if (player.gatherTarget !== target) {
          player.gatherTarget = target;
          player.gatherT = 0;
        }
        player.gatherT += dt;
        if (player.gatherT >= hitSeconds) {
          player.gatherT = 0;
          target.hp -= 1;
          const spec = RESOURCE[target.kind];
          state.inv[spec.kind] += spec.yield;
          state.gathered += spec.yield;
          burst(target.x, target.y - 10,
            target.kind === 'tree' ? '#5da244' : target.kind === 'rock' ? '#aab0b8' : '#e5484d',
            6, 70);
          events |= EVENT_GATHER;
          if (target.hp <= 0) {
            burst(target.x, target.y, '#d8c49a', 14, 90);
            state.resources.splice(state.resources.indexOf(target), 1);
            player.gatherTarget = null;
          }
        }
      } else {
        player.gatherTarget = null;
        player.gatherT = 0;
      }
    } else {
      player.gatherTarget = null;
      player.gatherT = 0;
    }

    // ---- attack (axe swing) ----
    player.cooldownT = Math.max(0, player.cooldownT - dt);
    player.swingT = Math.max(0, player.swingT - dt);
    if (input.attack && player.cooldownT <= 0) {
      player.cooldownT = ATTACK.cooldownSeconds;
      player.swingT = ATTACK.swingSeconds;
      const damage = player.axeUpgraded ? ATTACK.damageUpgraded : ATTACK.damage;
      for (const wolf of state.wolves) {
        const dist = distance(player.x, player.y, wolf.x, wolf.y);
        if (dist > ATTACK.range + WOLF.radius) continue;
        const angleTo = Math.atan2(wolf.y - player.y, wolf.x - player.x);
        let diff = Math.abs(angleTo - player.facing);
        if (diff > Math.PI) diff = TAU - diff;
        if (diff > ATTACK.arc) continue;
        wolf.hp -= damage;
        wolf.flashT = 0.15;
        const knock = 26;
        wolf.x += Math.cos(angleTo) * knock;
        wolf.y += Math.sin(angleTo) * knock;
        wolf.x = clamp(wolf.x, WOLF.radius, FIELD.width - WOLF.radius);
        wolf.y = clamp(wolf.y, WOLF.radius, FIELD.height - WOLF.radius);
        burst(wolf.x, wolf.y, '#ff6b5e', 8, 110);
        if (wolf.hp <= 0) {
          state.wolves.splice(state.wolves.indexOf(wolf), 1);
          state.kills += 1;
          burst(wolf.x, wolf.y, '#8a8a99', 16, 120);
          addMessage('Wolf down! The night is a little safer.');
        }
      }
    }

    // ---- eat a berry ----
    if (input.eat && state.inv.berry > 0 && player.hunger < PLAYER.maxHunger) {
      state.inv.berry -= 1;
      player.hunger = Math.min(PLAYER.maxHunger, player.hunger + 25);
      player.hp = Math.min(PLAYER.maxHp, player.hp + 5);
      burst(player.x, player.y - 12, '#e5484d', 6, 50);
      addMessage('Ate a berry. +25 hunger.');
    }

    // ---- build / craft (one-shot) ----
    if (input.build === 1 && placeBuild('wall')) {
      addMessage('Wall built. It will slow the wolves down.');
      events |= EVENT_BUILD;
    } else if (input.build === 2 && placeBuild('torch')) {
      addMessage('Torch lit. Wolves hate the light.');
      events |= EVENT_BUILD;
    } else if (input.build === 3 && placeBuild('spike')) {
      addMessage('Spikes set. Anything stepping on them regrets it.');
      events |= EVENT_BUILD;
    } else if (input.build === 4 && !player.axeUpgraded) {
      if (canAfford(BUILD.axe.cost)) {
        pay(BUILD.axe.cost);
        player.axeUpgraded = true;
        addMessage('Stone axe crafted — faster gathering, harder hits.');
        events |= EVENT_BUILD;
      } else {
        addMessage('Need 2 wood and 3 stone for the stone axe.');
      }
    }

    // ---- hunger and health ----
    const nearFire = distance(player.x, player.y, CAMPFIRE.x, CAMPFIRE.y) < CAMPFIRE.warmRadius;
    const drain = nearFire ? PLAYER.hungerDrain * 0.5 : PLAYER.hungerDrain;
    player.hunger = Math.max(0, player.hunger - drain * dt);
    player.invulnT = Math.max(0, player.invulnT - dt);
    player.sinceHit += dt;
    if (player.hunger <= 0) {
      player.hp -= PLAYER.starveDps * dt;
    } else if (player.hunger > 60 && player.sinceHit > PLAYER.regenDelay) {
      player.hp = Math.min(PLAYER.maxHp, player.hp + PLAYER.regenPerSecond * dt);
    }
    if (nearFire) {
      player.hp = Math.min(PLAYER.maxHp, player.hp + CAMPFIRE.healPerSecond * dt);
    }

    // ---- wolves ----
    for (const wolf of state.wolves) {
      wolf.biteT = Math.max(0, wolf.biteT - dt);
      wolf.spikeT = Math.max(0, wolf.spikeT - dt);
      wolf.flashT = Math.max(0, wolf.flashT - dt);
      const dx = player.x - wolf.x;
      const dy = player.y - wolf.y;
      const dist = Math.hypot(dx, dy) || 1;
      const stepLen = wolf.speed * dt;
      const beforeX = wolf.x;
      const beforeY = wolf.y;
      wolf.x = clamp(wolf.x + (dx / dist) * stepLen, WOLF.radius, FIELD.width - WOLF.radius);
      wolf.y = clamp(wolf.y + (dy / dist) * stepLen, WOLF.radius, FIELD.height - WOLF.radius);
      // Walls block wolves; a wolf that cannot get through gnaws the wall.
      let blocked = false;
      for (const build of state.builds) {
        if (build.kind !== 'wall') continue;
        if (pushCircleOutOfRect(wolf, build)) blocked = true;
      }
      const moved = distance(beforeX, beforeY, wolf.x, wolf.y);
      if (blocked && moved < stepLen * 0.35) {
        for (const build of state.builds) {
          if (build.kind !== 'wall') continue;
          if (circleHitsRect(wolf.x, wolf.y, WOLF.radius + 4, build)) {
            build.hp -= WOLF.wallDps * dt;
            if (build.hp <= 0) {
              burst(build.x + build.size / 2, build.y + build.size / 2, '#8a5a33', 16, 100);
              state.builds.splice(state.builds.indexOf(build), 1);
              addMessage('A wall was smashed!');
            }
            break;
          }
        }
      }
      // Spikes hurt wolves that step on them.
      for (const build of state.builds) {
        if (build.kind !== 'spike') continue;
        if (circleHitsRect(wolf.x, wolf.y, WOLF.radius * 0.7, build) && wolf.spikeT <= 0) {
          wolf.hp -= WOLF.spikeDps;
          wolf.spikeT = 0.8;
          burst(wolf.x, wolf.y, '#ff8c2f', 6, 80);
          if (wolf.hp <= 0) {
            state.wolves.splice(state.wolves.indexOf(wolf), 1);
            state.kills += 1;
            burst(wolf.x, wolf.y, '#8a8a99', 16, 120);
          }
        }
      }
      // Bite the player.
      if (distance(player.x, player.y, wolf.x, wolf.y) < PLAYER.radius + WOLF.radius + 2) {
        if (wolf.biteT <= 0 && player.invulnT <= 0) {
          wolf.biteT = WOLF.biteCooldown;
          player.hp -= WOLF.damage;
          player.invulnT = PLAYER.invulnerable;
          player.sinceHit = 0;
          burst(player.x, player.y, '#ff5a6e', 10, 120);
          events |= EVENT_HIT;
          if (player.hp <= 0) {
            player.hp = 0;
            state.over = true;
            state.cause = `Torn down by wolves on night ${state.day}.`;
            return events | EVENT_OVER;
          }
        }
      }
    }

    // ---- regrow resources so the world never runs dry ----
    state.regrowTimer -= dt;
    if (state.regrowTimer <= 0) {
      state.regrowTimer = REGROW_SECONDS;
      const kinds = ['tree', 'rock', 'bush'];
      const kind = kinds[randomInt(random, 0, 2)];
      const current = state.resources.filter((r) => r.kind === kind).length;
      const cap = kind === 'tree' ? 10 : kind === 'rock' ? 7 : 6;
      if (current < cap) {
        const spot = scatter(1, 130)[0];
        if (spot) {
          state.resources.push({
            kind, x: spot.x, y: spot.y,
            hp: RESOURCE[kind].hits, maxHp: RESOURCE[kind].hits, sway: random() * TAU,
          });
        }
      }
    }

    // ---- particles and messages age ----
    for (const particle of state.particles) {
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vy += 60 * dt;
      particle.life -= dt;
    }
    state.particles = state.particles.filter((p) => p.life > 0);
    for (const message of state.messages) message.ttl -= dt;
    state.messages = state.messages.filter((m) => m.ttl > 0);

    if (player.hp <= 0) {
      player.hp = 0;
      state.over = true;
      state.cause = player.hunger <= 0 ? 'Starved in the wild.' : `Torn down by wolves on night ${state.day}.`;
      return events | EVENT_OVER;
    }
    return events;
  }

  reset();

  return {
    state,
    reset,
    step,
    /** 0..1 through the current day/night cycle (0 = dawn). */
    cycleProgress() {
      return state.time / CYCLE_SECONDS;
    },
    /** 0..1 darkness right now (0 = full day, 1 = deep night). */
    darkness() {
      const t = state.time;
      const fade = 6;
      if (t < DAY_SECONDS - fade) return 0;
      if (t < DAY_SECONDS) return (t - (DAY_SECONDS - fade)) / fade;
      if (t < CYCLE_SECONDS - fade) return 1;
      return 1 - (t - (CYCLE_SECONDS - fade)) / fade;
    },
  };
}
