// Meta progression (§12): global tree effects + in-run chassis minitrees.
// Unlocked node ids are snapshotted into state at newRun (deterministic + serializable).
import { DATA } from '../core/data';
import type { GameState } from './state';

interface MetaNode { id: string; branch: string; name: string; cost: number; effect?: string; value?: number; requires?: string; item?: string }
interface TreeNode { id: string; name: string; cost: number; effect: string; value: number }

export const metaNodes = (): MetaNode[] => DATA.metaTree.nodes as MetaNode[];

/** Multiplier-style effect across the global tree; multiplicative stacking, tiers supersede via requires-chains being cumulative in data values (values are absolute per tier, so take the strongest). */
export function metaMod(state: GameState, key: string, dflt: number): number {
  let best: number | null = null;
  for (const n of metaNodes()) {
    if (n.effect !== key || !state.metaUnlocked.includes(n.id)) continue;
    const v = n.value ?? dflt;
    // tiered chains carry absolute values (e.g. 0.9/0.8/0.7): pick the furthest from default
    if (best === null || Math.abs(v - dflt) > Math.abs(best - dflt)) best = v;
  }
  return best ?? dflt;
}

/** Additive effect (startCredits, footHp, doorHpBonus, siloBonus, startCattle...). */
export function metaAdd(state: GameState, key: string): number {
  let sum = 0;
  let bestTier = 0;
  for (const n of metaNodes()) {
    if (n.effect !== key || !state.metaUnlocked.includes(n.id)) continue;
    const v = n.value ?? 0;
    if (n.requires !== undefined || metaNodes().some((m) => m.requires === n.id && m.effect === key)) {
      bestTier = Math.max(bestTier, v); // tiered chain: absolute per tier
    } else {
      sum += v;
    }
  }
  return sum + bestTier;
}

/** In-run chassis minitree modifier (§12.3): multiplicative across bought nodes of the current chassis. */
export function skillMod(state: GameState, key: string, dflt = 1): number {
  const tree = (DATA.mechTrees as Record<string, TreeNode[]>)[state.mech.chassis];
  if (!tree) return dflt;
  let out = dflt;
  for (const n of tree) {
    if (n.effect === key && state.mechSkills.includes(n.id)) out *= n.value;
  }
  return out;
}

export function chassisTree(chassis: string): TreeNode[] {
  return (DATA.mechTrees as Record<string, TreeNode[]>)[chassis] ?? [];
}

/** Freighter catalog / build gating (§12.2): baseline + arsenal unlocks; farm goods ungated. */
export function itemUnlocked(state: GameState, itemId: string): boolean {
  const mt = DATA.metaTree as unknown as { baseline: string[] };
  if (mt.baseline.includes(itemId)) return true;
  if (itemId.startsWith('seed_') || itemId === 'calf' || itemId.startsWith('sensor_')) return true;
  return metaNodes().some((n) =>
    n.branch === 'arsenal' && n.item === itemId && state.metaUnlocked.includes(n.id));
}
