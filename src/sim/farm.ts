// Farming (§7): plots, planting/harvest jobs, sprinkler watering, growth at dawn.
import { DATA } from '../core/data';
import type { GameState } from './state';
import { mdef } from './state';
import { makePlot } from './state';
import type { SimEvent } from './events';
import { metaMod } from './meta';
import { kidChoreBonus } from './people';

const eco = DATA.economy;

export function choreSpeedMult(state: GameState): number {
  const weakened = state.weakenedStacks > 0 ? eco.weakenedChoreSpeedMult : 1;
  return mdef(state.mech).lifterEfficiency * weakened * kidChoreBonus(state);
}

function mechAtPlot(state: GameState, plot: { x: number; z: number }): boolean {
  const m = state.mech.pos;
  const margin = 10;
  return m.x >= plot.x - margin && m.x <= plot.x + eco.plotSizeM + margin
    && m.z >= plot.z - margin && m.z <= plot.z + eco.plotSizeM + margin;
}

export function plotWatered(state: GameState, plot: { x: number; z: number }): boolean {
  const cx = plot.x + eco.plotSizeM / 2, cz = plot.z + eco.plotSizeM / 2;
  return state.sprinklers.some((sp) => !sp.destroyed && Math.hypot(sp.x - cx, sp.z - cz) <= eco.sprinklerRangeM);
}

export function farmSystem(state: GameState, dt: number, events: SimEvent[]): void {
  // active chore job progresses while the mech is at the plot, by day, in work loadout
  const job = state.job;
  if (job !== null) {
    const plot = state.plots.find((p) => p.id === job.plotId);
    if (!plot) {
      state.job = null;
    } else if (
      state.time.phase === 'day' && state.player.mode === 'mech' && !state.mech.destroyed
      && state.mech.loadout === 'work' && mechAtPlot(state, plot)
    ) {
      job.t += dt * choreSpeedMult(state);
      if (job.t >= job.total) {
        if (job.type === 'plant' && job.crop) {
          const fresh = makePlot(plot.id, plot.x, plot.z, job.crop);
          plot.crop = job.crop;
          plot.stage = 'planted';
          plot.nightsGrown = 0;
          plot.plants = fresh.plants;
          events.push({ type: 'planted', plotId: plot.id, crop: job.crop });
        } else if (job.type === 'harvest') {
          const cropDef = DATA.crops[plot.crop as keyof typeof DATA.crops];
          const aliveFrac = plot.plants.length === 0 ? 0 : plot.plants.filter((p) => p.alive).length / plot.plants.length;
          const value = Math.round(cropDef.saleValuePerPlot * aliveFrac);
          state.granary[plot.crop!] = (state.granary[plot.crop!] ?? 0) + Math.round(value * metaMod(state, 'yieldMult', 1));
          events.push({ type: 'harvested', plotId: plot.id, crop: plot.crop, value, aliveFrac });
          plot.crop = null;
          plot.stage = 'empty';
          plot.plants = [];
          plot.nightsGrown = 0;
        }
        state.job = null;
      }
    }
  }

  // watered flag mirrors live sprinklers
  for (const plot of state.plots) plot.watered = plotWatered(state, plot);
}

/** Called at dawn: crops grow one night if watered (§7.1: no water → growth paused). */
export function growthAtDawn(state: GameState, events: SimEvent[]): void {
  for (const plot of state.plots) {
    if (plot.stage !== 'planted' || plot.crop === null) continue;
    if (!plot.watered) {
      events.push({ type: 'growthPaused', plotId: plot.id });
      continue;
    }
    plot.nightsGrown += 1;
    const def = DATA.crops[plot.crop as keyof typeof DATA.crops];
    if (plot.nightsGrown >= def.growNights) {
      plot.stage = 'mature';
      events.push({ type: 'cropMature', plotId: plot.id, crop: plot.crop });
    }
  }
}
