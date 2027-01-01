export const isWithin = (path: string, directory: string): boolean =>
  directory === '' || path === directory || path.startsWith(`${directory}/`)

export const relativeTo = (path: string, directory: string): string => (directory === '' ? path : path.slice(directory.length + 1))
