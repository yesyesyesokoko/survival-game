// The renderer: paints the world on a 2D canvas, scales the fixed 1280x720
// logical field to the window, and draws the HUD and the title, pause,
// game-over and victory screens. Night is drawn as a darkness layer with
// holes of light cut around the campfire, the torches and the player.

import { ATTACK, BUILD, CAMPFIRE, FIELD, GATHER, NIGHTS_TO_WIN, PALETTE, PLAYER, WOLF } from './config.js';
import { createRandom } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';
export const SCREEN_WIN = 'win';

const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function lerpColor(c1, c2, t) {
  const p = (hex) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
  const a = p(c1);
  const b = p(c2);
  return `rgb(${Math.round(lerp(a[0], b[0], t))}, ${Math.round(lerp(a[1], b[1], t))}, ${Math.round(lerp(a[2], b[2], t))})`;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const lightCanvas = document.createElement('canvas');
  lightCanvas.width = FIELD.width;
  lightCanvas.height = FIELD.height;
  const lightCtx = lightCanvas.getContext('2d');

  // Deterministic ground decoration, placed once from a fixed seed.
  const decorRandom = createRandom(20261201);
  const tufts = [];
  for (let i = 0; i < 130; i += 1) {
    tufts.push({
      x: decorRandom() * FIELD.width,
      y: decorRandom() * FIELD.height,
      kind: decorRandom() < 0.75 ? 'grass' : 'flower',
      hue: decorRandom(),
    });
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    canvas.style.width = `${window.innerWidth}px`;
    canvas.style.height = `${window.innerHeight}px`;
  }
  resize();
  window.addEventListener('resize', resize);

  function transform() {
    const scale = Math.min(canvas.width / FIELD.width, canvas.height / FIELD.height);
    const ox = (canvas.width - FIELD.width * scale) / 2;
    const oy = (canvas.height - FIELD.height * scale) / 2;
    ctx.setTransform(scale, 0, 0, scale, ox, oy);
  }

  function drawHeart(x, y, size, filled, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = filled ? PALETTE.heart : 'rgba(255,255,255,0.22)';
    ctx.beginPath();
    ctx.moveTo(x, y + size * 0.35);
    ctx.bezierCurveTo(x - size * 0.55, y - size * 0.25, x - size * 0.25, y - size * 0.6, x, y - size * 0.15);
    ctx.bezierCurveTo(x + size * 0.25, y - size * 0.6, x + size * 0.55, y - size * 0.25, x, y + size * 0.35);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawFlame(x, y, size, time, flicker) {
    const wobble = Math.sin(time * 9 + flicker) * size * 0.08;
    ctx.save();
    ctx.fillStyle = PALETTE.fireEdge;
    ctx.beginPath();
    ctx.ellipse(x, y, size * 0.55, size * 0.8, wobble * 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.fireMid;
    ctx.beginPath();
    ctx.ellipse(x + wobble * 0.4, y + size * 0.08, size * 0.38, size * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.fireCore;
    ctx.beginPath();
    ctx.ellipse(x + wobble * 0.6, y + size * 0.18, size * 0.2, size * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawWorld(world, time) {
    const state = world.state;
    const dark = world.darkness();
    // Ground: green by day, cold dark green by night.
    ctx.fillStyle = lerpColor(PALETTE.grassDay, PALETTE.grassNight, dark);
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    // Mown patches for texture.
    ctx.fillStyle = lerpColor(PALETTE.grassDay2, PALETTE.grassNight2, dark);
    for (let i = 0; i < 9; i += 1) {
      const px = ((i * 397) % FIELD.width);
      const py = ((i * 211) % FIELD.height);
      ctx.beginPath();
      ctx.ellipse(px + 90, py + 60, 130, 46, 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
    // Grass tufts and flowers.
    for (const tuft of tufts) {
      if (tuft.kind === 'grass') {
        ctx.strokeStyle = lerpColor('#5d8f43', '#223626', dark);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(tuft.x, tuft.y);
        ctx.lineTo(tuft.x - 3, tuft.y - 8);
        ctx.moveTo(tuft.x + 3, tuft.y);
        ctx.lineTo(tuft.x + 4, tuft.y - 9);
        ctx.stroke();
      } else {
        ctx.fillStyle = tuft.hue < 0.5 ? '#e8a2b8' : '#f2e394';
        ctx.beginPath();
        ctx.arc(tuft.x, tuft.y, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Campfire: stone ring, logs, flame, glow.
    ctx.fillStyle = '#7d7468';
    for (let i = 0; i < 7; i += 1) {
      const angle = (i / 7) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(CAMPFIRE.x + Math.cos(angle) * 26, CAMPFIRE.y + Math.sin(angle) * 26, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#5d4126';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(CAMPFIRE.x - 14, CAMPFIRE.y + 8);
    ctx.lineTo(CAMPFIRE.x + 14, CAMPFIRE.y - 8);
    ctx.moveTo(CAMPFIRE.x + 14, CAMPFIRE.y + 8);
    ctx.lineTo(CAMPFIRE.x - 14, CAMPFIRE.y - 8);
    ctx.stroke();
    drawFlame(CAMPFIRE.x, CAMPFIRE.y - 6, 22, time, 0);

    // Resources.
    for (const resource of state.resources) {
      const sway = Math.sin(time * 1.4 + resource.sway) * 2;
      if (resource.kind === 'tree') {
        ctx.fillStyle = PALETTE.treeTrunk;
        ctx.fillRect(resource.x - 5, resource.y - 6, 10, 22);
        ctx.fillStyle = PALETTE.treeLeaf2;
        ctx.beginPath();
        ctx.arc(resource.x + sway * 0.4, resource.y - 26, 20, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = PALETTE.treeLeaf;
        ctx.beginPath();
        ctx.arc(resource.x - 8 + sway * 0.5, resource.y - 16, 14, 0, Math.PI * 2);
        ctx.arc(resource.x + 9 + sway * 0.5, resource.y - 18, 13, 0, Math.PI * 2);
        ctx.fill();
      } else if (resource.kind === 'rock') {
        ctx.fillStyle = PALETTE.rockDark;
        ctx.beginPath();
        ctx.moveTo(resource.x - 20, resource.y + 10);
        ctx.lineTo(resource.x - 12, resource.y - 14);
        ctx.lineTo(resource.x + 8, resource.y - 18);
        ctx.lineTo(resource.x + 20, resource.y + 2);
        ctx.lineTo(resource.x + 12, resource.y + 12);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = PALETTE.rock;
        ctx.beginPath();
        ctx.moveTo(resource.x - 14, resource.y + 6);
        ctx.lineTo(resource.x - 8, resource.y - 10);
        ctx.lineTo(resource.x + 8, resource.y - 12);
        ctx.lineTo(resource.x + 14, resource.y + 4);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillStyle = PALETTE.bush;
        ctx.beginPath();
        ctx.arc(resource.x - 9, resource.y, 12, 0, Math.PI * 2);
        ctx.arc(resource.x + 9, resource.y - 3, 12, 0, Math.PI * 2);
        ctx.arc(resource.x, resource.y - 10, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = PALETTE.berry;
        for (let i = 0; i < resource.hp; i += 1) {
          ctx.beginPath();
          ctx.arc(resource.x - 10 + i * 10, resource.y - 6, 3.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      // Remaining hits as small pips under the resource.
      if (resource.hp < resource.maxHp) {
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        for (let i = 0; i < resource.hp; i += 1) {
          ctx.fillRect(resource.x - 12 + i * 8, resource.y + 18, 5, 5);
        }
      }
    }

    // Builds: spikes first (under feet), then walls, then torches.
    for (const build of state.builds) {
      if (build.kind !== 'spike') continue;
      ctx.fillStyle = PALETTE.spike;
      for (let i = 0; i < 3; i += 1) {
        for (let j = 0; j < 3; j += 1) {
          const sx = build.x + 7 + i * 14;
          const sy = build.y + 8 + j * 13;
          ctx.beginPath();
          ctx.moveTo(sx - 5, sy + 5);
          ctx.lineTo(sx, sy - 6);
          ctx.lineTo(sx + 5, sy + 5);
          ctx.closePath();
          ctx.fill();
        }
      }
    }
    for (const build of state.builds) {
      if (build.kind !== 'wall') continue;
      ctx.fillStyle = PALETTE.wallDark;
      ctx.fillRect(build.x, build.y, build.size, build.size);
      ctx.fillStyle = PALETTE.wall;
      ctx.fillRect(build.x + 3, build.y + 3, build.size - 6, build.size - 6);
      ctx.strokeStyle = PALETTE.wallDark;
      ctx.lineWidth = 2;
      for (let i = 1; i < 3; i += 1) {
        ctx.beginPath();
        ctx.moveTo(build.x + 3, build.y + (build.size / 3) * i);
        ctx.lineTo(build.x + build.size - 3, build.y + (build.size / 3) * i);
        ctx.stroke();
      }
      // Damage cracks.
      if (build.hp < BUILD.wall.hp) {
        ctx.strokeStyle = 'rgba(30,16,8,0.8)';
        ctx.beginPath();
        ctx.moveTo(build.x + 8, build.y + 6);
        ctx.lineTo(build.x + 20, build.y + 22);
        ctx.lineTo(build.x + 14, build.y + 38);
        ctx.stroke();
      }
    }
    for (const build of state.builds) {
      if (build.kind !== 'torch') continue;
      ctx.strokeStyle = '#5d4126';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(build.x + build.size / 2, build.y + build.size);
      ctx.lineTo(build.x + build.size / 2, build.y + build.size / 2);
      ctx.stroke();
      drawFlame(build.x + build.size / 2, build.y + build.size / 2 - 6, 13, time, build.flicker);
    }

    // Wolves.
    for (const wolf of state.wolves) {
      const flash = wolf.flashT > 0;
      ctx.save();
      ctx.translate(wolf.x, wolf.y);
      // Shadow.
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath();
      ctx.ellipse(0, 10, 16, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = flash ? '#ff8a7a' : PALETTE.wolf;
      ctx.beginPath();
      ctx.ellipse(0, 0, 18, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      // Ears and snout, facing the player.
      const angle = Math.atan2(state.player.y - wolf.y, state.player.x - wolf.x);
      const hx = Math.cos(angle) * 14;
      const hy = Math.sin(angle) * 9;
      ctx.beginPath();
      ctx.arc(hx, hy, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.wolfDark;
      ctx.beginPath();
      ctx.moveTo(-12, -8);
      ctx.lineTo(-16, -18);
      ctx.lineTo(-6, -11);
      ctx.closePath();
      ctx.moveTo(12, -8);
      ctx.lineTo(16, -18);
      ctx.lineTo(6, -11);
      ctx.closePath();
      ctx.fill();
      // Eyes.
      ctx.fillStyle = PALETTE.wolfEye;
      ctx.beginPath();
      ctx.arc(hx - 3, hy - 3, 2.2, 0, Math.PI * 2);
      ctx.arc(hx + 3, hy - 3, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      // Health bar when hurt.
      if (wolf.hp < WOLF.hp) {
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.fillRect(wolf.x - 16, wolf.y - 28, 32, 5);
        ctx.fillStyle = '#ff5a4d';
        ctx.fillRect(wolf.x - 15, wolf.y - 27, 30 * (wolf.hp / WOLF.hp), 3);
      }
    }

    // Player.
    const player = state.player;
    const blink = player.invulnT > 0 && Math.floor(time * 12) % 2 === 0;
    ctx.save();
    ctx.globalAlpha = blink ? 0.45 : 1;
    ctx.translate(player.x, player.y);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(0, 12, 14, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    // Axe swing arc.
    if (player.swingT > 0) {
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      const sweep = (1 - player.swingT / ATTACK.swingSeconds) * 1.9 - 0.95;
      ctx.arc(0, 0, 34, player.facing - 0.95 + sweep * 0.4, player.facing + 0.95);
      ctx.stroke();
    }
    // Body and head.
    ctx.fillStyle = player.axeUpgraded ? '#7a5a2e' : PALETTE.player;
    ctx.beginPath();
    ctx.arc(0, 2, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.skin;
    ctx.beginPath();
    ctx.arc(Math.cos(player.facing) * 3, -8 + Math.sin(player.facing) * 2, 8, 0, Math.PI * 2);
    ctx.fill();
    // Hood.
    ctx.fillStyle = player.axeUpgraded ? '#5d4126' : PALETTE.playerDark;
    ctx.beginPath();
    ctx.arc(Math.cos(player.facing) * 2, -11 + Math.sin(player.facing) * 2, 8.5, Math.PI * 0.95, Math.PI * 2.05);
    ctx.fill();
    // Axe in hand.
    const handX = Math.cos(player.facing) * 16;
    const handY = Math.sin(player.facing) * 16 + 2;
    ctx.strokeStyle = '#6b4a2b';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(handX, handY);
    ctx.lineTo(handX + Math.cos(player.facing + 0.6) * 12, handY + Math.sin(player.facing + 0.6) * 12);
    ctx.stroke();
    ctx.fillStyle = '#c8ccd2';
    ctx.beginPath();
    ctx.arc(handX + Math.cos(player.facing + 0.6) * 14, handY + Math.sin(player.facing + 0.6) * 14, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Gather progress ring over the resource being worked.
    if (player.gatherTarget) {
      const target = player.gatherTarget;
      const hitSeconds = player.axeUpgraded ? GATHER.hitSecondsUpgraded : GATHER.hitSeconds;
      const progress = player.gatherT / hitSeconds;
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(target.x, target.y - 30, 12, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
      ctx.stroke();
    }

    // Particles.
    for (const particle of state.particles) {
      ctx.globalAlpha = Math.max(0, particle.life / particle.maxLife);
      ctx.fillStyle = particle.color;
      ctx.fillRect(particle.x - particle.size / 2, particle.y - particle.size / 2, particle.size, particle.size);
    }
    ctx.globalAlpha = 1;

    // Night darkness with holes of light.
    if (dark > 0.01) {
      lightCtx.setTransform(1, 0, 0, 1, 0, 0);
      lightCtx.globalCompositeOperation = 'source-over';
      lightCtx.clearRect(0, 0, FIELD.width, FIELD.height);
      lightCtx.fillStyle = `rgba(5, 8, 22, ${0.82 * dark})`;
      lightCtx.fillRect(0, 0, FIELD.width, FIELD.height);
      lightCtx.globalCompositeOperation = 'destination-out';
      const hole = (x, y, radius) => {
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(radius)) return;
        const gradient = lightCtx.createRadialGradient(x, y, 8, x, y, radius);
        gradient.addColorStop(0, 'rgba(0,0,0,1)');
        gradient.addColorStop(0.7, 'rgba(0,0,0,0.85)');
        gradient.addColorStop(1, 'rgba(0,0,0,0)');
        lightCtx.fillStyle = gradient;
        lightCtx.beginPath();
        lightCtx.arc(x, y, radius, 0, Math.PI * 2);
        lightCtx.fill();
      };
      hole(CAMPFIRE.x, CAMPFIRE.y, CAMPFIRE.light);
      for (const build of state.builds) {
        if (build.kind === 'torch') hole(build.x + build.size / 2, build.y + build.size / 2, BUILD.torch.light);
      }
      hole(player.x, player.y, 95);
      ctx.drawImage(lightCanvas, 0, 0);
    }
  }

  function drawHud(world, ui) {
    const state = world.state;
    const player = state.player;
    // Top-left panel: hearts, hunger, day.
    ctx.fillStyle = PALETTE.hudPanel;
    roundRect(ctx, 14, 12, 250, 92, 10);
    ctx.fill();
    const hearts = Math.ceil(player.hp / 10);
    for (let i = 0; i < 10; i += 1) {
      drawHeart(34 + i * 22, 34, 17, i < hearts, i < hearts ? 1 : 0.5);
    }
    // Hunger bar.
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    roundRect(ctx, 24, 56, 200, 12, 6);
    ctx.fill();
    ctx.fillStyle = PALETTE.hunger;
    roundRect(ctx, 24, 56, 200 * (player.hunger / PLAYER.maxHunger), 12, 6);
    ctx.fill();
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = '600 13px ' + FONT;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('HUNGER', 24, 84);
    ctx.fillStyle = player.hunger < 25 ? '#ff6b5e' : PALETTE.hudMuted;
    ctx.fillText(`${Math.ceil(player.hunger)}`, 90, 84);

    // Top-centre: day and time dial.
    const progress = world.cycleProgress();
    const isNight = state.phase === 'night';
    ctx.fillStyle = PALETTE.hudPanel;
    roundRect(ctx, FIELD.width / 2 - 110, 12, 220, 52, 10);
    ctx.fill();
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = '700 20px ' + FONT;
    ctx.textAlign = 'center';
    ctx.fillText(`Day ${state.day}  ${isNight ? '· Night' : '· Day'}`, FIELD.width / 2, 32);
    // Dial: sun/moon travelling an arc.
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(FIELD.width / 2, 52, 14, Math.PI, 0);
    ctx.stroke();
    const dialAngle = Math.PI + progress * Math.PI;
    const dx = FIELD.width / 2 + Math.cos(dialAngle) * 14;
    const dy = 52 - Math.sin(dialAngle) * 14;
    ctx.fillStyle = isNight ? '#e8e4d2' : '#ffd23f';
    ctx.beginPath();
    ctx.arc(dx, dy, 6, 0, Math.PI * 2);
    ctx.fill();

    // Top-right: inventory counts.
    ctx.fillStyle = PALETTE.hudPanel;
    roundRect(ctx, FIELD.width - 224, 12, 210, 52, 10);
    ctx.fill();
    const inv = state.inv;
    const items = [
      { label: 'Wood', value: inv.wood, color: '#a9713f' },
      { label: 'Stone', value: inv.stone, color: '#9aa0a8' },
      { label: 'Berry', value: inv.berry, color: '#e5484d' },
    ];
    ctx.font = '700 16px ' + FONT;
    ctx.textAlign = 'left';
    items.forEach((item, i) => {
      const x = FIELD.width - 210 + i * 70;
      ctx.fillStyle = item.color;
      ctx.beginPath();
      ctx.arc(x + 8, 38, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.hudText;
      ctx.fillText(`${item.value}`, x + 20, 39);
      ctx.fillStyle = PALETTE.hudMuted;
      ctx.font = '600 10px ' + FONT;
      ctx.fillText(item.label.toUpperCase(), x, 56);
      ctx.font = '700 16px ' + FONT;
    });

    // Messages under the day panel.
    ctx.textAlign = 'center';
    ctx.font = '600 15px ' + FONT;
    state.messages.forEach((message, i) => {
      ctx.globalAlpha = Math.min(1, message.ttl);
      ctx.fillStyle = 'rgba(12,16,24,0.7)';
      const width = ctx.measureText(message.text).width + 24;
      roundRect(ctx, FIELD.width / 2 - width / 2, 74 + i * 30, width, 24, 8);
      ctx.fill();
      ctx.fillStyle = '#ffe9a8';
      ctx.fillText(message.text, FIELD.width / 2, 87 + i * 30);
    });
    ctx.globalAlpha = 1;

    // Bottom hotbar: axe, wall, torch, spike, berry.
    const slots = [
      { key: '1', name: player.axeUpgraded ? 'Stone Axe' : 'Axe', cost: '', count: null },
      { key: '2', name: 'Wall', cost: '4 wood', count: null },
      { key: '3', name: 'Torch', cost: '2 wood', count: null },
      { key: '4', name: 'Spike', cost: '3w+2s', count: null },
      { key: '5', name: 'Berry', cost: '', count: inv.berry },
    ];
    const slotSize = 62;
    const gap = 8;
    const barWidth = slots.length * slotSize + (slots.length - 1) * gap;
    const barX = (FIELD.width - barWidth) / 2;
    const barY = FIELD.height - slotSize - 14;
    slots.forEach((slot, i) => {
      const x = barX + i * (slotSize + gap);
      const affordable = slot.key === '1'
        ? !player.axeUpgraded
        : slot.key === '2'
          ? inv.wood >= 4
          : slot.key === '3'
            ? inv.wood >= 2
            : slot.key === '4'
              ? inv.wood >= 3 && inv.stone >= 2
              : inv.berry > 0;
      ctx.fillStyle = affordable ? PALETTE.hudPanel : 'rgba(12,16,24,0.45)';
      roundRect(ctx, x, barY, slotSize, slotSize, 8);
      ctx.fill();
      if (ui.lastBuild === Number(slot.key) && ui.lastBuildT > 0) {
        ctx.strokeStyle = '#ffd23f';
        ctx.lineWidth = 3;
        roundRect(ctx, x, barY, slotSize, slotSize, 8);
        ctx.stroke();
      }
      ctx.fillStyle = PALETTE.hudMuted;
      ctx.font = '700 11px ' + FONT;
      ctx.textAlign = 'left';
      ctx.fillText(slot.key, x + 6, barY + 14);
      ctx.fillStyle = affordable ? PALETTE.hudText : 'rgba(255,255,255,0.45)';
      ctx.font = '700 12px ' + FONT;
      ctx.textAlign = 'center';
      ctx.fillText(slot.name, x + slotSize / 2, barY + 34);
      if (slot.cost) {
        ctx.fillStyle = PALETTE.hudMuted;
        ctx.font = '600 10px ' + FONT;
        ctx.fillText(slot.cost, x + slotSize / 2, barY + 50);
      }
      if (slot.count !== null) {
        ctx.fillStyle = PALETTE.hudText;
        ctx.font = '700 13px ' + FONT;
        ctx.fillText(`×${slot.count}`, x + slotSize / 2, barY + 50);
      }
    });

    // Controls hint, bottom-right.
    ctx.fillStyle = 'rgba(12,16,24,0.6)';
    roundRect(ctx, FIELD.width - 330, FIELD.height - 34, 316, 22, 6);
    ctx.fill();
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.font = '600 12px ' + FONT;
    ctx.textAlign = 'right';
    ctx.fillText('WASD move · E gather · Click/Space attack · Q eat · B build', FIELD.width - 22, FIELD.height - 22);

    // Build panel.
    if (ui.buildOpen) {
      const panelW = 300;
      const panelH = 168;
      const px = (FIELD.width - panelW) / 2;
      const py = (FIELD.height - panelH) / 2 - 40;
      ctx.fillStyle = 'rgba(10,13,20,0.92)';
      roundRect(ctx, px, py, panelW, panelH, 12);
      ctx.fill();
      ctx.strokeStyle = '#ffd23f';
      ctx.lineWidth = 2;
      roundRect(ctx, px, py, panelW, panelH, 12);
      ctx.stroke();
      ctx.fillStyle = PALETTE.hudText;
      ctx.font = '700 18px ' + FONT;
      ctx.textAlign = 'center';
      ctx.fillText('Build & Craft', FIELD.width / 2, py + 28);
      const rows = [
        { key: '1', text: 'Wall — 4 wood (blocks wolves)', ok: inv.wood >= 4 },
        { key: '2', text: 'Torch — 2 wood (light)', ok: inv.wood >= 2 },
        { key: '3', text: 'Spikes — 3 wood + 2 stone', ok: inv.wood >= 3 && inv.stone >= 2 },
        { key: '4', text: player.axeUpgraded ? 'Stone axe — owned' : 'Stone axe — 2 wood + 3 stone', ok: !player.axeUpgraded && inv.wood >= 2 && inv.stone >= 3 },
      ];
      ctx.font = '600 14px ' + FONT;
      rows.forEach((row, i) => {
        ctx.fillStyle = row.ok ? PALETTE.hudText : 'rgba(255,255,255,0.4)';
        ctx.fillText(`[${row.key}]  ${row.text}`, FIELD.width / 2, py + 58 + i * 26);
      });
      ctx.fillStyle = PALETTE.hudMuted;
      ctx.font = '600 12px ' + FONT;
      ctx.fillText('Press a number to build at your feet · B to close', FIELD.width / 2, py + panelH - 12);
    }
  }

  function drawOverlay(title, lines, accent) {
    ctx.fillStyle = 'rgba(8, 10, 18, 0.72)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = accent;
    ctx.font = '800 64px ' + FONT;
    ctx.fillText(title, FIELD.width / 2, 220);
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = '600 19px ' + FONT;
    lines.forEach((line, i) => {
      ctx.fillText(line, FIELD.width / 2, 272 + i * 32);
    });
  }

  function draw(world, screen, best, ui, time) {
    transform();
    ctx.fillStyle = '#11141b';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    drawWorld(world, time);
    drawHud(world, ui);
    if (screen === SCREEN_TITLE) {
      drawOverlay('EMBERFALL', [
        'Survive the night. Gather by day, build by dusk, fight by firelight.',
        'WASD move · E gather · Click / Space attack · Q eat berries · B build menu',
        'Walls block wolves. Torches push back the dark. Spikes bite back.',
        `Survive ${NIGHTS_TO_WIN} nights to win.  Best so far: ${best} night${best === 1 ? '' : 's'}.`,
        '',
        'Press SPACE to start',
      ], PALETTE.title);
    } else if (screen === SCREEN_PAUSED) {
      drawOverlay('PAUSED', ['Press P to keep playing.'], PALETTE.hudText);
    } else if (screen === SCREEN_OVER) {
      const state = world.state;
      drawOverlay('YOU DIDN\'T MAKE IT', [
        state.cause,
        `Survived ${state.day - 1} night${state.day - 1 === 1 ? '' : 's'} · ${state.kills} wolves slain · ${state.gathered} gathered · ${state.built} built`,
        `Best so far: ${best} night${best === 1 ? '' : 's'}.`,
        '',
        'Press SPACE to try again',
      ], '#ff6b5e');
    } else if (screen === SCREEN_WIN) {
      const state = world.state;
      drawOverlay('YOU SURVIVED!', [
        `Three nights by the fire — dawn breaks on day ${state.day}.`,
        `${state.kills} wolves slain · ${state.gathered} gathered · ${state.built} built`,
        '',
        'Press SPACE to play again',
      ], PALETTE.title);
    }
  }

  return { draw, resize };
}
