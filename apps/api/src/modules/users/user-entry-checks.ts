import { NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import { UserRegistrarAccess, type Registrar } from './user-registrar-access.js';

/** What has to hold before people are added: the organization, the place and free addresses. */
export class UserEntryChecks {
  constructor(
    private readonly registrars: UserRegistrarAccess,
    private readonly prisma: PrismaService,
  ) {}

  /** The department a registrar's new users go to (required for the department scope); built-in actors may name one too. */
  async resolvePlacement(registrar: Registrar | null, organizationId: string, departmentId: string | undefined): Promise<string | null> {
    if (registrar) return this.registrars.assertDepartment(registrar, organizationId, departmentId);
    if (!departmentId) return null;
    return this.registrars.assertDepartment({ scope: 'organization', departmentIds: null }, organizationId, departmentId);
  }

  async ensureOrganizationExists(organizationId: string) {
    const organization = await this.prisma.organization.findFirst({
      where: {
        id: organizationId,
        deletedAt: null,
      },
      select: { id: true },
    });

    if (!organization) {
      throw new NotFoundException('Organization not found');
    }
  }

  async findExistingEmails(organizationId: string, emails: string[]) {
    if (emails.length === 0) {
      return new Set<string>();
    }

    const existingUsers = await this.prisma.user.findMany({
      where: {
        organizationId,
        email: { in: emails },
        deletedAt: null,
      },
      select: { email: true },
    });

    return new Set(existingUsers.map((user) => user.email));
  }
}
