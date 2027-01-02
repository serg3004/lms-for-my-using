import { BadRequestException } from '@nestjs/common';

export const refuseFile = (): never => { throw new BadRequestException('File content does not match its declared type or is unsafe'); };

export type RangeReader = (start: number, end: number) => Promise<Buffer>;
