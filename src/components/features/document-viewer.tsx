"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  Search,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";

type PdfjsLib = {
  getDocument: (src: { data: ArrayBuffer | Uint8Array }) => { promise: Promise<PdfDoc> };
  GlobalWorkerOptions: { workerSrc: string };
};

type PdfDoc = {
  numPages: number;
  getPage: (n: number) => Promise<PdfPage>;
};

type PdfPage = {
  getViewport: (opts: { scale: number }) => { width: number; height: number };
  render: (opts: { canvasContext: CanvasRenderingContext2D; viewport: { width: number; height: number } }) => {
    promise: Promise<void>;
  };
  getTextContent: () => Promise<{ items: Array<{ str?: string }> }>;
};

declare global {
  interface Window {
    pdfjsLib?: PdfjsLib;
  }
}

let pdfjsLoader: Promise<PdfjsLib | null> | null = null;

async function loadPdfjs(): Promise<PdfjsLib | null> {
  if (typeof window === "undefined") return null;
  if (window.pdfjsLib) return window.pdfjsLib;
  if (!pdfjsLoader) {
    pdfjsLoader = new Promise((resolve) => {
      const script = document.createElement("script");
      script.src = "/pdfjs/pdf.min.js";
      script.async = true;
      script.onload = () => {
        const lib = window.pdfjsLib;
        if (lib) {
          lib.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.js";
          resolve(lib);
        } else resolve(null);
      };
      script.onerror = () => resolve(null);
      document.head.appendChild(script);
    });
  }
  return pdfjsLoader;
}

export function DocumentViewer({
  documentId,
  fileName,
  mimeType,
  version,
  className,
  onClose,
}: {
  documentId: string;
  fileName: string;
  mimeType?: string | null;
  version?: number | null;
  className?: string;
  onClose?: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [pdf, setPdf] = useState<PdfDoc | null>(null);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [zoom, setZoom] = useState(1.1);
  const [fullscreen, setFullscreen] = useState(false);
  const [query, setQuery] = useState("");
  const [fallback, setFallback] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);

  const isPdf = Boolean(mimeType?.includes("pdf") || fileName.toLowerCase().endsWith(".pdf"));
  const isImage = Boolean(mimeType?.startsWith("image/") || /\.(jpe?g|png|webp|gif)$/i.test(fileName));
  const src = `/api/documents/${documentId}?inline=1${version ? `&version=${version}` : ""}`;
  const downloadHref = `/api/documents/${documentId}?download=1${version ? `&version=${version}` : ""}`;

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;
    setLoading(true);
    setPdf(null);
    setPage(1);
    setFallback(false);
    setError(null);
    fetch(src)
      .then(async (r) => {
        if (!r.ok) {
          const data = await r.json().catch(() => ({}));
          throw new Error(data.error || "Не удалось открыть файл");
        }
        return r.arrayBuffer();
      })
      .then(async (data) => {
        if (cancelled) return;
        const bytes = new Uint8Array(data.slice(0));
        objectUrl = URL.createObjectURL(new Blob([bytes], { type: mimeType || "application/octet-stream" }));
        setBlobUrl(objectUrl);
        if (!isPdf) {
          setLoading(false);
          return;
        }
        const pdfjs = await loadPdfjs();
        if (!pdfjs) {
          setFallback(true);
          setLoading(false);
          return;
        }
        const doc = await pdfjs.getDocument({ data: bytes }).promise;
        if (cancelled) return;
        setPdf(doc);
        setPages(doc.numPages);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Не удалось открыть файл");
          setFallback(true);
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [src, isPdf, mimeType]);

  const renderPage = useCallback(async () => {
    if (!pdf || !canvasRef.current) return;
    const pdfPage = await pdf.getPage(page);
    const viewport = pdfPage.getViewport({ scale: zoom });
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    await pdfPage.render({ canvasContext: ctx, viewport }).promise;
  }, [pdf, page, zoom]);

  useEffect(() => {
    void renderPage();
  }, [renderPage, loading]);

  async function searchInPdf() {
    if (!pdf || !query.trim()) return;
    const q = query.trim().toLowerCase();
    for (let i = 1; i <= pdf.numPages; i++) {
      const p = await pdf.getPage(i);
      const text = await p.getTextContent();
      const hay = text.items.map((it) => it.str || "").join(" ").toLowerCase();
      if (hay.includes(q)) {
        setPage(i);
        return;
      }
    }
  }

  const chrome = (
    <div className="flex flex-wrap items-center gap-1 border-b border-border bg-surface px-2 py-1.5">
      {isPdf && (
        <>
          <button type="button" className={ICON} onClick={() => setPage((p) => Math.max(1, p - 1))} title="Назад">
            <ChevronLeft size={16} />
          </button>
          <span className="min-w-[4.5rem] text-center text-xs tabular-nums">
            {page} / {pages}
          </span>
          <button type="button" className={ICON} onClick={() => setPage((p) => Math.min(pages, p + 1))} title="Вперёд">
            <ChevronRight size={16} />
          </button>
          <span className="mx-1 h-4 w-px bg-border" />
        </>
      )}
      <button type="button" className={ICON} onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.15).toFixed(2)))} title="Мельче">
        <Minus size={16} />
      </button>
      <span className="w-12 text-center text-xs tabular-nums">{Math.round(zoom * 100)}%</span>
      <button type="button" className={ICON} onClick={() => setZoom((z) => Math.min(3, +(z + 0.15).toFixed(2)))} title="Крупнее">
        <Plus size={16} />
      </button>
      {isPdf && (
        <form
          className="ml-2 flex items-center gap-1"
          onSubmit={(e) => {
            e.preventDefault();
            void searchInPdf();
          }}
        >
          <Search size={14} className="text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Поиск"
            className="h-7 w-28 rounded-lg border border-border bg-background px-2 text-xs"
          />
        </form>
      )}
      <div className="ml-auto flex items-center gap-1">
        <a href={downloadHref} download={fileName} className={ICON} title="Скачать">
          <Download size={16} />
        </a>
        <button type="button" className={ICON} onClick={() => setFullscreen((v) => !v)} title="На весь экран">
          {fullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
        </button>
        {onClose && (
          <button type="button" className={ICON} onClick={onClose} title="Закрыть">
            <X size={16} />
          </button>
        )}
      </div>
    </div>
  );

  const body = (
    <div className="flex-1 overflow-auto bg-muted/40">
      {loading && <p className="p-6 text-center text-sm text-muted-foreground">Загрузка документа…</p>}
      {!loading && !error && isImage && blobUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={blobUrl}
          alt={fileName}
          className="mx-auto max-w-none origin-top"
          style={{ transform: `scale(${zoom})`, transformOrigin: "top center" }}
        />
      )}
      {!loading && error && (
        <p className="p-6 text-center text-sm text-red-600">{error}</p>
      )}
      {!loading && !error && isPdf && !fallback && <canvas ref={canvasRef} className="mx-auto block bg-white shadow-sm" />}
      {!loading && !error && (fallback || (!isPdf && !isImage)) && (
        <iframe src={src} title={fileName} className="h-full min-h-[420px] w-full bg-white" />
      )}
    </div>
  );

  const frame = (
    <div className={cn("flex h-full min-h-[420px] flex-col overflow-hidden rounded-xl border border-border bg-surface", className)}>
      {chrome}
      {body}
    </div>
  );

  if (!fullscreen) return frame;

  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-black/80 p-3">
      <div className="flex h-full flex-col overflow-hidden rounded-2xl bg-surface shadow-2xl">{frame}</div>
    </div>
  );
}

const ICON =
  "inline-flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-surface-hover hover:text-foreground";
