import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument, PDFFont, PDFImage, PDFPage, rgb, type RGB } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import type { OfficialSignaturesConfig, Student } from '../src/types.ts';
import { is2018DiplomaEntrant } from '../src/utils/gradeCalculations.ts';
import { transliterateAmharicNameToEnglish } from '../src/utils/studentIdentity.ts';

export interface StudentIdCardPdfInput {
  student: Student;
  academicYear: string;
  photoDataUrl?: string;
  churchLogoDataUrl?: string;
  officialConfig?: OfficialSignaturesConfig;
}

const FONT_FILE_NAMES = {
  ethiopicRegular: 'NotoSansEthiopic-Regular.ttf',
  ethiopicBold: 'NotoSansEthiopic-Bold.ttf',
  latinRegular: 'NotoSans-Regular.ttf',
  latinBold: 'NotoSans-Bold.ttf'
} as const;

const cachedFontBytes: Partial<Record<keyof typeof FONT_FILE_NAMES, Uint8Array>> = {};

function resolveFontBytes(key: keyof typeof FONT_FILE_NAMES): Uint8Array {
  const existing = cachedFontBytes[key];
  if (existing) return existing;

  const fileName = FONT_FILE_NAMES[key];
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(process.cwd(), 'server', 'fonts', fileName),
    path.resolve(currentDir, 'fonts', fileName),
    path.resolve('/usr/share/fonts/truetype/noto', fileName)
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      const bytes = new Uint8Array(fs.readFileSync(candidate));
      cachedFontBytes[key] = bytes;
      return bytes;
    }
  }

  throw new Error(`Required PDF font "${fileName}" not found in server/fonts or system noto directory.`);
}

const ETHIOPIC_CHAR_REGEX = /[\u1200-\u137F\u1380-\u139F\u2D80-\u2DDF\uAB00-\uAB2F]/;

