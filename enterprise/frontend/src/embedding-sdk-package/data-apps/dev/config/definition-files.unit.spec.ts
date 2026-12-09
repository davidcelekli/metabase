import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  findDefinitionFiles,
  getDefinitionDirectories,
} from "./definition-files";

const REPO_FILES = [
  "collections/data_actions/metabase.http-actions.ts",
  "collections/data_actions/crm/deals/notes/metabase.http-actions.ts",
  "collections/data_actions/crm/other.ts",
  "collections/data_actions/crm/request_discount.yaml",
  "collections/data_apps/metabase.http-actions.ts",
  "services/metabase.services.ts",
  "services/github.yaml",
  "data_apps/sales/src/metabase.http-actions.ts",
];

let repoRoot: string;

beforeEach(() => {
  repoRoot = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "data-app-repo-")),
  );
  for (const file of REPO_FILES) {
    fs.mkdirSync(path.join(repoRoot, path.dirname(file)), { recursive: true });
    fs.writeFileSync(path.join(repoRoot, file), "export {};\n");
  }
});

afterEach(() => {
  fs.rmSync(repoRoot, { recursive: true, force: true });
});

describe("findDefinitionFiles", () => {
  it("finds the Data actions folders' definitions at any depth, and the services file, sorted", async () => {
    expect(await findDefinitionFiles(repoRoot)).toEqual([
      path.join(
        repoRoot,
        "collections/data_actions/crm/deals/notes/metabase.http-actions.ts",
      ),
      path.join(repoRoot, "collections/data_actions/metabase.http-actions.ts"),
      path.join(repoRoot, "services/metabase.services.ts"),
    ]);
  });

  it("finds nothing in a repository without definitions", async () => {
    const emptyRoot = fs.mkdtempSync(path.join(os.tmpdir(), "data-app-repo-"));

    try {
      expect(await findDefinitionFiles(emptyRoot)).toEqual([]);
    } finally {
      fs.rmSync(emptyRoot, { recursive: true, force: true });
    }
  });
});

describe("getDefinitionDirectories", () => {
  it("gives the directories a new definition file appears in", () => {
    expect(getDefinitionDirectories(repoRoot)).toEqual([
      path.join(repoRoot, "collections/data_actions"),
      path.join(repoRoot, "services"),
    ]);
  });
});
