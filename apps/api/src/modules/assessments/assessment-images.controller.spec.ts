import { jest } from '@jest/globals';
import { AssessmentImagesController } from './assessment-images.controller.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import type { UploadService } from '../upload/public.js';
import { rolesMetadataKey } from '../auth/roles.js';

const id = '073d86d6-60cb-4a58-9a7a-e0a73f38a843.png';
const user = (organizationId: string) => ({ currentUser: { organizationId } }) as AuthenticatedRequest;

describe('assessment images', () => {
  const uploadAssessmentImage = jest.fn(async () => id);
  const getInlinePresignedUrl = jest.fn(async () => 'https://files.example.org/image');
  const listAssessmentImages = jest.fn(async () => ({ ids: [id, 'invalid'], nextCursor: 'next' }));
  const getObjectBytes = jest.fn<(key: string, max: number) => Promise<Buffer | null>>().mockResolvedValue(Buffer.from('png'));
  const controller = new AssessmentImagesController({
    uploadAssessmentImage, getInlinePresignedUrl, listAssessmentImages, getObjectBytes,
  } as unknown as UploadService);

  beforeEach(() => jest.clearAllMocks());

  // PR 632: the class has RolesGuard, so a route without @Roles answers 403 "Missing role policy" to everyone (the picture link of a test did).
  it('every route has a role policy and an employee may read the picture link', () => {
    for (const name of ['upload', 'list', 'content', 'read'] as const) {
      expect(Reflect.getMetadata(rolesMetadataKey, AssessmentImagesController.prototype[name])).toEqual(expect.arrayContaining(['admin']));
    }
    expect(Reflect.getMetadata(rolesMetadataKey, AssessmentImagesController.prototype.read)).toContain('learner');
  });

  it('uploads only validated images', async () => {
    const buffer = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l3sAAAAASUVORK5CYII=', 'base64');
    const file = { originalname: 'question.png', mimetype: 'image/png', size: buffer.length, buffer } as Express.Multer.File;
    await expect(controller.upload({ ...file, mimetype: 'video/mp4' }, user('org-a'))).rejects.toThrow('Only JPEG, PNG, GIF and WebP');
    await expect(controller.upload({ ...file, buffer: Buffer.from('not an image') }, user('org-a'))).rejects.toThrow('File content');
    expect(uploadAssessmentImage).not.toHaveBeenCalled();
    await expect(controller.upload(file, user('org-a'))).resolves.toEqual({ id });
    expect(uploadAssessmentImage).toHaveBeenCalledWith(file, 'org-a', 'png');
  });

  it('returns valid image IDs from the authenticated organization page', async () => {
    await expect(controller.list(user('org-a'), 'current')).resolves.toEqual({ ids: [id], nextCursor: 'next' });
    expect(listAssessmentImages).toHaveBeenCalledWith('org-a', 'current');
  });

  it('signs only within the authenticated organization', async () => {
    await expect(controller.read('../' + id, user('org-a'))).rejects.toThrow();
    expect(getInlinePresignedUrl).not.toHaveBeenCalled();
    await controller.read(id, user('org-b'));
    expect(getInlinePresignedUrl).toHaveBeenCalledWith(`organizations/org-b/assessment-images/${id}`, 'image/png');
  });

  it('gives the editor the picture bytes of the authenticated organization only', async () => {
    await expect(controller.content('../' + id, user('org-a'))).rejects.toThrow();
    expect(getObjectBytes).not.toHaveBeenCalled();
    await controller.content(id, user('org-b'));
    expect(getObjectBytes).toHaveBeenCalledWith(`organizations/org-b/assessment-images/${id}`, 8 * 1024 * 1024);
    getObjectBytes.mockResolvedValueOnce(null);
    await expect(controller.content(id, user('org-b'))).rejects.toThrow('Image not found');
  });
});
