import { useEffect, useRef } from 'react';
import { X, Trash2 } from 'lucide-react';
import type { WsConnectionState } from '../lib/api.ts';

export interface TerminalLine {
  id: number;
  stream: 'stdout' | 'stderr' | 'system';
  text: string;
  timestamp: string;
}

interface BottomTerminalProps {
  open: boolean;
  lines: TerminalLine[];
  wsState: WsConnectionState;
  onClear: () => void;
  onClose: () => void;
}

export function BottomTerminal({
  open,
  lines,
  wsState,
  onClear,
  onClose,
}: BottomTerminalProps) {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [lines, open]);

  if (!open) return null;

  return (
    <div className="fixed bottom-3 left-3 right-3 z-40 nb-card overflow-hidden bg-[#0F172A] text-white">
      {/* Drawer Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[#1E293B] border-b-2 border-black text-xs">
        <div className="flex items-center gap-3 font-mono font-bold">
          <span>GENERATION &amp; VALIDATION CONSOLE</span>
          <span
            className={`px-2 py-0.5 rounded border border-black text-black uppercase text-[10px] ${
              wsState === 'open'
                ? 'bg-[#7DD3FC]'
                : wsState === 'reconnecting' || wsState === 'connecting'
                ? 'bg-[#FFE066]'
                : 'bg-[#FF6B9D]'
            }`}
            title="WebSocket live event stream"
          >
            WS: {wsState}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onClear}
            title="Clear Console"
            className="p-1 rounded bg-slate-700 hover:bg-slate-600 text-white border border-black"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Collapse Console"
            className="p-1 rounded bg-white text-black hover:bg-[#FFD600] border border-black"
          >
            <X className="w-3.5 h-3.5" strokeWidth={2.5} />
          </button>
        </div>
      </div>

      {/* Console Output */}
      <div
        ref={scrollRef}
        className="h-48 p-3 overflow-y-auto font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap"
      >
        {lines.length === 0 ? (
          <div className="text-slate-400">
            Ready. Click GENERATE CODE to write ESP-IDF files to your external workspace, or EXPORT .ZIP to open directly in VS Code + ESP-IDF.
          </div>
        ) : (
          lines.map((line) => (
            <div
              key={line.id}
              className={
                line.stream === 'stderr'
                  ? 'text-[#FF6B9D]'
                  : line.stream === 'system'
                  ? line.text.includes('[GENERATE OK]') || line.text.includes('[SYNC OK]')
                    ? 'text-[#4ADE80]'
                    : line.text.includes('[IMPORT')
                    ? 'text-[#FFE066]'
                    : 'text-[#7DD3FC]'
                  : 'text-slate-100'
              }
            >
              {line.text}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
