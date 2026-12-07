// 시드에서 시작하는 수요 난수. 엔진은 Math.random을 쓰지 않습니다.
// 3D 아스팔트 텍스처의 Math.random과는 별개이며, 그쪽은 재현성과 무관합니다.

// 수요 난수와 겹치지 않는 공정 스트림 시드. 고장·불량만 이 값을 씁니다.
export function deriveProcessSeed(seed) {
  let x = ((seed >>> 0) ^ 0xA5A5F00D) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x7FEB352D) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 0x846CA68B) >>> 0;
  x = (x ^ (x >>> 16)) >>> 0;
  return x === 0 ? 1 : x;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randn(rng) { // Box-Muller, 표준정규 하나
  let u = 0, v = 0;
  while (u === 0) u = rng();
  while (v === 0) v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export function poisson(rng, lambda) { // Knuth, λ≈40이면 충분
  if (lambda <= 0) return 0;
  const L = Math.exp(-lambda);
  let k = 0, p = 1;
  do { k += 1; p *= rng(); } while (p > L);
  return k - 1;
}
