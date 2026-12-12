/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "no-cross-runtime-layer-import",
      severity: "error",
      comment: "Runtime layers (extension-host and webview) must communicate only via src/contracts.",
      from: { path: "^src/layers/extension-host/" },
      to: { path: "^src/layers/webview/" },
    },
    {
      name: "no-webview-to-extension-host-import",
      severity: "error",
      comment: "Runtime layers (webview and extension-host) must communicate only via src/contracts.",
      from: { path: "^src/layers/webview/" },
      to: { path: "^src/layers/extension-host/" },
    },
    {
      name: "no-webview-host-api",
      severity: "error",
      comment: "Webview layer must not import VS Code host APIs or Node.js built-in modules.",
      from: { path: "^src/layers/webview/" },
      to: { dependencyTypes: ["core"] },
    },
    {
      name: "no-webview-vscode-import",
      severity: "error",
      comment: "Webview layer must not import the vscode module.",
      from: { path: "^src/layers/webview/" },
      to: { path: "^vscode$|node_modules/@types/vscode/" },
    },
    {
      name: "no-contracts-importing-implementation",
      severity: "error",
      comment: "Contracts must remain pure shared schemas/DTOs with zero imports from implementation layers.",
      from: { path: "^src/contracts/" },
      to: {
        path: "^src/(layers|packages)/|^src/(app|commands|config|dashboard|redmine|utils|views|extension)(/|$)",
      },
    },
    {
      name: "no-framework-core-importing-layers",
      severity: "error",
      comment: "framework-core must not depend on runtime layers or legacy feature directories.",
      from: { path: "^src/packages/framework-core/" },
      to: {
        path: "^src/layers/|^src/(app|commands|config|dashboard|redmine|utils|views|extension)(/|$)",
      },
    },
    {
      name: "no-feature-internal-import",
      severity: "error",
      comment: "Do not import a feature's internal/ directory from outside that feature (including tests).",
      from: { pathNot: "^src/layers/[^/]+/features/[^/]+/" },
      to: { path: "^src/layers/[^/]+/features/[^/]+/internal/" },
    },
    {
      name: "no-cross-feature-internal-import",
      severity: "error",
      comment: "Do not import another feature's internal/ directory.",
      from: { path: "^src/layers/([^/]+)/features/([^/]+)/" },
      to: {
        path: "^src/layers/[^/]+/features/[^/]+/internal/",
        pathNot: "^src/layers/$1/features/$2/",
      },
    },
    {
      name: "no-feature-bypass-index",
      severity: "error",
      comment: "Import features through their public index.ts entrypoint rather than internal files.",
      from: { pathNot: "^src/layers/[^/]+/features/[^/]+/" },
      to: {
        path: "^src/layers/[^/]+/features/[^/]+/(?!index\\.ts$)",
        pathNot: "^src/layers/[^/]+/features/[^/]+/internal/",
      },
    },
    {
      name: "no-cross-feature-bypass-index",
      severity: "error",
      comment: "Import other features through their public index.ts entrypoint.",
      from: { path: "^src/layers/([^/]+)/features/([^/]+)/" },
      to: {
        path: "^src/layers/[^/]+/features/[^/]+/(?!index\\.ts$)",
        pathNot: "^src/layers/$1/features/$2/|^src/layers/[^/]+/features/[^/]+/internal/",
      },
    },
    {
      name: "no-layers-importing-legacy",
      severity: "error",
      comment: "New layered modules must depend only on public features, src/contracts, or src/packages/framework-core.",
      from: { path: "^src/layers/" },
      to: {
        path: "^src/(app|commands|config|dashboard|redmine|utils|views|extension)(/|$)",
      },
    },
    {
      name: "no-circular-in-new-architecture",
      severity: "error",
      comment: "Avoid circular dependencies across new layered architecture modules.",
      from: { path: "^src/(layers|contracts|packages)/" },
      to: { circular: true },
    },
  ],
  options: {
    doNotFollow: {
      path: "node_modules",
    },
    tsPreCompilationDeps: true,
    tsConfig: {
      fileName: "tsconfig.json",
    },
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default"],
      mainFields: ["module", "main", "types", "typings"],
    },
  },
};
