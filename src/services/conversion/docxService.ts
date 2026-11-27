import JSZip from 'jszip';
import { jsPDF } from 'jspdf';
import { Document, Packer, Paragraph, TextRun, HeadingLevel, ImageRun, PageBreak } from 'docx';
import { loadImageElement, ConvertedFileItem } from './imageService';
import type { ExtractedPdfPageText } from './pdfService';

export interface ParsedDocxBlock {
  type: 'heading' | 'paragraph';
  level?: 1 | 2 | 3;
  text: string;
}

export interface ParsedDocxDocument {
  title: string;
  blocks: ParsedDocxBlock[];
  embeddedImages: { name: string; dataUrl: string }[];
}

/**
 * Converts an image File to clean PNG bytes via HTML5 Canvas so formats like WebP,
 * BMP, and progressive JPEG always embed cleanly inside docx ImageRun.
 */
async function rasterizeImageToPngBuffer(file: File): Promise<{
  buffer: ArrayBuffer;
  width: number;
  height: number;
}> {
  const img = await loadImageElement(file);
  const naturalW = img.naturalWidth || img.width || 600;
  const naturalH = img.naturalHeight || img.height || 400;

  const canvas = document.createElement('canvas');
  canvas.width = naturalW;
  canvas.height = naturalH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to initialize canvas context for image embedding.');
  }
  ctx.drawImage(img, 0, 0);

  const pngBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) reject(new Error(`Failed to encode "${file.name}" for Word document.`));
      else resolve(blob);
    }, 'image/png');
  });

  return {
    buffer: await pngBlob.arrayBuffer(),
    width: naturalW,
    height: naturalH,
  };
}

/**
 * Pure helper to extract paragraphs and headings from word/document.xml text nodes.
 * Safe to invoke in both browser DOM and Node test environments.
 */
export function extractParagraphsFromDocxXml(xmlString: string): ParsedDocxBlock[] {
  const blocks: ParsedDocxBlock[] = [];
  const paragraphMatches = xmlString.match(/<w:p\b[^>]*>[\s\S]*?<\/w:p>/g) || [];

  const decodeXmlEntities = (str: string) =>
    str
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'");

  for (const pXml of paragraphMatches) {
    const styleMatch = pXml.match(/<w:pStyle\s+w:val="([^"]+)"/i);
    const styleVal = styleMatch ? styleMatch[1].toLowerCase() : '';

    const textTokens: string[] = [];
    const tokenRegex = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>|<w:tab\s*\/>|<w:br\s*\/>/g;
    let m: RegExpExecArray | null;
    while ((m = tokenRegex.exec(pXml)) !== null) {
      if (m[0].startsWith('<w:tab')) {
        textTokens.push('    ');
      } else if (m[0].startsWith('<w:br')) {
        textTokens.push('\n');
      } else if (m[1] !== undefined) {
        textTokens.push(decodeXmlEntities(m[1]));
      }
    }

    const joined = textTokens.join('').trim();
    if (!joined) continue;

    if (styleVal.includes('title') || styleVal === 'heading1' || styleVal === '1') {
      blocks.push({ type: 'heading', level: 1, text: joined });
    } else if (styleVal === 'heading2' || styleVal === '2') {
      blocks.push({ type: 'heading', level: 2, text: joined });
    } else if (styleVal.includes('heading') || styleVal === '3') {
      blocks.push({ type: 'heading', level: 3, text: joined });
    } else {
      blocks.push({ type: 'paragraph', text: joined });
    }
  }

  return blocks;
}

/**
 * Validates and parses a Microsoft Word (.docx) file using JSZip.
 */
