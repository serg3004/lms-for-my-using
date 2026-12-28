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
  course?: { title: string };
  user?: { firstName: string; lastName: string; email: string; locale?: string | null };
};

export function certificateVerificationCode(certificateId: string) {
  return `LMS-${certificateId.replaceAll('-', '').slice(0, 10).toUpperCase()}`;
}

const resultSchema = z.object({ policy: attemptPolicySchema, percentage: z.number() });

/** A picture of the form; a broken file is left out, the certificate is still produced. */
function picture(document: InstanceType<typeof PDFDocument>, dataUrl: string | undefined, x: number, y: number, width: number, height: number) {
  if (!dataUrl) return;
  try {
    document.image(Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64'), x, y, { fit: [width, height], align: 'center', valign: 'center' });
  } catch { /* not a picture pdfkit can read */ }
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

    // Noto Sans comes as one file per alphabet, so every line is split by the file that holds its letters.
    const fonts = new PdfFontBook(document);
    const texts = CERTIFICATE_TEXTS[certificateLanguage(certificate.user?.locale)];
    const accent = design.accent || '#4f46e5';
    const width = document.page.width;
    const height = document.page.height;
    const column = { x: 70, width: width - 140, align: 'center' as const };
    const organization = certificate.organization?.name ?? 'Organization';
    const course = certificate.course?.title ?? 'Course';
    const learner = [certificate.user?.firstName, certificate.user?.lastName].filter(Boolean).join(' ') || certificate.user?.email || 'Learner';
    const date = (value: Date) => new Intl.DateTimeFormat(texts.tag, { dateStyle: 'long', timeZone: 'UTC' }).format(value);

    document.rect(0, 0, width, height).fill('#f8fafc');
    document.lineWidth(3).strokeColor(accent).roundedRect(28, 28, width - 56, height - 56, 8).stroke();
    picture(document, design.logo, width / 2 - 90, 42, 180, 44);

    // Long names wrap, so the block is laid out from the top down by the height each part really takes.
    let y = design.logo ? 96 : 72;
    const put = (text: string, size: number, color: string, weight: 400 | 700, gap: number) => {
      fonts.write(text, { ...column, y, size, color, weight });
      y += fonts.height(text, { ...column, size, weight }) + gap;
    };
    put(organization.toUpperCase(), 14, accent, 700, 20);
    put(design.title || texts.title, 30, '#172033', 700, 22);
    put(design.lead || texts.lead, 14, '#64748b', 400, 12);
    put(learner, 26, '#172033', 700, 16);
    put(design.action || texts.action, 14, '#64748b', 400, 12);
    put(course, 21, accent, 700, 16);
    const result = resultSchema.safeParse(certificate.assessmentResult);
    if (result.success) put(`${texts[result.data.policy]} · ${result.data.percentage}%`, 12, '#475569', 400, 8);

    // With a signer the dates and the number stand on the left, so that the two blocks never meet.
    const signed = !!(design.signerName || design.signature);
    const foot = signed ? { x: 70, width: 440, align: 'left' as const } : column;
    const issued = `${texts.issued}: ${date(certificate.issuedAt)}`;
    const validity = certificate.validUntil ? `${texts.validUntil}: ${date(certificate.validUntil)}` : '';
    if (validity) fonts.write(validity, { ...foot, y: height - 100, size: 11, color: '#475569' });
    fonts.write(issued, { ...foot, y: height - (validity ? 116 : 100), size: 11, color: '#475569' });
    fonts.write(code, { ...foot, y: height - 80, size: 10, color: '#475569', weight: 700 });
    if (webAddress) fonts.write(`${texts.check}: ${webAddress}/verify/${code}`, { ...foot, y: height - 62, size: 8, color: '#64748b' });

    if (signed) {
      const box = { x: width - 270, width: 190 };
      picture(document, design.signature, box.x, height - 168, box.width, 46);
      document.lineWidth(1).strokeColor('#94a3b8').moveTo(box.x, height - 118).lineTo(box.x + box.width, height - 118).stroke();
      if (design.signerName) fonts.write(design.signerName, { ...box, y: height - 112, size: 11, color: '#172033', weight: 700, align: 'center' });
      if (design.signerTitle) fonts.write(design.signerTitle, { ...box, y: height - 96, size: 9, color: '#64748b', align: 'center' });
    }

    if (certificate.status !== 'issued') {
      document.save().rotate(-25, { origin: [width / 2, 300] });
      document.opacity(0.25);
      fonts.write(texts.revoked, { x: 160, width: width - 320, y: 250, size: 64, color: '#dc2626', weight: 700, align: 'center' });
      document.restore();
    }

    document.end();
  });
}
