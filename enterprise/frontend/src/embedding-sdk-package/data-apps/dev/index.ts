import path from "node:path";

import react from "@vitejs/plugin-react";
import {
  type ConfigEnv,
  type PluginOption,
  type UserConfig,
  loadEnv,
} from "vite";

import {
  dataAppBuildPlugins,
  dataAppLibBuild,
  dataAppOutDir,
} from "./config/build-config";
import { getDataAppDefine } from "./config/define";
import { findDefinitionFiles } from "./config/definition-files";
import { buildDevCsp } from "./config/dev-connect-src";
import {
  buildDevInstanceRelay,
  dropInstanceOrigin,
} from "./config/dev-instance-relay";
import { DATA_APP_PUBLIC_ENV_PREFIX } from "./config/env-prefix";
import { findEnvRoot } from "./config/find-env-root";
import { readManifest } from "./config/read-manifest";
import { DATA_APP_MB_API_KEY_ENV, DATA_APP_MB_URL_ENV } from "./constants/env";
import { dataAppSandboxDevPlugin } from "./dev-plugin/plugin";

function dataAppVitePlugin(): PluginOption[] {
  const appRoot = process.cwd();
  // The repository's root, which holds the definitions the app imports.
  const envDir = findEnvRoot(appRoot);

  const appSlug = path.basename(appRoot);
  const manifest = readManifest(appRoot)?.manifest;
  const allowedHosts = manifest?.allowed_hosts ?? [];
  const allowedHttpActions = manifest?.allowed_http_actions ?? [];

  return [
    react(),
    ...dataAppBuildPlugins(),
    dataAppSandboxDevPlugin(appSlug, allowedHosts, allowedHttpActions, envDir),
    {
      name: "metabase-data-app",
      // Merged over the user's config, so these win — the bundle Metabase loads
      // always matches what dev runs.
      config: async (
        config: UserConfig,
        env: ConfigEnv,
      ): Promise<UserConfig> => {
        const vars = loadEnv(env.mode, envDir, "");
        const instanceUrl = vars[DATA_APP_MB_URL_ENV];
        // Vite allows a single file, so new files need a restart, which the dev plugin does.
        const definitionFiles = await findDefinitionFiles(envDir);

        return {
          define: getDataAppDefine(env.mode),
          envDir,
          envPrefix: DATA_APP_PUBLIC_ENV_PREFIX,
          // The dev plugin serves a synthetic index.html; there's no file on disk.
          appType: "custom",
          build: {
            outDir: dataAppOutDir(config),
            emptyOutDir: true,
            ...dataAppLibBuild("index.js"),
          },
          server: {
            host: "localhost",
            fs: { allow: [appRoot, ...definitionFiles] },
            headers: {
              "Content-Security-Policy": buildDevCsp(
                dropInstanceOrigin(allowedHosts, instanceUrl),
              ),
            },
            proxy: buildDevInstanceRelay({
              instanceUrl,
              apiKey: vars[DATA_APP_MB_API_KEY_ENV],
              appSlug,
            }),
          },
        };
      },
    },
  ];
}

const DEFAULT_DEV_PORT = 5174;

export interface DataAppConfigOverrides {
  port?: number;
}

export function dataAppConfig({
  port = DEFAULT_DEV_PORT,
}: DataAppConfigOverrides = {}): UserConfig {
  return {
    plugins: [dataAppVitePlugin()],
    server: { port },
  };
}
