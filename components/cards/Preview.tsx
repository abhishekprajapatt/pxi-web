'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Prism from 'prismjs';
import Image from 'next/image';
import 'prismjs/components/prism-java';
import 'prismjs/components/prism-yaml';
import toast from 'react-hot-toast';
import { Copy, Download, ExternalLink, FileCode2, FileText, X } from 'lucide-react';

export interface PreviewFile {
  path: string;
  language: string;
  code: string;
  previewUrl?: string;
  mimeType?: string;
}

interface PreviewProps {
  file: PreviewFile;
  onClose: () => void;
}

function getFileLabel(path: string) {
  return path.split(/[/\\]/).at(-1) || path;
}

function getParentPath(path: string) {
  return path.split(/[/\\]/).slice(0, -1).join('/');
}

function getSafePreviewUrl(value?: string): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === 'res.cloudinary.com'
      ? url.href
      : null;
  } catch {
    return null;
  }
}

export default function Preview({
  file,
  onClose,
}: PreviewProps) {
  const previewUrl = getSafePreviewUrl(file.previewUrl);
  const resizeStartRef = useRef<{ x: number; width: number } | null>(null);
  const [panelWidth, setPanelWidth] = useState<number | null>(null);
  const [isResizing, setIsResizing] = useState(false);
  const highlightedLines = useMemo(() => {
    const languageAliases: Record<string, string> = {
      htm: 'markup',
      html: 'markup',
      js: 'javascript',
      jsx: 'javascript',
      md: 'markdown',
      py: 'python',
      sh: 'bash',
      ts: 'typescript',
      tsx: 'typescript',
      yml: 'yaml',
    };
    const language =
      languageAliases[file.language.toLowerCase()] ||
      file.language.toLowerCase();
    const grammar = Prism.languages[language];

    return file.code.split('\n').map((line) => {
      if (!grammar) {
        return line
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;');
      }

      return Prism.highlight(line || ' ', grammar, language);
    });
  }, [file.code, file.language]);

  useEffect(() => {
    if (!isResizing) return;

    const handlePointerMove = (event: PointerEvent) => {
      const start = resizeStartRef.current;
      if (!start) return;

      const maxWidth = Math.max(240, window.innerWidth - 368);
      setPanelWidth(
        Math.min(
          maxWidth,
          Math.max(240, start.width + start.x - event.clientX),
        ),
      );
    };
    const stopResizing = () => {
      resizeStartRef.current = null;
      setIsResizing(false);
    };

    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', stopResizing);
    window.addEventListener('pointercancel', stopResizing);

    return () => {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', stopResizing);
      window.removeEventListener('pointercancel', stopResizing);
    };
  }, [isResizing]);

  const copyFile = async () => {
    try {
      await navigator.clipboard.writeText(file.code);
      toast.success('File contents copied');
    } catch {
      toast.error('Copy failed');
    }
  };

  const downloadFile = () => {
    if (previewUrl) {
      window.open(previewUrl, '_blank', 'noopener,noreferrer');
      return;
    }
    const url = URL.createObjectURL(
      new Blob([file.code], { type: 'text/plain;charset=utf-8' }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = getFileLabel(file.path);
    link.click();
    URL.revokeObjectURL(url);
  };
  const extension = getFileLabel(file.path).split('.').pop()?.toLowerCase();
  const isPdf = extension === 'pdf' || file.mimeType === 'application/pdf';
  const isImage = Boolean(file.mimeType?.startsWith('image/'));
  const isCode = [
    'c', 'cc', 'cpp', 'cs', 'css', 'go', 'h', 'hpp', 'html', 'java', 'js',
    'jsx', 'kt', 'php', 'py', 'rb', 'rs', 'sh', 'sql', 'ts', 'tsx', 'vue',
    'xml', 'yaml', 'yml',
  ].includes(extension || '');

  const startResize = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    resizeStartRef.current = {
      x: event.clientX,
      width: event.currentTarget.parentElement?.getBoundingClientRect().width ?? 0,
    };
    setIsResizing(true);
  };

  return (
    <aside
      className={`relative m-2 flex h-[calc(100%-1.5rem)] min-h-0 shrink-0 flex-col overflow-hidden rounded-lg border-l border-white/10 bg-[#111111] ${
        isResizing ? 'transition-none' : 'transition-[width] duration-200'
      }`}
      style={{
        width: panelWidth ?? 'clamp(240px, 42vw, 920px)',
      }}
      aria-label={`File preview: ${file.path}`}
      role="complementary"
    >
        <div
          className="group absolute inset-y-0 left-0 z-20 flex w-4 cursor-col-resize touch-none items-center justify-center"
          role="separator"
          aria-label="Resize code preview width"
          aria-orientation="vertical"
          tabIndex={0}
          onPointerDown={startResize}
          onKeyDown={(event) => {
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
            event.preventDefault();
            const currentWidth =
              panelWidth ??
              Math.min(920, Math.max(window.innerWidth * 0.42, 240));
            const delta = event.key === 'ArrowLeft' ? 32 : -32;
            const maxWidth = Math.max(240, window.innerWidth - 368);
            setPanelWidth(
              Math.min(
                maxWidth,
                Math.max(240, currentWidth + delta),
              ),
            );
          }}
        >
          <span className="h-10 w-1 rounded-full bg-white/30 transition-colors group-hover:bg-white/80 group-active:bg-white" />
        </div>
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-white/10 py-2 px-4">
          <div className="flex min-w-0 items-center gap-3">
            {isCode ? (
              <FileCode2 className="shrink-0 text-amber-400" size={18} />
            ) : (
              <FileText className="shrink-0 text-blue-300" size={18} />
            )}
            <div className="min-w-0">
              <h2 className="truncate text-sm font-medium text-white">
                {getFileLabel(file.path)}
              </h2>
              {getParentPath(file.path) && (
                <p className="truncate text-xs text-white/45">
                  {getParentPath(file.path)}
                </p>
              )}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => void copyFile()}
              className="rounded-lg p-2 text-white/70 transition hover:bg-white/10 hover:text-white"
              aria-label="Copy file contents"
            >
              <Copy size={17} />
            </button>
            <button
              type="button"
              onClick={downloadFile}
              className="rounded-lg p-2 text-white/70 transition hover:bg-white/10 hover:text-white"
              aria-label={file.previewUrl ? 'Open original file' : 'Download file'}
            >
              {file.previewUrl ? <ExternalLink size={17} /> : <Download size={17} />}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-2 text-white/70 transition hover:bg-white/10 hover:text-white"
              aria-label="Close code preview"
            >
              <X size={18} />
            </button>
          </div>
        </header>
        <div
          className="code-preview-scrollbar min-h-0 min-w-0 flex-1 bg-[#1e1e1e] text-[13px] leading-6"
          role="region"
          aria-label={`${isCode ? 'Source code' : 'File'} preview`}
          tabIndex={0}
        >
          {isPdf && previewUrl ? (
            <iframe
              src={previewUrl}
              title={`PDF preview: ${getFileLabel(file.path)}`}
              className="h-full min-h-[70vh] w-full bg-white"
            />
          ) : isImage && previewUrl ? (
            <div className="relative flex h-full min-h-[50vh] items-center justify-center overflow-auto p-4">
              <Image
                src={previewUrl}
                alt={getFileLabel(file.path)}
                fill
                unoptimized
                sizes="80vw"
                className="object-contain"
              />
            </div>
          ) : (
            <div className="min-w-max">
              {highlightedLines.map((lineHtml, lineIndex) => (
                <div
                  className="grid min-h-6 grid-cols-[3.5rem_max-content]"
                  key={`${lineIndex}-${file.path}`}
                >
                  <span
                    className="sticky left-0 z-[1] box-border border-r border-white/5 bg-[#1e1e1e] pr-3 text-right leading-6 text-white/35"
                    aria-hidden="true"
                  >
                    {lineIndex + 1}
                  </span>
                  <code
                    className={`block min-h-6 whitespace-pre px-4 leading-6 ${isCode ? '' : 'text-white/85'}`}
                    dangerouslySetInnerHTML={{ __html: lineHtml || '&nbsp;' }}
                  />
                </div>
              ))}
            </div>
          )}
        </div>
    </aside>
  );
}
