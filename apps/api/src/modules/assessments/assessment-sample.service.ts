import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { saveAssessmentEditorSchema, createAssessmentSchema } from './assessments.schemas.js';
import sharp from 'sharp';

import { PrismaService } from '../../database/prisma.service.js';
import { UploadService } from '../upload/public.js';
import { AssessmentsService } from './assessments.service.js';
import { StandaloneAssessmentsService } from './standalone-assessments.service.js';
import { buildSampleContent, sampleSvg, samplePolicy, samplePresentation, sampleTitle, samplePrefix, type SampleImages } from './assessment-sample.js';

const day = 24 * 60 * 60 * 1000;

@Injectable()
export class AssessmentSampleService implements OnApplicationBootstrap {
  private readonly logger = new Logger(AssessmentSampleService.name);

  constructor(
    private readonly assessments: AssessmentsService,
    private readonly standalone: StandaloneAssessmentsService,
    private readonly storage: UploadService,
    private readonly prisma: PrismaService,
  ) {}

  /**
   * PR 625: the sample test "Безопасность на рабочем месте" is put into every organization that has none, once, when the API starts.
   * A deleted sample keeps its slug prefix, so it does not come back. `SEED_SAMPLE_ASSESSMENT=false` turns it off. A failure never stops the API.
   */
  onApplicationBootstrap() {
    if (process.env['NODE_ENV'] === 'test' || process.env['SEED_SAMPLE_ASSESSMENT'] === 'false') return;
    void this.ensureForOrganizations().catch((error) => this.logger.warn(`Sample test was not created: ${error instanceof Error ? error.message : 'failed'}`));
  }

  async ensureForOrganizations() {
    const organizations = await this.prisma.organization.findMany({ where: { status: 'active', deletedAt: null }, select: { id: true } });
    for (const { id: organizationId } of organizations) {
      const exists = await this.prisma.assessment.findFirst({ where: { organizationId, slug: { startsWith: samplePrefix } }, select: { id: true } });
      if (exists) continue;
      const admins = await this.prisma.membership.findMany({
        where: { organizationId, role: 'admin', user: { status: 'active', deletedAt: null } }, select: { userId: true }, orderBy: { createdAt: 'asc' },
      });
      if (!admins.length) continue;
      await this.create(organizationId, admins.map(({ userId }) => userId));
      this.logger.log(`Sample test created in organization ${organizationId}`);
    }
  }

  /** Draws the pictures and stores them; null when the file storage is not configured or fails, and the test is made without pictures. */
  private async images(organizationId: string): Promise<SampleImages | null> {
    try {
      const store = async (svg: Buffer) => {
        const buffer = await sharp(svg).png().toBuffer();
        return this.storage.uploadAssessmentImage({ buffer, size: buffer.length, mimetype: 'image/png' } as Express.Multer.File, organizationId, 'png');
      };
      return { extinguisher: await store(sampleSvg.extinguisher), plan: await store(sampleSvg.plan), helmet: await store(sampleSvg.helmet) };
    } catch (error) {
      this.logger.warn(`Sample test is made without pictures: ${error instanceof Error ? error.message : 'storage failed'}`);
      return null;
    }
  }

  /** Creates, publishes and assigns to the administrators the sample test, so it can be opened and taken at once. */
  async create(organizationId: string, adminIds: string[]) {
    const images = await this.images(organizationId);
    const created = await this.assessments.createAssessment(createAssessmentSchema.parse({
      organizationId, title: sampleTitle, slug: `${samplePrefix}-${Date.now()}`, passingScore: 70, maxAttempts: 3, timeLimitMinutes: 20,
      availableAfterCourseCompletion: false, policy: samplePolicy, presentation: samplePresentation,
    }), adminIds[0]);
    const editor = await this.assessments.getEditor(created.id, organizationId);
    const content = buildSampleContent(images);
    await this.assessments.saveEditor(created.id, organizationId, saveAssessmentEditorSchema.parse({
      revision: new Date(editor.assessment.updatedAt).toISOString(), action: 'publish', confirmPublished: false, content,
    }), adminIds[0]);
    for (const targetId of adminIds) await this.standalone.assign(created.id, organizationId, { target: 'user', targetId, dueAt: new Date(Date.now() + 365 * day) });
    return { id: created.id, withPictures: images !== null };
  }
}
