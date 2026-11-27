# HPS Tools — Complete Tool Catalog & Extension Guide

HPS Tools provides **22 production utilities** organized into 9 categories. All 22 tools process calculations, documents, and images directly inside the user's browser with zero uploaded file transfers to remote servers.

---

## 1. Directory of All 22 Tools

### Everyday Tools
1. **Smart Calculator** (`/tools/calculator`)
   - **Path**: `src/tools/calculator/CalculatorTool.tsx`
   - **Engine**: `src/utils/calculator.ts`
   - **Features**: Recursive-descent arithmetic parser enforcing operator precedence (`*`, `/` before `+`, `-`), nested parentheses, percentage operator support, keyboard input handler (ignoring shortcuts when focus is inside external modal/input fields), division-by-zero protection, calculation history, and click-to-copy.

2. **Secure Password Generator** (`/tools/password-generator`)
   - **Path**: `src/tools/password-generator/PasswordGeneratorTool.tsx`
   - **Engine**: `src/utils/password.ts`
   - **Features**: Cryptographically unbiased randomness via `crypto.getRandomValues()`, configurable length (6–64), toggles for uppercase, lowercase, digits, and symbols, ambiguous character exclusion (`l`, `1`, `O`, `0`, `I`), entropy bit/strength rating, and one-click copy.

3. **Live Word & Text Counter** (`/tools/word-counter`)
   - **Path**: `src/tools/word-counter/WordCounterTool.tsx`
   - **Engine**: `src/utils/text.ts`
   - **Features**: Real-time word count, character count with and without spaces, sentence segmentation count, paragraph count, reading time estimate (~200 wpm), speaking time estimate (~130 wpm), and clear/copy actions.

4. **Universal Unit Converter** (`/tools/unit-converter`)
   - **Path**: `src/tools/unit-converter/UnitConverterTool.tsx`
   - **Engine**: `src/utils/converter.ts`
   - **Features**: Instant bidirectional conversion across 6 measurement categories: Length, Area (sq m, sq km, sq ft, acres, hectares), Weight & Mass, Temperature (Celsius, Fahrenheit, Kelvin), Volume, and Speed.

### Date & Time Tools
5. **Date of Birth Calculator** (`/tools/dob-calculator` & alias `/tools/date-of-birth-calculator`)
   - **Path**: `src/tools/dob-calculator/DobCalculatorTool.tsx`
   - **Engine**: `src/utils/dob.ts`
   - **Features**: Exact age in years, months, and days accounting for variable month lengths and leap years, birth day of week, next birthday countdown, total months/weeks/days/hours lived, and leap years experienced.

### Financial Calculators
6. **Loan & Mortgage Calculator** (`/tools/loan-calculator`)
   - **Path**: `src/tools/loan-calculator/LoanCalculatorTool.tsx`
   - **Engine**: `src/utils/loan.ts`
   - **Features**: Standard amortized monthly EMI computation with 0% APR edge-case handling, extra monthly payment payoff simulation, interest-saved calculation, visual breakdown, and full month-by-month amortization schedule.

### Photo & Image Tools
7. **Passport Photo Maker** (`/tools/passport-photo-maker`)
   - **Path**: `src/tools/passport-photo-maker/PassportPhotoTool.tsx`
   - **Engine**: `src/services/image/passportService.ts` + `jspdf`
   - **Features**: Biometric size presets (35×45 mm EU/UK/India/Australia, 2×2 in / 50.8×50.8 mm US/OCI, 33×48 mm China, Custom mm), 150/300/600 DPI selection, zoom/pan/tilt controls, background fill options, single JPG/PNG export, and 4×6 inch printable multi-copy JPEG & PDF sheet output.

8. **Precision Image Resizer** (`/tools/image-resizer`)
   - **Path**: `src/tools/image-resizer/ImageResizerTool.tsx`
   - **Engine**: `src/services/image/resizerService.ts`
   - **Features**: Multi-unit sizing (`px`, `mm`, `cm`, `in`) with DPI calculation (72/150/300/600), proportional aspect-ratio lock, JPEG/WebP quality control, PNG/JPEG/WebP format export, file validation (<=20MB, non-empty, valid image decode), and object URL cleanup.

9. **Image Background Colour Changer** (`/tools/image-background-changer` & `/tools/background-changer`)
   - **Path**: `src/tools/image-background-changer/ImageBackgroundChangerTool.tsx`
   - **Engine**: `src/services/image/backgroundRemovalService.ts`
   - **Features**: Edge-aware border flood-fill (`Smart Border Fill`) and `Global Chroma Match` segmentation using perceptual Redmean color distance (`colorDistance`), 15 preset studio colors (including Transparent alpha PNG), custom hex color picker, canvas Eyedropper tool, Color Tolerance (5–90%) and Edge Feathering (0–8 px) sliders, Edited / Split / Original views, and lossless PNG + solid JPG downloads.

