import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronRight,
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

interface StageEventTag {
  label: string;
  color: string;
  bg: string;
  border: string;
}

interface PipelineStageCard {
  id: 'IF' | 'ID' | 'EX' | 'MEM' | 'WB';
  role: string;
  color: string;
  bg: string;
  border: string;
  asm: string;
  pcText: string;
  isBubble: boolean;
  event?: StageEventTag;
  detail: string;
}

function hex4(n: number): string {
  return '0x' + u32(n).toString(16).toUpperCase().padStart(4, '0');
}

function buildPipelineStageCards(pipeSnap: PipelineSnapshot): PipelineStageCard[] {
  const s = pipeSnap.signals;
  const isFlush = s.branch_taken === 1;
  const isStall = s.id_ex_bubble === 1 && !isFlush;
  const ifBubble = pipeSnap.halted || pipeSnap.stageAsm.IF.startsWith('NOP (burbuja)');

  const ifEvent: StageEventTag | undefined = isFlush
    ? {
        label: 'FLUSH',
        color: 'var(--signal-flush)',
        bg: 'var(--signal-flush-bg)',
        border: 'var(--signal-flush-border)',
      }
    : isStall
      ? {
          label: 'STALL',
          color: 'var(--signal-stall)',
          bg: 'var(--signal-stall-bg)',
          border: 'var(--signal-stall-border)',
        }
      : undefined;

  const idEvent: StageEventTag | undefined = isFlush
    ? {
        label: 'FLUSH',
        color: 'var(--signal-flush)',
        bg: 'var(--signal-flush-bg)',
        border: 'var(--signal-flush-border)',
      }
    : isStall
      ? {
          label: 'HOLD',
          color: 'var(--signal-stall)',
          bg: 'var(--signal-stall-bg)',
          border: 'var(--signal-stall-border)',
        }
      : s.wb_bypass_rs1 || s.wb_bypass_rs2
        ? {
            label: 'BYPASS',
            color: 'var(--stage-wb)',
            bg: 'var(--stage-wb-bg)',
            border: 'var(--stage-wb-border)',
          }
        : undefined;

  const fwdActive = s.forward_a !== 0 || s.forward_b !== 0;
  const fwdLabel =
    s.forward_a === 2 || s.forward_b === 2
      ? 'FWD EX'
      : 'FWD MEM';

  const exEvent: StageEventTag | undefined = isFlush
    ? {
        label: 'BR TAKEN',
        color: 'var(--signal-flush)',
        bg: 'var(--signal-flush-bg)',
        border: 'var(--signal-flush-border)',
      }
    : fwdActive
      ? {
          label: fwdLabel,
          color: 'var(--signal-fwd)',
          bg: 'var(--signal-fwd-bg)',
          border: 'var(--stage-mem-border)',
        }
      : !pipeSnap.idEx.isBubble && pipeSnap.idEx.branch === 1
        ? {
            label: 'BR=0',
            color: 'var(--stage-ex)',
            bg: 'var(--stage-ex-bg)',
            border: 'var(--stage-ex-border)',
          }
        : undefined;

  const memEvent: StageEventTag | undefined =
    !pipeSnap.exMem.isBubble && pipeSnap.exMem.wem === 1
      ? {
          label: 'RAM WR',
          color: 'var(--stage-mem)',
          bg: 'var(--stage-mem-bg)',
          border: 'var(--stage-mem-border)',
        }
      : !pipeSnap.exMem.isBubble && pipeSnap.exMem.alu2reg === 1
        ? {
            label: 'RAM RD',
            color: 'var(--stage-mem)',
            bg: 'var(--stage-mem-bg)',
            border: 'var(--stage-mem-border)',
          }
        : undefined;

  const wbEvent: StageEventTag | undefined =
    !pipeSnap.memWb.isBubble && pipeSnap.memWb.wer === 1 && pipeSnap.memWb.rd !== 0
      ? {
          label: `x${pipeSnap.memWb.rd} WR`,
          color: 'var(--stage-wb)',
          bg: 'var(--stage-wb-bg)',
          border: 'var(--stage-wb-border)',
        }
      : undefined;

  return [
    {
      id: 'IF',
      role: 'Fetch',
      color: isFlush ? 'var(--signal-flush)' : isStall ? 'var(--signal-stall)' : 'var(--stage-if)',
      bg: isFlush ? 'var(--signal-flush-bg)' : isStall ? 'var(--signal-stall-bg)' : 'var(--stage-if-bg)',
      border: isFlush
        ? 'var(--signal-flush-border)'
        : isStall
          ? 'var(--signal-stall-border)'
          : 'var(--stage-if-border)',
      asm: ifBubble ? 'NOP · burbuja' : pipeSnap.stageAsm.IF,
      pcText: ifBubble ? '—' : hex4(pipeSnap.pcIf),
      isBubble: ifBubble,
      event: ifEvent,
      detail: `IF (${hex4(pipeSnap.pcIf)}): ${pipeSnap.stageAsm.IF}`,
    },
    {
      id: 'ID',
      role: 'Decode',
      color: isFlush ? 'var(--signal-flush)' : isStall ? 'var(--signal-stall)' : 'var(--stage-id)',
      bg: isFlush ? 'var(--signal-flush-bg)' : isStall ? 'var(--signal-stall-bg)' : 'var(--stage-id-bg)',
      border: isFlush
        ? 'var(--signal-flush-border)'
        : isStall
          ? 'var(--signal-stall-border)'
          : 'var(--stage-id-border)',
      asm: pipeSnap.ifId.isBubble ? 'NOP · burbuja' : pipeSnap.stageAsm.ID,
      pcText: pipeSnap.ifId.isBubble ? '—' : hex4(pipeSnap.ifId.pc),
      isBubble: pipeSnap.ifId.isBubble,
      event: idEvent,
      detail: `ID: ${pipeSnap.stageAsm.ID}`,
    },
    {
      id: 'EX',
      role: 'Execute',
      color: isFlush ? 'var(--signal-flush)' : fwdActive ? 'var(--signal-fwd)' : 'var(--stage-ex)',
      bg: isFlush ? 'var(--signal-flush-bg)' : fwdActive ? 'var(--signal-fwd-bg)' : 'var(--stage-ex-bg)',
      border: isFlush
        ? 'var(--signal-flush-border)'
        : fwdActive
          ? 'var(--stage-mem-border)'
          : 'var(--stage-ex-border)',
      asm: pipeSnap.idEx.isBubble ? 'NOP · burbuja' : pipeSnap.stageAsm.EX,
      pcText: pipeSnap.idEx.isBubble ? '—' : hex4(pipeSnap.idEx.pc),
      isBubble: pipeSnap.idEx.isBubble,
      event: exEvent,
      detail: `EX: ${pipeSnap.stageAsm.EX}${fwdActive ? ` · Fwd A=${s.forward_a.toString(2).padStart(2, '0')} B=${s.forward_b.toString(2).padStart(2, '0')}` : ''}`,
    },
    {
      id: 'MEM',
      role: 'Memory',
      color: 'var(--stage-mem)',
      bg: 'var(--stage-mem-bg)',
      border: 'var(--stage-mem-border)',
      asm: pipeSnap.exMem.isBubble ? 'NOP · burbuja' : pipeSnap.stageAsm.MEM,
      pcText: pipeSnap.exMem.isBubble ? '—' : hex4(pipeSnap.exMem.pc),
      isBubble: pipeSnap.exMem.isBubble,
      event: memEvent,
      detail: `MEM: ${pipeSnap.stageAsm.MEM}`,
    },
    {
      id: 'WB',
      role: 'Write-Back',
      color: 'var(--stage-wb)',
      bg: 'var(--stage-wb-bg)',
      border: 'var(--stage-wb-border)',
      asm: pipeSnap.memWb.isBubble ? 'NOP · burbuja' : pipeSnap.stageAsm.WB,
      pcText: pipeSnap.memWb.isBubble ? '—' : hex4(pipeSnap.memWb.pc),
      isBubble: pipeSnap.memWb.isBubble,
      event: wbEvent,
      detail: `WB: ${pipeSnap.stageAsm.WB}`,
    },
  ];
}

