import { useState } from 'react';
import { X, Copy, Check, Download, FileCode } from 'lucide-react';
import type { GeneratedArtifact } from '../../shared/types.ts';

interface CodePreviewModalProps {
  artifact: GeneratedArtifact | null;
  onClose: () => void;
}

export function CodePreviewModal({ artifact, onClose }: CodePreviewModalProps) {
  const [copied, setCopied] = useState(false);

  if (!artifact) return null;

  const handleCopy = () => {
    navigator.clipboard.writeText(artifact.content).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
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
      <div className="nb-card w-full max-w-4xl max-h-[85vh] flex flex-col overflow-hidden bg-white">
        <div className="flex items-center justify-between gap-3 px-4 py-3 bg-[#FFE066] border-b-2 border-black">
          <div className="flex items-center gap-2 min-w-0">
            <FileCode className="w-5 h-5 shrink-0" strokeWidth={2.5} />
            <span className="font-mono font-bold text-sm truncate">{artifact.path}</span>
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
        <div className="px-4 py-2 text-xs text-slate-600 bg-slate-50 border-b border-black/15">
          {artifact.description}
        </div>
        <pre className="p-4 overflow-auto font-mono text-xs leading-relaxed bg-[#0F172A] text-[#E2E8F0] flex-1 m-0">
          <code>{artifact.content}</code>
        </pre>
      </div>
    </div>
  );
}
