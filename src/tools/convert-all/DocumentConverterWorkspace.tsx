import React, { useState, useRef, useEffect } from 'react';
import { WorkspaceShell } from '../../components/layout/WorkspaceShell';
import { Icon } from '../../components/common/Icon';
import {
  convertImage,
  createZipArchive,
  triggerDownload,
  ConvertedFileItem,
} from '../../services/conversion/imageService';
import {
  imagesToPdf,
  renderPdfPages,
  extractPdfText,
} from '../../services/conversion/pdfService';
import {
  imagesToDocx,
  createDocxFromPdfPages,
  renderDocxToImages,
  convertDocxToPdf,
} from '../../services/conversion/docxService';
import {
  imagesToPptx,
  renderPptxToImages,
  convertPptxToPdf,
} from '../../services/conversion/pptxService';

export interface ConverterToolConfig {
  toolId: string;
  title: string;
  description: string;
  category: 'PDF Tools' | 'Document Tools' | 'PowerPoint Tools' | 'Image Tools' | 'Convert All';
  iconName: string;
  acceptedFileTypes: string;
  acceptedExtensionsLabel: string;
  allowMultiple: boolean;
  outputFormatLabel: string;
  defaultOutputFilename: string;
  convertType:
    | 'image-to-pdf'
    | 'pdf-to-image'
    | 'image-to-docx'
    | 'docx-to-image'
    | 'word-to-image'
    | 'image-to-word'
    | 'pdf-to-docx'
    | 'docx-to-pdf'
    | 'word-to-pdf'
    | 'image-to-pptx'
    | 'pdf-to-pptx'
    | 'pptx-to-pdf'
    | 'pptx-to-image'
    | 'jpg-to-png'
    | 'png-to-jpg';
}

interface DocumentConverterWorkspaceProps {
  config: ConverterToolConfig;
  onNavigate: (path: string) => void;
}

function isFileValidForTool(file: File, convertType: ConverterToolConfig['convertType']): string | null {
  const lower = file.name.toLowerCase();
  const mime = (file.type || '').toLowerCase();

  if (file.size === 0) {
    return `File "${file.name}" is empty (0 bytes).`;
  }
  if (file.size > 50 * 1024 * 1024) {
    return `File "${file.name}" exceeds the 50 MB limit.`;
  }

  if (convertType === 'pdf-to-image' || convertType === 'pdf-to-docx' || convertType === 'pdf-to-pptx') {
    if (!lower.endsWith('.pdf') && !mime.includes('pdf')) {
      return `"${file.name}" is not a PDF file. Please upload a .pdf document.`;
    }
  } else if (convertType === 'word-to-image' || convertType === 'docx-to-image' || convertType === 'word-to-pdf' || convertType === 'docx-to-pdf') {
    if (!lower.endsWith('.docx') && !mime.includes('wordprocessingml')) {
      return `"${file.name}" is not a .docx document. Please upload a Microsoft Word (.docx) file.`;
    }
  } else if (convertType === 'pptx-to-image' || convertType === 'pptx-to-pdf') {
    if (!lower.endsWith('.pptx') && !mime.includes('presentationml')) {
      return `"${file.name}" is not a .pptx presentation. Please upload a PowerPoint (.pptx) file.`;
    }
  } else if (convertType === 'jpg-to-png') {
    if (!lower.endsWith('.jpg') && !lower.endsWith('.jpeg') && !mime.includes('jpeg')) {
      return `"${file.name}" is not a JPG/JPEG image.`;
    }
  } else if (convertType === 'png-to-jpg') {
    if (!lower.endsWith('.png') && !mime.includes('png')) {
      return `"${file.name}" is not a PNG image.`;
    }
  } else {
    // image-to-pdf / image-to-word / image-to-docx / image-to-pptx
    const validImgExt = /\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(lower);
    if (!mime.startsWith('image/') && !validImgExt) {
      return `"${file.name}" is not a supported image format.`;
    }
  }
  return null;
}

