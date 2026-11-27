import { jsPDF } from 'jspdf';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { loadImageElement, ConvertedFileItem } from './imageService';

if (typeof window !== 'undefined' && pdfjsLib.GlobalWorkerOptions) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerSrc;
}

export interface ImageToPdfOptions {
  orientation?: 'portrait' | 'landscape';
  pageSize?: 'a4' | 'letter';
  margin?: number; // in mm
  fitToPage?: boolean;
}

export interface PdfRenderOptions {
  scale?: number;
  format?: 'image/png' | 'image/jpeg';
  quality?: number;
  maxPages?: number;
}

export interface ExtractedPdfPageText {
  pageNumber: number;
  text: string;
  lines: string[];
}

/**
 * Validates that a file starts with the %PDF- header signature.
 */
async function assertValidPdfFile(file: File): Promise<ArrayBuffer> {
  if (!file || file.size === 0) {
    throw new Error('The selected PDF file is empty (0 bytes).');
  }
  const buffer = await file.arrayBuffer();
  const header = new TextDecoder('ascii').decode(new Uint8Array(buffer.slice(0, 8)));
  if (!header.includes('%PDF-')) {
    throw new Error(`"${file.name}" does not appear to be a valid PDF document (missing %PDF header).`);
  }
  return buffer;
}

/**
 * Converts multiple image files into a single, high-quality PDF document
 */
export async function imagesToPdf(
  files: File[],
  options: ImageToPdfOptions = {}
): Promise<{ blob: Blob; url: string; filename: string; pageCount: number }> {
  if (files.length === 0) {
    throw new Error('At least one image is required');
  }

  const orientation = options.orientation || 'portrait';
  const format = options.pageSize || 'a4';
  const margin = options.margin !== undefined ? options.margin : 10;

  const doc = new jsPDF({
    orientation,
    unit: 'mm',
    format,
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const usableWidth = pageWidth - margin * 2;
  const usableHeight = pageHeight - margin * 2;

  for (let i = 0; i < files.length; i++) {
    if (i > 0) {
      doc.addPage(format, orientation);
    }

    const file = files[i];
    const img = await loadImageElement(file);

    const imgAspect = img.width / img.height;
    let targetW = usableWidth;
    let targetH = targetW / imgAspect;

    if (targetH > usableHeight) {
      targetH = usableHeight;
      targetW = targetH * imgAspect;
    }

    const posX = margin + (usableWidth - targetW) / 2;
    const posY = margin + (usableHeight - targetH) / 2;

    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth || img.width;
    canvas.height = img.naturalHeight || img.height;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.95);
      doc.addImage(dataUrl, 'JPEG', posX, posY, targetW, targetH);
    }
  }

  const pdfBlob = doc.output('blob');
  const url = URL.createObjectURL(pdfBlob);
  const filename =
    files.length === 1
      ? `${files[0].name.replace(/\.[^/.]+$/, '')}.pdf`
      : 'hps-combined-document.pdf';

  return {
    blob: pdfBlob,
    url,
    filename,
    pageCount: files.length,
  };
}

/**
 * Renders real PDF pages to high-resolution PNG/JPG images using Mozilla pdfjs-dist.
 */
