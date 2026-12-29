import PDFDocument from 'pdfkit';
import { attemptPolicySchema } from '@lms/shared/assessment-policy';
import { z } from 'zod';

import { PdfFontBook } from '../checklists/public.js';
import { CERTIFICATE_TEXTS, certificateLanguage, type CertificateDesign } from './certificate-design.js';

type PdfCertificate = {
  id: string;
  status: string;
  issuedAt: Date;
  validUntil?: Date | null;
  assessmentResult?: unknown;
  organization?: { name: string };
  course?: { title: string } | null;
  longreadId?: string | null;
  user?: { firstName: string; lastName: string; email: string; locale?: string | null };
};

export function certificateVerificationCode(certificateId: string) {
  return `LMS-${certificateId.replaceAll('-', '').slice(0, 10).toUpperCase()}`;
}

const resultSchema = z.object({ policy: attemptPolicySchema, percentage: z.number() });

/** A picture of the form; a broken file is left out, the certificate is still produced. */
function picture(sheet: Sheet, dataUrl: string | undefined, box: { x: number; y: number; width: number; height: number }) {
  if (!dataUrl) return;
  try {
    sheet.document.image(Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64'), box.x, box.y, { fit: [box.width, box.height], align: 'center', valign: 'center' });
  } catch { /* not a picture pdfkit can read */ }
}

type Sheet = {
  document: InstanceType<typeof PDFDocument>;
  // Noto Sans comes as one file per alphabet, so every line is split by the file that holds its letters.
  fonts: PdfFontBook;
  texts: (typeof CERTIFICATE_TEXTS)[keyof typeof CERTIFICATE_TEXTS];
  design: CertificateDesign;
  width: number;
  height: number;
};

/** The centred part: who gave it, to whom and for what. */
function headline(sheet: Sheet, certificate: PdfCertificate) {
  const { fonts, texts, design, width } = sheet;
  const accent = design.accent || '#4f46e5';
  const column = { x: 70, width: width - 140, align: 'center' as const };
  const learner = [certificate.user?.firstName, certificate.user?.lastName].filter(Boolean).join(' ') || certificate.user?.email || 'Learner';
  // Long names wrap, so the block is laid out from the top down by the height each part really takes.
  let y = design.logo ? 96 : 72;
  const put = (text: string, style: { size: number; color: string; weight: 400 | 700; gap: number }) => {
    fonts.write(text, { ...column, y, size: style.size, color: style.color, weight: style.weight });
    y += fonts.height(text, { ...column, size: style.size, weight: style.weight }) + style.gap;
  };
  put((certificate.organization?.name ?? 'Organization').toUpperCase(), { size: 14, color: accent, weight: 700, gap: 20 });
  put(design.title || texts.title, { size: 30, color: '#172033', weight: 700, gap: 22 });
  put(design.lead || texts.lead, { size: 14, color: '#64748b', weight: 400, gap: 12 });
  put(learner, { size: 26, color: '#172033', weight: 700, gap: 16 });
  put(certificate.longreadId ? texts.longreadAction : design.action || texts.action, { size: 14, color: '#64748b', weight: 400, gap: 12 });
  put(certificate.course?.title ?? 'Course', { size: 21, color: accent, weight: 700, gap: 16 });
  const result = resultSchema.safeParse(certificate.assessmentResult);
  if (result.success) put(`${texts[result.data.policy]} · ${result.data.percentage}%`, { size: 12, color: '#475569', weight: 400, gap: 8 });
}

/** The dates, the number and where to check it. With a signer they stand on the left, so that the two blocks never meet. */
function footer(sheet: Sheet, certificate: PdfCertificate, code: string, webAddress: string) {
  const { fonts, texts, design, width, height } = sheet;
  const signed = !!(design.signerName || design.signature);
  const foot = signed ? { x: 70, width: 440, align: 'left' as const } : { x: 70, width: width - 140, align: 'center' as const };
  const date = (value: Date) => new Intl.DateTimeFormat(texts.tag, { dateStyle: 'long', timeZone: 'UTC' }).format(value);
  const validity = certificate.validUntil ? `${texts.validUntil}: ${date(certificate.validUntil)}` : '';
  if (validity) fonts.write(validity, { ...foot, y: height - 100, size: 11, color: '#475569' });
  fonts.write(`${texts.issued}: ${date(certificate.issuedAt)}`, { ...foot, y: height - (validity ? 116 : 100), size: 11, color: '#475569' });
  fonts.write(code, { ...foot, y: height - 80, size: 10, color: '#475569', weight: 700 });
  if (webAddress) fonts.write(`${texts.check}: ${webAddress}/verify/${code}`, { ...foot, y: height - 62, size: 8, color: '#64748b' });
  if (signed) signature(sheet);
}

function signature(sheet: Sheet) {
  const { document, fonts, design, width, height } = sheet;
  const box = { x: width - 270, width: 190 };
  picture(sheet, design.signature, { ...box, y: height - 168, height: 46 });
  document.lineWidth(1).strokeColor('#94a3b8').moveTo(box.x, height - 118).lineTo(box.x + box.width, height - 118).stroke();
  if (design.signerName) fonts.write(design.signerName, { ...box, y: height - 112, size: 11, color: '#172033', weight: 700, align: 'center' });
  if (design.signerTitle) fonts.write(design.signerTitle, { ...box, y: height - 96, size: 9, color: '#64748b', align: 'center' });
}

function revokedStamp({ document, fonts, texts, width }: Sheet) {
  document.save().rotate(-25, { origin: [width / 2, 300] });
  document.opacity(0.25);
  fonts.write(texts.revoked, { x: 160, width: width - 320, y: 250, size: 64, color: '#dc2626', weight: 700, align: 'center' });
  document.restore();
}

function draw(sheet: Sheet, certificate: PdfCertificate, code: string, webAddress: string) {
  const { document, design, width, height } = sheet;
  document.rect(0, 0, width, height).fill('#f8fafc');
  document.lineWidth(3).strokeColor(design.accent || '#4f46e5').roundedRect(28, 28, width - 56, height - 56, 8).stroke();
  picture(sheet, design.logo, { x: width / 2 - 90, y: 42, width: 180, height: 44 });
  headline(sheet, certificate);
  footer(sheet, certificate, code, webAddress);
  if (certificate.status !== 'issued') revokedStamp(sheet);
}

export function renderCertificatePdf(certificate: PdfCertificate, design: CertificateDesign = {}, webAddress = ''): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const code = certificateVerificationCode(certificate.id);
    const document = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 0, info: {
      Title: `Certificate ${code}`,
      Author: certificate.organization?.name ?? 'LMS',
    } });
    const chunks: Buffer[] = [];

    document.on('data', (chunk: Buffer) => chunks.push(chunk));
    document.on('end', () => resolve(Buffer.concat(chunks)));
    document.on('error', reject);

    const texts = CERTIFICATE_TEXTS[certificateLanguage(certificate.user?.locale)];
    draw({ document, fonts: new PdfFontBook(document), texts, design, width: document.page.width, height: document.page.height }, certificate, code, webAddress);
    document.end();
  });
}
