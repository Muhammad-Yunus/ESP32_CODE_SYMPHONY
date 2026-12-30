import { useMemo, type ReactNode } from 'react';

export type ArtifactLangId =
  | 'c'
  | 'h'
  | 'cmake'
  | 'kconfig'
  | 'csv'
  | 'yaml'
  | 'json'
  | 'markdown'
  | 'text';

export interface ArtifactLanguageInfo {
  id: ArtifactLangId;
  label: string;
  shortBadge: string;
  badgeClass: string;
  accentHex: string;
}

export function detectArtifactLanguage(path: string): ArtifactLanguageInfo {
  const lower = path.toLowerCase();
  const base = lower.split('/').pop() || lower;

  if (base === 'cmakelists.txt' || lower.endsWith('.cmake')) {
    return {
      id: 'cmake',
      label: 'CMake',
      shortBadge: 'CM',
      badgeClass: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
      accentHex: '#38BDF8',
    };
  }
  if (base === 'sdkconfig.defaults' || base.startsWith('sdkconfig') || lower.endsWith('.kconfig')) {
    return {
      id: 'kconfig',
      label: 'Kconfig',
      shortBadge: 'KC',
      badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
      accentHex: '#FBBF24',
    };
  }
  if (lower.endsWith('.c')) {
    return {
      id: 'c',
      label: 'C / ESP-IDF',
      shortBadge: 'C',
      badgeClass: 'bg-blue-500/20 text-blue-300 border-blue-500/40',
      accentHex: '#60A5FA',
    };
  }
  if (lower.endsWith('.h')) {
    return {
      id: 'h',
      label: 'C Header',
      shortBadge: 'H',
      badgeClass: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
      accentHex: '#C084FC',
    };
  }
  if (lower.endsWith('.csv')) {
    return {
      id: 'csv',
      label: 'CSV',
      shortBadge: 'CS',
      badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
      accentHex: '#34D399',
    };
  }
  if (lower.endsWith('.yml') || lower.endsWith('.yaml')) {
    return {
      id: 'yaml',
      label: 'YAML',
      shortBadge: 'YM',
      badgeClass: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
      accentHex: '#FB7185',
    };
  }
  if (lower.endsWith('.json')) {
    return {
      id: 'json',
      label: 'JSON',
      shortBadge: '{}',
      badgeClass: 'bg-yellow-500/20 text-yellow-300 border-yellow-500/40',
      accentHex: '#FACC15',
    };
  }
  if (lower.endsWith('.md')) {
    return {
      id: 'markdown',
      label: 'Markdown',
      shortBadge: 'MD',
      badgeClass: 'bg-slate-400/20 text-slate-200 border-slate-400/40',
      accentHex: '#CBD5E1',
    };
  }
  return {
    id: 'text',
    label: 'Plain Text',
    shortBadge: 'TX',
    badgeClass: 'bg-slate-500/20 text-slate-300 border-slate-500/40',
    accentHex: '#94A3B8',
  };
}

interface HighlightedLine {
  lineNo: number;
  tokens: ReactNode[];
  isUserCodeMarker?: boolean;
}

const C_KEYWORDS = new Set([
  'auto', 'break', 'case', 'char', 'const', 'continue', 'default', 'do',
  'double', 'else', 'enum', 'extern', 'float', 'for', 'goto', 'if',
  'inline', 'int', 'long', 'register', 'restrict', 'return', 'short',
  'signed', 'sizeof', 'static', 'struct', 'switch', 'typedef', 'union',
  'unsigned', 'void', 'volatile', 'while',
]);

const C_TYPES = new Set([
  'bool', 'size_t', 'ssize_t', 'ptrdiff_t', 'intptr_t', 'uintptr_t',
  'int8_t', 'int16_t', 'int32_t', 'int64_t',
  'uint8_t', 'uint16_t', 'uint32_t', 'uint64_t',
  'esp_err_t', 'gpio_num_t', 'gpio_mode_t', 'gpio_pullup_t', 'gpio_pulldown_t',
  'gpio_int_type_t', 'gpio_drive_cap_t', 'gpio_config_t',
  'ledc_mode_t', 'ledc_timer_t', 'ledc_timer_bit_t', 'ledc_channel_t',
  'ledc_timer_config_t', 'ledc_channel_config_t', 'ledc_clk_cfg_t',
  'adc_unit_t', 'adc_channel_t', 'adc_atten_t', 'adc_bitwidth_t',
  'adc_oneshot_unit_handle_t', 'adc_oneshot_unit_init_cfg_t', 'adc_oneshot_chan_cfg_t',
  'adc_cali_handle_t', 'adc_cali_curve_fitting_config_t', 'adc_cali_line_fitting_config_t',
  'BaseType_t', 'UBaseType_t', 'TickType_t',
  'TaskHandle_t', 'QueueHandle_t', 'SemaphoreHandle_t', 'EventGroupHandle_t',
  'StaticTask_t', 'StaticQueue_t', 'StaticSemaphore_t', 'StaticEventGroup_t',
  'StackType_t', 'TimerHandle_t',
]);

