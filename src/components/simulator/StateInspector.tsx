import React, { useState } from 'react';
import { VariableMeta } from '../../core/ir';
import { s32, u32 } from '../../core/isa/formats';
import { ABI_REG_NAMES } from '../../core/isa/rv32iSpec';

type NumDisplay = 'dec' | 'hex' | 'signed';

interface Props {
  regs: Uint32Array;
  ram: Uint32Array;
  lastRegWritten: number | null;
  lastRamWordWritten: number | null;
  variables?: VariableMeta[];
}

function fmtVal(val: number, fmt: NumDisplay): string {
  const u = u32(val);
  if (fmt === 'hex') return '0x' + u.toString(16).toUpperCase().padStart(8, '0');
  if (fmt === 'signed') return String(s32(u));
  return String(u);
}

export const StateInspector: React.FC<Props> = ({
  regs,
  ram,
  lastRegWritten,
  lastRamWordWritten,
  variables,
}) => {
  const [tab, setTab] = useState<'regs' | 'ram'>('regs');
  const [fmt, setFmt] = useState<NumDisplay>('signed');
  const [showAllRam, setShowAllRam] = useState(false);

  const varByWordIdx = new Map<number, string>();
  if (variables) {
    for (const v of variables) {
      const baseIdx = v.address >>> 2;
      if (v.isArray) {
        for (let k = 0; k < v.size; k++) varByWordIdx.set(baseIdx + k, `${v.name}[${k}]`);
      } else {
        varByWordIdx.set(baseIdx, v.name);
      }
    }
  }

  const ramEntries: number[] = [];
  for (let i = 0; i < ram.length; i++) {
    if (showAllRam) {
      if (i < 64) ramEntries.push(i);
    } else if (ram[i] !== 0 || i === lastRamWordWritten || varByWordIdx.has(i) || i < 12) {
      ramEntries.push(i);
    }
  }

  return (
    <aside
      className="flex h-full min-h-0 flex-col overflow-hidden rounded border"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      <div
        className="flex items-center justify-between gap-2 border-b px-2.5 py-1.5"
        style={{
          backgroundColor: 'var(--bg-elevated)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex items-center gap-1 whitespace-nowrap">
          <button
            type="button"
            onClick={() => setTab('regs')}
            className="whitespace-nowrap rounded px-2 py-0.5 text-xs font-semibold"
            style={{
              backgroundColor: tab === 'regs' ? 'var(--accent)' : 'transparent',
              color: tab === 'regs' ? 'var(--accent-fg)' : 'var(--text-secondary)',
            }}
          >
            Registros
          </button>
          <button
            type="button"
            onClick={() => setTab('ram')}
            className="whitespace-nowrap rounded px-2 py-0.5 text-xs font-semibold"
            style={{
              backgroundColor: tab === 'ram' ? 'var(--accent)' : 'transparent',
              color: tab === 'ram' ? 'var(--accent-fg)' : 'var(--text-secondary)',
            }}
          >
            RAM
          </button>
        </div>

        <div className="flex items-center gap-1">
          {(['signed', 'dec', 'hex'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setFmt(m)}
              className="font-mono-tech rounded border px-1.5 py-0.5 text-[10px] uppercase"
              style={{
                backgroundColor: fmt === m ? 'var(--bg-hover)' : 'transparent',
                borderColor: fmt === m ? 'var(--accent)' : 'var(--border-subtle)',
                color: fmt === m ? 'var(--accent)' : 'var(--text-muted)',
              }}
            >
              {m === 'signed' ? 'Sig' : m === 'dec' ? 'Dec' : 'Hex'}
            </button>
          ))}
        </div>
      </div>

      {tab === 'regs' ? (
        <div className="font-mono-tech min-h-0 flex-1 overflow-y-auto p-1.5">
          <div className="grid grid-cols-1 gap-0.5 text-[11px]">
            {Array.from({ length: 32 }, (_, i) => {
              const val = regs[i];
              const written = lastRegWritten === i && i !== 0;
              const nonZero = val !== 0;
              return (
                <div
                  key={i}
                  className="flex items-center justify-between rounded border px-2 py-0.5"
                  style={{
                    backgroundColor: written ? 'rgba(16, 185, 129, 0.16)' : 'transparent',
                    borderColor: written ? 'var(--signal-ok)' : 'transparent',
                  }}
                >
                  <span style={{ color: 'var(--text-secondary)' }}>
                    <strong style={{ color: written ? 'var(--signal-ok)' : 'var(--text-primary)' }}>
                      x{i}
                    </strong>{' '}
                    <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                      ({ABI_REG_NAMES[i]})
                    </span>
                  </span>
                  <span
                    className="font-semibold"
                    style={{
                      color: written
                        ? 'var(--signal-ok)'
                        : nonZero
                          ? 'var(--accent)'
                          : 'var(--text-muted)',
                    }}
                  >
                    {fmtVal(val, fmt)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="font-mono-tech flex min-h-0 flex-1 flex-col overflow-hidden p-1.5">
          <div className="mb-1 flex items-center justify-between px-1 text-[10px]" style={{ color: 'var(--text-muted)' }}>
            <span>Palabra / Byte Addr</span>
            <label className="flex cursor-pointer items-center gap-1">
              <input
                type="checkbox"
                checked={showAllRam}
                onChange={(e) => setShowAllRam(e.target.checked)}
                className="accent-amber-500"
              />
              <span>Primeras 64</span>
            </label>
          </div>
          <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto text-[11px]">
            {ramEntries.map((wordIdx) => {
              const val = ram[wordIdx];
              const written = lastRamWordWritten === wordIdx;
              const varName = varByWordIdx.get(wordIdx);
              return (
                <div
                  key={wordIdx}
                  className="flex items-center justify-between rounded border px-2 py-0.5"
                  style={{
                    backgroundColor: written ? 'rgba(16, 185, 129, 0.16)' : 'transparent',
                    borderColor: written ? 'var(--signal-ok)' : 'var(--border-subtle)',
                  }}
                >
                  <div className="flex items-center gap-1.5">
                    <span style={{ color: 'var(--text-primary)' }}>mem[{wordIdx}]</span>
                    <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                      0x{(wordIdx * 4).toString(16).toUpperCase().padStart(3, '0')}
                    </span>
                    {varName && (
                      <span className="rounded px-1 text-[9.5px]" style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--signal-fwd)' }}>
                        {varName}
                      </span>
                    )}
                  </div>
                  <span
                    className="font-semibold"
                    style={{
                      color: written
                        ? 'var(--signal-ok)'
                        : val !== 0
                          ? 'var(--accent)'
                          : 'var(--text-muted)',
                    }}
                  >
                    {fmtVal(val, fmt)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </aside>
  );
};