export async function parseDocxContent(file: File): Promise<ParsedDocxDocument> {
  if (!file || file.size === 0) {
    throw new Error('The uploaded Word file is empty.');
  }

  const buffer = await file.arrayBuffer();
  const headerBytes = new Uint8Array(buffer.slice(0, 4));
  // Legacy binary .doc (OLE2 compound file signature: D0 CF 11 E0)
  if (
    headerBytes[0] === 0xd0 &&
    headerBytes[1] === 0xcf &&
    headerBytes[2] === 0x11 &&
    headerBytes[3] === 0xe0
  ) {
    throw new Error(
      'Legacy binary .doc files cannot be parsed directly in the browser. Please re-save the document as .docx and try again.'
    );
  }

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new Error(`"${file.name}" is not a valid Word (.docx) archive.`);
  }

  const docXmlFile = zip.file('word/document.xml');
  if (!docXmlFile) {
    throw new Error(`"${file.name}" does not contain a valid word/document.xml payload.`);
  }

  const xmlString = await docXmlFile.async('string');
  const blocks = extractParagraphsFromDocxXml(xmlString);

  // Extract embedded media images if present
  const embeddedImages: { name: string; dataUrl: string }[] = [];
  const mediaEntries = Object.keys(zip.files)
    .filter((k) => k.startsWith('word/media/') && !zip.files[k].dir)
    .sort();

  for (const mediaPath of mediaEntries.slice(0, 12)) {
    const ext = mediaPath.split('.').pop()?.toLowerCase() || '';
    if (!['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'].includes(ext)) continue;
    const base64 = await zip.file(mediaPath)!.async('base64');
    const mime =
      ext === 'png'
        ? 'image/png'
        : ext === 'webp'
        ? 'image/webp'
        : ext === 'gif'
        ? 'image/gif'
        : 'image/jpeg';
    embeddedImages.push({
      name: mediaPath.split('/').pop() || mediaPath,
      dataUrl: `data:${mime};base64,${base64}`,
    });
  }

  return {
    title: file.name.replace(/\.[^/.]+$/, ''),
    blocks:
      blocks.length > 0
        ? blocks
        : [
            {
              type: 'paragraph',
              text:
                embeddedImages.length > 0
                  ? `(Document "${file.name}" contains ${embeddedImages.length} embedded image(s).)`
                  : `(Document "${file.name}" contains no extractable text runs.)`,
            },
          ],
    embeddedImages,
  };
}

/**
 * Wraps long text strings cleanly into canvas lines matching maxWidth pixels.
 */
function wrapCanvasLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const output: string[] = [];
  const rawLines = text.split('\n');
  for (const raw of rawLines) {
    const words = raw.split(/\s+/);
    let line = '';
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (ctx.measureText(candidate).width > maxWidth && line) {
        output.push(line);
        line = word;
      } else {
        line = candidate;
      }
    }
    if (line) output.push(line);
  }
  return output;
}

/**
 * Renders parsed Word (.docx) document blocks and images into paginated A4 PNG images.
 */
