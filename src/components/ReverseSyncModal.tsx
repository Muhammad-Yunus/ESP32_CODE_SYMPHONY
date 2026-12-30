import { useState } from 'react';
import { X, Upload, FolderOpen } from 'lucide-react';

interface ReverseSyncModalProps {
  open: boolean;
  workspacePath: string;
  onClose: () => void;
  onImport: (body: { kind: 'sdkconfig' | 'partitions'; content?: string; fromWorkspace?: boolean }) => Promise<void>;
}

export function ReverseSyncModal({ open, workspacePath, onClose, onImport }: ReverseSyncModalProps) {
  const [kind, setKind] = useState<'sdkconfig' | 'partitions'>('sdkconfig');
  const [content, setContent] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const placeholder =
    kind === 'sdkconfig'
      ? `CONFIG_IDF_TARGET="esp32s3"\nCONFIG_ESP_DEFAULT_CPU_FREQ_MHZ=240\nCONFIG_ESPTOOLPY_FLASHSIZE="16MB"\nCONFIG_SPIRAM=y\nCONFIG_SPIRAM_MODE_OCT=y\nCONFIG_LWIP_MAX_SOCKETS=16`
      : `# Name, Type, SubType, Offset, Size, Flags\nnvs, data, nvs, 0x11000, 24K,\nphy_init, data, phy, 0x17000, 4K,\notadata, data, ota, 0x18000, 8K,\nfactory, app, factory, 0x20000, 2M,\nspiffs, data, spiffs, 0x220000, 1M,`;

  const handleSubmit = async (fromWorkspace = false) => {
    if (!fromWorkspace && !content.trim()) {
      setError('Paste file content before importing, or use Import from Workspace.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onImport(fromWorkspace ? { kind, fromWorkspace: true } : { kind, content });
      setContent('');
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="nb-card w-full max-w-2xl bg-white overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 bg-[#38BDF8] border-b-2 border-black">
          <div className="flex items-center gap-2 font-extrabold text-sm">
            <Upload className="w-4 h-4" strokeWidth={2.5} />
            Reverse-Sync Importer (Existing ESP-IDF Project)
          </div>
          <button type="button" onClick={onClose} className="nb-btn bg-white p-1">
            <X className="w-4 h-4" strokeWidth={2.5} />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setKind('sdkconfig')}
                className={`nb-btn px-4 py-1.5 text-xs ${
                  kind === 'sdkconfig' ? 'bg-[#FFD600]' : 'bg-white'
                }`}
              >
                sdkconfig / sdkconfig.defaults
              </button>
              <button
                type="button"
                onClick={() => setKind('partitions')}
                className={`nb-btn px-4 py-1.5 text-xs ${
                  kind === 'partitions' ? 'bg-[#FFD600]' : 'bg-white'
                }`}
              >
                partitions.csv
              </button>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleSubmit(true)}
              className="nb-btn bg-[#FFE066] px-3 py-1.5 text-xs flex items-center gap-1.5"
              title={`Read directly from ${workspacePath}`}
            >
              <FolderOpen className="w-3.5 h-3.5" /> Read from Workspace
            </button>
          </div>

          <p className="text-xs text-slate-700">
            Paste the contents of an existing <span className="font-mono font-bold">{kind === 'sdkconfig' ? 'sdkconfig' : 'partitions.csv'}</span> file, or click <strong>Read from Workspace</strong> to pull straight from <span className="font-mono">{workspacePath}</span>.
          </p>

          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder={placeholder}
            rows={10}
            className="w-full nb-input font-mono text-xs bg-[#0F172A] text-[#4ADE80] placeholder:text-slate-500"
          />

          {error && (
            <div className="p-2.5 rounded-lg border-2 border-black bg-[#FF6B9D]/30 text-xs font-bold">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2">
            <button type="button" onClick={onClose} className="nb-btn bg-white px-4 py-2 text-xs">
              Cancel
            </button>
            <button
              type="button"
              onClick={() => handleSubmit(false)}
              disabled={busy}
              className="nb-btn bg-[#4ADE80] px-4 py-2 text-xs"
            >
              {busy ? 'Importing...' : 'Import Pasted Content'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