function sanitizePdfText(raw: string): string {
  return String(raw || '')
    .replace(/[\u2022\u25CF\u25AA]/g, '-')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[^\u0020-\u007E\u00A0-\u00FF\u1200-\u137F\u1380-\u139F\u2D80-\u2DDF\uAB00-\uAB2F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

interface TextRun {
  text: string;
  isEthiopic: boolean;
}

function splitBilingualRuns(text: string): TextRun[] {
  const clean = sanitizePdfText(text);
  if (!clean) return [];
  const runs: TextRun[] = [];
  let current = '';
  let currentIsEthiopic: boolean | null = null;

  for (const ch of clean) {
    const isEth = ETHIOPIC_CHAR_REGEX.test(ch);
    const isSpace = ch === ' ';
    if (currentIsEthiopic === null) {
      currentIsEthiopic = isEth;
      current = ch;
      continue;
    }
    if (isSpace || isEth === currentIsEthiopic) {
      current += ch;
    } else {
      runs.push({ text: current, isEthiopic: currentIsEthiopic });
      current = ch;
      currentIsEthiopic = isEth;
    }
  }
  if (current && currentIsEthiopic !== null) {
    runs.push({ text: current, isEthiopic: currentIsEthiopic });
  }
  return runs;
}

function measureRunWidth(font: PDFFont, text: string, size: number): number {
  try {
    return font.widthOfTextAtSize(text, size);
  } catch {
    // Strip any unencodable codepoint gracefully
    let total = 0;
    for (const ch of text) {
      try {
        total += font.widthOfTextAtSize(ch, size);
      } catch {
        total += size * 0.35;
      }
    }
    return total;
  }
}

function measureBilingualTextWidth(
  text: string,
  size: number,
  latinFont: PDFFont,
  ethiopicFont: PDFFont
): number {
  const runs = splitBilingualRuns(text);
  let width = 0;
  for (const run of runs) {
    const font = run.isEthiopic ? ethiopicFont : latinFont;
    width += measureRunWidth(font, run.text, size);
  }
  return width;
}

function drawBilingualText(
  page: PDFPage,
  text: string,
  options: {
    x: number;
    y: number;
    size: number;
    maxWidth?: number;
    minSize?: number;
    color?: RGB;
    align?: 'left' | 'center' | 'right';
    latinFont: PDFFont;
    ethiopicFont: PDFFont;
    opacity?: number;
  }
): number {
  const {
    x,
    y,
    size,
    maxWidth,
    minSize = 6.2,
    color = rgb(0.08, 0.12, 0.16),
    align = 'left',
    latinFont,
    ethiopicFont,
    opacity = 1
  } = options;

  let effectiveSize = size;
  let totalWidth = measureBilingualTextWidth(text, effectiveSize, latinFont, ethiopicFont);

  if (maxWidth && totalWidth > maxWidth && totalWidth > 0) {
    while (effectiveSize > minSize && totalWidth > maxWidth) {
      effectiveSize = Math.max(minSize, Number((effectiveSize - 0.35).toFixed(2)));
      totalWidth = measureBilingualTextWidth(text, effectiveSize, latinFont, ethiopicFont);
    }
  }

  let cursorX = x;
  if (align === 'center' && maxWidth !== undefined) {
    cursorX = x + Math.max(0, (maxWidth - totalWidth) / 2);
  } else if (align === 'center') {
    cursorX = x - totalWidth / 2;
  } else if (align === 'right' && maxWidth !== undefined) {
    cursorX = x + Math.max(0, maxWidth - totalWidth);
  } else if (align === 'right') {
    cursorX = x - totalWidth;
  }

  const runs = splitBilingualRuns(text);
  for (const run of runs) {
    const font = run.isEthiopic ? ethiopicFont : latinFont;
    try {
      page.drawText(run.text, {
        x: cursorX,
        y,
        size: effectiveSize,
        font,
        color,
        opacity
      });
      cursorX += measureRunWidth(font, run.text, effectiveSize);
    } catch {
      for (const ch of run.text) {
        try {
          page.drawText(ch, {
            x: cursorX,
            y,
            size: effectiveSize,
            font,
            color,
            opacity
          });
          cursorX += measureRunWidth(font, ch, effectiveSize);
        } catch {
          // Skip unencodable character
        }
      }
    }
  }

  return effectiveSize;
}

async function embedDataUrlImage(pdfDoc: PDFDocument, dataUrl?: string): Promise<PDFImage | null> {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const match = dataUrl.trim().match(/^data:image\/(png|jpeg|jpg);base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) return null;

  try {
    const mimeSub = match[1].toLowerCase();
    const base64Body = match[2].replace(/\s+/g, '');
    const bytes = Uint8Array.from(Buffer.from(base64Body, 'base64'));
    if (bytes.byteLength === 0) return null;
    if (mimeSub === 'png') {
      return await pdfDoc.embedPng(bytes);
    }
    return await pdfDoc.embedJpg(bytes);
  } catch {
    return null;
  }
}

function drawVectorSchoolSeal(page: PDFPage, cx: number, cy: number, radius: number): void {
  const emeraldDark = rgb(0.02, 0.29, 0.21);
  const gold = rgb(0.85, 0.65, 0.13);
  const cream = rgb(0.99, 0.97, 0.91);

  page.drawCircle({
    x: cx,
    y: cy,
    size: radius,
    color: cream,
    borderColor: gold,
    borderWidth: 2
  });
  page.drawCircle({
    x: cx,
    y: cy,
    size: radius - 4,
    color: emeraldDark,
    borderColor: gold,
    borderWidth: 0.9
  });

  // Cross inside seal
  const crossV = radius * 0.62;
  const crossH = radius * 0.44;
  page.drawLine({
    start: { x: cx, y: cy - crossV * 0.45 },
    end: { x: cx, y: cy + crossV * 0.65 },
    thickness: 2.3,
    color: gold
  });
  page.drawLine({
    start: { x: cx - crossH * 0.55, y: cy + crossV * 0.22 },
    end: { x: cx + crossH * 0.55, y: cy + crossV * 0.22 },
    thickness: 2.3,
    color: gold
  });

  // Open Bible base arc / pages
  const bw = radius * 0.72;
  const bh = radius * 0.28;
  page.drawRectangle({
    x: cx - bw / 2,
    y: cy - radius * 0.48,
    width: bw / 2 - 1,
    height: bh,
    color: cream,
    borderColor: gold,
    borderWidth: 0.7
  });
  page.drawRectangle({
    x: cx + 1,
    y: cy - radius * 0.48,
    width: bw / 2 - 1,
    height: bh,
    color: cream,
    borderColor: gold,
    borderWidth: 0.7
  });
}

function drawFittedImage(
  page: PDFPage,
  image: PDFImage,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number,
  opacity = 1
): void {
  const dims = image.scale(1);
  if (!dims.width || !dims.height) return;
  const scale = Math.min(boxW / dims.width, boxH / dims.height);
  const drawW = dims.width * scale;
  const drawH = dims.height * scale;
  const dx = boxX + (boxW - drawW) / 2;
  const dy = boxY + (boxH - drawH) / 2;
  page.drawImage(image, {
    x: dx,
    y: dy,
    width: drawW,
    height: drawH,
    opacity
  });
}

function formatOrdinalYearEnglish(yearNum: number): string {
  if (yearNum === 1) return '1st Year';
  if (yearNum === 2) return '2nd Year';
  if (yearNum === 3) return '3rd Year';
  return `${yearNum}th Year`;
}

export async function generateStudentIdCardPdf(input: StudentIdCardPdfInput): Promise<Uint8Array> {
  const { student, academicYear, photoDataUrl, churchLogoDataUrl, officialConfig } = input;

  const pdfDoc = await PDFDocument.create();
  pdfDoc.registerFontkit(fontkit);

  const latinRegular = await pdfDoc.embedFont(resolveFontBytes('latinRegular'), { subset: true });
  const latinBold = await pdfDoc.embedFont(resolveFontBytes('latinBold'), { subset: true });
  const ethiopicRegular = await pdfDoc.embedFont(resolveFontBytes('ethiopicRegular'), { subset: true });
  const ethiopicBold = await pdfDoc.embedFont(resolveFontBytes('ethiopicBold'), { subset: true });

  // CR80 Landscape Aspect Ratio scaled to hi-res printable card [540 x 340 pt]
  const W = 540;
  const H = 340;
  const page = pdfDoc.addPage([W, H]);

  pdfDoc.setTitle(`Student ID Card - ${student.id} (${student.name})`);
  pdfDoc.setSubject('Official Bilingual Student Identity Card - Birbir City Kale Heywet Church Bible Training School');

  // Colors
  const emerald950 = rgb(0.02, 0.21, 0.16);
  const emerald900 = rgb(0.02, 0.30, 0.22);
  const emerald700 = rgb(0.04, 0.48, 0.35);
  const gold600 = rgb(0.83, 0.62, 0.12);
  const gold100 = rgb(0.99, 0.96, 0.85);
  const slate900 = rgb(0.06, 0.09, 0.16);
  const slate600 = rgb(0.32, 0.38, 0.47);
  const slate200 = rgb(0.85, 0.89, 0.93);
  const offWhite = rgb(0.985, 0.99, 0.99);
  const white = rgb(1, 1, 1);

  // Outer card background & crisp security border
  page.drawRectangle({
    x: 0,
    y: 0,
    width: W,
    height: H,
    color: offWhite
  });

  // Subtle decorative corner frame
  page.drawRectangle({
    x: 6,
    y: 6,
    width: W - 12,
    height: H - 12,
    borderColor: emerald900,
    borderWidth: 1.4
  });
  page.drawRectangle({
    x: 9,
    y: 9,
    width: W - 18,
    height: H - 18,
    borderColor: gold600,
    borderWidth: 0.6
  });

  // Top Header Banner
  const headerH = 74;
  const headerY = H - headerH - 9;
  page.drawRectangle({
    x: 9,
    y: headerY,
    width: W - 18,
    height: headerH,
    color: emerald950
  });
  // Gold accent bar under header
  page.drawRectangle({
    x: 9,
    y: headerY - 3.5,
    width: W - 18,
    height: 3.5,
    color: gold600
  });

  // School Logo on top-left inside header
  const logoImage = await embedDataUrlImage(pdfDoc, churchLogoDataUrl);
  const logoBoxSize = 54;
  const logoX = 20;
  const logoY = headerY + (headerH - logoBoxSize) / 2;

  if (logoImage) {
    page.drawCircle({
      x: logoX + logoBoxSize / 2,
      y: logoY + logoBoxSize / 2,
      size: logoBoxSize / 2 + 1.5,
      color: white,
      borderColor: gold600,
      borderWidth: 1.5
    });
    drawFittedImage(pdfDoc.getPages()[0], logoImage, logoX + 3, logoY + 3, logoBoxSize - 6, logoBoxSize - 6);
  } else {
    drawVectorSchoolSeal(page, logoX + logoBoxSize / 2, logoY + logoBoxSize / 2, logoBoxSize / 2);
  }

  // School Name (Amharic + English) & Card Banner Title
  const textColX = logoX + logoBoxSize + 12;
  const textColW = W - textColX - 18;

  drawBilingualText(
    page,
    'የብርብር ከተማ ቃለ ሕይወት ቤተ ክርስቲያን መጽሐፍ ቅዱስ ማሰልጠኛ ትምህርት ቤት',
    {
      x: textColX,
      y: headerY + headerH - 22,
      size: 11.2,
      maxWidth: textColW,
      color: white,
      latinFont: latinBold,
      ethiopicFont: ethiopicBold
    }
  );

  drawBilingualText(
    page,
    'BIRBIR CITY KALE HEYWET CHURCH BIBLE TRAINING SCHOOL',
    {
      x: textColX,
      y: headerY + headerH - 38,
      size: 8.8,
      maxWidth: textColW,
      color: rgb(0.98, 0.85, 0.45),
      latinFont: latinBold,
      ethiopicFont: ethiopicBold
    }
  );

  // Bilingual Document Strip inside header bottom
  page.drawRectangle({
    x: textColX,
    y: headerY + 8,
    width: textColW,
    height: 18,
    color: emerald900,
    borderColor: gold600,
    borderWidth: 0.6
  });
  drawBilingualText(
    page,
    'የተማሪ መታወቂያ ካርድ  |  OFFICIAL STUDENT IDENTITY CARD',
    {
      x: textColX,
      y: headerY + 13.5,
      size: 8.6,
      maxWidth: textColW,
      align: 'center',
      color: white,
      latinFont: latinBold,
      ethiopicFont: ethiopicBold
    }
  );

  // Body Section Coordinates
  const bodyTop = headerY - 12;
  const sigAreaH = 74;
  const sigTop = 9 + sigAreaH;

  // Left Column: Student Portrait + ID Box
  const photoBoxW = 104;
  const photoBoxH = 114;
  const photoX = 22;
  const photoY = bodyTop - photoBoxH;

  page.drawRectangle({
    x: photoX,
    y: photoY,
    width: photoBoxW,
    height: photoBoxH,
    color: white,
    borderColor: emerald700,
    borderWidth: 1.2
  });

  const photoImage = await embedDataUrlImage(pdfDoc, photoDataUrl);
  if (photoImage) {
    drawFittedImage(page, photoImage, photoX + 3, photoY + 3, photoBoxW - 6, photoBoxH - 6);
  } else {
    // Clean monogram avatar placeholder
    page.drawRectangle({
      x: photoX + 4,
      y: photoY + 4,
      width: photoBoxW - 8,
      height: photoBoxH - 8,
      color: rgb(0.92, 0.96, 0.94)
    });
    const initialChar = (student.name || 'S').trim().charAt(0);
    drawBilingualText(page, initialChar, {
      x: photoX + 4,
      y: photoY + photoBoxH / 2 - 4,
      size: 32,
      maxWidth: photoBoxW - 8,
      align: 'center',
      color: emerald900,
      latinFont: latinBold,
      ethiopicFont: ethiopicBold
    });
    drawBilingualText(page, 'ፎቶ / PHOTO', {
      x: photoX + 4,
      y: photoY + 14,
      size: 7,
      maxWidth: photoBoxW - 8,
      align: 'center',
      color: slate600,
      latinFont: latinBold,
      ethiopicFont: ethiopicBold
    });
  }

  // Student ID Card Number Box under Portrait
  const idBoxY = photoY - 38;
  page.drawRectangle({
    x: photoX,
    y: idBoxY,
    width: photoBoxW,
    height: 32,
    color: gold100,
    borderColor: gold600,
    borderWidth: 0.9
  });
  drawBilingualText(page, 'መለያ ቁጥር / ID NO.', {
    x: photoX + 4,
    y: idBoxY + 21,
    size: 6.4,
    maxWidth: photoBoxW - 8,
    align: 'center',
    color: slate600,
    latinFont: latinBold,
    ethiopicFont: ethiopicBold
  });
  drawBilingualText(page, student.id || '-', {
    x: photoX + 4,
    y: idBoxY + 7,
    size: 10.8,
    maxWidth: photoBoxW - 8,
    align: 'center',
    color: emerald950,
    latinFont: latinBold,
    ethiopicFont: ethiopicBold
  });

  // Right Column: Student Details (Bilingual Amharic + English)
  const infoX = photoX + photoBoxW + 18;
  const infoW = W - infoX - 20;

  const amharicName = (student.name || '').trim();
  const englishName =
    (student.nameEn && student.nameEn.trim()) ||
    transliterateAmharicNameToEnglish(amharicName) ||
    amharicName;

  const is2018Dip = is2018DiplomaEntrant(student);
  const studyYearNum = is2018Dip
    ? Math.max(2, student.currentStudyYear || 2)
    : Math.max(1, student.currentStudyYear || 1);
  const studyYearAm = `${studyYearNum}ኛ ዓመት`;
  const studyYearEn = formatOrdinalYearEnglish(studyYearNum);
  const effectiveAcadYear = academicYear || '2019';

  const programAm = student.program === 'Degree' ? 'የዲግሪ መርሐ ግብር' : 'የዲፕሎማ መርሐ ግብር';
  const programEn = student.program === 'Degree' ? 'Degree Program' : 'Diploma Program';
  const selectiveSuffix = student.studyMode === 'SELECTIVE' ? ' (መርጦ / Selective)' : '';

  const genderAm = student.gender === 'ሴት' ? 'ሴት' : 'ወንድ';
  const genderEn = student.gender === 'ሴት' ? 'Female' : 'Male';

  // Field 1: Full Name
  let curY = bodyTop - 11;
  drawBilingualText(page, 'ሙሉ ስም  /  FULL NAME', {
    x: infoX,
    y: curY,
    size: 7.2,
    maxWidth: infoW,
    color: emerald700,
    latinFont: latinBold,
    ethiopicFont: ethiopicBold
  });
  curY -= 15;
  drawBilingualText(page, amharicName, {
    x: infoX,
    y: curY,
    size: 13,
    maxWidth: infoW,
    color: slate900,
    latinFont: latinBold,
    ethiopicFont: ethiopicBold
  });
  curY -= 13;
  drawBilingualText(page, englishName.toUpperCase(), {
    x: infoX,
    y: curY,
    size: 9.8,
    maxWidth: infoW,
    color: slate600,
    latinFont: latinBold,
    ethiopicFont: ethiopicBold
  });

  curY -= 7;
  page.drawLine({
    start: { x: infoX, y: curY },
    end: { x: infoX + infoW, y: curY },
    thickness: 0.6,
    color: slate200
  });

  // Field 2: Program
  curY -= 13;
  drawBilingualText(page, 'መርሐ ግብር  /  PROGRAM', {
    x: infoX,
    y: curY,
    size: 7,
    maxWidth: infoW,
    color: emerald700,
    latinFont: latinBold,
    ethiopicFont: ethiopicBold
  });
  curY -= 13.5;
  drawBilingualText(page, `${programAm}  /  ${programEn}${selectiveSuffix}`, {
    x: infoX,
    y: curY,
    size: 9.8,
    maxWidth: infoW,
    color: slate900,
    latinFont: latinBold,
    ethiopicFont: ethiopicBold
  });

  curY -= 7;
  page.drawLine({
    start: { x: infoX, y: curY },
    end: { x: infoX + infoW, y: curY },
    thickness: 0.6,
    color: slate200
  });

  // Field 3: Current Study Year + Academic Year & Gender
  curY -= 13;
  const splitColW = infoW * 0.68;
  drawBilingualText(page, 'አሁን ያለበት ዓመት  /  CURRENT YEAR', {
    x: infoX,
    y: curY,
    size: 7,
    maxWidth: splitColW,
    color: emerald700,
    latinFont: latinBold,
    ethiopicFont: ethiopicBold
  });
  drawBilingualText(page, 'ጾታ  /  GENDER', {
    x: infoX + splitColW + 8,
    y: curY,
    size: 7,
    maxWidth: infoW - splitColW - 8,
    color: emerald700,
    latinFont: latinBold,
    ethiopicFont: ethiopicBold
  });

  curY -= 13.5;
  drawBilingualText(
    page,
    `${studyYearAm} (${effectiveAcadYear} ዓ.ም)  /  ${studyYearEn} (${effectiveAcadYear} E.C.)`,
    {
      x: infoX,
      y: curY,
      size: 9.2,
      maxWidth: splitColW,
      color: slate900,
      latinFont: latinBold,
      ethiopicFont: ethiopicBold
    }
  );
  drawBilingualText(page, `${genderAm} / ${genderEn}`, {
    x: infoX + splitColW + 8,
    y: curY,
    size: 9.2,
    maxWidth: infoW - splitColW - 8,
    color: slate900,
    latinFont: latinBold,
    ethiopicFont: ethiopicBold
  });

  curY -= 7;
  page.drawLine({
    start: { x: infoX, y: curY },
    end: { x: infoX + infoW, y: curY },
    thickness: 0.6,
    color: slate200
  });

  // Status / Validity Notice Line
  curY -= 12;
  const statusLine =
    student.graduationStatus === 'GRADUATED'
      ? 'ሁኔታ / STATUS: ተመራቂ / Graduated'
      : student.graduationStatus === 'CANDIDATE' || is2018Dip
      ? 'ሁኔታ / STATUS: የምረቃ እጩ ተማሪ / Graduating Candidate'
      : 'ሁኔታ / STATUS: መደበኛ ተማሪ / Active Student';
  drawBilingualText(page, statusLine, {
    x: infoX,
    y: curY,
    size: 7.8,
    maxWidth: infoW,
    color: slate600,
    latinFont: latinRegular,
    ethiopicFont: ethiopicRegular
  });

  // Bottom Signature Strip (Dean & Principal Signatures in Amharic + English)
  page.drawRectangle({
    x: 9,
    y: 9,
    width: W - 18,
    height: sigAreaH,
    color: rgb(0.955, 0.972, 0.965),
    borderColor: slate200,
    borderWidth: 0.8
  });

  // Gold thin top divider of signature area
  page.drawLine({
    start: { x: 9, y: sigTop },
    end: { x: W - 9, y: sigTop },
    thickness: 1.1,
    color: gold600
  });

  const sigColW = 195;
  const deanColX = 24;
  const principalColX = W - 24 - sigColW;
  const sigLineY = 39;

  const deanNameAm = (officialConfig?.deanName || 'መ/ር ገላቲያ ድስታ').trim();
  const deanNameEn =
    (officialConfig?.deanNameEn && officialConfig.deanNameEn.trim()) ||
    transliterateAmharicNameToEnglish(deanNameAm) ||
    'Mr. Gelatiya Desta';

  const principalNameAm = (officialConfig?.principalName || 'ፓ/ር / ፕርንሲፓል').trim();
  const principalNameEn =
    (officialConfig?.principalNameEn && officialConfig.principalNameEn.trim()) ||
    'School Principal';

  const deanSigImg =
    officialConfig?.showDeanSignature !== false
      ? await embedDataUrlImage(pdfDoc, officialConfig?.deanSignatureImage)
      : null;
  const principalSigImg =
    officialConfig?.showPrincipalSignature !== false
      ? await embedDataUrlImage(pdfDoc, officialConfig?.principalSignatureImage)
      : null;

  // Optional Center Official Stamp between signatures
  const stampCandidateDataUrl = officialConfig?.showStamp
    ? officialConfig.useChurchLogoAsStamp
      ? churchLogoDataUrl
      : officialConfig.stampImage || churchLogoDataUrl
    : undefined;
  const stampImg = await embedDataUrlImage(pdfDoc, stampCandidateDataUrl);
  if (stampImg) {
    drawFittedImage(page, stampImg, W / 2 - 27, 17, 54, 54, 0.78);
  } else if (officialConfig?.showStamp) {
    drawVectorSchoolSeal(page, W / 2, 44, 24);
  }

  // Left: Academic Dean Signature
  if (deanSigImg) {
    drawFittedImage(page, deanSigImg, deanColX + 30, sigLineY + 2, sigColW - 60, 28);
  }
  page.drawLine({
    start: { x: deanColX + 10, y: sigLineY },
    end: { x: deanColX + sigColW - 10, y: sigLineY },
    thickness: 0.9,
    color: emerald900
  });
  drawBilingualText(page, `${deanNameAm} | ${deanNameEn}`, {
    x: deanColX,
    y: sigLineY - 11,
    size: 7.4,
    maxWidth: sigColW,
    align: 'center',
    color: slate900,
    latinFont: latinBold,
    ethiopicFont: ethiopicBold
  });
  drawBilingualText(page, 'የዋና ዲን ፊርማ / Academic Dean Signature', {
    x: deanColX,
    y: sigLineY - 21,
    size: 6.7,
    maxWidth: sigColW,
    align: 'center',
    color: emerald700,
    latinFont: latinBold,
    ethiopicFont: ethiopicBold
  });

  // Right: Principal Signature
  if (principalSigImg) {
    drawFittedImage(page, principalSigImg, principalColX + 30, sigLineY + 2, sigColW - 60, 28);
  }
  page.drawLine({
    start: { x: principalColX + 10, y: sigLineY },
    end: { x: principalColX + sigColW - 10, y: sigLineY },
    thickness: 0.9,
    color: emerald900
  });
  drawBilingualText(page, `${principalNameAm} | ${principalNameEn}`, {
    x: principalColX,
    y: sigLineY - 11,
    size: 7.4,
    maxWidth: sigColW,
    align: 'center',
    color: slate900,
    latinFont: latinBold,
    ethiopicFont: ethiopicBold
  });
  drawBilingualText(page, 'የፕርንሲፓል ፊርማ / Principal Signature', {
    x: principalColX,
    y: sigLineY - 21,
    size: 6.7,
    maxWidth: sigColW,
    align: 'center',
    color: emerald700,
    latinFont: latinBold,
    ethiopicFont: ethiopicBold
  });

  return pdfDoc.save();
}
