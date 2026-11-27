import JSZip from 'jszip';
import { jsPDF } from 'jspdf';
import pptxgen from 'pptxgenjs';
import { loadImageElement, ConvertedFileItem } from './imageService';

export interface ParsedPptxSlide {
  slideNumber: number;
  title: string;
  bodyParagraphs: string[];
  images: { name: string; dataUrl: string }[];
}

/**
 * Pure helper to extract slide paragraphs and identify title text from ppt/slides/slideN.xml.
 * Safe to run in both browser and Node unit tests.
 */
export function extractTextFromSlideXml(xmlString: string): {
  title: string;
  bodyParagraphs: string[];
} {
  const decodeXmlEntities = (str: string) =>
    str
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'");

  let title = '';
  const bodyParagraphs: string[] = [];

  const shapeMatches = xmlString.match(/<p:sp\b[^>]*>[\s\S]*?<\/p:sp>/g) || [];
  for (const spXml of shapeMatches) {
    const isTitleShape = /<p:ph\b[^>]*type="(title|ctrTitle)"/i.test(spXml);
    const pMatches = spXml.match(/<a:p\b[^>]*>[\s\S]*?<\/a:p>/g) || [];

    for (const pXml of pMatches) {
      const tokens: string[] = [];
      const textRegex = /<a:t\b[^>]*>([\s\S]*?)<\/a:t>/g;
      let m: RegExpExecArray | null;
      while ((m = textRegex.exec(pXml)) !== null) {
        tokens.push(decodeXmlEntities(m[1]));
      }
      const line = tokens.join('').trim();
      if (!line) continue;

      if (isTitleShape && !title) {
        title = line;
      } else {
        bodyParagraphs.push(line);
      }
    }
  }

  // Fallback if XML has <a:p> outside standard <p:sp> blocks
  if (!title && bodyParagraphs.length === 0) {
    const pMatches = xmlString.match(/<a:p\b[^>]*>[\s\S]*?<\/a:p>/g) || [];
    for (const pXml of pMatches) {
      const tokens: string[] = [];
      const textRegex = /<a:t\b[^>]*>([\s\S]*?)<\/a:t>/g;
      let m: RegExpExecArray | null;
      while ((m = textRegex.exec(pXml)) !== null) {
        tokens.push(decodeXmlEntities(m[1]));
      }
      const line = tokens.join('').trim();
      if (line) {
        if (!title) title = line;
        else bodyParagraphs.push(line);
      }
    }
  }

  return { title, bodyParagraphs };
}

/**
 * Parses slides, text blocks, and slide-referenced images from a .pptx archive using JSZip.
 */
