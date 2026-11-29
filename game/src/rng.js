// A seeded random number generator, so a scene built from a seed comes
// out the same every time you build it. Nothing the player can see twice
// ever comes from Math.random — the yard has to be repeatable, or the
// screenshots would never match from one run to the next.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Pull one item out of a list with the seeded generator.
export function pick(rng, list) {
  return list[Math.floor(rng() * list.length)];
}
