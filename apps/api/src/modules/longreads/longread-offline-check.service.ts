import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';

import type { CurrentUser } from '../auth/public.js';
import { ContentAccessPolicy, CourseAccessPolicy } from '../course-access/public.js';
import { LongreadReaderService } from './longread-reader.service.js';

const STANDALONE = 'longread:';

/**
 * Plan 28.19: which of the longreads saved on a device the person may no longer read. The same decisions as opening them
 * online, and nothing is written: asking is not reading.
 */
@Injectable()
export class LongreadOfflineCheckService {
  constructor(
    private readonly reader: LongreadReaderService,
    private readonly courseAccess: CourseAccessPolicy,
    private readonly content: ContentAccessPolicy,
  ) {}

  async unavailable(places: readonly string[], actor: CurrentUser): Promise<string[]> {
    const gone: string[] = [];
    // One at a time: a device holds a handful of longreads, and the database pool is shared with everybody.
    for (const place of places) if (!(await this.readable(place, actor))) gone.push(place);
    return gone;
  }

  private async readable(place: string, actor: CurrentUser): Promise<boolean> {
    try {
      if (place.startsWith(STANDALONE)) {
        await this.reader.snapshot({ longreadId: place.slice(STANDALONE.length) }, actor);
      } else {
        await this.courseAccess.assertLessonObjectAccess(place, actor);
        await this.content.assertReadable('lesson', place, actor);
        await this.reader.snapshot(place, actor);
      }
      return true;
    } catch (error) {
      // Only a refusal removes a saved copy; a failure of the server must not.
      if (error instanceof NotFoundException || error instanceof ForbiddenException) return false;
      throw error;
    }
  }
}
