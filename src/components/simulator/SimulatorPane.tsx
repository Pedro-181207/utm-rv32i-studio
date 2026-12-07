import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FastForward,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import { Program } from '../../core/ir';
import { compareExecutionModes, ComparisonResult } from '../../core/simulator/comparator';
import { GanttRow, PipelineSimulator, PipelineSnapshot, WaveformSample } from '../../core/simulator/pipelineSim';
import { SingleCycleSimulator, SingleCycleSnapshot } from '../../core/simulator/singleCycleSim';
import { DatapathSvg, SimMode } from './DatapathSvg';
import { ModeComparator } from './ModeComparator';
import { PipelineGantt } from './PipelineGantt';
import { StateInspector } from './StateInspector';
import { WaveformViewer } from './WaveformViewer';

interface Props {
  program: Program | null;
  onActivePcChange?: (pcs: number[]) => void;
}

type BottomTab = 'gantt' | 'waveforms' | 'comparator';

export const SimulatorPane: React.FC<Props> = ({ program, onActivePcChange }) => {
  const [mode, setMode] = useState<SimMode>('pipelined');
  const [bottomTab, setBottomTab] = useState<BottomTab>('gantt');
  const [playing, setPlaying] = useState(false);
  const [speedMs, setSpeedMs] = useState(320);
  const [comparison, setComparison] = useState<ComparisonResult | null>(null);

  const pipeSimRef = useRef<PipelineSimulator | null>(null);
  const singleSimRef = useRef<SingleCycleSimulator | null>(null);
  const maxWaveformsRef = useRef<WaveformSample[]>([]);
  const maxGanttRef = useRef<GanttRow[]>([]);

  const [, setTick] = useState(0);
  const bump = () => setTick((t) => t + 1);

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

  const handleSelectWaveformCycle = (targetCycle: number) => {
    if (!program || mode !== 'pipelined') return;
    setPlaying(false);
    const sim = new PipelineSimulator(program);
    for (let c = 0; c < targetCycle; c++) {
      sim.step();
    }
    pipeSimRef.current = sim;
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

  if (!program || program.instructions.length === 0 || !pipeSnap || !singleSnap) {
    return (
      <div
        className="flex h-full items-center justify-center p-6 text-sm"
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
    <div className="flex h-full min-h-0 flex-col gap-2 p-2.5">
      {/* Barra de transporte y telemetría */}
      <div
        className="flex flex-wrap items-center gap-2 rounded border px-3 py-1.5"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        {/* Selector de modo Monociclo / Segmentado */}
        <div
          className="flex items-center rounded border p-0.5"
          style={{
            backgroundColor: 'var(--bg-app)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          {(
            [
              { id: 'single', label: 'Monociclo' },
              { id: 'pipelined', label: 'Segmentado (5 etapas)' },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                setPlaying(false);
                setMode(m.id);
              }}
              className="rounded px-2.5 py-0.5 text-xs font-semibold transition-colors"
              style={{
                backgroundColor: mode === m.id ? 'var(--accent)' : 'transparent',
                color: mode === m.id ? 'var(--accent-fg)' : 'var(--text-secondary)',
              }}
            >
              {m.label}
            </button>
          ))}
        </div>

        {/* Botones de transporte */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleReset}
            className="flex items-center gap-1 rounded border px-2 py-1 text-xs font-medium hover:opacity-85"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-primary)',
            }}
            title="Reiniciar"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reiniciar</span>
          </button>

          <button
            type="button"
            onClick={handleStepBack}
            disabled={!canBack}
            className="flex items-center gap-1 rounded border px-2 py-1 text-xs font-medium disabled:opacity-40"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-primary)',
            }}
            title="Paso atrás"
          >
            <SkipBack className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Atrás</span>
          </button>

          <button
            type="button"
            onClick={handleStepForward}
            disabled={isHalted}
            className="flex items-center gap-1 rounded border px-2 py-1 text-xs font-medium disabled:opacity-40"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-primary)',
            }}
            title="Paso adelante"
          >
            <SkipForward className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Paso</span>
          </button>

          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            disabled={isHalted}
            className="flex items-center gap-1 rounded px-2.5 py-1 text-xs font-bold disabled:opacity-40"
            style={{
              backgroundColor: playing ? 'var(--signal-stall)' : 'var(--signal-ok)',
              color: '#06100C',
            }}
          >
            {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            <span>{playing ? 'Pausa' : 'Play'}</span>
          </button>

          <button
            type="button"
            onClick={handleRunToHalt}
            disabled={isHalted}
            className="flex items-center gap-1 rounded border px-2.5 py-1 text-xs font-bold disabled:opacity-40"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--accent)',
              color: 'var(--accent)',
            }}
          >
            <FastForward className="h-3.5 w-3.5" />
            <span>Ejecutar hasta Halt</span>
          </button>
        </div>

        {/* Slider de velocidad */}
        <label className="flex items-center gap-1.5 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
          <span>Vel</span>
          <input
            type="range"
            min={40}
            max={900}
            step={20}
            value={940 - speedMs}
            onChange={(e) => setSpeedMs(940 - Number(e.target.value))}
            className="h-1 w-16 accent-amber-500"
            aria-label="Velocidad de simulación"
          />
        </label>

        <div className="flex-1" />

        {/* Telemetría en vivo */}
        <div className="font-mono-tech flex flex-wrap items-center gap-2 text-[11px]">
          <span
            className="rounded border px-2 py-0.5"
            style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
          >
            Ciclo: <strong style={{ color: 'var(--accent)' }}>{activeCycle}</strong>
          </span>
          <span
            className="rounded border px-2 py-0.5"
            style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
          >
            PC: <strong style={{ color: 'var(--text-primary)' }}>0x{activePc.toString(16).toUpperCase().padStart(4, '0')}</strong>
          </span>
          <span
            className="rounded border px-2 py-0.5"
            style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
          >
            CPI: <strong style={{ color: 'var(--signal-ok)' }}>{cpi}</strong>
          </span>
          {mode === 'pipelined' && (
            <>
              <span
                className="rounded border px-2 py-0.5"
                style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--signal-stall)', color: 'var(--signal-stall)' }}
              >
                Stalls: {pipeSnap.stallCount}
              </span>
              <span
                className="rounded border px-2 py-0.5"
                style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--signal-flush)', color: 'var(--signal-flush)' }}
              >
                Flushes: {pipeSnap.flushCount}
              </span>
            </>
          )}
          {isHalted && (
            <span
              className="rounded border px-2 py-0.5 font-bold"
              style={{
                backgroundColor: 'rgba(16, 185, 129, 0.16)',
                borderColor: 'var(--signal-ok)',
                color: 'var(--signal-ok)',
              }}
            >
              HALT ({mode === 'pipelined' ? pipeSnap.haltReason : singleSnap.haltReason})
            </span>
          )}
        </div>
      </div>

      {/* Área principal: Esquemático + Pestañas inferiores | Inspector lateral */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-2.5 lg:grid-cols-[1fr_290px]">
        <div className="flex min-h-0 flex-col gap-2">
          {/* SVG Datapath */}
          <div className="min-h-[320px] flex-[3]">
            <DatapathSvg mode={mode} pipeSnap={pipeSnap} singleSnap={singleSnap} />
          </div>

          {/* Pestañas inferiores sincronizadas */}
          <div
            className="flex min-h-[200px] flex-[2] flex-col overflow-hidden rounded border"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div
              className="flex flex-wrap items-center justify-between gap-2 border-b px-2.5 py-1"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: 'gantt', label: 'Diagrama de Pipeline (Gantt)' },
                    { id: 'waveforms', label: 'Analizador Lógico (Waveforms)' },
                    { id: 'comparator', label: 'Comparador Monociclo vs. Segmentado' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setBottomTab(t.id)}
                    className="rounded px-2.5 py-1 text-xs font-semibold transition-colors"
                    style={{
                      backgroundColor: bottomTab === t.id ? 'var(--accent)' : 'transparent',
                      color: bottomTab === t.id ? 'var(--accent-fg)' : 'var(--text-secondary)',
                    }}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              {bottomTab === 'waveforms' && mode === 'pipelined' && (
                <span className="font-mono-tech text-[10px]" style={{ color: 'var(--text-muted)' }}>
                  Haz clic en cualquier ciclo de la onda para sincronizar el SVG
                </span>
              )}
            </div>

            <div className="min-h-0 flex-1 overflow-hidden">
              {bottomTab === 'gantt' && (
                <PipelineGantt
                  rows={ganttRows}
                  currentCycle={pipeSnap.cycle}
                  maxCycle={Math.max(pipeSnap.cycle, waveforms.length - 1)}
                />
              )}
              {bottomTab === 'waveforms' && (
                <WaveformViewer
                  samples={waveforms}
                  selectedCycle={pipeSnap.cycle}
                  onSelectCycle={handleSelectWaveformCycle}
                />
              )}
              {bottomTab === 'comparator' && (
                <ModeComparator result={comparison} onRunCompare={handleRunCompare} />
              )}
            </div>
          </div>
        </div>

        {/* Inspector lateral de Registros y RAM */}
        <div className="min-h-[260px]">
          <StateInspector
            regs={activeRegs}
            ram={activeRam}
            lastRegWritten={lastReg}
            lastRamWordWritten={lastRam}
            variables={program.metadata.variables}
          />
        </div>
      </div>
    </div>
  );
};
