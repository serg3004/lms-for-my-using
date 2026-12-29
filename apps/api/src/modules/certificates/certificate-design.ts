import { z } from 'zod';

/**
 * Stage 28.10: the organization's own certificate form. An empty field keeps the standard text; the pictures are small
 * PNG or JPEG files kept as data URLs (the screen scales them down before sending, so the request stays under the body limit).
 */
export const CERTIFICATE_IMAGE_LIMIT = 45_000;

const picture = z.string().max(CERTIFICATE_IMAGE_LIMIT).regex(/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+=*$/, 'A PNG or JPEG picture').or(z.literal(''));
const line = (max: number) => z.string().trim().max(max);

export const certificateDesignSchema = z.object({
  title: line(80),
  lead: line(120),
  action: line(120),
  signerName: line(80),
  signerTitle: line(80),
  accent: z.string().regex(/^#[0-9a-fA-F]{6}$/).or(z.literal('')),
  logo: picture,
  signature: picture,
}).partial().strict();

export type CertificateDesign = z.infer<typeof certificateDesignSchema>;

export function readCertificateDesign(value: unknown): CertificateDesign {
  return certificateDesignSchema.safeParse(value ?? {}).data ?? {};
}

export const CERTIFICATE_TEXTS = {
  ru: { title: 'СЕРТИФИКАТ', lead: 'Настоящим подтверждается, что', action: 'успешно завершил(а) обучение по курсу', longreadAction: 'успешно изучил(а) материал', issued: 'Выдан', validUntil: 'Действует до', check: 'Проверить', revoked: 'ОТОЗВАН', best: 'Лучшая попытка', latest: 'Последняя попытка', average: 'Среднее по попыткам', tag: 'ru-RU' },
  en: { title: 'CERTIFICATE OF COMPLETION', lead: 'This certificate is presented to', action: 'for successfully completing', longreadAction: 'for successfully studying', issued: 'Issued', validUntil: 'Valid until', check: 'Check', revoked: 'REVOKED', best: 'Best attempt', latest: 'Latest attempt', average: 'Average of attempts', tag: 'en' },
  kk: { title: 'СЕРТИФИКАТ', lead: 'Осы сертификат мынаған беріледі', action: 'курсты сәтті аяқтағаны үшін', longreadAction: 'материалды сәтті меңгергені үшін', issued: 'Берілген күні', validUntil: 'Жарамды мерзімі', check: 'Тексеру', revoked: 'ҚАЙТАРЫЛДЫ', best: 'Ең үздік әрекет', latest: 'Соңғы әрекет', average: 'Әрекеттердің орташасы', tag: 'kk-KZ' },
  zh: { title: '结业证书', lead: '兹证明', action: '已顺利完成以下课程', longreadAction: '已顺利学完以下资料', issued: '颁发日期', validUntil: '有效期至', check: '验证', revoked: '已撤销', best: '最佳成绩', latest: '最近一次', average: '平均成绩', tag: 'zh-CN' },
} as const;

export const certificateLanguage = (locale: string | null | undefined): keyof typeof CERTIFICATE_TEXTS => {
  const short = (locale ?? '').split('-')[0];
  return short === 'en' || short === 'kk' || short === 'zh' ? short : 'ru';
};
