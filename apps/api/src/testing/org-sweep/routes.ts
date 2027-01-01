import { RequestMethod } from '@nestjs/common';

// The keys Nest itself stores on a controller and a handler.
const PATH_METADATA = 'path';
const METHOD_METADATA = 'method';

import { controllerEntries } from '../api-policy-controllers.js';

export type Route = { method: string; path: string; params: string[]; handler: string };

const list = (value: unknown): string[] => (Array.isArray(value) ? (value as string[]) : [typeof value === 'string' ? value : '']);
const join = (...parts: string[]) => `/${parts.flatMap((part) => part.split('/')).filter(Boolean).join('/')}`;

/** Every address of the API, read from the controllers themselves (the list of controllers is checked by the access audit). */
export function apiRoutes(): Route[] {
  return controllerEntries.flatMap(({ Controller }) => {
    const bases = list(Reflect.getMetadata(PATH_METADATA, Controller));
    return Object.getOwnPropertyNames(Controller.prototype).flatMap((name) => {
      const handler = Object.getOwnPropertyDescriptor(Controller.prototype, name)?.value as unknown;
      if (typeof handler !== 'function') return [];
      const verb = Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod | undefined;
      if (verb === undefined) return [];
      return bases.flatMap((base) => list(Reflect.getMetadata(PATH_METADATA, handler)).map((sub) => {
        const path = join(base, sub);
        return { method: RequestMethod[verb], path, params: [...path.matchAll(/:(\w+)/g)].map((match) => match[1]!), handler: `${Controller.name}.${name}` };
      }));
    });
  });
}