const C_LITERALS = new Set([
  'true', 'false', 'NULL', 'pdTRUE', 'pdFALSE', 'pdPASS', 'pdFAIL',
  'portMAX_DELAY', 'portTICK_PERIOD_MS', 'tskIDLE_PRIORITY', 'ESP_OK', 'ESP_FAIL',
]);

const USER_MARKER_RE = /USER CODE (BEGIN|END)/;

const C_TOKEN_RE =
  /(\/\/.*$|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|0[xX][0-9a-fA-F]+[uUlL]*|\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?[uUlLfF]*\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/g;

function renderCTokens(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  C_TOKEN_RE.lastIndex = 0;
  let idx = 0;

  while ((match = C_TOKEN_RE.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const tok = match[0];
    const key = `${keyPrefix}-${idx++}`;

    if (tok.startsWith('//') || tok.startsWith('/*')) {
      const isMarker = USER_MARKER_RE.test(tok);
      nodes.push(
        <span
          key={key}
          className={isMarker ? 'text-emerald-300 font-semibold' : 'text-slate-500 italic'}
        >
          {tok}
        </span>
      );
    } else if (tok.startsWith('"') || tok.startsWith("'")) {
      nodes.push(<span key={key} className="text-emerald-300">{tok}</span>);
    } else if (/^0[xX]/.test(tok) || /^\d/.test(tok)) {
      nodes.push(<span key={key} className="text-orange-300">{tok}</span>);
    } else if (C_KEYWORDS.has(tok)) {
      nodes.push(<span key={key} className="text-violet-400 font-medium">{tok}</span>);
    } else if (C_TYPES.has(tok) || tok.endsWith('_t') || tok.endsWith('_Handle_t')) {
      nodes.push(<span key={key} className="text-sky-300">{tok}</span>);
    } else if (C_LITERALS.has(tok)) {
      nodes.push(<span key={key} className="text-amber-300 font-medium">{tok}</span>);
    } else if (/^(GPIO_NUM_|ESP_|CONFIG_|LEDC_|ADC_|SOC_|RTC_|BIT\d|UART_|I2C_|SPI_|TAG$)/.test(tok)) {
      nodes.push(<span key={key} className="text-amber-200">{tok}</span>);
    } else if (/^[A-Z][A-Z0-9_]{2,}$/.test(tok)) {
      nodes.push(<span key={key} className="text-cyan-200">{tok}</span>);
    } else {
      const nextChar = text.slice(match.index + tok.length).trimStart()[0];
      if (nextChar === '(') {
        nodes.push(<span key={key} className="text-blue-300">{tok}</span>);
      } else {
        nodes.push(<span key={key} className="text-slate-200">{tok}</span>);
      }
    }
    lastIndex = match.index + tok.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

function tokenizeCLines(lines: string[]): HighlightedLine[] {
  let inBlockComment = false;

  return lines.map((line, i) => {
    const lineNo = i + 1;
    const isUserCodeMarker = USER_MARKER_RE.test(line);

    if (inBlockComment) {
      const endIdx = line.indexOf('*/');
      if (endIdx === -1) {
        return {
          lineNo,
          isUserCodeMarker,
          tokens: [
            <span
              key={`bc-${lineNo}`}
              className={isUserCodeMarker ? 'text-emerald-300 font-semibold' : 'text-slate-500 italic'}
            >
              {line}
            </span>,
          ],
        };
      }
      inBlockComment = false;
      const commentPart = line.slice(0, endIdx + 2);
      const rest = line.slice(endIdx + 2);
      return {
        lineNo,
        isUserCodeMarker,
        tokens: [
          <span
            key={`bc-${lineNo}`}
            className={USER_MARKER_RE.test(commentPart) ? 'text-emerald-300 font-semibold' : 'text-slate-500 italic'}
          >
            {commentPart}
          </span>,
          ...renderCTokens(rest, `cr-${lineNo}`),
        ],
      };
    }

    // Handle preprocessor directive line
    const prepMatch = line.match(/^(\s*)(#[a-zA-Z_]+)(.*)$/);
    if (prepMatch) {
      const [, indent, directive, rest] = prepMatch;
      let restNodes: ReactNode[];
      if (directive === '#include') {
        const incMatch = rest.match(/^(\s*)((?:<[^>]+>)|(?:"[^"]+"))([\s\S]*)$/);
        if (incMatch) {
          restNodes = [
            incMatch[1],
            <span key={`inc-${lineNo}`} className="text-emerald-300">{incMatch[2]}</span>,
            ...renderCTokens(incMatch[3], `ir-${lineNo}`),
          ];
        } else {
          restNodes = renderCTokens(rest, `ir-${lineNo}`);
        }
      } else if (directive === '#define') {
        const defMatch = rest.match(/^(\s+)([A-Za-z_][A-Za-z0-9_]*)([\s\S]*)$/);
        if (defMatch) {
          restNodes = [
            defMatch[1],
            <span key={`def-${lineNo}`} className="text-amber-200 font-medium">{defMatch[2]}</span>,
            ...renderCTokens(defMatch[3], `dr-${lineNo}`),
          ];
        } else {
          restNodes = renderCTokens(rest, `dr-${lineNo}`);
        }
      } else {
        restNodes = renderCTokens(rest, `pr-${lineNo}`);
      }
      return {
        lineNo,
        isUserCodeMarker,
        tokens: [
          indent,
          <span key={`pp-${lineNo}`} className="text-pink-400 font-medium">{directive}</span>,
          ...restNodes,
        ],
      };
    }

    // Detect opening unclosed block comment outside quotes
    let inStr: string | null = null;
    let openBlockIdx = -1;
    for (let c = 0; c < line.length; c++) {
      const ch = line[c];
      const next = line[c + 1];
      if (inStr) {
        if (ch === '\\') {
          c++;
          continue;
        }
        if (ch === inStr) inStr = null;
      } else {
        if (ch === '"' || ch === "'") {
          inStr = ch;
        } else if (ch === '/' && next === '/') {
          break;
        } else if (ch === '/' && next === '*') {
          const closeIdx = line.indexOf('*/', c + 2);
          if (closeIdx === -1) {
            openBlockIdx = c;
            break;
          }
          c = closeIdx + 1;
        }
      }
    }

    if (openBlockIdx !== -1) {
      inBlockComment = true;
      const before = line.slice(0, openBlockIdx);
      const commentStart = line.slice(openBlockIdx);
      return {
        lineNo,
        isUserCodeMarker,
        tokens: [
          ...renderCTokens(before, `cb-${lineNo}`),
          <span
            key={`bo-${lineNo}`}
            className={USER_MARKER_RE.test(commentStart) ? 'text-emerald-300 font-semibold' : 'text-slate-500 italic'}
          >
            {commentStart}
          </span>,
        ],
      };
    }

    return {
      lineNo,
      isUserCodeMarker,
      tokens: renderCTokens(line, `c-${lineNo}`),
    };
  });
}

function tokenizeCMakeLines(lines: string[]): HighlightedLine[] {
  const re = /("(?:\\.|[^"\\])*"|\$\{[^}]+\}|\b[A-Za-z_][A-Za-z0-9_]*\b)/g;
  return lines.map((line, i) => {
    const lineNo = i + 1;
    const isUserCodeMarker = USER_MARKER_RE.test(line);
    const trimmed = line.trimStart();
    if (trimmed.startsWith('#')) {
      return {
        lineNo,
        isUserCodeMarker,
        tokens: [
          <span
            key={`cm-c-${lineNo}`}
            className={isUserCodeMarker ? 'text-emerald-300 font-semibold' : 'text-slate-500 italic'}
          >
            {line}
          </span>,
        ],
      };
    }

    // Separate inline comment
    const hashIdx = line.indexOf('#');
    const codePart = hashIdx === -1 ? line : line.slice(0, hashIdx);
    const commentPart = hashIdx === -1 ? '' : line.slice(hashIdx);

    const nodes: ReactNode[] = [];
    let last = 0;
    let m: RegExpExecArray | null;
    let idx = 0;
    re.lastIndex = 0;
    while ((m = re.exec(codePart)) !== null) {
      if (m.index > last) nodes.push(codePart.slice(last, m.index));
      const tok = m[0];
      const key = `cm-${lineNo}-${idx++}`;
      if (tok.startsWith('"')) {
        nodes.push(<span key={key} className="text-emerald-300">{tok}</span>);
      } else if (tok.startsWith('${')) {
        nodes.push(<span key={key} className="text-amber-300">{tok}</span>);
      } else {
        const nextChar = codePart.slice(m.index + tok.length).trimStart()[0];
        if (nextChar === '(') {
          nodes.push(<span key={key} className="text-sky-300 font-medium">{tok}</span>);
        } else if (/^[A-Z][A-Z0-9_]+$/.test(tok)) {
          nodes.push(<span key={key} className="text-violet-300">{tok}</span>);
        } else {
          nodes.push(<span key={key} className="text-slate-200">{tok}</span>);
        }
      }
      last = m.index + tok.length;
    }
    if (last < codePart.length) nodes.push(codePart.slice(last));
    if (commentPart) {
      nodes.push(
        <span
          key={`cm-ic-${lineNo}`}
          className={USER_MARKER_RE.test(commentPart) ? 'text-emerald-300 font-semibold' : 'text-slate-500 italic'}
        >
          {commentPart}
        </span>
      );
    }
    return { lineNo, isUserCodeMarker, tokens: nodes };
  });
}

function tokenizeKconfigLines(lines: string[]): HighlightedLine[] {
  return lines.map((line, i) => {
    const lineNo = i + 1;
    const isUserCodeMarker = USER_MARKER_RE.test(line);
    const trimmed = line.trimStart();

    if (trimmed.startsWith('#')) {
      const notSet = trimmed.match(/^#\s*(CONFIG_[A-Za-z0-9_]+)(\s+is not set)$/);
      if (notSet) {
        const lead = line.slice(0, line.indexOf('#'));
        return {
          lineNo,
          isUserCodeMarker,
          tokens: [
            lead,
            <span key={`kc-h-${lineNo}`} className="text-slate-500 italic"># </span>,
            <span key={`kc-k-${lineNo}`} className="text-sky-300/70 line-through">{notSet[1]}</span>,
            <span key={`kc-n-${lineNo}`} className="text-slate-500 italic">{notSet[2]}</span>,
          ],
        };
      }
      return {
        lineNo,
        isUserCodeMarker,
        tokens: [
          <span
            key={`kc-c-${lineNo}`}
            className={isUserCodeMarker ? 'text-emerald-300 font-semibold' : 'text-slate-500 italic'}
          >
            {line}
          </span>,
        ],
      };
    }

    const kv = line.match(/^(\s*)(CONFIG_[A-Za-z0-9_]+|[A-Za-z0-9_]+)(=)(.*)$/);
    if (kv) {
      const [, indent, key, eq, val] = kv;
      let valClass = 'text-slate-200';
      if (val === 'y') valClass = 'text-emerald-400 font-semibold';
      else if (val === 'n') valClass = 'text-rose-400 font-semibold';
      else if (val.startsWith('"') && val.endsWith('"')) valClass = 'text-emerald-300';
      else if (/^(?:0[xX][0-9a-fA-F]+|\d+)$/.test(val)) valClass = 'text-orange-300';
      return {
        lineNo,
        isUserCodeMarker,
        tokens: [
          indent,
          <span key={`kc-k-${lineNo}`} className="text-sky-300">{key}</span>,
          <span key={`kc-e-${lineNo}`} className="text-slate-400">{eq}</span>,
          <span key={`kc-v-${lineNo}`} className={valClass}>{val}</span>,
        ],
      };
    }

    return { lineNo, isUserCodeMarker, tokens: [line] };
  });
}

function tokenizeCsvLines(lines: string[]): HighlightedLine[] {
  const colColors = [
    'text-sky-300 font-medium',
    'text-violet-300',
    'text-amber-300',
    'text-orange-300',
    'text-emerald-300',
    'text-rose-300',
  ];
  return lines.map((line, i) => {
    const lineNo = i + 1;
    if (line.trimStart().startsWith('#')) {
      return {
        lineNo,
        tokens: [<span key={`csv-c-${lineNo}`} className="text-slate-500 italic">{line}</span>],
      };
    }
    const parts = line.split(',');
    const tokens: ReactNode[] = [];
    parts.forEach((part, idx) => {
      if (idx > 0) tokens.push(<span key={`csv-sep-${lineNo}-${idx}`} className="text-slate-500">,</span>);
      tokens.push(
        <span key={`csv-p-${lineNo}-${idx}`} className={colColors[idx % colColors.length]}>
          {part}
        </span>
      );
    });
    return { lineNo, tokens };
  });
}

function tokenizeYamlLines(lines: string[]): HighlightedLine[] {
  return lines.map((line, i) => {
    const lineNo = i + 1;
    const isUserCodeMarker = USER_MARKER_RE.test(line);
    if (line.trimStart().startsWith('#')) {
      return {
        lineNo,
        isUserCodeMarker,
        tokens: [
          <span
            key={`ym-c-${lineNo}`}
            className={isUserCodeMarker ? 'text-emerald-300 font-semibold' : 'text-slate-500 italic'}
          >
            {line}
          </span>,
        ],
      };
    }
    const kv = line.match(/^(\s*(?:-\s+)?)([A-Za-z0-9_./-]+)(:)([\s\S]*)$/);
    if (kv) {
      const [, indent, key, colon, rest] = kv;
      const trimmedVal = rest.trim();
      let valNode: ReactNode = rest;
      if (trimmedVal) {
        let cls = 'text-emerald-300';
        if (/^(true|false|null|~)$/.test(trimmedVal)) cls = 'text-amber-300 font-medium';
        else if (/^\d+(?:\.\d+)?$/.test(trimmedVal)) cls = 'text-orange-300';
        else if (trimmedVal.startsWith('^') || trimmedVal.startsWith('>=') || trimmedVal.startsWith('"') || trimmedVal.startsWith("'")) {
          cls = 'text-emerald-300';
        }
        valNode = (
          <span key={`ym-v-${lineNo}`} className={cls}>
            {rest}
          </span>
        );
      }
      return {
        lineNo,
        isUserCodeMarker,
        tokens: [
          <span key={`ym-i-${lineNo}`} className="text-slate-400">{indent}</span>,
          <span key={`ym-k-${lineNo}`} className="text-sky-300">{key}</span>,
          <span key={`ym-cl-${lineNo}`} className="text-slate-400">{colon}</span>,
          valNode,
        ],
      };
    }
    return { lineNo, isUserCodeMarker, tokens: [<span key={`ym-t-${lineNo}`} className="text-slate-200">{line}</span>] };
  });
}

function tokenizeJsonLines(lines: string[]): HighlightedLine[] {
  const re = /("(?:\\.|[^"\\])*"\s*:|"(?:\\.|[^"\\])*"|\b(?:true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g;
  return lines.map((line, i) => {
    const lineNo = i + 1;
    const nodes: ReactNode[] = [];
    let last = 0;
    let m: RegExpExecArray | null;
    let idx = 0;
    re.lastIndex = 0;
    while ((m = re.exec(line)) !== null) {
      if (m.index > last) nodes.push(<span key={`js-p-${lineNo}-${idx}`} className="text-slate-400">{line.slice(last, m.index)}</span>);
      const tok = m[0];
      const key = `js-${lineNo}-${idx++}`;
      if (tok.endsWith(':')) {
        const keyPart = tok.slice(0, tok.lastIndexOf(':'));
        const trail = tok.slice(tok.lastIndexOf(':'));
        nodes.push(
          <span key={key}>
            <span className="text-sky-300">{keyPart}</span>
            <span className="text-slate-400">{trail}</span>
          </span>
        );
      } else if (tok.startsWith('"')) {
        nodes.push(<span key={key} className="text-emerald-300">{tok}</span>);
      } else if (tok === 'true' || tok === 'false' || tok === 'null') {
        nodes.push(<span key={key} className="text-violet-400 font-medium">{tok}</span>);
      } else {
        nodes.push(<span key={key} className="text-orange-300">{tok}</span>);
      }
      last = m.index + tok.length;
    }
    if (last < line.length) nodes.push(<span key={`js-e-${lineNo}`} className="text-slate-400">{line.slice(last)}</span>);
    return { lineNo, tokens: nodes };
  });
}

function tokenizeMarkdownLines(lines: string[]): HighlightedLine[] {
  let inFence = false;
  const inlineRe = /(`[^`]+`|\*\*[^*]+\*\*)/g;

  return lines.map((line, i) => {
    const lineNo = i + 1;
    if (line.trimStart().startsWith('```')) {
      inFence = !inFence;
      return {
        lineNo,
        tokens: [<span key={`md-f-${lineNo}`} className="text-slate-400">{line}</span>],
      };
    }
    if (inFence) {
      return {
        lineNo,
        tokens: [<span key={`md-cb-${lineNo}`} className="text-emerald-300">{line}</span>],
      };
    }
    if (/^#{1,6}\s/.test(line)) {
      return {
        lineNo,
        tokens: [<span key={`md-h-${lineNo}`} className="text-sky-300 font-bold">{line}</span>],
      };
    }
    const bulletMatch = line.match(/^(\s*(?:[-*+]|\d+\.)\s+)(.*)$/);
    const prefix = bulletMatch ? bulletMatch[1] : '';
    const body = bulletMatch ? bulletMatch[2] : line;

    const nodes: ReactNode[] = [];
    if (prefix) nodes.push(<span key={`md-b-${lineNo}`} className="text-amber-300">{prefix}</span>);

    let last = 0;
    let m: RegExpExecArray | null;
    let idx = 0;
    inlineRe.lastIndex = 0;
    while ((m = inlineRe.exec(body)) !== null) {
      if (m.index > last) nodes.push(body.slice(last, m.index));
      const tok = m[0];
      const key = `md-i-${lineNo}-${idx++}`;
      if (tok.startsWith('`')) {
        nodes.push(
          <span key={key} className="text-emerald-300 bg-slate-800/80 px-1 rounded">
            {tok}
          </span>
        );
      } else {
        nodes.push(<span key={key} className="text-white font-semibold">{tok}</span>);
      }
      last = m.index + tok.length;
    }
    if (last < body.length) nodes.push(body.slice(last));
    return { lineNo, tokens: nodes };
  });
}

function tokenizeContent(content: string, lang: ArtifactLangId): HighlightedLine[] {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  switch (lang) {
    case 'c':
    case 'h':
      return tokenizeCLines(lines);
    case 'cmake':
      return tokenizeCMakeLines(lines);
    case 'kconfig':
      return tokenizeKconfigLines(lines);
    case 'csv':
      return tokenizeCsvLines(lines);
    case 'yaml':
      return tokenizeYamlLines(lines);
    case 'json':
      return tokenizeJsonLines(lines);
    case 'markdown':
      return tokenizeMarkdownLines(lines);
    default:
      return lines.map((line, i) => ({ lineNo: i + 1, tokens: [line] }));
  }
}

interface HighlightedCodeProps {
  content: string;
  path: string;
  className?: string;
}

export function HighlightedCode({ content, path, className = '' }: HighlightedCodeProps) {
  const langInfo = useMemo(() => detectArtifactLanguage(path), [path]);
  const highlightedLines = useMemo(
    () => tokenizeContent(content, langInfo.id),
    [content, langInfo.id]
  );

  const gutterWidthCh = Math.max(3, String(highlightedLines.length).length + 1);

  return (
    <div
      className={`overflow-auto bg-[#0F172A] text-[#E2E8F0] font-mono text-xs leading-[1.6] ${className}`}
      role="region"
      aria-label={`Read-only code viewer for ${path}`}
    >
      <div className="min-w-max py-3">
        {highlightedLines.map((line) => (
          <div
            key={line.lineNo}
            className={`flex px-0 transition-colors hover:bg-slate-800/45 ${
              line.isUserCodeMarker
                ? 'bg-emerald-500/10 border-l-2 border-emerald-400'
                : 'border-l-2 border-transparent'
            }`}
          >
            <span
              className="select-none shrink-0 text-right pr-4 pl-3 text-slate-600 tabular-nums"
              style={{ width: `${gutterWidthCh + 1.5}ch` }}
              aria-hidden="true"
            >
              {line.lineNo}
            </span>
            <span className="pr-5 whitespace-pre flex-1">
              {line.tokens.length > 0 && !(line.tokens.length === 1 && line.tokens[0] === '')
                ? line.tokens
                : ' '}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
