import { useMemo, useState } from 'react';
import { X, Copy, Check, Download, FileCode, Lock } from 'lucide-react';
import { HighlightedCode, detectArtifactLanguage } from '../lib/syntaxHighlighter.tsx';
import type { GeneratedArtifact } from '../../shared/types.ts';

interface CodePreviewModalProps {
  artifact: GeneratedArtifact | null;
  onClose: () => void;
}

export function CodePreviewModal({ artifact, onClose }: CodePreviewModalProps) {
  const [copied, setCopied] = useState(false);

  const langInfo = useMemo(
    () => (artifact ? detectArtifactLanguage(artifact.path) : null),
    [artifact]
  );

  const lineCount = useMemo(
    () => (artifact ? artifact.content.replace(/\r\n/g, '\n').split('\n').length : 0),
    [artifact]
  );

  if (!artifact || !langInfo) return null;

  const handleCopy = () => {
    navigator.clipboard.writeText(artifact.content).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }).catch(() => {
      // Ignore clipboard failure in restricted iframes
    });
  };

  const handleDownload = () => {
    const blob = new Blob([artifact.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = artifact.path.split('/').pop() || 'file.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="nb-card w-full max-w-5xl max-h-[88vh] flex flex-col overflow-hidden bg-white">
        <div className="flex items-center justify-between gap-3 px-4 py-3 bg-[#FFE066] border-b-2 border-black">
          <div className="flex items-center gap-2 min-w-0">
            <FileCode className="w-5 h-5 shrink-0" strokeWidth={2.5} />
            <span className="font-mono font-bold text-sm truncate">{artifact.path}</span>
            <span className="hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-black bg-white/80 font-mono text-[10px] font-bold uppercase">
              <Lock className="w-2.5 h-2.5" />
              Read-Only
            </span>
            {artifact.preservedUserBlocks !== undefined && artifact.preservedUserBlocks > 0 && (
              <span className="nb-pill bg-[#4ADE80] px-2 py-0.5 text-[10px]">
                {artifact.preservedUserBlocks} USER BLOCKS PRESERVED
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopy}
              className="nb-btn bg-white px-3 py-1 text-xs flex items-center gap-1.5"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="nb-btn bg-[#38BDF8] px-3 py-1 text-xs flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              Download
            </button>
            <button
              type="button"
              onClick={onClose}
              className="nb-btn bg-[#FF6B9D] p-1"
              aria-label="Close Preview"
            >
              <X className="w-4 h-4" strokeWidth={2.5} />
            </button>
          </div>
        </div>
        <div className="px-4 py-1.5 text-xs text-slate-300 bg-[#0B1220] border-b border-slate-800 flex items-center justify-between gap-2 flex-wrap">
          <span className="truncate">{artifact.description}</span>
          <div className="flex items-center gap-2.5 shrink-0 font-mono text-[10.5px]">
            <span className="text-slate-400">{lineCount} lines</span>
            <span className={`px-1.5 py-0.5 rounded border text-[9.5px] font-bold ${langInfo.badgeClass}`}>
              {langInfo.label}
            </span>
          </div>
        </div>
        <HighlightedCode content={artifact.content} path={artifact.path} className="flex-1" />
      </div>
    </div>
  );
}
