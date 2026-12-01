// Boot and the one loop: input is read every frame, the world advances in fixed
// 1/60 s steps (several in a slow frame, none in a fast one), and the renderer
// paints what is there. The game moves between five screens: title, play,
// paused, game over and victory.
//
// ?seed=N fixes the world layout. ?shot=start|play|night|end (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, NIGHTS_TO_WIN, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_HIT, EVENT_OVER, EVENT_WIN } from './world.js';
import { ACTION_ATTACK, ACTION_CONFIRM, ACTION_EAT, ACTION_MENU, ACTION_PAUSE, createInput } from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE, SCREEN_WIN } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world, scene.screen, scene.best, { buildOpen: false, lastBuild: 0, lastBuildT: 0 }, world.state.elapsed);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let buildOpen = false;
  let lastBuild = 0;
  let lastBuildT = 0;
  let accumulator = 0;
  let last = performance.now();

  // Screen readers (and anyone watching the page's text) hear the screen changes and each hit.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    accumulator = 0;
    buildOpen = false;
    screen = SCREEN_PLAY;
    announce(`Playing. Survive ${NIGHTS_TO_WIN} nights.`);
  }

  function endGame(won) {
    const nights = won ? NIGHTS_TO_WIN : world.state.day - 1;
    if (nights > best) {
      best = nights;
      saveBest(best);
    }
    screen = won ? SCREEN_WIN : SCREEN_OVER;
    announce(won ? 'You survived!' : `Game over. ${world.state.cause}`);
  }

  function handleActions() {
    const actions = input.takeActions();
    const choice = input.takeBuildChoice();
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER || screen === SCREEN_WIN)) {
      startGame();
      return { attack: false, eat: false, build: 0 };
    }
    if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
    if (actions & ACTION_MENU && screen === SCREEN_PLAY) {
      buildOpen = !buildOpen;
    }
    let build = 0;
    if (screen === SCREEN_PLAY && choice >= 1 && choice <= 4) {
      build = choice;
      lastBuild = choice;
      lastBuildT = 1.2;
    }
    return {
      attack: Boolean(actions & (ACTION_ATTACK | ACTION_CONFIRM)) && screen === SCREEN_PLAY,
      eat: Boolean(actions & ACTION_EAT) || (screen === SCREEN_PLAY && choice === 5),
      build,
    };
  }

  function step(frameInput) {
    const dir = input.direction();
    const pointer = input.pointer();
    let aim = null;
    if (frameInput.attack && pointer.seen) {
      aim = Math.atan2(pointer.y - world.state.player.y, pointer.x - world.state.player.x);
    }
    const events = world.step(STEP, {
      mx: dir.x,
      my: dir.y,
      gather: input.gather(),
      attack: frameInput.attack,
      eat: frameInput.eat,
      build: frameInput.build,
      aim,
    });
    if (events & EVENT_OVER) endGame(false);
    else if (events & EVENT_WIN) endGame(true);
    else if (events & EVENT_HIT) announce(`Hit! ${Math.ceil(world.state.player.hp)} health left.`);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    const frameInput = handleActions();
    lastBuildT = Math.max(0, lastBuildT - (now - last) / 1000 - 0.016);
    if (screen === SCREEN_TITLE) {
      world.step(STEP, { mx: 0, my: 0, gather: false, attack: false, eat: false, build: 0, aim: null });
      // The title screen is ambience only: never let the idle world die behind it.
      if (world.state.over) world.reset();
    } else if (screen === SCREEN_PLAY) {
      while (accumulator >= STEP) {
        step(frameInput);
        accumulator -= STEP;
        if (screen !== SCREEN_PLAY) break;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world, screen, best, { buildOpen, lastBuild, lastBuildT }, world.state.elapsed);
  }

  // Leaving the tab pauses a running game rather than letting wolves bite unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  // Test and screenshot hooks: the playtest driver reads the live world here.
  window.__emberfall = { world, get screen() { return screen; } };

  announce('Emberfall. Press Space or click to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
