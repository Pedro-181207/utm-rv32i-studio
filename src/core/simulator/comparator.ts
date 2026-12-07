import { Program } from '../ir';
import { PipelineSimulator } from './pipelineSim';
import { SingleCycleSimulator } from './singleCycleSim';

export interface ComparisonResult {
  singleCycle: {
    cycles: number;
    retired: number;
    cpi: number;
    halted: boolean;
    haltReason: string | null;
    ms: number;
  };
  pipelined: {
    cycles: number;
    retired: number;
    cpi: number;
    stalls: number;
    flushes: number;
    forwardingEx: number;
    forwardingMem: number;
    halted: boolean;
    haltReason: string | null;
    ms: number;
  };
  theoreticalStageSpeedup: number;
  effectiveThroughputGain: number;
  statesMatch: boolean;
  mismatchDetail: string | null;
}

export function compareExecutionModes(program: Program, maxCycles = 400_000): ComparisonResult {
  const t0 = performance.now();
  const monoSim = new SingleCycleSimulator(program);
  const monoSnap = monoSim.runToHalt(maxCycles);
  const t1 = performance.now();

  const pipeSim = new PipelineSimulator(program);
  const pipeSnap = pipeSim.runToHalt(maxCycles);
  const t2 = performance.now();

  let statesMatch = true;
  let mismatchDetail: string | null = null;

  for (let r = 0; r < 32; r++) {
    if (monoSnap.regs[r] !== pipeSnap.regs[r]) {
      statesMatch = false;
      mismatchDetail = `Diferencia en registro x${r}: monociclo=${monoSnap.regs[r]} vs segmentado=${pipeSnap.regs[r]}`;
      break;
    }
  }

  if (statesMatch) {
    for (let w = 0; w < monoSnap.ram.length; w++) {
      if (monoSnap.ram[w] !== pipeSnap.ram[w]) {
        statesMatch = false;
        mismatchDetail = `Diferencia en RAM[${w * 4}]: monociclo=${monoSnap.ram[w]} vs segmentado=${pipeSnap.ram[w]}`;
        break;
      }
    }
  }

  const monoCpi = monoSnap.retiredCount > 0 ? monoSnap.cycle / monoSnap.retiredCount : 1;
  const pipeCpi = pipeSnap.retiredCount > 0 ? pipeSnap.cycle / pipeSnap.retiredCount : 1;

  // En diseño hardware real de 5 etapas, el periodo de reloj T_seg ≈ T_mono / 5,
  // por lo que la ganancia de latencia total estimada es (5 * ciclos_mono) / ciclos_seg.
  const theoreticalStageSpeedup =
    pipeSnap.cycle > 0 ? Math.round(((5 * monoSnap.cycle) / pipeSnap.cycle) * 100) / 100 : 1;

  return {
    singleCycle: {
      cycles: monoSnap.cycle,
      retired: monoSnap.retiredCount,
      cpi: Math.round(monoCpi * 1000) / 1000,
      halted: monoSnap.halted,
      haltReason: monoSnap.haltReason,
      ms: Math.round((t1 - t0) * 100) / 100,
    },
    pipelined: {
      cycles: pipeSnap.cycle,
      retired: pipeSnap.retiredCount,
      cpi: Math.round(pipeCpi * 1000) / 1000,
      stalls: pipeSnap.stallCount,
      flushes: pipeSnap.flushCount,
      forwardingEx: pipeSnap.forwardingExCount,
      forwardingMem: pipeSnap.forwardingMemCount,
      halted: pipeSnap.halted,
      haltReason: pipeSnap.haltReason,
      ms: Math.round((t2 - t1) * 100) / 100,
    },
    theoreticalStageSpeedup,
    effectiveThroughputGain: pipeSnap.cycle > 0 ? Math.round((monoSnap.cycle / pipeSnap.cycle) * 1000) / 1000 : 1,
    statesMatch,
    mismatchDetail,
  };
}
