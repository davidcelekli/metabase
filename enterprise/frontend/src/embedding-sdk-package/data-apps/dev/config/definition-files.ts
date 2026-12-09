import path from "node:path";

import { glob, isDynamicPattern } from "tinyglobby";

/**
 * The files outside the app that its code may import, relative to the
 * repository's root: the HTTP action definitions of the Data actions folders,
 * and the services they call.
 */
export const DEFINITION_FILE_GLOBS = [
  "collections/data_actions/**/metabase.http-actions.ts",
  "services/metabase.services.ts",
];

/** The definition files of the repository at `repoRoot`: absolute, sorted. */
export async function findDefinitionFiles(repoRoot: string): Promise<string[]> {
  const files = await glob(DEFINITION_FILE_GLOBS, {
    cwd: repoRoot,
    absolute: true,
  });

  return files.map((file) => path.resolve(file)).sort();
}

/** The directories of the repository at `repoRoot` a new definition file appears in. */
export function getDefinitionDirectories(repoRoot: string): string[] {
  return DEFINITION_FILE_GLOBS.map((pattern) => {
    const segments = pattern.split("/");
    const dynamicIndex = segments.findIndex((segment) =>
      isDynamicPattern(segment),
    );

    return path.join(
      repoRoot,
      ...segments.slice(0, dynamicIndex === -1 ? -1 : dynamicIndex),
    );
  });
}