### Convert All & Document / Format Converters
10. **Convert All — Hub** (`/tools/convert-all`)
    - **Path**: `src/tools/convert-all/ConvertAllHub.tsx`
    - **Features**: Unified matrix launching all 12 dedicated document and image converters with format cards and quick routing.

11. **Image to PDF Converter** (`/tools/image-to-pdf`)
    - **Engine**: `jspdf` via `src/services/conversion/pdfService.ts`
    - **Features**: Compiles single or multiple JPG/PNG/WebP images into an A4 portrait PDF with aspect-preserving margins.

12. **PDF to Image Extractor** (`/tools/pdf-to-image`)
    - **Engine**: `pdfjs-dist` (`pdf.worker.min.mjs`) via `src/services/conversion/pdfService.ts`
    - **Features**: Renders every page of an uploaded PDF onto an HTML5 Canvas at high scale and outputs downloadable PNG page images.

13. **PDF to Word (DOCX)** (`/tools/pdf-to-word`)
    - **Engine**: `pdfjs-dist` + `docx` via `src/services/conversion/docxService.ts`
    - **Features**: Extracts text items grouped by Y-coordinate lines from each PDF page and packages structured `.docx` paragraphs and page breaks.

14. **Word (DOCX) to PDF** (`/tools/word-to-pdf`)
    - **Engine**: `jszip` + `jspdf` via `src/services/conversion/docxService.ts` + `pdfService.ts`
    - **Features**: Parses `word/document.xml` from `.docx` archives (decoding XML entities, headings, tabs, breaks) and lays out wrapped printable A4 PDF pages.

15. **Image to Word (DOCX)** (`/tools/image-to-word`)
    - **Engine**: `docx` via `src/services/conversion/docxService.ts`
    - **Features**: Embeds single or multiple uploaded images cleanly inside an editable Microsoft Word `.docx` file with proper EMU aspect scaling.

16. **Word (DOCX) to Image** (`/tools/word-to-image`)
    - **Engine**: `jszip` + HTML5 Canvas via `src/services/conversion/docxService.ts`
    - **Features**: Extracts `.docx` text structure and rasterizes paginated document previews into crisp PNG images.

17. **Image to PowerPoint (PPTX)** (`/tools/image-to-powerpoint`)
    - **Engine**: `pptxgenjs` via `src/services/conversion/pptxService.ts`
    - **Features**: Generates 16:9 widescreen `.pptx` presentations with one slide per uploaded image cleanly centered and fitted.

18. **PDF to PowerPoint (PPTX)** (`/tools/pdf-to-powerpoint`)
    - **Engine**: `pdfjs-dist` + `pptxgenjs` via `src/services/conversion/pptxService.ts`
    - **Features**: Renders each PDF page to high-DPI PNG data and embeds full-slide visuals into an authentic `.pptx` deck.

19. **PowerPoint (PPTX) to PDF** (`/tools/powerpoint-to-pdf`)
    - **Engine**: `jszip` + `jspdf` via `src/services/conversion/pptxService.ts`
    - **Features**: Reads `ppt/slides/slide*.xml` OpenXML slides in numeric order, extracts slide titles and bullets, and compiles a formatted PDF handout.

20. **PowerPoint (PPTX) to Image** (`/tools/powerpoint-to-image`)
    - **Engine**: `jszip` + HTML5 Canvas via `src/services/conversion/pptxService.ts`
    - **Features**: Renders extracted PowerPoint slide titles and bullet content onto 16:9 HD (`1280×720`) PNG slide cards.

21. **JPG to PNG Converter** (`/tools/jpg-to-png`)
    - **Engine**: `src/services/conversion/imageService.ts`
    - **Features**: Decodes JPG/WebP inputs via browser Image/Canvas and exports lossless PNG blobs.

22. **PNG to JPG Converter** (`/tools/png-to-jpg`)
    - **Engine**: `src/services/conversion/imageService.ts`
    - **Features**: Composites PNG graphics onto a solid white background (`#FFFFFF`) on HTML5 Canvas and compresses to `.jpg`.

---

## 2. How to Add a 23rd Tool to HPS Tools

1. **Create the Tool Workspace**: Add `src/tools/<tool-slug>/<ToolComponent>.tsx` wrapped in `<WorkspaceShell>` and export it from `src/tools/<tool-slug>/index.ts`.
2. **Register Metadata**: Append the new tool object (with unique `id`, `name`, `description`, `category`, `/tools/<tool-slug>` path, `icon`, and search `tags`) to `TOOLS_REGISTRY` in `src/constants/toolsRegistry.ts`.
3. **Wire Client Routing & Help Docs**: Add the route condition inside `renderCurrentView()` in `src/App.tsx`, update the count assertions in `tests/tools/` if needed, and optionally add a guide in `src/components/ai/HelpDeskKnowledgeBase.tsx`.
