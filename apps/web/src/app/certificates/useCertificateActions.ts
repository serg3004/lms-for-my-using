import type { TFunction } from 'i18next';

import { reassignCertificate, remindExpiringCertificates, revokeCertificate } from '../../shared/api/certificates.js';
import type { CertificateSummary } from '../../shared/api/types.js';

type Toast = { show: (text: string, tone?: 'success' | 'info' | 'warning' | 'error') => void };

/** «Напомнить всем», «Назначить снова», «Отозвать»: each shows what happened (or that it did not work). */
export function certificateActions(t: TFunction, toast: Toast, done: { onRevoked: () => void; reload: () => Promise<void> | void }) {
  const failed = () => toast.show(t('learn.certs.actionError'), 'error');
  return {
    async remindAll() {
      try {
        const { notified } = await remindExpiringCertificates();
        toast.show(notified ? t('learn.certs.reminded', { count: notified }) : t('learn.certs.nobody'), notified ? 'success' : 'info');
      } catch { failed(); }
    },
    async reassign(item: CertificateSummary) {
      try {
        const { created } = await reassignCertificate(item.id);
        toast.show(created ? t(item.longreadId ? 'longreadCertificate.reopened' : 'learn.certs.reassigned') : t(item.longreadId ? 'longreadCertificate.alreadyOpen' : 'learn.certs.alreadyAssigned'), created ? 'success' : 'warning');
        await done.reload();
      } catch { failed(); }
    },
    async revoke(item: CertificateSummary) {
      try {
        await revokeCertificate(item.id);
        done.onRevoked();
        toast.show(t('learn.certs.revoked'), 'success');
        await done.reload();
      } catch { failed(); }
    },
  };
}
