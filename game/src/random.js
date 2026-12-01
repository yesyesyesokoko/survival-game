// A small seeded random number generator (linear congruential generator with a
// xorshift finish): the same seed gives the same game, which is what makes the
// screenshot scenes repeatable.

export function createRandom(seed) {
  let state = (seed | 0) >>> 0;
  if (state === 0) state = 0x9e3779b9;
  return function random() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    let t = state ^ (state >>> 15);
    t = Math.imul(t, 0x85ebca6b) >>> 0;
    t ^= t >>> 13;
    return (t >>> 0) / 4294967296;
  };
}

/** An integer in [min, max] from a random function. */
export function randomInt(random, min, max) {
  return min + Math.floor(random() * (max - min + 1));
}

/** Pick one element of an array from a random function. */
export function randomPick(random, array) {
  return array[Math.floor(random() * array.length)];
}
