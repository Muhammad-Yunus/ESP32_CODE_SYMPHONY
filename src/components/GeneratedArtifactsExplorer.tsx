import { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  Copy,
  Check,
  Download,
  Maximize2,
  Lock,
  FileCode2,
} from 'lucide-react';
import { HighlightedCode, detectArtifactLanguage } from '../lib/syntaxHighlighter.tsx';
import type { GeneratedArtifact } from '../../shared/types.ts';

interface GeneratedArtifactsExplorerProps {
  artifacts: GeneratedArtifact[];
  onExpand: (artifact: GeneratedArtifact) => void;
}

interface TreeFolderNode {
  kind: 'folder';
  name: string;
  fullPath: string;
  children: TreeNode[];
}

interface TreeFileNode {
  kind: 'file';
  name: string;
  artifact: GeneratedArtifact;
}

type TreeNode = TreeFolderNode | TreeFileNode;

function buildFileTree(artifacts: GeneratedArtifact[]): { root: TreeNode[]; folderPaths: string[] } {
  const folderMap = new Map<string, TreeFolderNode>();
  const rootChildren: TreeNode[] = [];
  const allFolderPaths: string[] = [];

  const getOrCreateFolder = (parts: string[]): TreeFolderNode => {
    const fullPath = parts.join('/');
    const existing = folderMap.get(fullPath);
    if (existing) return existing;

    const node: TreeFolderNode = {
      kind: 'folder',
      name: parts[parts.length - 1],
      fullPath,
      children: [],
    };
    folderMap.set(fullPath, node);
    allFolderPaths.push(fullPath);

    if (parts.length === 1) {
      rootChildren.push(node);
    } else {
      const parent = getOrCreateFolder(parts.slice(0, -1));
      parent.children.push(node);
    }
    return node;
  };

  for (const art of artifacts) {
    const segments = art.path.split('/').filter(Boolean);
    const fileName = segments[segments.length - 1] || art.path;
    const fileNode: TreeFileNode = {
      kind: 'file',
      name: fileName,
      artifact: art,
    };
    if (segments.length === 1) {
      rootChildren.push(fileNode);
    } else {
      const parent = getOrCreateFolder(segments.slice(0, -1));
      parent.children.push(fileNode);
    }
  }

  const sortNodes = (nodes: TreeNode[]): TreeNode[] => {
    return nodes
      .map((n) => (n.kind === 'folder' ? { ...n, children: sortNodes(n.children) } : n))
      .sort((a, b) => {
        if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
  };

  return { root: sortNodes(rootChildren), folderPaths: allFolderPaths };
}

function formatByteSize(text: string): string {
  const bytes = new Blob([text]).size;
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export function GeneratedArtifactsExplorer({ artifacts, onExpand }: GeneratedArtifactsExplorerProps) {
  const defaultPath = useMemo(() => {
    if (artifacts.length === 0) return '';
    return artifacts.find((a) => a.path === 'main/main.c')?.path || artifacts[0].path;
  }, [artifacts]);

  const [selectedPath, setSelectedPath] = useState<string>(defaultPath);
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({});
  const [copied, setCopied] = useState(false);

  const { root: tree, folderPaths } = useMemo(() => buildFileTree(artifacts), [artifacts]);

  // Keep folders expanded by default on initial load or when new folders appear
  useEffect(() => {
    setExpandedFolders((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const fp of folderPaths) {
        if (next[fp] === undefined) {
          next[fp] = true;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [folderPaths]);

  // Keep selected file valid if artifacts list changes
  useEffect(() => {
    if (!artifacts.some((a) => a.path === selectedPath)) {
      setSelectedPath(defaultPath);
    }
  }, [artifacts, selectedPath, defaultPath]);

  const activeArtifact = useMemo(
    () => artifacts.find((a) => a.path === selectedPath) || artifacts[0] || null,
    [artifacts, selectedPath]
  );

  const langInfo = useMemo(
    () => (activeArtifact ? detectArtifactLanguage(activeArtifact.path) : null),
    [activeArtifact]
  );

  const lineCount = useMemo(
    () => (activeArtifact ? activeArtifact.content.replace(/\r\n/g, '\n').split('\n').length : 0),
    [activeArtifact]
  );

  const byteLabel = useMemo(
    () => (activeArtifact ? formatByteSize(activeArtifact.content) : '0 B'),
    [activeArtifact]
  );

  const toggleFolder = (fullPath: string) => {
    setExpandedFolders((prev) => ({ ...prev, [fullPath]: !prev[fullPath] }));
  };

  const handleCopy = async () => {
    if (!activeArtifact) return;
    try {
      await navigator.clipboard.writeText(activeArtifact.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Ignore clipboard failure in restricted iframes
    }
  };

  const handleDownload = () => {
    if (!activeArtifact) return;
    const blob = new Blob([activeArtifact.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeArtifact.path.split('/').pop() || 'file.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  const renderTreeNodes = (nodes: TreeNode[], depth: number) =>
    nodes.map((node) => {
      const paddingLeft = 10 + depth * 14;
      if (node.kind === 'folder') {
        const isOpen = expandedFolders[node.fullPath] !== false;
        return (
          <div key={node.fullPath}>
            <button
              type="button"
              onClick={() => toggleFolder(node.fullPath)}
              className="w-full flex items-center gap-1.5 py-1.5 pr-2 text-left text-[11.5px] font-mono text-slate-300 hover:bg-slate-800/70 transition-colors"
              style={{ paddingLeft }}
            >
              {isOpen ? (
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              )}
              {isOpen ? (
                <FolderOpen className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              ) : (
                <Folder className="w-3.5 h-3.5 text-amber-400/80 shrink-0" />
              )}
              <span className="truncate font-semibold">{node.name}</span>
            </button>
            {isOpen && <div>{renderTreeNodes(node.children, depth + 1)}</div>}
          </div>
        );
      }

      const fileLang = detectArtifactLanguage(node.artifact.path);
      const active = activeArtifact?.path === node.artifact.path;
      const hasPreserved = Boolean(node.artifact.preservedUserBlocks && node.artifact.preservedUserBlocks > 0);

      return (
        <button
          key={node.artifact.path}
          type="button"
          onClick={() => setSelectedPath(node.artifact.path)}
          title={node.artifact.description}
          className={`w-full flex items-center justify-between gap-1.5 py-1.5 pr-2.5 text-left text-[11.5px] font-mono border-l-2 transition-colors ${
            active
              ? 'bg-[#1E293B] border-[#38BDF8] text-white font-semibold'
              : 'border-transparent text-slate-300 hover:bg-slate-800/60 hover:text-white'
          }`}
          style={{ paddingLeft: paddingLeft + 10 }}
        >
          <span className="flex items-center gap-2 min-w-0">
            <span
              className={`w-5 h-4 shrink-0 rounded-[3px] border text-[8.5px] font-extrabold leading-none flex items-center justify-center ${fileLang.badgeClass}`}
            >
              {fileLang.shortBadge}
            </span>
            <span className="truncate">{node.name}</span>
          </span>
          {hasPreserved && (
            <span
              className="w-2 h-2 rounded-full bg-emerald-400 shrink-0"
              title={`${node.artifact.preservedUserBlocks} preserved user block(s)`}
            />
          )}
        </button>
      );
    });

  if (artifacts.length === 0 || !activeArtifact || !langInfo) {
    return (
      <div className="bg-[#0F172A] text-slate-400 font-mono text-xs p-8 text-center">
        No generated artifacts yet. Click Generate Code to build project files.
      </div>
    );
  }

  return (
    <div className="flex flex-col md:flex-row bg-[#0F172A] text-slate-200 overflow-hidden">
      {/* Left File Explorer */}
      <div className="w-full md:w-64 shrink-0 bg-[#111827] border-b md:border-b-0 md:border-r border-slate-700/80 flex flex-col">
        <div className="px-3 py-2 bg-[#1E293B]/80 border-b border-slate-700/80 flex items-center justify-between">
          <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-300">
            Explorer
          </span>
          <span className="text-[10px] font-mono text-slate-400">{artifacts.length} files</span>
        </div>
        <div className="py-1.5 overflow-y-auto max-h-56 md:max-h-[552px] flex-1">
          {renderTreeNodes(tree, 0)}
        </div>
      </div>

      {/* Right Read-Only Code Viewer */}
      <div className="flex-1 min-w-0 flex flex-col bg-[#0F172A]">
        {/* Editor Tab Bar */}
        <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-[#1E293B] border-b border-slate-700/80 flex-wrap">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`px-1.5 py-0.5 rounded-[3px] border text-[9px] font-mono font-extrabold ${langInfo.badgeClass}`}
            >
              {langInfo.shortBadge}
            </span>
            <span className="font-mono text-xs font-semibold text-white truncate">
              {activeArtifact.path}
            </span>
            <span className="hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-700/70 text-slate-300 text-[9.5px] font-mono uppercase">
              <Lock className="w-2.5 h-2.5" />
              Read-Only
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleCopy}
              className="px-2 py-1 rounded border border-slate-600 bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-mono flex items-center gap-1 transition-colors"
              title="Copy file content"
            >
              {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="px-2 py-1 rounded border border-slate-600 bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-mono flex items-center gap-1 transition-colors"
              title="Download this file"
            >
              <Download className="w-3 h-3" />
              <span className="hidden sm:inline">Download</span>
            </button>
            <button
              type="button"
              onClick={() => onExpand(activeArtifact)}
              className="px-2 py-1 rounded border border-sky-500/50 bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 text-[11px] font-mono flex items-center gap-1 transition-colors"
              title="Open full-screen preview"
            >
              <Maximize2 className="w-3 h-3" />
              <span className="hidden sm:inline">Expand</span>
            </button>
          </div>
        </div>

        {/* File Description Strip */}
        <div className="px-3 py-1.5 bg-[#0B1220] border-b border-slate-800 flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 min-w-0 text-[11px] text-slate-400">
            <FileCode2 className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span className="truncate">{activeArtifact.description}</span>
          </div>
          {activeArtifact.preservedUserBlocks !== undefined && activeArtifact.preservedUserBlocks > 0 && (
            <span className="px-1.5 py-0.5 rounded border border-emerald-500/40 bg-emerald-500/15 text-emerald-300 font-mono text-[10px] shrink-0">
              {activeArtifact.preservedUserBlocks} user block(s) preserved
            </span>
          )}
        </div>

        {/* Syntax-Highlighted Code Canvas */}
        <HighlightedCode
          content={activeArtifact.content}
          path={activeArtifact.path}
          className="h-[460px] md:h-[500px] flex-1"
        />

        {/* IDE Bottom Status Bar */}
        <div className="px-3 py-1 bg-[#1E293B] border-t border-slate-700/80 flex items-center justify-between gap-3 text-[10.5px] font-mono text-slate-400 flex-wrap">
          <div className="flex items-center gap-3 min-w-0">
            <span className="truncate text-slate-300">{activeArtifact.path}</span>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span>{lineCount} lines</span>
            <span>{byteLabel}</span>
            <span className="hidden sm:inline">UTF-8</span>
            <span className="text-sky-300 font-semibold">{langInfo.label}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