export const SimulatorPane: React.FC<Props> = ({ program, onActivePcChange, compact = false }) => {
  const [mode, setMode] = useState<SimMode>('pipelined');
  const [bottomTab, setBottomTab] = useState<BottomTab>('gantt');
  const [playing, setPlaying] = useState(false);
  const [speedMs, setSpeedMs] = useState(320);
  const [comparison, setComparison] = useState<ComparisonResult | null>(null);
  const [showProgCol, setShowProgCol] = useState(!compact);
  const [showInspectorCol, setShowInspectorCol] = useState(true);
  const [focusDatapath, setFocusDatapath] = useState(false);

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
    if (!focusDatapath) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setFocusDatapath(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [focusDatapath]);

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

  const stageCards = useMemo(() => {
    if (!pipeSnap) return [];
    return buildPipelineStageCards(pipeSnap);
  }, [pipeSnap]);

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

  const statusMeta = playing
    ? {
        label: 'RUN',
        color: 'var(--signal-ok)',
        bg: 'var(--signal-ok-bg)',
        border: 'var(--stage-wb-border)',
        pulse: true,
      }
    : isHalted
      ? {
          label: 'HALT',
          color: 'var(--signal-ok)',
          bg: 'var(--signal-ok-bg)',
          border: 'var(--stage-wb-border)',
          pulse: false,
        }
      : activeCycle > 0
        ? {
            label: 'PAUSA',
            color: 'var(--accent)',
            bg: 'var(--accent-soft)',
            border: 'var(--border-active)',
            pulse: false,
          }
        : {
            label: 'LISTO',
            color: 'var(--stage-if)',
            bg: 'var(--stage-if-bg)',
            border: 'var(--stage-if-border)',
            pulse: false,
          };

  const isPipeFlush = mode === 'pipelined' && pipeSnap.signals.branch_taken === 1;
  const isPipeStall = mode === 'pipelined' && pipeSnap.signals.id_ex_bubble === 1 && !isPipeFlush;

  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-col gap-2.5 overflow-hidden p-2.5">
      {/* Área superior: 3 columnas simultáneas (Programa | Datapath Central | Inspector) */}
      <div className="flex min-h-0 w-full min-w-0 flex-1 gap-2.5 overflow-hidden">
        {/* Columna Izquierda: Programa */}
        {!focusDatapath && (!compact || showProgCol) && (
          <div className={`min-h-0 shrink-0 overflow-hidden ${compact ? 'w-[206px]' : 'w-[236px]'}`}>
            <ProgramList
              program={program}
              mode={mode}
              pipeSnap={pipeSnap}
              singleSnap={singleSnap}
            />
          </div>
        )}

        {/* Columna Central: Transporte + Tira Visual de Pipeline + Esquemático CAD */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 overflow-hidden">
          {/* Barra de transporte táctil y telemetría digital */}
          <div className="eda-panel flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 px-3 py-2">
            {/* Controles izquierda: modo + LED estado + transporte */}
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              {compact && !focusDatapath && (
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

              {/* Indicador LED físico de estado del reloj */}
              <span
                className="font-mono-tech inline-flex h-7 min-w-[68px] shrink-0 items-center justify-center gap-1.5 rounded-md border px-2 text-xs font-bold tracking-wide"
                style={{
                  backgroundColor: statusMeta.bg,
                  borderColor: statusMeta.border,
                  color: 'var(--text-primary)',
                }}
                title={
                  playing
                    ? 'Reloj activo ejecutando ciclos'
                    : isHalted
                      ? 'Simulación detenida en Halt'
                      : activeCycle > 0
                        ? 'Simulación pausada paso a paso'
                        : 'Procesador listo en ciclo C0'
                }
              >
                <span
                  aria-hidden="true"
                  className={`eda-led h-2 w-2 shrink-0 ${statusMeta.pulse ? 'eda-led-pulse' : ''}`}
                  style={{ backgroundColor: statusMeta.color, color: statusMeta.color }}
                />
                <span className="crt-glow-text">{statusMeta.label}</span>
              </span>

              {/* Deck táctil de botones de transporte */}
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
                  title="Retroceder 1 ciclo"
                  aria-label="Atrás"
                >
                  <SkipBack className="h-3.5 w-3.5 shrink-0" />
                  <span className="hidden 2xl:inline">Atrás</span>
                </button>

                <button
                  type="button"
                  onClick={handleStepForward}
                  disabled={isHalted}
                  className="eda-keycap flex h-7 cursor-pointer items-center gap-1.5 px-2.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-40"
                  title="Avanzar 1 ciclo"
                >
                  <SkipForward className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
                  <span>Paso</span>
                </button>

                <button
                  type="button"
                  onClick={() => setPlaying((p) => !p)}
                  disabled={isHalted}
                  className="eda-keycap flex h-7 min-w-[84px] cursor-pointer items-center justify-center gap-1.5 px-2.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-40"
                  style={{
                    backgroundColor: playing ? 'var(--signal-stall-bg)' : 'var(--signal-ok-bg)',
                    borderColor: playing ? 'var(--signal-stall-border)' : 'var(--stage-wb-border)',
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

                <label className="flex items-center gap-1.5 px-1 text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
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
                  <span>Hasta Halt</span>
                </button>
              </div>
            </div>

            {/* Telemetría digital de alta jerarquía (tabular-nums, sin desplazamientos) */}
            <div className="font-mono-tech flex shrink-0 flex-wrap items-center gap-1.5 text-xs tabular-nums">
              <span className="eda-well inline-flex h-7 min-w-[76px] items-center justify-between gap-2 px-2.5">
                <span className="text-[11px] font-semibold uppercase" style={{ color: 'var(--text-muted)' }}>
                  Ciclo
                </span>
                <strong className="crt-glow-text text-[13px] font-bold" style={{ color: 'var(--text-primary)' }}>
                  {activeCycle}
                </strong>
              </span>

              <span className="eda-well inline-flex h-7 min-w-[104px] items-center justify-between gap-2 px-2.5">
                <span className="text-[11px] font-semibold uppercase" style={{ color: 'var(--text-muted)' }}>
                  PC
                </span>
                <strong className="crt-glow-text text-[13px] font-bold" style={{ color: 'var(--stage-if)' }}>
                  {hex4(activePc)}
                </strong>
              </span>

              <span className="eda-well inline-flex h-7 min-w-[78px] items-center justify-between gap-2 px-2.5">
                <span className="text-[11px] font-semibold uppercase" style={{ color: 'var(--text-muted)' }}>
                  CPI
                </span>
                <strong className="crt-glow-text text-[13px] font-bold" style={{ color: 'var(--signal-ok)' }}>
                  {cpi}
                </strong>
              </span>

              {mode === 'pipelined' && (
                <>
                  <span
                    className="eda-well inline-flex h-7 min-w-[84px] items-center justify-between gap-2 px-2.5"
                    style={{
                      backgroundColor: pipeSnap.stallCount > 0 ? 'var(--signal-stall-bg)' : undefined,
                      borderColor: pipeSnap.stallCount > 0 ? 'var(--signal-stall-border)' : undefined,
                    }}
                  >
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase" style={{ color: pipeSnap.stallCount > 0 ? 'var(--text-primary)' : 'var(--text-muted)' }}>
                      {pipeSnap.stallCount > 0 && (
                        <span
                          aria-hidden="true"
                          className="eda-led h-1.5 w-1.5 shrink-0"
                          style={{ backgroundColor: 'var(--signal-stall)', color: 'var(--signal-stall)' }}
                        />
                      )}
                      Stall
                    </span>
                    <strong
                      className="crt-glow-text text-[13px] font-bold"
                      style={{ color: pipeSnap.stallCount > 0 ? 'var(--signal-stall)' : 'var(--text-primary)' }}
                    >
                      {pipeSnap.stallCount}
                    </strong>
                  </span>

                  <span
                    className="eda-well inline-flex h-7 min-w-[88px] items-center justify-between gap-2 px-2.5"
                    style={{
                      backgroundColor: pipeSnap.flushCount > 0 ? 'var(--signal-flush-bg)' : undefined,
                      borderColor: pipeSnap.flushCount > 0 ? 'var(--signal-flush-border)' : undefined,
                    }}
                  >
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase" style={{ color: pipeSnap.flushCount > 0 ? 'var(--text-primary)' : 'var(--text-muted)' }}>
                      {pipeSnap.flushCount > 0 && (
                        <span
                          aria-hidden="true"
                          className="eda-led h-1.5 w-1.5 shrink-0"
                          style={{ backgroundColor: 'var(--signal-flush)', color: 'var(--signal-flush)' }}
                        />
                      )}
                      Flush
                    </span>
                    <strong
                      className="crt-glow-text text-[13px] font-bold"
                      style={{ color: pipeSnap.flushCount > 0 ? 'var(--signal-flush)' : 'var(--text-primary)' }}
                    >
                      {pipeSnap.flushCount}
                    </strong>
                  </span>
                </>
              )}

              {compact && !focusDatapath && (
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

          {/* Tira Visual Conectada del Pipeline (5 etapas IF → ID → EX → MEM → WB) o Barra Monociclo */}
          {mode === 'pipelined' ? (
            <div
              className="eda-panel flex shrink-0 items-stretch gap-1 px-2 py-1.5"
              aria-live="polite"
              aria-label="Estado en vivo de las cinco etapas del pipeline"
            >
              {stageCards.map((st, idx) => {
                const connectorColor =
                  isPipeFlush && idx < 2
                    ? 'var(--signal-flush)'
                    : isPipeStall && idx < 2
                      ? 'var(--signal-stall)'
                      : 'var(--text-muted)';

                return (
                  <React.Fragment key={st.id}>
                    <div
                      className="flex min-w-0 flex-1 flex-col justify-between gap-1 rounded-md border px-2 py-1"
                      style={{
                        backgroundColor: st.isBubble ? 'var(--bg-editor)' : st.bg,
                        borderColor: st.isBubble ? 'var(--border-strong)' : st.border,
                        borderStyle: st.isBubble ? 'dashed' : 'solid',
                        opacity: st.isBubble ? 0.62 : 1,
                        boxShadow: st.isBubble ? 'none' : `inset 0 2px 0 ${st.color}`,
                        transition:
                          'background-color 150ms var(--ease-out), border-color 150ms var(--ease-out), opacity 150ms var(--ease-out)',
                      }}
                      title={st.detail}
                    >
                      {/* Encabezado de etapa: LED + código + chip de evento o PC */}
                      <div className="flex min-w-0 items-center justify-between gap-1">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span
                            aria-hidden="true"
                            className={`h-2 w-2 shrink-0 rounded-full ${st.isBubble ? '' : 'eda-led'}`}
                            style={{
                              backgroundColor: st.isBubble ? 'var(--text-muted)' : st.color,
                              color: st.color,
                            }}
                          />
                          <span
                            className="font-mono-tech crt-glow-text text-xs font-bold leading-none"
                            style={{ color: st.isBubble ? 'var(--text-muted)' : 'var(--text-primary)' }}
                          >
                            {st.id}
                          </span>
                          <span
                            className="hidden truncate text-[11px] xl:inline"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {st.role}
                          </span>
                        </div>

                        {st.event ? (
                          <span
                            className="font-mono-tech shrink-0 rounded border px-1.5 py-0.5 text-[11px] font-bold leading-none"
                            style={{
                              backgroundColor: st.event.bg,
                              borderColor: st.event.border,
                              color: 'var(--text-primary)',
                            }}
                          >
                            {st.event.label}
                          </span>
                        ) : (
                          <span
                            className="font-mono-tech shrink-0 text-[11px] leading-none tabular-nums"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {st.pcText}
                          </span>
                        )}
                      </div>

                      {/* Instrucción exacta en la etapa */}
                      <div
                        className={`font-mono-tech truncate text-xs leading-tight tabular-nums ${st.isBubble ? 'italic' : 'font-semibold'}`}
                        style={{ color: st.isBubble ? 'var(--text-muted)' : 'var(--text-primary)' }}
                      >
                        {st.asm}
                      </div>
                    </div>

                    {idx < stageCards.length - 1 && (
                      <div className="flex shrink-0 items-center justify-center">
                        <ChevronRight
                          className="h-3.5 w-3.5"
                          style={{ color: connectorColor, opacity: isPipeFlush || isPipeStall ? 0.95 : 0.6 }}
                        />
                      </div>
                    )}
                  </React.Fragment>
                );
              })}
            </div>
          ) : (
            <div
              className="eda-panel grid shrink-0 grid-cols-3 gap-2 px-2 py-1.5"
              aria-live="polite"
              aria-label="Estado en vivo de ejecución monociclo"
            >
              <div
                className="flex min-w-0 flex-col justify-between gap-1 rounded-md border px-2.5 py-1"
                style={{
                  backgroundColor: 'var(--stage-if-bg)',
                  borderColor: 'var(--stage-if-border)',
                  boxShadow: 'inset 0 2px 0 var(--stage-if)',
                }}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="inline-flex items-center gap-1.5 font-mono-tech text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
                    <span className="eda-led h-2 w-2" style={{ backgroundColor: 'var(--stage-if)', color: 'var(--stage-if)' }} />
                    MONOCICLO
                  </span>
                  <span className="font-mono-tech text-[11px] tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                    {hex4(singleSnap.pc)}
                  </span>
                </div>
                <div className="font-mono-tech truncate text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {singleSnap.halted ? 'HALT · fin del programa' : singleSnap.asmText}
                </div>
              </div>

              <div
                className="flex min-w-0 flex-col justify-between gap-1 rounded-md border px-2.5 py-1"
                style={{
                  backgroundColor: singleSnap.branchTaken ? 'var(--signal-flush-bg)' : 'var(--stage-ex-bg)',
                  borderColor: singleSnap.branchTaken ? 'var(--signal-flush-border)' : 'var(--stage-ex-border)',
                  boxShadow: `inset 0 2px 0 ${singleSnap.branchTaken ? 'var(--signal-flush)' : 'var(--stage-ex)'}`,
                }}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="inline-flex items-center gap-1.5 font-mono-tech text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
                    <span
                      className="eda-led h-2 w-2"
                      style={{
                        backgroundColor: singleSnap.branchTaken ? 'var(--signal-flush)' : 'var(--stage-ex)',
                        color: singleSnap.branchTaken ? 'var(--signal-flush)' : 'var(--stage-ex)',
                      }}
                    />
                    ALU & FLUJO
                  </span>
                  <span className="font-mono-tech text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                    {singleSnap.aluOpName}
                  </span>
                </div>
                <div className="font-mono-tech truncate text-xs font-medium" style={{ color: 'var(--text-primary)' }}>
                  {singleSnap.branchTaken ? 'Salto condicional tomado en ciclo previo' : 'Flujo secuencial · PC + 4'}
                </div>
              </div>

              <div
                className="flex min-w-0 flex-col justify-between gap-1 rounded-md border px-2.5 py-1"
                style={{
                  backgroundColor: singleSnap.halted ? 'var(--signal-ok-bg)' : 'var(--stage-wb-bg)',
                  borderColor: 'var(--stage-wb-border)',
                  boxShadow: 'inset 0 2px 0 var(--stage-wb)',
                }}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="inline-flex items-center gap-1.5 font-mono-tech text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
                    <span className="eda-led h-2 w-2" style={{ backgroundColor: 'var(--stage-wb)', color: 'var(--stage-wb)' }} />
                    RETIRO
                  </span>
                  <span className="font-mono-tech text-[11px] tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                    1 ins/ciclo
                  </span>
                </div>
                <div className="font-mono-tech truncate text-xs font-medium tabular-nums" style={{ color: 'var(--text-primary)' }}>
                  {singleSnap.halted
                    ? `Detenido (${singleSnap.haltReason ?? 'fin'}) tras ${singleSnap.cycle} ciclos`
                    : `${singleSnap.retiredCount} instrucciones retiradas`}
                </div>
              </div>
            </div>
          )}

          {/* Esquemático CAD interactivo */}
          <div className="min-h-0 flex-1 overflow-hidden">
            <DatapathSvg
              mode={mode}
              pipeSnap={pipeSnap}
              singleSnap={singleSnap}
              focused={focusDatapath}
              onToggleFocus={() => setFocusDatapath((v) => !v)}
            />
          </div>
        </div>

        {/* Columna Derecha: Inspector */}
        {!focusDatapath && (!compact || showInspectorCol) && (
          <div className={`min-h-0 shrink-0 overflow-hidden ${compact ? 'w-[244px]' : 'w-[288px]'}`}>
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

      {/* Cajón Inferior: Gantt | Waveforms | Comparador (oculto en modo Enfoque Datapath) */}
      {!focusDatapath && (
        <div className="eda-panel flex h-[clamp(200px,26vh,242px)] w-full min-w-0 shrink-0 flex-col overflow-hidden">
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
      )}
    </div>
  );
};