export const DocumentConverterWorkspace: React.FC<DocumentConverterWorkspaceProps> = ({
  config,
  onNavigate,
}) => {
  const [files, setFiles] = useState<File[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Results
  const [singleResult, setSingleResult] = useState<{
    blob: Blob;
    url: string;
    filename: string;
  } | null>(null);

  const [multiResults, setMultiResults] = useState<ConvertedFileItem[]>([]);
  const [zipResult, setZipResult] = useState<{ url: string; filename: string } | null>(null);

  // Optional settings
  const [pdfOrientation, setPdfOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [imageQuality, setImageQuality] = useState<number>(0.92);
  const [documentTitle, setDocumentTitle] = useState('HPS Converted Document');

  const fileInputRef = useRef<HTMLInputElement>(null);

  const revokeCurrentUrls = () => {
    if (singleResult?.url) URL.revokeObjectURL(singleResult.url);
    if (zipResult?.url) URL.revokeObjectURL(zipResult.url);
    multiResults.forEach((item) => {
      if (item.url) URL.revokeObjectURL(item.url);
    });
  };

  useEffect(() => {
    return () => {
      revokeCurrentUrls();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Reset workspace cleanly when navigating between different converter routes
  useEffect(() => {
    revokeCurrentUrls();
    setFiles([]);
    setSingleResult(null);
    setMultiResults([]);
    setZipResult(null);
    setStatusMessage(null);
    setErrorMessage(null);
    setProgress(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.toolId]);

  const handleAddFiles = (newFiles: FileList | null) => {
    if (!newFiles || newFiles.length === 0) return;
    setErrorMessage(null);

    const validFiles: File[] = [];
    const errors: string[] = [];
    for (let i = 0; i < newFiles.length; i++) {
      const file = newFiles[i];
      const err = isFileValidForTool(file, config.convertType);
      if (err) {
        errors.push(err);
        continue;
      }
      validFiles.push(file);
    }

    if (errors.length > 0) {
      setErrorMessage(errors[0]);
    }

    if (validFiles.length > 0) {
      revokeCurrentUrls();
      setSingleResult(null);
      setMultiResults([]);
      setZipResult(null);
      setStatusMessage(null);
      if (config.allowMultiple) {
        setFiles((prev) => [...prev, ...validFiles]);
      } else {
        setFiles(validFiles.slice(0, 1));
      }
    }

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleRemoveFile = (index: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== index));
    if (files.length <= 1) {
      revokeCurrentUrls();
      setSingleResult(null);
      setMultiResults([]);
      setZipResult(null);
    }
  };

  const handleClearAll = () => {
    revokeCurrentUrls();
    setFiles([]);
    setSingleResult(null);
    setMultiResults([]);
    setZipResult(null);
    setStatusMessage(null);
    setErrorMessage(null);
    setProgress(0);
  };

  const handleMoveFile = (index: number, direction: 'up' | 'down') => {
    if (
      (direction === 'up' && index === 0) ||
      (direction === 'down' && index === files.length - 1)
    ) {
      return;
    }
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    const reordered = [...files];
    const item = reordered.splice(index, 1)[0];
    reordered.splice(targetIndex, 0, item);
    setFiles(reordered);
  };

  const handleConvert = async () => {
    if (files.length === 0) {
      setErrorMessage('Please upload at least one valid file to convert.');
      return;
    }

    revokeCurrentUrls();
    setProcessing(true);
    setProgress(15);
    setStatusMessage('Reading files & initializing client conversion engine...');
    setErrorMessage(null);
    setSingleResult(null);
    setMultiResults([]);
    setZipResult(null);

    try {
      const type = config.convertType;

      if (type === 'image-to-pdf') {
        setProgress(45);
        setStatusMessage('Assembling high-resolution PDF pages...');
        const res = await imagesToPdf(files, {
          orientation: pdfOrientation,
          pageSize: 'a4',
          margin: 10,
        });
        setProgress(100);
        setSingleResult(res);
        setStatusMessage(`PDF successfully generated (${res.pageCount} page${res.pageCount > 1 ? 's' : ''})!`);
      } else if (type === 'image-to-docx' || type === 'image-to-word') {
        setProgress(50);
        setStatusMessage('Formatting Word .docx package with embedded images...');
        const res = await imagesToDocx(files, documentTitle);
        setProgress(100);
        setSingleResult(res);
        setStatusMessage('Word (.docx) document created!');
      } else if (type === 'image-to-pptx') {
        setProgress(50);
        setStatusMessage('Building PowerPoint presentation slides...');
        const res = await imagesToPptx(files, documentTitle);
        setProgress(100);
        setSingleResult(res);
        setStatusMessage('PowerPoint presentation (.pptx) created!');
      } else if (type === 'jpg-to-png') {
        setProgress(40);
        setStatusMessage('Converting JPEG files to lossless PNG...');
        const convertedItems: ConvertedFileItem[] = [];
        for (let i = 0; i < files.length; i++) {
          const item = await convertImage(files[i], {
            format: 'image/png',
          });
          convertedItems.push(item);
          setProgress(40 + Math.round(((i + 1) / files.length) * 45));
        }
        setMultiResults(convertedItems);
        if (convertedItems.length > 1) {
          const zip = await createZipArchive(
            convertedItems.map((c) => ({ name: c.name, blob: c.blob })),
            'hps-converted-png-images.zip'
          );
          setZipResult({ url: zip.url, filename: zip.name });
        }
        setProgress(100);
        setStatusMessage(`Successfully converted ${convertedItems.length} image(s) to PNG!`);
      } else if (type === 'png-to-jpg') {
        setProgress(40);
        setStatusMessage('Compressing PNG files to JPEG with white backing...');
        const convertedItems: ConvertedFileItem[] = [];
        for (let i = 0; i < files.length; i++) {
          const item = await convertImage(files[i], {
            format: 'image/jpeg',
            quality: imageQuality,
            fillBackground: '#FFFFFF',
          });
          convertedItems.push(item);
          setProgress(40 + Math.round(((i + 1) / files.length) * 45));
        }
        setMultiResults(convertedItems);
        if (convertedItems.length > 1) {
          const zip = await createZipArchive(
            convertedItems.map((c) => ({ name: c.name, blob: c.blob })),
            'hps-converted-jpg-images.zip'
          );
          setZipResult({ url: zip.url, filename: zip.name });
        }
        setProgress(100);
        setStatusMessage(`Successfully converted ${convertedItems.length} image(s) to JPG!`);
      } else if (type === 'pdf-to-image') {
        setProgress(40);
        setStatusMessage('Rendering PDF pages at high resolution...');
        const extracted = await renderPdfPages(files[0]);
        setMultiResults(extracted);
        if (extracted.length > 1) {
          const zip = await createZipArchive(
            extracted.map((c) => ({ name: c.name, blob: c.blob })),
            `${files[0].name.replace(/\.[^/.]+$/, '')}-pages.zip`
          );
          setZipResult({ url: zip.url, filename: zip.name });
        }
        setProgress(100);
        setStatusMessage(`Successfully rendered ${extracted.length} PDF page${extracted.length > 1 ? 's' : ''} to PNG!`);
      } else if (type === 'word-to-image' || type === 'docx-to-image') {
        setProgress(45);
        setStatusMessage('Parsing Word (.docx) document and rendering pages to PNG...');
        const extracted = await renderDocxToImages(files[0]);
        setMultiResults(extracted);
        if (extracted.length > 1) {
          const zip = await createZipArchive(
            extracted.map((c) => ({ name: c.name, blob: c.blob })),
            `${files[0].name.replace(/\.[^/.]+$/, '')}-word-pages.zip`
          );
          setZipResult({ url: zip.url, filename: zip.name });
        }
        setProgress(100);
        setStatusMessage(`Rendered ${extracted.length} Word page${extracted.length > 1 ? 's' : ''} as PNG!`);
      } else if (type === 'pptx-to-image') {
        setProgress(45);
        setStatusMessage('Extracting PowerPoint (.pptx) slides and rendering 16:9 PNG graphics...');
        const extracted = await renderPptxToImages(files[0]);
        setMultiResults(extracted);
        if (extracted.length > 1) {
          const zip = await createZipArchive(
            extracted.map((c) => ({ name: c.name, blob: c.blob })),
            `${files[0].name.replace(/\.[^/.]+$/, '')}-slides.zip`
          );
          setZipResult({ url: zip.url, filename: zip.name });
        }
        setProgress(100);
        setStatusMessage(`Extracted ${extracted.length} PowerPoint slide${extracted.length > 1 ? 's' : ''} as PNG!`);
      } else if (type === 'pdf-to-docx') {
        setProgress(40);
        setStatusMessage('Extracting text content from PDF pages...');
        const extracted = await extractPdfText(files[0]);
        setProgress(75);
        setStatusMessage('Packaging extracted text into Microsoft Word (.docx)...');
        const res = await createDocxFromPdfPages(
          files[0].name.replace(/\.[^/.]+$/, ''),
          extracted.pages
        );
        setProgress(100);
        setSingleResult(res);
        setStatusMessage(`Word document generated from ${extracted.pageCount} PDF page(s)!`);
      } else if (type === 'pdf-to-pptx') {
        setProgress(40);
        setStatusMessage('Rendering PDF pages and compiling PowerPoint (.pptx) slides...');
        const pages = await renderPdfPages(files[0]);
        setProgress(75);
        const pageFiles = pages.map(
          (p) => new File([p.blob], p.name, { type: 'image/png' })
        );
        const res = await imagesToPptx(pageFiles, files[0].name.replace(/\.[^/.]+$/, ''));
        pages.forEach((p) => URL.revokeObjectURL(p.url));
        setProgress(100);
        setSingleResult(res);
        setStatusMessage(`PowerPoint presentation (.pptx) built from ${pages.length} PDF page(s)!`);
      } else if (type === 'word-to-pdf' || type === 'docx-to-pdf') {
        setProgress(50);
        setStatusMessage('Formatting Word (.docx) document into printable PDF...');
        const res = await convertDocxToPdf(files[0]);
        setProgress(100);
        setSingleResult(res);
        setStatusMessage(`Word document converted to PDF (${res.pageCount} page${res.pageCount > 1 ? 's' : ''})!`);
      } else if (type === 'pptx-to-pdf') {
        setProgress(50);
        setStatusMessage('Rendering slides into a widescreen PDF deck...');
        const res = await convertPptxToPdf(files[0]);
        setProgress(100);
        setSingleResult(res);
        setStatusMessage(`PowerPoint presentation converted to PDF (${res.pageCount} slide${res.pageCount > 1 ? 's' : ''})!`);
      }
    } catch (err) {
      console.error(err);
      setErrorMessage(`Conversion failed: ${(err as Error).message}`);
    } finally {
      setProcessing(false);
    }
  };

  return (
    <WorkspaceShell
      toolId={config.toolId}
      title={config.title}
      description={config.description}
      category={config.category}
      iconName={config.iconName}
      onNavigate={onNavigate}
    >
      <div className="space-y-6 max-w-4xl mx-auto">
        {/* Upload Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            handleAddFiles(e.dataTransfer.files);
          }}
          className={`p-8 rounded-2xl border-2 border-dashed transition-all text-center flex flex-col items-center justify-center cursor-pointer ${
            isDragging
              ? 'border-hps-primary bg-hps-primary/10'
              : 'border-hps-border bg-hps-surface hover:border-hps-primary/50 hover:bg-hps-bg/50'
          }`}
          onClick={() => fileInputRef.current?.click()}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept={config.acceptedFileTypes}
            multiple={config.allowMultiple}
            onChange={(e) => handleAddFiles(e.target.files)}
            className="hidden"
          />

          <div className="p-4 rounded-2xl bg-hps-primary/10 text-hps-primary mb-3">
            <Icon name={config.iconName} size={32} />
          </div>

          <p className="text-sm font-bold text-hps-text">
            Drag & drop your files here, or <span className="text-hps-primary underline">browse</span>
          </p>
          <p className="text-xs text-hps-muted mt-1">
            Accepts {config.acceptedExtensionsLabel} {config.allowMultiple ? '(Multiple files supported)' : '(Single file)'}
          </p>
        </div>

        {/* Selected Files List & Settings */}
        {files.length > 0 && (
          <div className="p-6 rounded-2xl border border-hps-border bg-hps-surface shadow-xs space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-hps-border">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-hps-text">
                  Selected Files ({files.length})
                </span>
                <span className="text-xs text-hps-muted">
                  • Total: {(files.reduce((a, b) => a + b.size, 0) / 1024 / 1024).toFixed(2)} MB
                </span>
              </div>
              <button
                onClick={handleClearAll}
                className="text-xs text-rose-500 hover:underline flex items-center gap-1 font-semibold"
              >
                <Icon name="Trash2" size={13} />
                <span>Clear All</span>
              </button>
            </div>

            {/* List */}
            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {files.map((file, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-xl border border-hps-border bg-hps-bg flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 overflow-hidden">
                    <span className="w-6 h-6 rounded-full bg-hps-surface border border-hps-border text-[11px] font-bold text-hps-muted flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <div className="truncate">
                      <p className="text-xs font-bold text-hps-text truncate">{file.name}</p>
                      <p className="text-[10px] text-hps-muted">
                        {(file.size / 1024).toFixed(1)} KB • {file.type || 'Document'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {config.allowMultiple && files.length > 1 && (
                      <>
                        <button
                          onClick={() => handleMoveFile(idx, 'up')}
                          disabled={idx === 0}
                          className="p-1 rounded hover:bg-hps-surface text-hps-muted disabled:opacity-30"
                          title="Move up in order"
                        >
                          <Icon name="ArrowUp" size={13} />
                        </button>
                        <button
                          onClick={() => handleMoveFile(idx, 'down')}
                          disabled={idx === files.length - 1}
                          className="p-1 rounded hover:bg-hps-surface text-hps-muted disabled:opacity-30"
                          title="Move down in order"
                        >
                          <Icon name="ArrowDown" size={13} />
                        </button>
                      </>
                    )}
                    <button
                      onClick={() => handleRemoveFile(idx)}
                      className="p-1 rounded hover:bg-rose-100 text-hps-muted hover:text-rose-600 transition-colors"
                      title="Remove file"
                    >
                      <Icon name="X" size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Contextual Options */}
            {config.convertType === 'image-to-pdf' && (
              <div className="p-4 rounded-xl border border-hps-border bg-hps-bg flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs font-bold text-hps-text">PDF Page Orientation:</span>
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => setPdfOrientation('portrait')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                      pdfOrientation === 'portrait'
                        ? 'border-hps-primary bg-hps-primary text-white'
                        : 'border-hps-border bg-hps-surface text-hps-muted'
                    }`}
                  >
                    Portrait (Vertical)
                  </button>
                  <button
                    onClick={() => setPdfOrientation('landscape')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                      pdfOrientation === 'landscape'
                        ? 'border-hps-primary bg-hps-primary text-white'
                        : 'border-hps-border bg-hps-surface text-hps-muted'
                    }`}
                  >
                    Landscape (Horizontal)
                  </button>
                </div>
              </div>
            )}

            {(config.convertType === 'image-to-docx' || config.convertType === 'image-to-word' || config.convertType === 'image-to-pptx') && (
              <div className="p-4 rounded-xl border border-hps-border bg-hps-bg space-y-1.5">
                <label className="text-xs font-bold text-hps-text block">Document Title</label>
                <input
                  type="text"
                  value={documentTitle}
                  onChange={(e) => setDocumentTitle(e.target.value)}
                  className="w-full p-2 rounded-lg border border-hps-border bg-hps-surface text-xs font-semibold text-hps-text"
                />
              </div>
            )}

            {config.convertType === 'png-to-jpg' && (
              <div className="p-4 rounded-xl border border-hps-border bg-hps-bg flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs font-bold text-hps-text">JPEG Compression Quality:</span>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={0.4}
                    max={1.0}
                    step={0.05}
                    value={imageQuality}
                    onChange={(e) => setImageQuality(parseFloat(e.target.value))}
                    className="accent-hps-primary cursor-pointer w-32"
                  />
                  <span className="text-xs font-mono font-bold text-hps-primary">
                    {(imageQuality * 100).toFixed(0)}%
                  </span>
                </div>
              </div>
            )}

            {/* Action Bar */}
            <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-hps-muted">
                Ready to compile to {config.outputFormatLabel}
              </span>
              <button
                onClick={handleConvert}
                disabled={processing}
                className="px-5 py-2.5 rounded-xl font-bold text-xs text-white shadow-xs flex items-center gap-2 hover:opacity-90 disabled:opacity-40 transition-all cursor-pointer"
                style={{ backgroundColor: 'var(--hps-primary)' }}
              >
                {processing ? (
                  <>
                    <Icon name="Loader2" size={16} className="animate-spin" />
                    <span>Processing ({progress}%)...</span>
                  </>
                ) : (
                  <>
                    <Icon name="RefreshCw" size={16} />
                    <span>Convert to {config.outputFormatLabel}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* Status / Error feedback */}
        {statusMessage && (
          <div className="p-4 rounded-xl border border-emerald-500/30 bg-emerald-50/60 dark:bg-emerald-950/20 text-xs font-semibold text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
            <Icon name="CheckCircle2" size={16} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>{statusMessage}</span>
          </div>
        )}

        {errorMessage && (
          <div className="p-4 rounded-xl border border-rose-500/30 bg-rose-50 dark:bg-rose-950/20 text-xs font-semibold text-rose-600 dark:text-rose-400 flex items-center gap-2">
            <Icon name="AlertCircle" size={16} className="shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Results Area */}
        {singleResult && (
          <div className="p-6 rounded-2xl border border-hps-border bg-hps-surface shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-hps-border">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-lg bg-hps-primary/10 text-hps-primary">
                  <Icon name="FileCheck" size={18} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-hps-text">{singleResult.filename}</h3>
                  <p className="text-xs text-hps-muted">
                    {(singleResult.blob.size / 1024).toFixed(1)} KB • Ready for instant download
                  </p>
                </div>
              </div>
              <button
                onClick={() => triggerDownload(singleResult.url, singleResult.filename)}
                className="px-5 py-2 rounded-xl text-xs font-bold text-white shadow-xs flex items-center gap-2 hover:opacity-90"
                style={{ backgroundColor: 'var(--hps-primary)' }}
              >
                <Icon name="Download" size={15} />
                <span>Download File</span>
              </button>
            </div>
          </div>
        )}

        {/* Multi-file Results */}
        {multiResults.length > 0 && (
          <div className="p-6 rounded-2xl border border-hps-border bg-hps-surface shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-hps-border">
              <div>
                <h3 className="text-sm font-bold text-hps-text">
                  Generated Files ({multiResults.length})
                </h3>
                <p className="text-xs text-hps-muted">
                  Download files individually or all at once in a ZIP archive
                </p>
              </div>

              {zipResult && (
                <button
                  onClick={() => triggerDownload(zipResult.url, zipResult.filename)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-white shadow-xs flex items-center gap-2 hover:opacity-90"
                  style={{ backgroundColor: 'var(--hps-accent)', color: '#142B50' }}
                >
                  <Icon name="Archive" size={15} />
                  <span>Download All as ZIP</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {multiResults.map((item) => (
                <div
                  key={item.id}
                  className="p-3 rounded-xl border border-hps-border bg-hps-bg flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 overflow-hidden">
                    <img
                      src={item.url}
                      alt={item.name}
                      className="w-10 h-10 object-cover rounded-lg border border-hps-border shrink-0 bg-white"
                    />
                    <div className="truncate">
                      <p className="text-xs font-bold text-hps-text truncate">{item.name}</p>
                      <p className="text-[10px] text-hps-muted">
                        {(item.size / 1024).toFixed(1)} KB • {item.width}×{item.height}px
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => triggerDownload(item.url, item.name)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-hps-border bg-hps-surface hover:bg-hps-primary hover:text-white text-hps-primary shrink-0 transition-colors text-[11px] font-bold cursor-pointer"
                    title={`Download ${item.name}`}
                    aria-label={`Download ${item.name}`}
                  >
                    <Icon name="Download" size={14} />
                    <span>Download</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Privacy badge */}
        <div className="p-4 rounded-xl border border-hps-border bg-hps-bg text-xs text-hps-muted flex items-start gap-3">
          <Icon name="Lock" size={16} className="text-hps-accent mt-0.5 shrink-0" />
          <p>
            <strong>100% Client-Side Privacy:</strong> All conversions execute directly inside your browser memory using WebAssembly and HTML5 APIs. No files are ever sent to external cloud servers.
          </p>
        </div>
      </div>
    </WorkspaceShell>
  );
};