export async function renderPdfPages(
  file: File,
  options: PdfRenderOptions = {}
): Promise<ConvertedFileItem[]> {
  const buffer = await assertValidPdfFile(file);
  const scale = options.scale ?? 2.0;
  const format = options.format ?? 'image/png';
  const quality = options.quality ?? 0.95;
  const maxPages = options.maxPages ?? 50;

  let pdfDoc: pdfjsLib.PDFDocumentProxy;
  try {
    pdfDoc = await pdfjsLib.getDocument({
      data: new Uint8Array(buffer),
      useSystemFonts: true,
    }).promise;
  } catch (err: any) {
    if (err?.name === 'PasswordException') {
      throw new Error('This PDF is password-protected. Please unlock it before converting.');
    }
    throw new Error(`Unable to parse PDF "${file.name}": ${err?.message || 'corrupted or unsupported PDF structure.'}`);
  }

  const totalPages = Math.min(pdfDoc.numPages, maxPages);
  if (totalPages === 0) {
    throw new Error('The PDF contains zero pages.');
  }

  const results: ConvertedFileItem[] = [];
  const baseName = file.name.replace(/\.[^/.]+$/, '');
  const ext = format === 'image/jpeg' ? 'jpg' : 'png';

  try {
    for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
      const page = await pdfDoc.getPage(pageNum);
      const viewport = page.getViewport({ scale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Could not acquire 2D canvas context for PDF rendering.');
      }

      // Solid white backing ensures transparent PDF areas render cleanly
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({
        canvasContext: ctx,
        viewport,
        canvas,
      }).promise;

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => {
            if (!b) reject(new Error(`Failed to encode PDF page ${pageNum} as image.`));
            else resolve(b);
          },
          format,
          quality
        );
      });

      const url = URL.createObjectURL(blob);
      results.push({
        id: `${pageNum}-${Math.random().toString(36).substring(2, 9)}`,
        originalName: file.name,
        name: `${baseName}-page-${pageNum}.${ext}`,
        url,
        blob,
        size: blob.size,
        width: canvas.width,
        height: canvas.height,
      });

      page.cleanup();
    }
  } finally {
    await (pdfDoc as unknown as { destroy?: () => Promise<void> }).destroy?.();
  }

  return results;
}

/**
 * Extracts structured text lines from every page of a real PDF using pdfjs-dist.
 */
export async function extractPdfText(
  file: File,
  maxPages = 100
): Promise<{ pageCount: number; pages: ExtractedPdfPageText[] }> {
  const buffer = await assertValidPdfFile(file);

  let pdfDoc: pdfjsLib.PDFDocumentProxy;
  try {
    pdfDoc = await pdfjsLib.getDocument({
      data: new Uint8Array(buffer),
      useSystemFonts: true,
    }).promise;
  } catch (err: any) {
    if (err?.name === 'PasswordException') {
      throw new Error('This PDF is password-protected. Please unlock it before extracting text.');
    }
    throw new Error(`Unable to read PDF "${file.name}": ${err?.message || 'corrupted PDF file.'}`);
  }

  const totalPages = Math.min(pdfDoc.numPages, maxPages);
  const pages: ExtractedPdfPageText[] = [];

  try {
    for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
      const page = await pdfDoc.getPage(pageNum);
      const textContent = await page.getTextContent();

      const lines: string[] = [];
      let currentLine = '';
      let lastY: number | null = null;

      for (const item of textContent.items as any[]) {
        if (!item || typeof item.str !== 'string') continue;
        const y = Array.isArray(item.transform) ? Math.round(item.transform[5]) : null;

        if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
          if (currentLine.trim()) {
            lines.push(currentLine.trimEnd());
          }
          currentLine = item.str;
        } else {
          if (currentLine && item.str && !currentLine.endsWith(' ') && !item.str.startsWith(' ')) {
            currentLine += item.str.length === 1 ? item.str : ` ${item.str}`;
          } else {
            currentLine += item.str;
          }
        }

        if (item.hasEOL) {
          if (currentLine.trim()) {
            lines.push(currentLine.trimEnd());
          }
          currentLine = '';
          lastY = null;
        } else if (y !== null) {
          lastY = y;
        }
      }

      if (currentLine.trim()) {
        lines.push(currentLine.trimEnd());
      }

      pages.push({
        pageNumber: pageNum,
        lines,
        text: lines.join('\n'),
      });

      page.cleanup();
    }
  } finally {
    await (pdfDoc as unknown as { destroy?: () => Promise<void> }).destroy?.();
  }

  return { pageCount: pdfDoc.numPages, pages };
}

/**
 * Backward-compatible alias that invokes the genuine pdfjs-dist page renderer.
 */
export async function renderPdfPagesFallback(file: File): Promise<ConvertedFileItem[]> {
  return renderPdfPages(file);
}
