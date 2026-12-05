import { createHash } from 'node:crypto';
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { env } from '../config/env.js';

export interface CertificateInput {
  employeeName: string;
  employeeId: string;
  trainingYear: number;
  score: number | null;
  completedAt: string | null;
}

export interface CertificateDetails extends CertificateInput {
  certificateId: string;
  templateVersion: string;
  signatoryName: string;
  signatoryTitle: string;
}

const INK = rgb(0.08, 0.16, 0.22);
const ACCENT = rgb(0.06, 0.3, 0.36);
const GOLD = rgb(0.68, 0.52, 0.2);
const PAPER = rgb(0.99, 0.98, 0.94);

/** pdf-lib's standard fonts use WinAnsi; map common typographic characters. */
function sanitize(value: string): string {
  return value
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '')
    .trim();
}

export function certificateIdFor(employeeId: string, year: number, employeeName: string): string {
  const hash = createHash('sha256')
    .update(`${employeeId.trim().toUpperCase()}|${year}|${employeeName.trim().toLowerCase()}`)
    .digest('hex')
    .slice(0, 8)
    .toUpperCase();
  return `KHC-AT-${year}-${employeeId.trim().toUpperCase()}-${hash}`;
}

export function certificateDetails(input: CertificateInput): CertificateDetails {
  return {
    ...input,
    certificateId: certificateIdFor(input.employeeId, input.trainingYear, input.employeeName),
    templateVersion: env.CERTIFICATE_TEMPLATE_VERSION,
    signatoryName: env.CERTIFICATE_SIGNATORY_NAME,
    signatoryTitle: env.CERTIFICATE_SIGNATORY_TITLE,
  };
}

function centered(
  page: PDFPage,
  text: string,
  y: number,
  font: PDFFont,
  size: number,
  color = INK,
): void {
  const safe = sanitize(text);
  const width = font.widthOfTextAtSize(safe, size);
  page.drawText(safe, {
    x: (page.getWidth() - width) / 2,
    y,
    size,
    font,
    color,
  });
}

function formatDate(value: string | null): string {
  if (!value) return new Date().toLocaleDateString('en-US', { dateStyle: 'long' });
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString('en-US', { dateStyle: 'long' });
}

export async function buildCertificatePdf(input: CertificateInput): Promise<{
  bytes: Uint8Array;
  details: CertificateDetails;
}> {
  const details = certificateDetails(input);
  const doc = await PDFDocument.create();
  doc.setTitle(`${details.employeeName} - ${details.trainingYear} Annual Training Certificate`);
  doc.setAuthor('Keystone Home Care');
  doc.setSubject('Annual Caregiver Training Certificate');
  doc.setCreator('Keystone Annual Training');

  const page = doc.addPage([792, 612]);
  const { width, height } = page.getSize();

  const times = await doc.embedFont(StandardFonts.TimesRoman);
  const timesBold = await doc.embedFont(StandardFonts.TimesRomanBold);
  const timesItalic = await doc.embedFont(StandardFonts.TimesRomanItalic);
  const helvetica = await doc.embedFont(StandardFonts.Helvetica);
  const helveticaBold = await doc.embedFont(StandardFonts.HelveticaBold);

  page.drawRectangle({ x: 0, y: 0, width, height, color: PAPER });
  page.drawRectangle({
    x: 24,
    y: 24,
    width: width - 48,
    height: height - 48,
    borderColor: ACCENT,
    borderWidth: 3,
  });
  page.drawRectangle({
    x: 34,
    y: 34,
    width: width - 68,
    height: height - 68,
    borderColor: GOLD,
    borderWidth: 1,
  });

  centered(page, 'KEYSTONE HOME CARE', height - 92, helveticaBold, 13, ACCENT);
  centered(page, 'ANNUAL CAREGIVER TRAINING', height - 110, helvetica, 9, ACCENT);

  centered(page, 'Certificate of Completion', height - 168, timesBold, 38, INK);
  centered(page, 'This certifies that', height - 200, timesItalic, 14, INK);

  centered(page, details.employeeName, height - 252, timesBold, 30, ACCENT);

  page.drawLine({
    start: { x: 170, y: height - 264 },
    end: { x: width - 170, y: height - 264 },
    thickness: 1,
    color: GOLD,
  });

  centered(
    page,
    `has successfully completed the ${details.trainingYear} Keystone Home Care Annual Training`,
    height - 292,
    times,
    15,
  );
  centered(
    page,
    'covering abuse prevention, incident reporting, complaint resolution, policies, quality management, and fraud prevention.',
    height - 314,
    times,
    11,
  );

  const scoreText =
    details.score !== null ? `Knowledge Check score: ${details.score}%` : 'Knowledge Check: Passed';
  centered(page, scoreText, height - 344, helvetica, 10, INK);
  centered(
    page,
    `Employee ID: ${details.employeeId}    |    Completed: ${formatDate(details.completedAt)}`,
    height - 362,
    helvetica,
    10,
    INK,
  );

  page.drawLine({
    start: { x: 110, y: 112 },
    end: { x: 330, y: 112 },
    thickness: 1,
    color: INK,
  });
  page.drawText(sanitize(details.signatoryName), {
    x: 110,
    y: 94,
    size: 12,
    font: timesBold,
    color: INK,
  });
  page.drawText(sanitize(details.signatoryTitle), {
    x: 110,
    y: 78,
    size: 9,
    font: helvetica,
    color: INK,
  });

  page.drawLine({
    start: { x: width - 330, y: 112 },
    end: { x: width - 110, y: 112 },
    thickness: 1,
    color: INK,
  });
  page.drawText('Date issued', { x: width - 330, y: 94, size: 9, font: helvetica, color: INK });
  page.drawText(formatDate(new Date().toISOString()), {
    x: width - 330,
    y: 78,
    size: 11,
    font: timesBold,
    color: INK,
  });

  centered(page, `Certificate ID: ${details.certificateId}`, 56, helvetica, 8, ACCENT);
  centered(
    page,
    `Template ${details.templateVersion}  |  Verify with the Keystone training office`,
    44,
    helvetica,
    7,
    INK,
  );

  const bytes = await doc.save();
  return { bytes, details };
}