export async function renderDocxToImages(file: File): Promise<ConvertedFileItem[]> {
  const parsed = await parseDocxContent(file);

  const pageWidth = 1240;
  const pageHeight = 1754;
  const marginX = 96;
  const marginTop = 100;
  const marginBottom = 110;
  const contentWidth = pageWidth - marginX * 2;

  const pages: HTMLCanvasElement[] = [];

  const createNewPage = (): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; y: number } => {
    const canvas = document.createElement('canvas');
    canvas.width = pageWidth;
    canvas.height = pageHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not create canvas context for Word rendering.');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, pageWidth, pageHeight);
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 2;
    ctx.strokeRect(24, 24, pageWidth - 48, pageHeight - 48);
    pages.push(canvas);
    return { canvas, ctx, y: marginTop };
  };

  let current = createNewPage();

  for (const block of parsed.blocks) {
    const isH1 = block.type === 'heading' && block.level === 1;
    const isH2 = block.type === 'heading' && block.level === 2;
    const isH3 = block.type === 'heading' && block.level === 3;

    const fontSize = isH1 ? 36 : isH2 ? 28 : isH3 ? 24 : 22;
    const lineHeight = Math.round(fontSize * 1.48);
    current.ctx.font = `${block.type === 'heading' ? 'bold ' : ''}${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    current.ctx.fillStyle = isH1 ? '#0F172A' : block.type === 'heading' ? '#142B50' : '#1E293B';

    const lines = wrapCanvasLines(current.ctx, block.text, contentWidth);
    for (const line of lines) {
      if (current.y + lineHeight > pageHeight - marginBottom) {
        current = createNewPage();
        current.ctx.font = `${block.type === 'heading' ? 'bold ' : ''}${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
        current.ctx.fillStyle = isH1 ? '#0F172A' : block.type === 'heading' ? '#142B50' : '#1E293B';
      }
      current.ctx.fillText(line, marginX, current.y);
      current.y += lineHeight;
    }
    current.y += block.type === 'heading' ? 18 : 14;
  }

  // Render embedded images cleanly onto the canvas
  for (const media of parsed.embeddedImages) {
    const img = await new Promise<HTMLImageElement | null>((resolve) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => resolve(null);
      el.src = media.dataUrl;
    });
    if (!img || !img.width || !img.height) continue;

    const maxImgW = contentWidth;
    const maxImgH = 520;
    const aspect = img.width / img.height;
    let drawW = Math.min(maxImgW, img.width);
    let drawH = drawW / aspect;
    if (drawH > maxImgH) {
      drawH = maxImgH;
      drawW = drawH * aspect;
    }

    if (current.y + drawH + 30 > pageHeight - marginBottom) {
      current = createNewPage();
    }

    current.ctx.drawImage(img, marginX, current.y, drawW, drawH);
    current.y += drawH + 28;
  }

  const results: ConvertedFileItem[] = [];
  for (let i = 0; i < pages.length; i++) {
    const canvas = pages[i];
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#94A3B8';
    ctx.font = '18px sans-serif';
    ctx.fillText(`${parsed.title} — Page ${i + 1} of ${pages.length}`, marginX, pageHeight - 46);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => {
        if (!b) reject(new Error(`Failed to encode Word page ${i + 1}.`));
        else resolve(b);
      }, 'image/png');
    });
    const url = URL.createObjectURL(blob);
    results.push({
      id: `${i + 1}-${Math.random().toString(36).substring(2, 9)}`,
      originalName: file.name,
      name: `${parsed.title}-page-${i + 1}.png`,
      url,
      blob,
      size: blob.size,
      width: canvas.width,
      height: canvas.height,
    });
  }

  return results;
}

/**
 * Converts a Word (.docx) document to a crisp multi-page A4 PDF using jsPDF.
 */
export async function convertDocxToPdf(
  file: File
): Promise<{ blob: Blob; url: string; filename: string; pageCount: number }> {
  const parsed = await parseDocxContent(file);

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 16;
  const usableWidth = pageWidth - margin * 2;
  let y = 20;

  for (const block of parsed.blocks) {
    const isH1 = block.type === 'heading' && block.level === 1;
    const isH2 = block.type === 'heading' && block.level === 2;
    const fontSize = isH1 ? 18 : isH2 ? 14 : block.type === 'heading' ? 12 : 11;
    const lineHeightMm = fontSize * 0.48;

    doc.setFont('helvetica', block.type === 'heading' ? 'bold' : 'normal');
    doc.setFontSize(fontSize);
    doc.setTextColor(isH1 ? 15 : 30, isH1 ? 23 : 41, isH1 ? 42 : 59);

    const wrapped = doc.splitTextToSize(block.text, usableWidth);
    for (const line of wrapped) {
      if (y + lineHeightMm > pageHeight - 18) {
        doc.addPage();
        y = 20;
      }
      doc.text(line, margin, y);
      y += lineHeightMm;
    }
    y += block.type === 'heading' ? 4 : 3;
  }

  for (const media of parsed.embeddedImages) {
    const img = await new Promise<HTMLImageElement | null>((resolve) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => resolve(null);
      el.src = media.dataUrl;
    });
    if (!img || !img.width || !img.height) continue;

    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0);
    const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.92);

    const aspect = img.width / img.height;
    let drawW = Math.min(usableWidth, 150);
    let drawH = drawW / aspect;
    if (drawH > 120) {
      drawH = 120;
      drawW = drawH * aspect;
    }

    if (y + drawH > pageHeight - 18) {
      doc.addPage();
      y = 20;
    }
    doc.addImage(jpegDataUrl, 'JPEG', margin, y, drawW, drawH);
    y += drawH + 8;
  }

  const pageCount = doc.getNumberOfPages();
  const blob = doc.output('blob');
  const url = URL.createObjectURL(blob);
  return {
    blob,
    url,
    filename: `${parsed.title}.pdf`,
    pageCount,
  };
}

