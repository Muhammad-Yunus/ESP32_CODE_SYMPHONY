import { useState } from 'react';
import { X, Cpu } from 'lucide-react';
import type { ChipProfile, ChipTarget } from '../../shared/types.ts';

interface NewProjectModalProps {
  open: boolean;
  chips: ChipProfile[];
  onClose: () => void;
  onCreate: (name: string, target: ChipTarget, boardPreset: string) => Promise<void>;
}

export function NewProjectModal({ open, chips, onClose, onCreate }: NewProjectModalProps) {
  const [name, setName] = useState('iot_sensor_node');
  const [target, setTarget] = useState<ChipTarget>('esp32s3');
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const selectedProfile = chips.find((c) => c.id === target) || chips[0];
  const boardPreset = selectedProfile?.defaultBoardPreset || '';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      await onCreate(name.trim(), target, boardPreset);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <form onSubmit={handleSubmit} className="nb-card w-full max-w-xl bg-white overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 bg-[#FFE066] border-b-2 border-black">
          <div className="flex items-center gap-2 font-extrabold text-sm">
            <Cpu className="w-4 h-4" strokeWidth={2.5} />
            Create Multi-Target ESP-IDF Project
          </div>
          <button type="button" onClick={onClose} className="nb-btn bg-white p-1">
            <X className="w-4 h-4" strokeWidth={2.5} />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-extrabold uppercase mb-1">Project Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="nb-input w-full font-mono text-sm"
              placeholder="esp32c6_thread_node"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-extrabold uppercase mb-2">
              Select Target Chip Architecture
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {chips.map((c) => {
                const active = target === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setTarget(c.id)}
                    className={`text-left p-3 rounded-lg border-2 border-black transition-all ${
                      active
                        ? 'bg-[#FF6B9D] shadow-[3px_3px_0_#000]'
                        : 'bg-white hover:bg-[#F8FAFC]'
                    }`}
                  >
                    <div className="font-extrabold text-sm">{c.shortName}</div>
                    <div className="text-[11px] font-medium text-black/80">{c.architecture}</div>
                    <div className="text-[10px] font-mono mt-1 text-black/70">
                      {c.cores}C · {c.maxCpuFreqMhz}MHz · {c.wireless.summary}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="nb-btn bg-white px-4 py-2 text-xs">
              Cancel
            </button>
            <button type="submit" disabled={busy} className="nb-btn bg-[#4ADE80] px-4 py-2 text-xs">
              {busy ? 'Creating...' : 'Create Project'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
