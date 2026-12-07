import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FastForward,
  ListOrdered,
  PanelRight,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import { Program } from '../../core/ir';
import { u32 } from '../../core/isa/formats';
import { compareExecutionModes, ComparisonResult } from '../../core/simulator/comparator';
import { GanttRow, PipelineSimulator, PipelineSnapshot, WaveformSample } from '../../core/simulator/pipelineSim';
import { SingleCycleSimulator, SingleCycleSnapshot } from '../../core/simulator/singleCycleSim';
import { DatapathSvg, SimMode } from './DatapathSvg';
import { ModeComparator } from './ModeComparator';
import { PipelineGantt } from './PipelineGantt';
import { ProgramList } from './ProgramList';
import { StateInspector } from './StateInspector';
import { WaveformViewer } from './WaveformViewer';
import { SegmentedControl } from '../ui/SegmentedControl';

interface Props {
  program: Program | null;
  onActivePcChange?: (pcs: number[]) => void;
  compact?: boolean;
}

type BottomTab = 'gantt' | 'waveforms' | 'comparator';

interface NarratorMessage {
  badge: string;
  color: string;
  bg: string;
  border: string;
  text: string;
}

function buildNarrator(
  mode: SimMode,
  pipeSnap: PipelineSnapshot,
  singleSnap: SingleCycleSnapshot,
): NarratorMessage {
  if (mode === 'single') {
    if (singleSnap.halted) {
      return {
        badge: 'HALT',
        color: 'var(--signal-ok)',
        bg: 'var(--signal-ok-bg)',
        border: 'var(--stage-mem-border)',
        text: `Simulación monociclo detenida (${singleSnap.haltReason ?? 'fin del programa'}) tras ${singleSnap.cycle} ciclos.`,
      };
    }
    const branchTxt = singleSnap.branchTaken ? 'Salto tomado en el ciclo previo.' : `ALU ${singleSnap.aluOpName}.`;
    return {
      badge: 'MONO',
      color: 'var(--stage-if)',
      bg: 'var(--stage-if-bg)',
      border: 'var(--stage-if-border)',
      text: `PC 0x${singleSnap.pc.toString(16).toUpperCase().padStart(4, '0')} · ${singleSnap.asmText} — ${branchTxt}`,
    };
  }

  if (pipeSnap.halted) {
    return {
      badge: 'HALT',
      color: 'var(--signal-ok)',
      bg: 'var(--signal-ok-bg)',
      border: 'var(--stage-mem-border)',
      text: `Pipeline detenido (${pipeSnap.haltReason ?? 'fin'}) en C${pipeSnap.cycle} · ${pipeSnap.retiredCount} instrucciones retiradas.`,
    };
  }

  const s = pipeSnap.signals;
  if (s.branch_taken === 1) {
    return {
      badge: 'FLUSH',
      color: 'var(--signal-flush)',
      bg: 'var(--signal-flush-bg)',
      border: 'var(--signal-flush-border)',
      text: `Branch Flush en EX (${pipeSnap.stageAsm.EX}): salto tomado hacia 0x${u32(s.pc_branch_ex).toString(16).toUpperCase().padStart(4, '0')}, anulando IF/ID e ID/EX.`,
    };
  }

  if (s.id_ex_bubble === 1) {
    return {
      badge: 'STALL',
      color: 'var(--signal-stall)',
      bg: 'var(--signal-stall-bg)',
      border: 'var(--signal-stall-border)',
      text: `Load-Use Stall: lw en EX produce x${pipeSnap.idEx.rd} requerido en ID (${pipeSnap.stageAsm.ID}); PC e IF/ID congelados 1 ciclo.`,
    };
  }

  if (s.forward_a !== 0 || s.forward_b !== 0) {
    const parts: string[] = [];
    if (s.forward_a !== 0) {
      parts.push(`rs1←${s.forward_a === 2 ? 'EX/MEM (10)' : 'MEM/WB (01)'}`);
    }
    if (s.forward_b !== 0) {
      parts.push(`rs2←${s.forward_b === 2 ? 'EX/MEM (10)' : 'MEM/WB (01)'}`);
    }
    return {
      badge: 'FWD',
      color: 'var(--signal-fwd)',
      bg: 'var(--signal-fwd-bg)',
      border: 'var(--stage-wb-border)',
      text: `Forwarding activo en EX (${pipeSnap.stageAsm.EX}): ${parts.join(' · ')}, evitando stall.`,
    };
  }

  if (!pipeSnap.idEx.isBubble && pipeSnap.idEx.branch === 1) {
    return {
      badge: 'BR',
      color: 'var(--stage-ex)',
      bg: 'var(--stage-ex-bg)',
      border: 'var(--stage-ex-border)',
      text: `Salto condicional evaluado en EX (${pipeSnap.stageAsm.EX}): branch_taken=0, continúa flujo secuencial en PC+4.`,
    };
  }

  if (s.wb_bypass_rs1 || s.wb_bypass_rs2) {
    return {
      badge: 'BYPASS',
      color: 'var(--stage-wb)',
      bg: 'var(--stage-wb-bg)',
      border: 'var(--stage-wb-border)',
      text: `Bypass combinacional WB→ID activo en BancoDeRegistros para x${pipeSnap.memWb.rd} en el mismo flanco.`,
    };
  }

  if (!pipeSnap.exMem.isBubble && pipeSnap.exMem.wem === 1) {
    return {
      badge: 'MEM',
      color: 'var(--stage-mem)',
      bg: 'var(--stage-mem-bg)',
      border: 'var(--stage-mem-border)',
      text: `Escritura en RAM[${(u32(pipeSnap.exMem.alu_res) >>> 2) & 0x3ff}] desde etapa MEM (${pipeSnap.stageAsm.MEM}).`,
    };
  }

  if (!pipeSnap.memWb.isBubble && pipeSnap.memWb.wer === 1 && pipeSnap.memWb.rd !== 0) {
    return {
      badge: 'WB',
      color: 'var(--stage-wb)',
      bg: 'var(--stage-wb-bg)',
      border: 'var(--stage-wb-border)',
      text: `Write-Back: x${pipeSnap.memWb.rd} ← 0x${u32(s.wb_data).toString(16).toUpperCase().padStart(4, '0')} (${pipeSnap.stageAsm.WB}).`,
    };
  }

  return {
    badge: 'PIPE',
    color: 'var(--stage-if)',
    bg: 'var(--stage-if-bg)',
    border: 'var(--stage-if-border)',
    text: `Ciclo C${pipeSnap.cycle}: IF=${pipeSnap.stageAsm.IF} · ID=${pipeSnap.stageAsm.ID} · EX=${pipeSnap.stageAsm.EX}.`,
  };
}