/**
 * Creates a real Microsoft Word (.docx) document embedding uploaded images
 * (normalizes WebP/PNG/JPG/GIF to valid PNG bytes first).
 */
export async function imagesToDocx(
  files: File[],
  title = 'HPS Tools Document'
): Promise<{ blob: Blob; url: string; filename: string }> {
  if (files.length === 0) {
    throw new Error('At least one image file is required.');
  }

  const sectionsChildren: Paragraph[] = [
    new Paragraph({
      text: title,
      heading: HeadingLevel.TITLE,
      spacing: { after: 300 },
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: `Generated with HPS Tools on ${new Date().toLocaleDateString()}`,
          italics: true,
          color: '666666',
        }),
      ],
      spacing: { after: 400 },
    }),
  ];

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const { buffer, width: naturalW, height: naturalH } = await rasterizeImageToPngBuffer(file);

    const maxWidth = 550;
    const aspect = naturalW / naturalH;
    const width = Math.min(maxWidth, naturalW || maxWidth);
    const height = Math.max(1, Math.round(width / aspect));

    sectionsChildren.push(
      new Paragraph({
        text: `Figure ${i + 1}: ${file.name}`,
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 200, after: 150 },
      }),
      new Paragraph({
        children: [
          new ImageRun({
            data: buffer,
            transformation: {
              width,
              height,
            },
            type: 'png',
          }),
        ],
        spacing: { after: 300 },
      })
    );
  }

  const doc = new Document({
    sections: [
      {
        properties: {},
        children: sectionsChildren,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const filename =
    files.length === 1
      ? `${files[0].name.replace(/\.[^/.]+$/, '')}.docx`
      : 'hps-document.docx';

  return { blob, url, filename };
}

/**
 * Creates a Microsoft Word (.docx) document preserving extracted PDF pages & lines.
 */
export async function createDocxFromPdfPages(
  title: string,
  pages: ExtractedPdfPageText[]
): Promise<{ blob: Blob; url: string; filename: string }> {
  const children: Paragraph[] = [
    new Paragraph({
      text: title,
      heading: HeadingLevel.TITLE,
      spacing: { after: 200 },
    }),
  ];

  pages.forEach((page, idx) => {
    if (idx > 0) {
      children.push(new Paragraph({ children: [new PageBreak()] }));
    }

    children.push(
      new Paragraph({
        text: `Page ${page.pageNumber}`,
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 120, after: 120 },
      })
    );

    if (page.lines.length === 0) {
      children.push(
        new Paragraph({
          children: [
            new TextRun({
              text: '(No selectable text detected on this page — scanned or image-only page)',
              italics: true,
              color: '64748B',
              size: 22,
            }),
          ],
          spacing: { after: 140 },
        })
      );
    } else {
      for (const line of page.lines) {
        children.push(
          new Paragraph({
            children: [
              new TextRun({
                text: line,
                size: 24,
              }),
            ],
            spacing: { after: 100 },
          })
        );
      }
    }
  });

  const doc = new Document({
    sections: [
      {
        properties: {},
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const cleanTitle = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'document';
  return { blob, url, filename: `${cleanTitle}.docx` };
}

/**
 * Creates a real Microsoft Word (.docx) document from plain text
 */
export async function createDocxFromText(
  title: string,
  content: string
): Promise<{ blob: Blob; url: string; filename: string }> {
  const paragraphs = content.split(/\r?\n+/).map((line) => {
    return new Paragraph({
      children: [
        new TextRun({
          text: line,
          size: 24, // 12pt
        }),
      ],
      spacing: { after: 120 },
    });
  });

  const doc = new Document({
    sections: [
      {
        properties: {},
        children: [
          new Paragraph({
            text: title,
            heading: HeadingLevel.TITLE,
            spacing: { after: 200 },
          }),
          ...paragraphs,
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const cleanTitle = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'document';
  const filename = `${cleanTitle}.docx`;

  return { blob, url, filename };
}
