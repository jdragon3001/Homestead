// Pure ray/AABB geometry for aim-assist — no THREE dependency so it's unit-testable in isolation.

/** Distance along ray (o,dir) to the MID-CHORD of an axis-aligned building box (y 0..hy), or null on a miss.
 *  We aim at the interior midpoint, not the near face: the crosshair ray is cast from the camera but the
 *  round flies from the muzzle (offset laterally). For a narrow footprint (silo/house) a near-face aim point
 *  lets the muzzle→point line graze past into the ground behind; the mid-chord guarantees the line traverses
 *  the footprint so the shot actually strikes the building. */
export function rayBoxMidChord(
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  cx: number, cz: number, w: number, d: number, hy: number,
): number | null {
  const lo = [cx - w / 2, 0, cz - d / 2], hi = [cx + w / 2, hy, cz + d / 2];
  const op = [ox, oy, oz], dp = [dx, dy, dz];
  let tmin = 0, tmax = Infinity;
  for (let a = 0; a < 3; a++) {
    if (Math.abs(dp[a]!) < 1e-6) { if (op[a]! < lo[a]! || op[a]! > hi[a]!) return null; continue; }
    let t1 = (lo[a]! - op[a]!) / dp[a]!, t2 = (hi[a]! - op[a]!) / dp[a]!;
    if (t1 > t2) { const s = t1; t1 = t2; t2 = s; }
    tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
  }
  const enter = Math.max(tmin, 0);
  return tmax >= enter && tmax > 0 ? (enter + tmax) / 2 : null;
}
