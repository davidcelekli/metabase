import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { type ConfigEnv, type Plugin, type PluginOption, loadEnv } from "vite";

import { findEnvRoot } from "./config/find-env-root";
import { readManifest } from "./config/read-manifest";

import { dataAppConfig } from "./index";

jest.mock("vite", () => ({ loadEnv: jest.fn(() => ({})) }));
jest.mock("@vitejs/plugin-react", () => ({
  __esModule: true,
  default: () => ({ name: "mock-react" }),
}));
jest.mock("./config/build-config", () => ({
  dataAppBuildPlugins: () => [],
  dataAppLibBuild: () => ({}),
  dataAppOutDir: () => "dist",
}));
jest.mock("./config/find-env-root");
jest.mock("./dev-plugin/plugin", () => ({
  dataAppSandboxDevPlugin: () => ({ name: "mock-sandbox-dev" }),
}));
jest.mock("./config/read-manifest");

const mockedReadManifest = jest.mocked(readManifest);
const mockedLoadEnv = jest.mocked(loadEnv);
const mockedFindEnvRoot = jest.mocked(findEnvRoot);

const findPlugin = (
  options: PluginOption[],
  name: string,
): Plugin | undefined => {
  for (const option of options) {
    const found = Array.isArray(option)
      ? findPlugin(option, name)
      : option && "name" in option && option.name === name
        ? option
        : undefined;

    if (found) {
      return found;
    }
  }

  return undefined;
};

/** The config the `metabase-data-app` plugin merges over the app's own. */
const resolvePluginConfig = async (env: ConfigEnv): Promise<unknown> => {
  const hook = findPlugin(
    dataAppConfig().plugins ?? [],
    "metabase-data-app",
  )?.config;
  const handler = typeof hook === "function" ? hook : hook?.handler;

  // The hook doesn't use its plugin context, which Vite builds and a test can't.
  return handler && Reflect.apply(handler, undefined, [{}, env]);
};

beforeEach(() => {
  mockedFindEnvRoot.mockImplementation((appRoot) => appRoot);
});

afterEach(() => jest.resetAllMocks());

describe("dataAppConfig", () => {
  it("builds the config without a data_app.yaml", () => {
    mockedReadManifest.mockReturnValue(null);

    expect(dataAppConfig().plugins).toBeDefined();
  });

  it("builds the config when a manifest is present", () => {
    mockedReadManifest.mockReturnValue({
      manifestPath: "/app/data_app.yaml",
      manifest: { allowed_hosts: [], allowed_http_actions: [] },
    });

    const config = dataAppConfig();

    expect(config.server?.port).toBe(5174);
    expect(config.plugins).toBeDefined();
  });

  it("uses the port override", () => {
    mockedReadManifest.mockReturnValue({
      manifestPath: "/app/data_app.yaml",
      manifest: { allowed_http_actions: [] },
    });

    expect(dataAppConfig({ port: 4000 }).server?.port).toBe(4000);
  });

  it.each<ConfigEnv>([
    { command: "serve", mode: "development" },
    { command: "build", mode: "production" },
  ])(
    "exposes only DATA_APP_PUBLIC_ env vars to the bundle ($command)",
    async (env) => {
      mockedReadManifest.mockReturnValue(null);
      mockedLoadEnv.mockReturnValue({});

      expect(await resolvePluginConfig(env)).toMatchObject({
        envPrefix: "DATA_APP_PUBLIC_",
      });
    },
  );

  describe("the files the dev server serves", () => {
    const DEFINITION_FILES = [
      "collections/data_actions/crm/deals/metabase.http-actions.ts",
      "collections/data_actions/metabase.http-actions.ts",
      "services/metabase.services.ts",
    ];
    let repoRoot: string;

    beforeEach(() => {
      repoRoot = fs.realpathSync(
        fs.mkdtempSync(path.join(os.tmpdir(), "data-app-repo-")),
      );
      for (const file of [
        ...DEFINITION_FILES,
        "collections/data_actions/crm/request_discount.yaml",
        "services/crm.yaml",
        ".env.local",
      ]) {
        fs.mkdirSync(path.join(repoRoot, path.dirname(file)), {
          recursive: true,
        });
        fs.writeFileSync(path.join(repoRoot, file), "");
      }
    });

    afterEach(() => {
      fs.rmSync(repoRoot, { recursive: true, force: true });
    });

    it("are the app's folder and the repository's definition files, and no other", async () => {
      mockedReadManifest.mockReturnValue(null);
      mockedLoadEnv.mockReturnValue({});
      mockedFindEnvRoot.mockReturnValue(repoRoot);

      expect(
        await resolvePluginConfig({ command: "serve", mode: "development" }),
      ).toMatchObject({
        server: {
          fs: {
            allow: [
              process.cwd(),
              ...DEFINITION_FILES.map((file) => path.join(repoRoot, file)),
            ],
          },
        },
      });
    });
  });
});
