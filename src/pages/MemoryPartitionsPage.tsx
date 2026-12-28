import { useState } from 'react';
import { Plus, Trash2, RotateCcw, CheckCircle2, AlertTriangle, Pencil, Check, X } from 'lucide-react';
import type { ChipProfile, PartitionEntry, PartitionType, ProjectFullState } from '../../shared/types.ts';

interface MemoryPartitionsPageProps {
  state: ProjectFullState;
  chip: ChipProfile;
  onCreatePartition: (body: { name: string; type: PartitionType; subtype: string; sizeBytes: number }) => Promise<void>;
  onUpdatePartition: (partId: string, body: Record<string, unknown>) => Promise<void>;
  onDeletePartition: (partId: string) => Promise<void>;
  onResetPartitions: () => Promise<void>;
}

const PART_COLORS = [
  'bg-[#FFE066]',
  'bg-[#FF6B9D]',
  'bg-[#7DD3FC]',
  'bg-[#4ADE80]',
  'bg-[#38BDF8]',
  'bg-[#FB923C]',
  'bg-[#A78BFA]',
];

function formatBytes(b: number): string {
  if (b >= 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(2).replace(/\.00$/, '')} MB`;
  return `${Math.round(b / 1024)} KB`;
}

export function MemoryPartitionsPage({
  state,
  onCreatePartition,
  onUpdatePartition,
  onDeletePartition,
  onResetPartitions,
}: MemoryPartitionsPageProps) {
  const [name, setName] = useState('littlefs');
  const [type, setType] = useState<PartitionType>('data');
  const [subtype, setSubtype] = useState('spiffs');
  const [sizeKb, setSizeKb] = useState(1024);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editOffset, setEditOffset] = useState('');
  const [editSizeKb, setEditSizeKb] = useState(0);
  const [editFlags, setEditFlags] = useState('');
  const [editError, setEditError] = useState<string | null>(null);

  const { estimates, partitions, project } = state;
  const totalBytes = project.flashSizeMb * 1024 * 1024;
  const usedBytes = estimates.flashUsedBytes;
  const unallocBytes = Math.max(0, totalBytes - usedBytes);
  const partitionWarnings = state.warnings.filter((w) => w.area === 'partition');

  const startEdit = (p: PartitionEntry) => {
    setEditingId(p.id);
    setEditOffset(p.offsetHex);
    setEditSizeKb(Math.round(p.sizeBytes / 1024));
    setEditFlags(p.flags || '');
    setEditError(null);
  };

  const commitEdit = async (p: PartitionEntry) => {
    const trimmedOffset = editOffset.trim();
    if (!/^0x[0-9a-fA-F]+$/.test(trimmedOffset)) {
      setEditError('Offset must be a hex value like 0x020000.');
      return;
    }
    if (!Number.isFinite(editSizeKb) || editSizeKb < 4 || editSizeKb % 4 !== 0) {
      setEditError('Size (KB) must be a multiple of 4 (minimum 4 KB).');
      return;
    }
    setEditError(null);
    await onUpdatePartition(p.id, {
      offsetHex: trimmedOffset,
      sizeBytes: Math.round(editSizeKb) * 1024,
      flags: editFlags.trim(),
    });
    setEditingId(null);
  };

  return (
    <div className="space-y-4">
      {/* Visual Horizontal Partition Bar */}
      <div className="nb-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="text-lg font-extrabold tracking-tight">
              Visual Partition Table Editor ({project.flashSizeMb}MB Flash)
            </h2>
            <span className="nb-pill bg-[#FFD600] px-2.5 py-0.5 text-[10.5px] font-mono">
              PARTITION MAP
            </span>
          </div>
          <div className="flex items-center gap-2 font-mono text-xs font-bold">
            {estimates.partitionAlignmentOk && partitionWarnings.filter((w) => w.severity === 'error').length === 0 ? (
              <span className="nb-pill bg-[#4ADE80] px-3 py-1 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" /> VALIDATED
              </span>
            ) : (
              <span className="nb-pill bg-[#FF6B9D] px-3 py-1 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" /> CHECK PARTITIONS
              </span>
            )}
            <span>
              ({formatBytes(usedBytes)} / {project.flashSizeMb}.0 MB USED)
            </span>
          </div>
        </div>

        {/* Partition Warnings (overlap, missing otadata, < 0x9000, alignment) */}
        {partitionWarnings.length > 0 && (
          <div className="space-y-1.5">
            {partitionWarnings.map((w) => (
              <div
                key={w.id}
                className={`p-2.5 rounded-lg border-2 border-black text-xs font-bold flex items-center gap-2 ${
                  w.severity === 'error' ? 'bg-[#FF6B9D]/40' : 'bg-[#FFE066]/45'
                }`}
              >
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{w.message}</span>
              </div>
            ))}
          </div>
        )}

        {/* Segmented Flash Bar */}
        <div className="flex items-stretch gap-1.5 overflow-x-auto pb-2">
          {partitions.map((p, idx) => {
            const pct = Math.max(8, Math.round((p.sizeBytes / totalBytes) * 100));
            return (
              <div
                key={p.id}
                style={{ flexGrow: pct, flexBasis: `${Math.max(88, pct * 6)}px` }}
                className="flex flex-col gap-1 min-w-[88px]"
              >
                <div
                  className={`h-16 rounded-lg border-2 border-black shadow-[2px_2px_0_#000] flex flex-col items-center justify-center p-1 text-center ${
                    PART_COLORS[idx % PART_COLORS.length]
                  }`}
                >
                  <span className="font-extrabold text-xs leading-tight">{p.name}</span>
                  <span className="font-mono text-[11px] font-bold">{formatBytes(p.sizeBytes)}</span>
                </div>
                <div className="font-mono text-[10px] leading-tight text-slate-700 px-0.5">
                  <div className="font-bold">{p.offsetHex}</div>
                  <div>{p.type} / {p.subtype}</div>
                </div>
              </div>
            );
          })}
          {unallocBytes > 0 && (
            <div style={{ flexGrow: Math.max(12, Math.round((unallocBytes / totalBytes) * 100)) }} className="flex flex-col gap-1 min-w-[120px]">
              <div className="h-16 rounded-lg border-2 border-dashed border-black nb-hatch flex items-center justify-center font-bold text-xs text-slate-700">
                Unallocated ({formatBytes(unallocBytes)})
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t-2 border-black">
          <div className="text-xs font-mono font-bold">
            Total allocated: {Math.round(usedBytes / 1024).toLocaleString()} KB · Alignment check:{' '}
            <span className={estimates.partitionAlignmentOk ? 'text-emerald-700' : 'text-red-600'}>
              {estimates.partitionAlignmentOk ? '4KB / 64KB OK' : 'FIX REQUIRED'}
            </span>
          </div>
          <button
            type="button"
            onClick={onResetPartitions}
            className="nb-btn bg-white px-3 py-1.5 text-xs flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset Default
          </button>
        </div>
      </div>

      {/* Add Partition & Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 nb-card p-4 overflow-x-auto space-y-2">
          <h3 className="text-sm font-extrabold uppercase">partitions.csv Entries</h3>
          {editError && (
            <div className="p-2 rounded border-2 border-black bg-[#FF6B9D]/40 text-xs font-bold">
              {editError}
            </div>
          )}
          <table className="w-full text-xs font-mono">
            <thead className="bg-[#E0F7FA] border-y-2 border-black">
              <tr className="text-left">
                <th className="px-2 py-2">Name</th>
                <th className="px-2 py-2">Type</th>
                <th className="px-2 py-2">SubType</th>
                <th className="px-2 py-2">Offset</th>
                <th className="px-2 py-2">Size</th>
                <th className="px-2 py-2">Flags</th>
                <th className="px-2 py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/15">
              {partitions.map((p) => {
                const isEditing = editingId === p.id;
                return (
                  <tr key={p.id}>
                    <td className="px-2 py-2 font-bold">{p.name}</td>
                    <td className="px-2 py-2">{p.type}</td>
                    <td className="px-2 py-2">{p.subtype}</td>
                    <td className="px-2 py-2">
                      {isEditing ? (
                        <input
                          value={editOffset}
                          onChange={(e) => setEditOffset(e.target.value)}
                          className="nb-input py-0.5 px-1.5 w-24 text-[11px] font-mono"
                        />
                      ) : (
                        p.offsetHex
                      )}
                    </td>
                    <td className="px-2 py-2">
                      {isEditing ? (
                        <input
                          type="number"
                          step={4}
                          min={4}
                          value={editSizeKb}
                          onChange={(e) => setEditSizeKb(Number(e.target.value))}
                          className="nb-input py-0.5 px-1.5 w-20 text-[11px] font-mono"
                        />
                      ) : (
                        formatBytes(p.sizeBytes)
                      )}
                    </td>
                    <td className="px-2 py-2">
                      {isEditing ? (
                        <input
                          value={editFlags}
                          onChange={(e) => setEditFlags(e.target.value)}
                          placeholder="encrypted"
                          className="nb-input py-0.5 px-1.5 w-24 text-[11px] font-mono"
                        />
                      ) : (
                        p.flags || '—'
                      )}
                    </td>
                    <td className="px-2 py-2 text-right whitespace-nowrap">
                      {isEditing ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => commitEdit(p)}
                            title="Save partition"
                            className="p-1 rounded border border-black bg-[#4ADE80]"
                          >
                            <Check className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(null);
                              setEditError(null);
                            }}
                            title="Cancel"
                            className="p-1 rounded border border-black bg-white"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startEdit(p)}
                            title="Edit offset/size/flags"
                            className="p-1 rounded border border-black hover:bg-[#FFE066]"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeletePartition(p.id)}
                            title="Delete partition"
                            className="p-1 rounded border border-black hover:bg-[#FF6B9D]"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="lg:col-span-4 nb-card p-4 space-y-3">
          <h3 className="text-sm font-extrabold uppercase">Add Partition</h3>
          <div>
            <label className="block text-[11px] font-bold mb-1">Label</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="nb-input w-full text-xs font-mono"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-bold mb-1">Type</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as PartitionType)}
                className="nb-select w-full text-xs"
              >
                <option value="data">data</option>
                <option value="app">app</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold mb-1">SubType</label>
              <input
                value={subtype}
                onChange={(e) => setSubtype(e.target.value)}
                className="nb-input w-full text-xs font-mono"
              />
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-bold mb-1">Size (KB, multiple of 4)</label>
            <input
              type="number"
              step={64}
              min={4}
              value={sizeKb}
              onChange={(e) => setSizeKb(Number(e.target.value))}
              className="nb-input w-full text-xs font-mono"
            />
          </div>
          <button
            type="button"
            onClick={() =>
              onCreatePartition({
                name: name.trim() || 'custom',
                type,
                subtype: subtype.trim() || 'spiffs',
                sizeBytes: Math.max(4, sizeKb) * 1024,
              })
            }
            className="nb-btn w-full bg-[#FFD600] py-2 text-xs flex items-center justify-center gap-1.5"
          >
            <Plus className="w-4 h-4" strokeWidth={2.5} /> Add Partition
          </button>
        </div>
      </div>

      {/* DRAM Allocation Breakdown */}
      <div className="nb-card p-4 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-extrabold uppercase">Internal DRAM Usage Breakdown</div>
          <span className="nb-pill bg-[#FFE066] px-2.5 py-0.5 text-[10.5px] font-mono">
            Pre-Build Static Estimate (exact values from idf.py size)
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
          {estimates.dramBreakdown.map((item) => (
            <div key={item.label} className="p-2.5 rounded-lg border-2 border-black bg-[#F8FAFC]">
              <div className="text-[11px] font-bold text-slate-600 truncate">{item.label}</div>
              <div className="font-mono text-base font-extrabold">{item.kb} KB</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
