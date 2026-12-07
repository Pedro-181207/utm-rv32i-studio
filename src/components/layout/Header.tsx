import React from 'react';
import {
  BookOpen,
  Columns2,
  Cpu,
  FileCode2,
  Music,
  Pause,
  Play,
  SkipForward,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ISA_OPTIONS, TargetIsaId } from '../../core/compilerHub';
import { STUDIO_EXAMPLES } from '../../core/examples';
import { CHRISTMAS_TRACKS } from '../../audio/chiptuneSynth';
import { THEMES, ThemeId } from '../../theme/themes';

export type WorkspaceView = 'translator' | 'simulator' | 'split';

interface Props {
  isa: TargetIsaId;
  onIsaChange: (isa: TargetIsaId) => void;
  selectedExampleId: string;
  onSelectExample: (exampleId: string) => void;
  view: WorkspaceView;
  onViewChange: (view: WorkspaceView) => void;
  theme: ThemeId;
  onThemeChange: (theme: ThemeId) => void;
  onOpenGuide: () => void;
  audioPlaying: boolean;
  onToggleAudio: () => void;
  audioTrackIdx: number;
  onNextTrack: () => void;
  audioVolume: number;
  onAudioVolumeChange: (v: number) => void;
}

export const Header: React.FC<Props> = ({
  isa,
  onIsaChange,
  selectedExampleId,
  onSelectExample,
  view,
  onViewChange,
  theme,
  onThemeChange,
  onOpenGuide,
  audioPlaying,
  onToggleAudio,
  audioTrackIdx,
  onNextTrack,
  audioVolume,
  onAudioVolumeChange,
}) => {
  return (
    <header
      className="flex flex-wrap items-center gap-2.5 border-b px-3 py-2"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      {/* Marca técnica */}
      <div className="flex items-center gap-2 pr-2">
        <div
          className="flex h-7 w-7 items-center justify-center rounded border"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--accent)',
            color: 'var(--accent)',
          }}
        >
          <Cpu className="h-4 w-4" />
        </div>
        <div className="leading-tight">
          <div className="text-sm font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            UTM · RV32I Studio
          </div>
          <div className="font-mono-tech text-[10px] uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
            EDA Workstation · VHDL Pipeline
          </div>
        </div>
      </div>

      {/* Selector de ISA (obligatorio: etiqueta "ISA") */}
      <div className="flex items-center gap-1.5">
        <label
          htmlFor="isa-selector"
          className="font-mono-tech text-[11px] font-semibold uppercase tracking-wider"
          style={{ color: 'var(--text-secondary)' }}
        >
          ISA
        </label>
        <select
          id="isa-selector"
          value={isa}
          onChange={(e) => onIsaChange(e.target.value as TargetIsaId)}
          className="rounded border px-2 py-1 text-xs font-medium outline-none"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--border-strong)',
            color: 'var(--text-primary)',
          }}
        >
          {ISA_OPTIONS.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      {/* Selector de Ejemplos */}
      <div className="flex items-center gap-1.5">
        <label
          htmlFor="example-selector"
          className="font-mono-tech text-[11px] font-semibold uppercase tracking-wider"
          style={{ color: 'var(--text-secondary)' }}
        >
          Ejemplos
        </label>
        <select
          id="example-selector"
          value={selectedExampleId}
          onChange={(e) => onSelectExample(e.target.value)}
          className="max-w-[260px] rounded border px-2 py-1 text-xs font-medium outline-none"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--border-strong)',
            color: 'var(--text-primary)',
          }}
        >
          <option value="">— Cargar ejemplo —</option>
          {STUDIO_EXAMPLES.map((ex) => (
            <option key={ex.id} value={ex.id}>
              {ex.label}
            </option>
          ))}
        </select>
      </div>

      <div className="flex-1" />

      {/* Selector de Vista */}
      <div
        className="flex items-center rounded border p-0.5"
        style={{
          backgroundColor: 'var(--bg-app)',
          borderColor: 'var(--border-subtle)',
        }}
        role="tablist"
        aria-label="Modo de vista"
      >
        {(
          [
            { id: 'translator', label: 'Compilador & Traductor', icon: FileCode2 },
            { id: 'simulator', label: 'Simulador Datapath', icon: SlidersHorizontal },
            { id: 'split', label: 'Vista Dividida', icon: Columns2 },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = view === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onViewChange(tab.id)}
              className="flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors"
              style={{
                backgroundColor: active ? 'var(--accent)' : 'transparent',
                color: active ? 'var(--accent-fg)' : 'var(--text-secondary)',
              }}
            >
              <Icon className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">{tab.label}</span>
              <span className="xl:hidden">
                {tab.id === 'translator' ? 'Traductor' : tab.id === 'simulator' ? 'Datapath' : 'Dividida'}
              </span>
            </button>
          );
        })}
      </div>

      {/* Control discreto Chiptune solo en tema Navidad */}
      {theme === 'christmas' && (
        <div
          className="flex items-center gap-1.5 rounded border px-2 py-1 text-[11px]"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--border-strong)',
            color: 'var(--text-primary)',
          }}
          title="Sintetizador 8-bit Navidad (Web Audio API)"
        >
          <Music className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
          <button
            type="button"
            onClick={onToggleAudio}
            className="rounded p-0.5 hover:opacity-80"
            title={audioPlaying ? 'Pausar villancico 8-bit' : 'Reproducir villancico 8-bit'}
            aria-label={audioPlaying ? 'Pausar villancico' : 'Reproducir villancico'}
          >
            {audioPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={onNextTrack}
            className="rounded p-0.5 hover:opacity-80"
            title={`Cambiar melodía (${CHRISTMAS_TRACKS[audioTrackIdx].name})`}
            aria-label="Siguiente melodía"
          >
            <SkipForward className="h-3.5 w-3.5" />
          </button>
          <span className="hidden sm:inline font-mono-tech text-[10px]" style={{ color: 'var(--text-secondary)' }}>
            {CHRISTMAS_TRACKS[audioTrackIdx].name}
          </span>
          {audioVolume === 0 ? (
            <VolumeX className="h-3 w-3" style={{ color: 'var(--text-muted)' }} />
          ) : (
            <Volume2 className="h-3 w-3" style={{ color: 'var(--text-secondary)' }} />
          )}
          <input
            type="range"
            min={0}
            max={0.4}
            step={0.02}
            value={audioVolume}
            onChange={(e) => onAudioVolumeChange(parseFloat(e.target.value))}
            className="h-1 w-14 accent-amber-500"
            aria-label="Volumen chiptune"
          />
        </div>
      )}

      {/* Selector de Tema */}
      <div className="flex items-center gap-1.5">
        <label
          htmlFor="theme-selector"
          className="font-mono-tech text-[11px] font-semibold uppercase tracking-wider"
          style={{ color: 'var(--text-secondary)' }}
        >
          Tema
        </label>
        <select
          id="theme-selector"
          value={theme}
          onChange={(e) => onThemeChange(e.target.value as ThemeId)}
          className="rounded border px-2 py-1 text-xs font-medium outline-none"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--border-strong)',
            color: 'var(--text-primary)',
          }}
        >
          {THEMES.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </select>
      </div>

      {/* Botón Guía / Emuladores */}
      <button
        type="button"
        onClick={onOpenGuide}
        className="flex items-center gap-1.5 rounded border px-2.5 py-1 text-xs font-medium transition-colors hover:opacity-90"
        style={{
          backgroundColor: 'var(--bg-elevated)',
          borderColor: 'var(--border-strong)',
          color: 'var(--text-primary)',
        }}
      >
        <BookOpen className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
        <span>Guía / Emuladores</span>
      </button>
    </header>
  );
};