export const SimulatorPane: React.FC<Props> = ({ program, onActivePcChange, compact = false }) => {
  const [mode, setMode] = useState<SimMode>('pipelined');
  const [bottomTab, setBottomTab] = useState<BottomTab>('gantt');
  const [playing, setPlaying] = useState(false);
  const [speedMs, setSpeedMs] = useState(320);
  const [comparison, setComparison] = useState<ComparisonResult | null>(null);
  const [showProgCol, setShowProgCol] = useState(!compact);
  const [showInspectorCol, setShowInspectorCol] = useState(true);

  const pipeSimRef = useRef<PipelineSimulator | null>(null);
  const singleSimRef = useRef<SingleCycleSimulator | null>(null);
  const maxWaveformsRef = useRef<WaveformSample[]>([]);
  const maxGanttRef = useRef<GanttRow[]>([]);

  const [, setTick] = useState(0);
  const bump = () => setTick((t) => t + 1);

  useEffect(() => {
    setShowProgCol(!compact);
    setShowInspectorCol(true);
  }, [compact]);

  useEffect(() => {
    setPlaying(false);
    setComparison(null);
    maxWaveformsRef.current = [];
    maxGanttRef.current = [];
    if (!program || program.instructions.length === 0) {
      pipeSimRef.current = null;
      singleSimRef.current = null;
      bump();
      return;
    }
    pipeSimRef.current = new PipelineSimulator(program);
    singleSimRef.current = new SingleCycleSimulator(program);
    maxWaveformsRef.current = [...pipeSimRef.current.getWaveforms()];
    maxGanttRef.current = [...pipeSimRef.current.getGantt()];
    bump();
  }, [program]);

  const pipeSnap: PipelineSnapshot | null = pipeSimRef.current ? pipeSimRef.current.getSnapshot() : null;
  const singleSnap: SingleCycleSnapshot | null = singleSimRef.current ? singleSimRef.current.getSnapshot() : null;

  useEffect(() => {
    if (!onActivePcChange) return;
    if (mode === 'single' && singleSnap) {
      onActivePcChange(singleSnap.halted ? [] : [singleSnap.pc]);
    } else if (mode === 'pipelined' && pipeSnap) {
      const pcs = [pipeSnap.pcIf];
      if (!pipeSnap.ifId.isBubble) pcs.push(pipeSnap.ifId.pc);
      if (!pipeSnap.idEx.isBubble) pcs.push(pipeSnap.idEx.pc);
      onActivePcChange(pcs);
    } else {
      onActivePcChange([]);
    }
  }, [mode, pipeSnap?.cycle, singleSnap?.cycle, onActivePcChange]);

  const isHalted = mode === 'pipelined' ? (pipeSnap?.halted ?? true) : (singleSnap?.halted ?? true);

  useEffect(() => {
    if (!playing || isHalted) {
      if (isHalted && playing) setPlaying(false);
      return;
    }
    const timer = window.setInterval(() => {
      if (mode === 'pipelined' && pipeSimRef.current) {
        const s = pipeSimRef.current.step();
        const wf = pipeSimRef.current.getWaveforms();
        if (wf.length >= maxWaveformsRef.current.length) maxWaveformsRef.current = [...wf];
        const gt = pipeSimRef.current.getGantt();
        if (gt.length >= maxGanttRef.current.length) maxGanttRef.current = [...gt];
        bump();
        if (s.halted) setPlaying(false);
      } else if (mode === 'single' && singleSimRef.current) {
        const s = singleSimRef.current.step();
        bump();
        if (s.halted) setPlaying(false);
      }
    }, speedMs);
    return () => window.clearInterval(timer);
  }, [playing, isHalted, mode, speedMs]);

  const handleReset = () => {
    setPlaying(false);
    pipeSimRef.current?.reset();
    singleSimRef.current?.reset();
    maxWaveformsRef.current = pipeSimRef.current ? [...pipeSimRef.current.getWaveforms()] : [];
    maxGanttRef.current = pipeSimRef.current ? [...pipeSimRef.current.getGantt()] : [];
    bump();
  };

  const handleStepForward = () => {
    setPlaying(false);
    if (mode === 'pipelined' && pipeSimRef.current) {
      pipeSimRef.current.step();
      const wf = pipeSimRef.current.getWaveforms();
      if (wf.length >= maxWaveformsRef.current.length) {
        maxWaveformsRef.current = [...wf];
      }
      const gt = pipeSimRef.current.getGantt();
      if (gt.length >= maxGanttRef.current.length) {
        maxGanttRef.current = [...gt];
      }
    } else {
      singleSimRef.current?.step();
    }
    bump();
  };

  const handleStepBack = () => {
    setPlaying(false);
    if (mode === 'pipelined') pipeSimRef.current?.stepBack();
    else singleSimRef.current?.stepBack();
    bump();
  };

  const handleRunToHalt = () => {
    setPlaying(false);
    if (mode === 'pipelined' && pipeSimRef.current) {
      pipeSimRef.current.runToHalt();
      const wf = pipeSimRef.current.getWaveforms();
      if (wf.length >= maxWaveformsRef.current.length) {
        maxWaveformsRef.current = [...wf];
      }
      const gt = pipeSimRef.current.getGantt();
      if (gt.length >= maxGanttRef.current.length) {
        maxGanttRef.current = [...gt];
      }
    } else {
      singleSimRef.current?.runToHalt();
    }
    bump();
  };

  const handleRunCompare = () => {
    if (!program) return;
    setComparison(compareExecutionModes(program));
    setBottomTab('comparator');
  };

  const handleSelectCycle = (targetCycle: number) => {
    if (!program || mode !== 'pipelined') return;
    setPlaying(false);
    const sim = new PipelineSimulator(program);
    for (let c = 0; c < targetCycle; c++) {
      sim.step();
    }
    pipeSimRef.current = sim;
    const wf = sim.getWaveforms();
    if (wf.length >= maxWaveformsRef.current.length) {
      maxWaveformsRef.current = [...wf];
    }
    const gt = sim.getGantt();
    if (gt.length >= maxGanttRef.current.length) {
      maxGanttRef.current = [...gt];
    }
    bump();
  };

  const canBack =
    mode === 'pipelined'
      ? (pipeSimRef.current?.canStepBack() ?? false)
      : (singleSimRef.current?.canStepBack() ?? false);

  const waveforms = useMemo(() => {
    const current = pipeSimRef.current?.getWaveforms() ?? [];
    if (current.length > maxWaveformsRef.current.length) {
      maxWaveformsRef.current = [...current];
    }
    return maxWaveformsRef.current.length > 0 ? maxWaveformsRef.current : current;
  }, [pipeSnap?.cycle, program]);

  const ganttRows = useMemo(() => {
    const current = pipeSimRef.current?.getGantt() ?? [];
    if (current.length >= maxGanttRef.current.length) {
      maxGanttRef.current = [...current];
    }
    return maxGanttRef.current.length > 0 ? maxGanttRef.current : current;
  }, [pipeSnap?.cycle, program]);

  const narrator = useMemo(() => {
    if (!pipeSnap || !singleSnap) return null;
    return buildNarrator(mode, pipeSnap, singleSnap);
  }, [mode, pipeSnap, singleSnap]);

  if (!program || program.instructions.length === 0 || !pipeSnap || !singleSnap) {
    return (
      <div
        className="flex h-full items-center justify-center p-6 text-center text-sm"
        style={{ color: 'var(--text-muted)' }}
      >
        Compila o escribe un programa RV32I válido para iniciar el simulador del procesador UTM.
      </div>
    );
  }

  const activeRegs = mode === 'pipelined' ? pipeSnap.regs : singleSnap.regs;
  const activeRam = mode === 'pipelined' ? pipeSnap.ram : singleSnap.ram;
  const lastReg = mode === 'pipelined' ? pipeSnap.lastRegWritten : singleSnap.lastRegWritten;
  const lastRam = mode === 'pipelined' ? pipeSnap.lastRamWordWritten : singleSnap.lastRamWordWritten;

  const activeCycle = mode === 'pipelined' ? pipeSnap.cycle : singleSnap.cycle;
  const activePc = mode === 'pipelined' ? pipeSnap.pcIf : singleSnap.pc;
  const activeRetired = mode === 'pipelined' ? pipeSnap.retiredCount : singleSnap.retiredCount;
  const cpi = activeRetired > 0 ? (activeCycle / activeRetired).toFixed(2) : '—';

  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-col gap-2.5 overflow-hidden p-2.5">
      {/* Área superior: 3 columnas simultáneas (Programa | Datapath Central | Inspector) */}
      <div className="flex min-h-0 w-full min-w-0 flex-1 gap-2.5 overflow-hidden">
        {/* Columna Izquierda: Programa */}
        {(!compact || showProgCol) && (
          <div className={`min-h-0 shrink-0 overflow-hidden ${compact ? 'w-[206px]' : 'w-[236px]'}`}>
            <ProgramList
              program={program}
              mode={mode}
              pipeSnap={pipeSnap}
              singleSnap={singleSnap}
            />
          </div>
        )}

        {/* Columna Central: Transporte + Métricas + Narrador + Esquemático CAD */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 overflow-hidden">
          {/* Barra de transporte y telemetría */}
          <div className="eda-panel flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 px-3 py-2">
            {/* Controles izquierda: modo + transporte */}
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              {compact && (
                <button
                  type="button"
                  onClick={() => setShowProgCol((v) => !v)}
                  className="eda-keycap flex h-7 w-7 cursor-pointer items-center justify-center p-0"
                  title="Mostrar/ocultar lista de programa"
                  aria-label="Mostrar u ocultar lista de programa"
                >
                  <ListOrdered className="h-3.5 w-3.5" style={{ color: showProgCol ? 'var(--accent)' : 'var(--text-secondary)' }} />
                </button>
              )}

              <SegmentedControl
                ariaLabel="Modo de simulación"
                size="sm"
                value={mode}
                onChange={(next) => {
                  setPlaying(false);
                  setMode(next);
                }}
                options={[
                  { id: 'single', label: 'Monociclo' },
                  { id: 'pipelined', label: 'Segmentado 5 etapas', shortLabel: 'Segmentado' },
                ]}
              />

              {/* Botones de transporte */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleReset}
                  className="eda-keycap flex h-7 cursor-pointer items-center gap-1.5 px-2 text-xs font-medium"
                  title="Reiniciar"
                  aria-label="Reiniciar"
                >
                  <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                  <span className="hidden 2xl:inline">Reiniciar</span>
                </button>

                <button
                  type="button"
                  onClick={handleStepBack}
                  disabled={!canBack}
                  className="eda-keycap flex h-7 cursor-pointer items-center gap-1.5 px-2 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-40"
                  title="Atrás"
                  aria-label="Atrás"
                >
                  <SkipBack className="h-3.5 w-3.5 shrink-0" />
                  <span className="hidden 2xl:inline">Atrás</span>
                </button>

                <button
                  type="button"
                  onClick={handleStepForward}
                  disabled={isHalted}
                  className="eda-keycap flex h-7 cursor-pointer items-center gap-1.5 px-2.5 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-40"
                  title="Paso"
                >
                  <SkipForward className="h-3.5 w-3.5 shrink-0" />
                  <span>Paso</span>
                </button>

                <button
                  type="button"
                  onClick={() => setPlaying((p) => !p)}
                  disabled={isHalted}
                  className="eda-keycap flex h-7 min-w-[82px] cursor-pointer items-center justify-center gap-1.5 px-2.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-40"
                  style={{
                    backgroundColor: playing ? 'var(--signal-stall-bg)' : 'var(--signal-ok-bg)',
                    borderColor: playing ? 'var(--signal-stall-border)' : 'var(--stage-mem-border)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {playing ? (
                    <Pause className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--signal-stall)' }} />
                  ) : (
                    <Play className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--signal-ok)' }} />
                  )}
                  <span>{playing ? 'Pausa' : 'Play'}</span>
                </button>

                <label className="flex items-center gap-1.5 px-1.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
                  <span>Vel</span>
                  <input
                    type="range"
                    min={40}
                    max={900}
                    step={20}
                    value={940 - speedMs}
                    onChange={(e) => setSpeedMs(940 - Number(e.target.value))}
                    className="h-1.5 w-12 cursor-pointer"
                    style={{ accentColor: 'var(--accent)' }}
                    aria-label="Velocidad de simulación"
                  />
                </label>

                <button
                  type="button"
                  onClick={handleRunToHalt}
                  disabled={isHalted}
                  className="eda-btn-cta flex h-7 cursor-pointer items-center gap-1.5 whitespace-nowrap px-2.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-40"
                  title="Ejecutar hasta Halt"
                >
                  <FastForward className="h-3.5 w-3.5 shrink-0" />
                  <span>Ejecutar hasta Halt</span>
                </button>
              </div>
            </div>

            {/* Métricas en vivo (sin recortes ni desplazamientos) */}
            <div className="font-mono-tech flex shrink-0 flex-wrap items-center gap-2 text-xs tabular-nums">
              <span className="eda-well inline-flex min-w-[74px] items-center justify-between gap-2 rounded px-2.5 py-0.5">
                <span style={{ color: 'var(--text-secondary)' }}>Ciclo</span>
                <strong style={{ color: 'var(--text-primary)' }}>{activeCycle}</strong>
              </span>
              <span className="eda-well inline-flex min-w-[100px] items-center justify-between gap-2 rounded px-2.5 py-0.5">
                <span style={{ color: 'var(--text-secondary)' }}>PC</span>
                <strong style={{ color: 'var(--text-primary)' }}>
                  0x{activePc.toString(16).toUpperCase().padStart(4, '0')}
                </strong>
              </span>
              <span className="eda-well inline-flex min-w-[76px] items-center justify-between gap-2 rounded px-2.5 py-0.5">
                <span style={{ color: 'var(--text-secondary)' }}>CPI</span>
                <strong style={{ color: 'var(--signal-ok)' }}>{cpi}</strong>
              </span>
              {mode === 'pipelined' && (
                <>
                  <span
                    className="eda-well inline-flex min-w-[82px] items-center justify-between gap-2 rounded px-2.5 py-0.5"
                    style={{
                      backgroundColor: pipeSnap.stallCount > 0 ? 'var(--signal-stall-bg)' : undefined,
                      borderColor: pipeSnap.stallCount > 0 ? 'var(--signal-stall-border)' : undefined,
                    }}
                  >
                    <span className="inline-flex items-center gap-1.5" style={{ color: 'var(--text-secondary)' }}>
                      {pipeSnap.stallCount > 0 && (
                        <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: 'var(--signal-stall)' }} />
                      )}
                      Stalls
                    </span>
                    <strong style={{ color: 'var(--text-primary)' }}>{pipeSnap.stallCount}</strong>
                  </span>
                  <span
                    className="eda-well inline-flex min-w-[90px] items-center justify-between gap-2 rounded px-2.5 py-0.5"
                    style={{
                      backgroundColor: pipeSnap.flushCount > 0 ? 'var(--signal-flush-bg)' : undefined,
                      borderColor: pipeSnap.flushCount > 0 ? 'var(--signal-flush-border)' : undefined,
                    }}
                  >
                    <span className="inline-flex items-center gap-1.5" style={{ color: 'var(--text-secondary)' }}>
                      {pipeSnap.flushCount > 0 && (
                        <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: 'var(--signal-flush)' }} />
                      )}
                      Flushes
                    </span>
                    <strong style={{ color: 'var(--text-primary)' }}>{pipeSnap.flushCount}</strong>
                  </span>
                </>
              )}
              {isHalted && (
                <span
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded border px-2.5 py-0.5 text-xs font-bold"
                  style={{
                    backgroundColor: 'var(--signal-ok-bg)',
                    borderColor: 'var(--stage-mem-border)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: 'var(--signal-ok)' }} />
                  HALT
                </span>
              )}
              {compact && (
                <button
                  type="button"
                  onClick={() => setShowInspectorCol((v) => !v)}
                  className="eda-keycap flex h-7 w-7 cursor-pointer items-center justify-center p-0"
                  title="Mostrar/ocultar inspector de registros"
                  aria-label="Mostrar u ocultar inspector de registros"
                >
                  <PanelRight className="h-3.5 w-3.5" style={{ color: showInspectorCol ? 'var(--accent)' : 'var(--text-secondary)' }} />
                </button>
              )}
            </div>
          </div>

          {/* Narrador de hardware de 1 línea en tiempo real */}
          {narrator && (
            <div
              className="eda-panel flex min-h-8 shrink-0 items-center gap-2.5 overflow-hidden px-3 py-1.5 text-xs"
              aria-live="polite"
            >
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: narrator.color }}
              />
              <span
                className="font-mono-tech shrink-0 rounded border px-2 py-0.5 text-xs font-bold leading-none"
                style={{
                  backgroundColor: narrator.bg,
                  borderColor: narrator.border,
                  color: 'var(--text-primary)',
                }}
              >
                {narrator.badge}
              </span>
              <span className="min-w-0 truncate" style={{ color: 'var(--text-primary)' }} title={narrator.text}>
                {narrator.text}
              </span>
            </div>
          )}

          {/* Esquemático CAD */}
          <div className="min-h-0 flex-1 overflow-hidden">
            <DatapathSvg mode={mode} pipeSnap={pipeSnap} singleSnap={singleSnap} />
          </div>
        </div>

        {/* Columna Derecha: Inspector */}
        {(!compact || showInspectorCol) && (
          <div className={`min-h-0 shrink-0 overflow-hidden ${compact ? 'w-[244px]' : 'w-[282px]'}`}>
            <StateInspector
              mode={mode}
              pipeSnap={pipeSnap}
              singleSnap={singleSnap}
              regs={activeRegs}
              ram={activeRam}
              lastRegWritten={lastReg}
              lastRamWordWritten={lastRam}
              variables={program.metadata.variables}
            />
          </div>
        )}
      </div>

      {/* Cajón Inferior: Gantt | Waveforms | Comparador */}
      <div className="eda-panel flex h-[clamp(204px,27vh,244px)] w-full min-w-0 shrink-0 flex-col overflow-hidden">
        <div
          className="eda-rail flex h-9 shrink-0 items-center justify-between gap-3 border-b px-3 py-1.5"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <SegmentedControl
            ariaLabel="Análisis temporal"
            size="sm"
            value={bottomTab}
            onChange={setBottomTab}
            options={[
              { id: 'gantt', label: 'Diagrama de Pipeline (Gantt)', shortLabel: 'Gantt' },
              { id: 'waveforms', label: 'Analizador Lógico (Waveforms)', shortLabel: 'Waveforms' },
              { id: 'comparator', label: 'Comparador Monociclo vs Segmentado', shortLabel: 'Comparador' },
            ]}
          />

          {bottomTab !== 'comparator' && mode === 'pipelined' && (
            <span className="font-mono-tech hidden truncate text-xs lg:inline" style={{ color: 'var(--text-muted)' }}>
              Clic en cualquier ciclo para sincronizar el esquemático SVG
            </span>
          )}
        </div>

        <div key={bottomTab} className="eda-panel-enter min-h-0 flex-1 overflow-hidden">
          {bottomTab === 'gantt' && (
            <PipelineGantt
              rows={ganttRows}
              currentCycle={pipeSnap.cycle}
              maxCycle={Math.max(pipeSnap.cycle, waveforms.length - 1)}
              onSelectCycle={mode === 'pipelined' ? handleSelectCycle : undefined}
            />
          )}
          {bottomTab === 'waveforms' && (
            <WaveformViewer
              samples={waveforms}
              selectedCycle={pipeSnap.cycle}
              onSelectCycle={mode === 'pipelined' ? handleSelectCycle : undefined}
            />
          )}
          {bottomTab === 'comparator' && (
            <ModeComparator result={comparison} onRunCompare={handleRunCompare} />
          )}
        </div>
      </div>
    </div>
  );
};
