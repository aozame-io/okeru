import { relative, resolve } from 'node:path';

/** Whether the path is the folder or lies in it. */
export const isIn = (path: string, folder: string): boolean => {
  const way = relative(resolve(folder), resolve(path));
  return way === '' || !/^(?:\.\.(?:[/\\]|$)|[A-Za-z]:|[/\\])/u.test(way);
};
