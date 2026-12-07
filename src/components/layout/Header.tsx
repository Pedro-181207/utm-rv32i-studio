import React from 'react';
import {
  BookOpen,
  Columns2,
  Cpu,
  FileCode2,
  FolderCode,
  Music,
  Palette,
  Pause,
  Play,
  SkipForward,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { TargetIsaId } from '../../core/compilerHub';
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
      className="flex h-12 w-full min-w-0 shrink-0 flex-nowrap items-center gap-1.5 overflow-hidden border-b px-2.5"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      {/* Marca técnica compacta */}
      <div className="flex shrink-0 items-center gap-2 pr-1">
        <div
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border"
          style={{
            backgroundColor: 'var(--accent-soft)',
            borderColor: 'var(--border-active)',
            color: 'var(--accent)',
          }}
        >
          <Cpu className="h-3.5 w-3.5" />
        </div>
        <span
          className="whitespace-nowrap text-[12.5px] font-semibold tracking-tight 2xl:text-[13px]"
          style={{ color: 'var(--text-primary)' }}
        >
          UTM · RV32I Studio
        </span>
      </div>

      <div className="h-4 w-px shrink-0" style={{ backgroundColor: 'var(--border-subtle)' }} />

      {/* Selector de ISA */}
      <div className="flex shrink-0 items-center gap-1">
        <label
          htmlFor="isa-selector"
          className="font-mono-tech text-[10px] font-semibold uppercase tracking-wider"
          style={{ color: 'var(--text-muted)' }}
        >
          ISA
        </label>
        <select
          id="isa-selector"
          value={isa}
          onChange={(e) => onIsaChange(e.target.value as TargetIsaId)}
          className="eda-select h-7 w-[152px] truncate px-1.5 text-[11px] font-medium 2xl:w-[205px]"
          title="Seleccionar arquitectura objetivo (Mini-C, Multi-C o RV32I Directo)"
        >
          <optgroup label="Mini-C &amp; RV32I Directo (UTM)">
            <option value="rv32i_utm">Mini-C · RV32I Directo</option>
          </optgroup>
          <optgroup label="Multi-C: RV32I / ARM32 / MIPS32 / x86-32">
            <option value="rv32i_std">Multi-C · RV32I Estándar</option>
            <option value="arm32">Multi-C · ARM32 / ARMv7</option>
            <option value="mips32">Multi-C · MIPS32</option>
            <option value="x86_32">Multi-C · x86-32 (NASM)</option>
          </optgroup>
        </select>
      </div>

      <div className="min-w-1 flex-1" />

      {/* Control segmentado de vistas */}
      <div
        className="flex shrink-0 items-center gap-0.5 rounded-md border p-0.5"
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
              className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-2 py-1 text-[11px] font-medium transition-all"
              style={{
                backgroundColor: active ? 'var(--bg-elevated)' : 'transparent',
                color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                boxShadow: active ? 'inset 0 0 0 1px var(--border-active)' : 'none',
              }}
            >
              <Icon
                className="h-3.5 w-3.5 shrink-0"
                style={{ color: active ? 'var(--accent)' : 'var(--text-muted)' }}
              />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      <div className="min-w-1 flex-1" />

      {/* Selector de Ejemplos */}
      <div className="flex min-w-0 shrink items-center gap-1">
        <FolderCode className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
        <select
          id="example-selector"
          aria-label="Ejemplos"
          title="Cargar programa de ejemplo"
          value={selectedExampleId}
          onChange={(e) => onSelectExample(e.target.value)}
          className="eda-select h-7 w-[138px] truncate px-1.5 text-[11px] font-medium 2xl:w-[215px]"
        >
          <option value="">Ejemplos…</option>
          {STUDIO_EXAMPLES.map((ex) => (
            <option key={ex.id} value={ex.id}>
              {ex.label}
            </option>
          ))}
        </select>
      </div>

      {/* Selector de Tema */}
      <div className="flex shrink-0 items-center gap-1">
        <Palette className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
        <select
          id="theme-selector"
          aria-label="Tema"
          title="Cambiar tema visual"
          value={theme}
          onChange={(e) => onThemeChange(e.target.value as ThemeId)}
          className="eda-select h-7 w-[138px] truncate px-1.5 text-[11px] font-medium 2xl:w-[172px]"
        >
          {THEMES.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </select>
      </div>

      {/* Mini-reproductor 8-bit integrado en tema Navidad (apagado por defecto) */}
      {theme === 'christmas' && (
        <div
          className="flex h-7 shrink-0 items-center gap-1 rounded-md border px-1.5 text-[11px]"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: audioPlaying ? 'var(--border-active)' : 'var(--border-subtle)',
            color: 'var(--text-primary)',
          }}
          title={`Sintetizador 8-bit: ${CHRISTMAS_TRACKS[audioTrackIdx].name}`}
        >
          <Music className="h-3 w-3 shrink-0" style={{ color: 'var(--accent)' }} />
          <button
            type="button"
            onClick={onToggleAudio}
            className="rounded p-0.5 transition-opacity hover:opacity-80"
            title={audioPlaying ? 'Pausar villancico 8-bit' : 'Reproducir villancico 8-bit'}
            aria-label={audioPlaying ? 'Pausar villancico' : 'Reproducir villancico'}
          >
            {audioPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
          </button>
          <button
            type="button"
            onClick={onNextTrack}
            className="rounded p-0.5 transition-opacity hover:opacity-80"
            title={`Siguiente melodía (${CHRISTMAS_TRACKS[audioTrackIdx].name})`}
            aria-label="Siguiente melodía"
          >
            <SkipForward className="h-3 w-3" />
          </button>
          <span
            className="font-mono-tech hidden max-w-[105px] truncate text-[10px] 2xl:inline"
            style={{ color: 'var(--text-secondary)' }}
          >
            {CHRISTMAS_TRACKS[audioTrackIdx].name}
          </span>
          {audioVolume === 0 ? (
            <VolumeX className="h-3 w-3 shrink-0" style={{ color: 'var(--text-muted)' }} />
          ) : (
            <Volume2 className="h-3 w-3 shrink-0" style={{ color: 'var(--text-secondary)' }} />
          )}
          <input
            type="range"
            min={0}
            max={0.4}
            step={0.02}
            value={audioVolume}
            onChange={(e) => onAudioVolumeChange(parseFloat(e.target.value))}
            className="h-1 w-9 cursor-pointer"
            style={{ accentColor: 'var(--accent)' }}
            aria-label="Volumen chiptune"
          />
        </div>
      )}

      {/* Botón Guía / Emuladores */}
      <button
        type="button"
        onClick={onOpenGuide}
        className="eda-btn flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap px-2 text-[11px] font-medium"
      >
        <BookOpen className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
        <span>Guía / Emuladores</span>
      </button>
    </header>
  );
};
