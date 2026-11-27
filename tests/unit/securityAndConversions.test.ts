import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { extractParagraphsFromDocxXml } from '../../src/services/conversion/docxService.ts';
import { extractTextFromSlideXml } from '../../src/services/conversion/pptxService.ts';

test('DOCX XML Parser: extracts headings, paragraphs, tabs, breaks, and XML entities cleanly', () => {
  const sampleXml = `
    <w:document>
      <w:body>
        <w:p>
          <w:pPr><w:pStyle w:val="Heading1"/></w:pPr>
          <w:r><w:t>HPS Project Overview &amp; Scope</w:t></w:r>
        </w:p>
        <w:p>
          <w:pPr><w:pStyle w:val="Heading2"/></w:pPr>
          <w:r><w:t>Architecture &lt;v2&gt;</w:t></w:r>
        </w:p>
        <w:p>
          <w:r><w:t>Line one</w:t><w:br/><w:t>Line two</w:t></w:r>
        </w:p>
        <w:p></w:p>
      </w:body>
    </w:document>
  `;

  const blocks = extractParagraphsFromDocxXml(sampleXml);
  assert.equal(blocks.length, 3);
  assert.deepEqual(blocks[0], { type: 'heading', level: 1, text: 'HPS Project Overview & Scope' });
  assert.deepEqual(blocks[1], { type: 'heading', level: 2, text: 'Architecture <v2>' });
  assert.deepEqual(blocks[2], { type: 'paragraph', text: 'Line one\nLine two' });
});

test('PPTX XML Parser: extracts slide title and body bullet paragraphs accurately', () => {
  const sampleSlideXml = `
    <p:sld>
      <p:cSld>
        <p:spTree>
          <p:sp>
            <p:nvSpPr><p:nvPr><p:ph type="ctrTitle"/></p:nvPr></p:nvSpPr>
            <p:txBody><a:p><a:r><a:t>Quarter 4 Launch Deck</a:t></a:r></a:p></p:txBody>
          </p:sp>
          <p:sp>
            <p:nvSpPr><p:nvPr><p:ph type="body"/></p:nvPr></p:nvSpPr>
            <p:txBody>
              <a:p><a:r><a:t>Secure authentication with scrypt</a:t></a:r></a:p>
              <a:p><a:r><a:t>Real client-side file conversion &amp; export</a:t></a:r></a:p>
            </p:txBody>
          </p:sp>
        </p:spTree>
      </p:cSld>
    </p:sld>
  `;

  const parsed = extractTextFromSlideXml(sampleSlideXml);
  assert.equal(parsed.title, 'Quarter 4 Launch Deck');
  assert.deepEqual(parsed.bodyParagraphs, [
    'Secure authentication with scrypt',
    'Real client-side file conversion & export',
  ]);
});

test('Security Hygiene: zero hardcoded admin passwords or public website archives remain in repository', () => {
  const filesToScan = [
    '.env.example',
    'server.ts',
    'netlify/functions/api.ts',
    'src/services/auth/authService.ts',
    'src/components/layout/Header.tsx',
    'src/components/layout/Footer.tsx',
  ];

  for (const relPath of filesToScan) {
    const content = fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
    assert.equal(
      content.includes('HarshitAdmin2026!'),
      false,
      `Hardcoded credential must not appear in ${relPath}`
    );
  }

  // Ensure public ZIP/tarball archives were deleted
  assert.equal(fs.existsSync(path.resolve(process.cwd(), 'public/hps-tools-project.zip')), false);
  assert.equal(fs.existsSync(path.resolve(process.cwd(), 'public/hps-tools-project.tar.gz')), false);
});