export async function parsePptxSlides(file: File): Promise<ParsedPptxSlide[]> {
  if (!file || file.size === 0) {
    throw new Error('The uploaded PowerPoint file is empty.');
  }

  const buffer = await file.arrayBuffer();
  const headerBytes = new Uint8Array(buffer.slice(0, 4));
  if (
    headerBytes[0] === 0xd0 &&
    headerBytes[1] === 0xcf &&
    headerBytes[2] === 0x11 &&
    headerBytes[3] === 0xe0
  ) {
    throw new Error(
      'Legacy binary .ppt files cannot be parsed directly in the browser. Please save the deck as .pptx and try again.'
    );
  }

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new Error(`"${file.name}" is not a valid PowerPoint (.pptx) archive.`);
  }

  const slidePaths = Object.keys(zip.files)
    .filter((p) => /^ppt\/slides\/slide\d+\.xml$/i.test(p))
    .sort((a, b) => {
      const numA = parseInt(a.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
      const numB = parseInt(b.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
      return numA - numB;
    });

  if (slidePaths.length === 0) {
    throw new Error(`No slides were found inside "${file.name}".`);
  }

  const slides: ParsedPptxSlide[] = [];

  for (let i = 0; i < slidePaths.length; i++) {
    const slidePath = slidePaths[i];
    const slideNum = parseInt(slidePath.match(/slide(\d+)\.xml/i)?.[1] || String(i + 1), 10);
    const xmlString = await zip.file(slidePath)!.async('string');
    const { title, bodyParagraphs } = extractTextFromSlideXml(xmlString);

    // Resolve embedded slide images via _rels/slideN.xml.rels
    const images: { name: string; dataUrl: string }[] = [];
    const relsPath = slidePath.replace('ppt/slides/', 'ppt/slides/_rels/') + '.rels';
    const relsFile = zip.file(relsPath);
    if (relsFile) {
      const relsXml = await relsFile.async('string');
      const targetMatches = relsXml.matchAll(/Target="([^"]*\/media\/[^"]+)"/gi);
      for (const match of targetMatches) {
        const rawTarget = match[1].replace(/^\.\.\//, 'ppt/');
        const mediaPath = rawTarget.startsWith('ppt/') ? rawTarget : `ppt/media/${rawTarget.split('/').pop()}`;
        const mediaEntry = zip.file(mediaPath);
        if (!mediaEntry) continue;
        const ext = mediaPath.split('.').pop()?.toLowerCase() || '';
        if (!['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'].includes(ext)) continue;

        const base64 = await mediaEntry.async('base64');
        const mime =
          ext === 'png'
            ? 'image/png'
            : ext === 'webp'
            ? 'image/webp'
            : ext === 'gif'
            ? 'image/gif'
            : 'image/jpeg';
        images.push({
          name: mediaPath.split('/').pop() || mediaPath,
          dataUrl: `data:${mime};base64,${base64}`,
        });
      }
    }

    slides.push({
      slideNumber: slideNum,
      title: title || `Slide ${slideNum}`,
      bodyParagraphs,
      images,
    });
  }

  return slides;
}

function wrapSlideText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const lines: string[] = [];
  const words = text.split(/\s+/);
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Renders parsed PowerPoint (.pptx) slides to 16:9 HD (1280x720) PNG slide images.
 */
export async function renderPptxToImages(file: File): Promise<ConvertedFileItem[]> {
  const slides = await parsePptxSlides(file);
  const baseName = file.name.replace(/\.[^/.]+$/, '');
  const results: ConvertedFileItem[] = [];

  for (const slide of slides) {
    const canvas = document.createElement('canvas');
    canvas.width = 1280;
    canvas.height = 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not initialize canvas context for PowerPoint rendering.');

    // Clean slide background
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Top accent bar
    ctx.fillStyle = '#142B50';
    ctx.fillRect(0, 0, canvas.width, 96);
    ctx.fillStyle = '#D4AF37';
    ctx.fillRect(0, 96, canvas.width, 4);

    // Slide title in header
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 34px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    const titleText =
      slide.title.length > 62 ? `${slide.title.slice(0, 59)}...` : slide.title;
    ctx.fillText(titleText, 56, 60);

    // Layout: side-by-side if slide has embedded images, full width otherwise
    const hasImages = slide.images.length > 0;
    const textMaxWidth = hasImages ? 580 : 1140;
    let cursorY = 160;

    ctx.fillStyle = '#1E293B';
    ctx.font = '24px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

    if (slide.bodyParagraphs.length === 0 && !hasImages) {
      ctx.fillStyle = '#64748B';
      ctx.fillText('(Title / graphic-only slide)', 64, cursorY);
    } else {
      for (const para of slide.bodyParagraphs) {
        if (cursorY > 650) break;
        const wrapped = wrapSlideText(ctx, `• ${para}`, textMaxWidth);
        for (const line of wrapped) {
          if (cursorY > 650) break;
          ctx.fillText(line, 64, cursorY);
          cursorY += 34;
        }
        cursorY += 10;
      }
    }

    if (hasImages) {
      const media = slide.images[0];
      const img = await new Promise<HTMLImageElement | null>((resolve) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => resolve(null);
        el.src = media.dataUrl;
      });
      if (img && img.width && img.height) {
        const boxX = slide.bodyParagraphs.length > 0 ? 680 : 140;
        const boxW = slide.bodyParagraphs.length > 0 ? 540 : 1000;
        const boxH = 500;
        const aspect = img.width / img.height;
        let drawW = boxW;
        let drawH = drawW / aspect;
        if (drawH > boxH) {
          drawH = boxH;
          drawW = drawH * aspect;
        }
        const drawX = boxX + (boxW - drawW) / 2;
        const drawY = 140 + (boxH - drawH) / 2;
        ctx.drawImage(img, drawX, drawY, drawW, drawH);
      }
    }

    // Slide footer
    ctx.fillStyle = '#64748B';
    ctx.font = '16px sans-serif';
    ctx.fillText(
      `${baseName} • Slide ${slide.slideNumber} of ${slides.length}`,
      56,
      canvas.height - 24
    );

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => {
        if (!b) reject(new Error(`Failed to render slide ${slide.slideNumber}.`));
        else resolve(b);
      }, 'image/png');
    });

    const url = URL.createObjectURL(blob);
    results.push({
      id: `${slide.slideNumber}-${Math.random().toString(36).substring(2, 9)}`,
      originalName: file.name,
      name: `${baseName}-slide-${slide.slideNumber}.png`,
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
 * Converts a PowerPoint (.pptx) presentation into a landscape PDF deck matching slides 1:1.
 */
export async function convertPptxToPdf(
  file: File
): Promise<{ blob: Blob; url: string; filename: string; pageCount: number }> {
  const slideImages = await renderPptxToImages(file);
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: [254, 142.875], // Exact 16:9 widescreen dimensions in mm (10in x 5.625in)
  });

  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();

  for (let i = 0; i < slideImages.length; i++) {
    if (i > 0) doc.addPage();
    const imgUrl = slideImages[i].url;
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Failed to load rendered slide ${i + 1}.`));
      el.src = imgUrl;
    });
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    doc.addImage(canvas.toDataURL('image/jpeg', 0.94), 'JPEG', 0, 0, pageW, pageH);
    URL.revokeObjectURL(slideImages[i].url);
  }

  const blob = doc.output('blob');
  const url = URL.createObjectURL(blob);
  return {
    blob,
    url,
    filename: `${file.name.replace(/\.[^/.]+$/, '')}.pdf`,
    pageCount: slideImages.length,
  };
}

/**
 * Creates a real Microsoft PowerPoint (.pptx) presentation from image files
 */
export async function imagesToPptx(
  files: File[],
  presentationTitle = 'HPS Tools Presentation'
): Promise<{ blob: Blob; url: string; filename: string }> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pres = new (pptxgen as any)();

  pres.layout = 'LAYOUT_16x9';
  pres.title = presentationTitle;

  const titleSlide = pres.addSlide();
  titleSlide.background = { color: '142B50' };
  titleSlide.addText(presentationTitle, {
    x: 0.8,
    y: 2.2,
    w: '80%',
    h: 1.5,
    fontSize: 36,
    bold: true,
    color: 'D4AF37',
  });
  titleSlide.addText(`Assembled with HPS Tools • ${files.length} Slides`, {
    x: 0.8,
    y: 3.8,
    w: '80%',
    h: 0.8,
    fontSize: 16,
    color: 'FFFFFF',
  });

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const slide = pres.addSlide();
    slide.background = { color: 'F8FAFC' };

    slide.addText(`Slide ${i + 1}: ${file.name}`, {
      x: 0.8,
      y: 0.4,
      w: '85%',
      h: 0.6,
      fontSize: 18,
      bold: true,
      color: '142B50',
    });

    const img = await loadImageElement(file);
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth || img.width;
    canvas.height = img.naturalHeight || img.height;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.92);

      const aspect = img.width / img.height;
      let w = 8;
      let h = w / aspect;
      if (h > 4) {
        h = 4;
        w = h * aspect;
      }
      const x = (10 - w) / 2;
      const y = 1.2 + (4 - h) / 2;

      slide.addImage({
        data: dataUrl,
        x,
        y,
        w,
        h,
      });
    }
  }

  const output = await pres.write({ outputType: 'blob' });
  const blob = output as Blob;
  const url = URL.createObjectURL(blob);
  const filename =
    files.length === 1
      ? `${files[0].name.replace(/\.[^/.]+$/, '')}.pptx`
      : 'hps-presentation.pptx';

  return { blob, url, filename };
}
