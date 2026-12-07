import { LongreadEntityFilesController } from './longread-entity-files.controller.js';
import { LongreadFilesController } from './longread-files.controller.js';
import { rolesMetadataKey } from '../auth/roles.js';

// PR 634 (lesson of PR 632): both controllers have RolesGuard on the class, so a route without @Roles answers 403 "Missing role policy"
// to everyone. Every file route must name its roles; authors (admin, instructor) upload and preview, readers open files through download.
describe.each([['longreads/:id/files', LongreadEntityFilesController], ['lessons/:id/longread/files', LongreadFilesController]] as const)('roles of %s', (_name, controller) => {
  const routes = Object.getOwnPropertyNames(controller.prototype).filter((name) => name !== 'constructor' && Reflect.getMetadata('path', (controller.prototype as never)[name]) !== undefined);
  const roles = (name: string) => Reflect.getMetadata(rolesMetadataKey, (controller.prototype as never)[name]) as string[] | undefined;

  it('every route has a role policy', () => {
    expect(routes.length).toBeGreaterThanOrEqual(8);
    expect(routes.filter((name) => !roles(name)?.length)).toEqual([]);
  });
  it('only authors upload, start multipart uploads and preview', () => {
    for (const name of ['create', 'upload', 'initiate', 'complete', 'abort', 'preview', 'remove']) {
      expect(roles(name)).toEqual(expect.arrayContaining(['admin']));
      expect(roles(name)).not.toContain('learner');
    }
  });
  it('a reader may open a file and its offline copy', () => {
    for (const name of ['download', 'offlineContent']) expect(roles(name)).toContain('learner');
  });
});
