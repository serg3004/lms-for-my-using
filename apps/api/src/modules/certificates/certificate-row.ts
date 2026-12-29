/** A certificate as the list, one certificate and its PDF read it: of a course or of a longread read on its own. */
export type CertificateRow = {
  id: string;
  organizationId: string;
  courseId: string | null;
  longreadId?: string | null;
  userId: string;
  assessmentAttemptId: string | null;
  assessmentResult?: unknown;
  status: string;
  issuedAt: Date;
  validUntil?: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  organization?: {
    id: string;
    name: string;
  };
  course?: {
    id: string;
    title: string;
  } | null;
  longread?: {
    id: string;
    title: string;
  } | null;
  user?: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
  };
};
