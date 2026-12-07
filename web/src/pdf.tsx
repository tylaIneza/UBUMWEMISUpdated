import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';

/**
 * PDF display with pdf.js, drawn on canvases so it works on phones whose browser has no PDF viewer.
 * The legacy build is used because tenants open receipts on older phones too.
 * pdf.js (~1 MB with its worker) is downloaded the first time a PDF is shown, never with the app itself.
 */

type PdfJs = typeof import('pdfjs-dist/legacy/build/pdf.mjs');
let pdfjs: Promise<PdfJs> | null = null;

export function loadPdfJs(): Promise<PdfJs> {
  pdfjs ??= Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
  ]).then(([lib, worker]) => {
    lib.GlobalWorkerOptions.workerSrc = worker.default;
    return lib;
  }).catch((error: unknown) => {
    pdfjs = null; // let the next attempt download it again, e.g. after the connection comes back
    throw error;
  });
  return pdfjs;
}

/** Every page of a PDF, one under the other, at the width of its container. `fallback` shows if the file cannot be read. */
export function PdfPages({ blob, label, fallback }: { blob: Blob; label: string; fallback: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [failed, setFailed] = useState(false);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    let task: ReturnType<PdfJs['getDocument']> | null = null;
    let cancelled = false;
    setDoc(null);
    setFailed(false);
    (async () => {
      const lib = await loadPdfJs();
      const data = new Uint8Array(await blob.arrayBuffer());
      if (cancelled) return;
      task = lib.getDocument({ data });
      const loaded = await task.promise;
      if (!cancelled) setDoc(loaded);
    })().catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; void task?.destroy(); };
  }, [blob]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      const w = Math.floor(entry?.contentRect.width ?? 0);
      setWidth((old) => (Math.abs(old - w) > 4 ? w : old)); // ignore scrollbar-sized jitter
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  if (failed) return <>{fallback}</>;
  return (
    <div ref={box} className="pdf-pages" role="document" aria-label={label} aria-busy={!doc}>
      {!doc && <p className="pdf-loading">Opening the PDF…</p>}
      {doc && width > 0 && Array.from({ length: doc.numPages }, (_, i) => (
        <PdfPage key={i} doc={doc} number={i + 1} width={width} label={`${label}, page ${i + 1} of ${doc.numPages}`} />
      ))}
    </div>
  );
}

function PdfPage({ doc, number, width, label }: { doc: PDFDocumentProxy; number: number; width: number; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let cancelled = false;
    let render: { cancel: () => void } | null = null;
    void doc.getPage(number).then((page) => {
      const el = canvas.current;
      if (cancelled || !el) return;
      const scale = (width / page.getViewport({ scale: 1 }).width) * Math.min(window.devicePixelRatio || 1, 3);
      const viewport = page.getViewport({ scale });
      el.width = Math.floor(viewport.width);
      el.height = Math.floor(viewport.height);
      const task = page.render({ canvas: el, viewport });
      render = task;
      return task.promise;
    }).catch(() => undefined); // a cancelled render rejects; a broken page just stays blank
    return () => { cancelled = true; render?.cancel(); };
  }, [doc, number, width]);
  return <canvas ref={canvas} className="pdf-page" role="img" aria-label={label} />;
}
