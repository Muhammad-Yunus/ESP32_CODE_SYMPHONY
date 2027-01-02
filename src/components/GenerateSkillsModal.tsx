import { useState } from 'react';
import { X, FileCode2, Check, Terminal } from 'lucide-react';
import type { ChipProfile, ProjectRecord, SkillsInstallOptions, SkillTarget } from '../../shared/types.ts';

interface GenerateSkillsModalProps {
  open: boolean;
  project: ProjectRecord;
  chip: ChipProfile;
  isBusy?: boolean;
  onClose: () => void;
  onConfirm: (skills: SkillsInstallOptions) => Promise<void>;
}

const TARGET_OPTIONS: Array<{
  id: SkillTarget;
  title: string;
  path: string;
  desc: string;
}> = [
  {
    id: 'opensource',
    title: 'Open-Source CLI Tools',
    path: '.agents/skills/esp32-symphony/SKILL.md',
    desc: 'Shared open Agent Skills path for Codex CLI, OpenCode, Gemini CLI, and compatible agents.',
  },
  {
    id: 'claude',
    title: 'Claude Code',
    path: '.claude/skills/esp32-symphony/SKILL.md',
    desc: 'Project-scoped skill format with YAML frontmatter for Anthropic Claude Code.',
  },
  {
    id: 'antigravity',
    title: 'Antigravity CLI',
    path: '.agent/skills/esp32-symphony/SKILL.md',
    desc: 'Legacy/workspace .agent/skills path for Antigravity CLI agents (also supports .agents/skills/).',
  },
];

export function GenerateSkillsModal({
  open,
  project,
  chip,
  isBusy = false,
  onClose,
  onConfirm,
}: GenerateSkillsModalProps) {
  const [selected, setSelected] = useState<SkillTarget[]>(['opensource']);

  if (!open) return null;

  const toggleTarget = (id: SkillTarget) => {
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleJustGenerate = async () => {
    onClose();
    await onConfirm({ enabled: false, targets: [] });
  };

  const handleIncludeSkills = async () => {
    if (selected.length === 0) return;
    onClose();
    await onConfirm({ enabled: true, targets: selected });
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
      <div className="nb-card w-full max-w-xl bg-white overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 bg-[#FFE066] border-b-2 border-black">
          <div className="flex items-center gap-2 font-extrabold text-sm">
            <Terminal className="w-4 h-4" strokeWidth={2.5} />
            Install SKILL.md as well?
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={onClose}
            aria-label="Close"
            className="nb-btn bg-white p-1 disabled:opacity-50"
          >
            <X className="w-4 h-4" strokeWidth={2.5} />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="space-y-1">
            <p className="text-sm font-bold text-black">
              Would you like to install AI agent instructions (<code className="font-mono">SKILL.md</code>) alongside the generated firmware for{' '}
              <span className="font-mono">{project.name}</span>?
            </p>
            <p className="text-xs text-slate-600">
              Tailored for <strong>{chip.shortName}</strong> ({project.boardPreset}) — keeps CLI coding tools strictly inside{' '}
              <code className="font-mono">USER CODE</code> markers and aligned with ESP-IDF v5/v6.
            </p>
          </div>

          <div className="space-y-2">
            <div className="text-[11px] font-extrabold uppercase tracking-wide text-slate-700">
              Select target CLI tool(s)
            </div>
            {TARGET_OPTIONS.map((opt) => {
              const checked = selected.includes(opt.id);
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => toggleTarget(opt.id)}
                  className={`w-full text-left p-3 rounded-lg border-2 border-black transition-all flex items-start gap-3 ${
                    checked
                      ? 'bg-[#E0F7FA] shadow-[2px_2px_0_#000]'
                      : 'bg-white hover:bg-slate-50'
                  }`}
                >
                  <span
                    className={`mt-0.5 w-4 h-4 rounded border-2 border-black flex items-center justify-center shrink-0 ${
                      checked ? 'bg-[#4ADE80]' : 'bg-white'
                    }`}
                  >
                    {checked && <Check className="w-3 h-3" strokeWidth={3} />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-extrabold">{opt.title}</span>
                      <code className="text-[10.5px] font-mono bg-white border border-black rounded px-1.5 py-0.5">
                        {opt.path}
                      </code>
                    </div>
                    <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">{opt.desc}</p>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="p-3 rounded-lg border-2 border-black bg-[#F8FAFC] text-[11px] text-slate-700 space-y-1">
            <div className="font-extrabold uppercase text-[10.5px] text-black">
              What gets included
            </div>
            <ul className="list-disc pl-4 space-y-0.5">
              <li>Project layout, active config snapshot, and exact <code className="font-mono">USER CODE</code> region list</li>
              <li>Strict rules prohibiting manual edits to <code className="font-mono">sdkconfig.defaults</code> / <code className="font-mono">partitions.csv</code></li>
              <li>Windows &amp; Linux ESP-IDF activation, build, flash, and non-interactive serial monitor scripts</li>
              <li><strong>{chip.shortName}</strong> specs, gotchas, pin map, and ready-to-paste ESP-IDF v5/v6 snippets</li>
            </ul>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={isBusy}
              onClick={handleJustGenerate}
              className="nb-btn bg-white px-4 py-2 text-xs disabled:opacity-50"
            >
              No, Just Generate
            </button>
            <button
              type="button"
              disabled={isBusy || selected.length === 0}
              onClick={handleIncludeSkills}
              className="nb-btn bg-[#4ADE80] px-4 py-2 text-xs flex items-center gap-1.5 disabled:opacity-50"
            >
              <FileCode2 className="w-3.5 h-3.5" strokeWidth={2.5} />
              {isBusy ? 'Generating...' : 'Include & Install Skills'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
