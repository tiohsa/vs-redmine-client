import * as assert from "assert";
import * as fs from "fs";
import * as path from "path";
import {
  changeTicketProject,
  type ChangeTicketProjectDeps,
  type ProjectIdEditOperation,
  type ProjectOption,
  type ProjectQuickPickItem,
  type TicketProjectDocument,
} from "../layers/extension-host/features/change-ticket-project";

const applyTextEditToLines = (text: string, edit: ProjectIdEditOperation): string => {
  const lines = text.split(/\r?\n/);
  if (edit.kind === "replace") {
    lines[edit.line] = edit.text;
    return lines.join("\n");
  }
  const inserted = edit.text.endsWith("\n") ? edit.text.slice(0, -1) : edit.text;
  lines.splice(edit.line, 0, inserted);
  return lines.join("\n");
};

const createHarness = (options: {
  document?: TicketProjectDocument;
  projects?: ProjectOption[];
  listProjectsError?: Error;
  pickProjectId?: number | undefined;
}) => {
  let documentText = options.document?.text ?? "";
  let quickPickCalled = false;
  let capturedItems: ProjectQuickPickItem[] = [];
  let appliedProjectId: number | undefined;
  const warnings: string[] = [];
  const errors: string[] = [];

  const deps: ChangeTicketProjectDeps = {
    getActiveDocument: () =>
      options.document ? { ...options.document, text: documentText } : undefined,
    listProjects: async () => {
      if (options.listProjectsError) {
        throw options.listProjectsError;
      }
      return options.projects ?? [];
    },
    showQuickPick: async (items) => {
      quickPickCalled = true;
      capturedItems = items;
      if (options.pickProjectId === undefined) {
        return undefined;
      }
      return items.find((item) => item.projectId === options.pickProjectId);
    },
    applyEdit: async (edit) => {
      documentText = applyTextEditToLines(documentText, edit);
      return true;
    },
    onProjectIdApplied: (projectId) => {
      appliedProjectId = projectId;
    },
    showWarning: (message) => {
      warnings.push(message);
    },
    showError: (message) => {
      errors.push(message);
    },
    t: (message, ...args) =>
      args.reduce<string>(
        (acc, arg, index) => acc.replace(`{${index}}`, String(arg)),
        message,
      ),
  };

  return {
    deps,
    getText: () => documentText,
    wasQuickPickCalled: () => quickPickCalled,
    getCapturedItems: () => capturedItems,
    getAppliedProjectId: () => appliedProjectId,
    warnings,
    errors,
  };
};

const SAMPLE_PROJECTS: ProjectOption[] = [
  { id: 1, name: "Alpha", identifier: "alpha" },
  { id: 2, name: "Beta", identifier: "beta" },
];

suite("change-ticket-project feature", () => {
  test("AC1: updates existing project_id without altering other frontmatter or body", async () => {
    const initialText = [
      "---",
      "mode: ticket-update",
      "project_id: 1",
      "issue_id: 42",
      "issue:",
      "  tracker: Bug",
      "  status: New",
      "---",
      "",
      "# Subject",
      "",
      "Body line",
    ].join("\n");
    const harness = createHarness({
      document: { text: initialText, isCommentDocument: false },
      projects: SAMPLE_PROJECTS,
      pickProjectId: 2,
    });

    const result = await changeTicketProject(harness.deps);

    assert.deepStrictEqual(result, {
      status: "updated",
      previousProjectId: 1,
      newProjectId: 2,
      projectName: "Beta",
    });
    assert.strictEqual(harness.getAppliedProjectId(), 2);
    assert.deepStrictEqual(harness.getCapturedItems(), [
      { label: "Alpha", description: "alpha (#1) — Current", projectId: 1 },
      { label: "Beta", description: "beta (#2)", projectId: 2 },
    ]);
    assert.strictEqual(
      harness.getText(),
      initialText.replace("project_id: 1", "project_id: 2"),
    );
    assert.deepStrictEqual(harness.warnings, []);
    assert.deepStrictEqual(harness.errors, []);
  });

  test("AC2: inserts missing project_id directly before issue: block", async () => {
    const initialText = [
      "---",
      "mode: new-ticket",
      "issue:",
      "  tracker: Task",
      "---",
      "",
      "# New Ticket",
    ].join("\n");
    const harness = createHarness({
      document: { text: initialText, isCommentDocument: false },
      projects: SAMPLE_PROJECTS,
      pickProjectId: 2,
    });

    const result = await changeTicketProject(harness.deps);

    assert.deepStrictEqual(result, {
      status: "updated",
      previousProjectId: undefined,
      newProjectId: 2,
      projectName: "Beta",
    });
    assert.strictEqual(
      harness.getText(),
      [
        "---",
        "mode: new-ticket",
        "project_id: 2",
        "issue:",
        "  tracker: Task",
        "---",
        "",
        "# New Ticket",
      ].join("\n"),
    );
  });

  test("AC4: package.json registers changeTicketProject in editor/title for ticket editors", () => {
    const packageJsonPath = path.resolve(__dirname, "../../package.json");
    const pkg = JSON.parse(fs.readFileSync(packageJsonPath, "utf8")) as {
      contributes: {
        commands: Array<{ command: string; title: string }>;
        menus: Record<string, Array<{ command: string; when?: string }>>;
      };
    };
    const cmd = pkg.contributes.commands.find(
      (item) => item.command === "redmine-client.changeTicketProject",
    );
    const menuEntry = pkg.contributes.menus["editor/title"].find(
      (item) => item.command === "redmine-client.changeTicketProject",
    );

    assert.ok(cmd, "changeTicketProject command must exist in package.json");
    assert.strictEqual(cmd.title, "%command.changeTicketProject.title%");
    assert.ok(menuEntry, "changeTicketProject must appear in editor/title");
    assert.strictEqual(menuEntry.when, "redmine-client.isTicketEditor");
  });

  test("AC5: QuickPick cancellation or selecting same project makes no edit and shows no error", async () => {
    const initialText = [
      "---",
      "mode: ticket-update",
      "project_id: 1",
      "issue:",
      "  tracker: Bug",
      "---",
      "",
      "# Subject",
    ].join("\n");

    const cancelHarness = createHarness({
      document: { text: initialText, isCommentDocument: false },
      projects: SAMPLE_PROJECTS,
      pickProjectId: undefined,
    });
    const cancelResult = await changeTicketProject(cancelHarness.deps);
    assert.deepStrictEqual(cancelResult, { status: "cancelled" });
    assert.strictEqual(cancelHarness.getText(), initialText);
    assert.deepStrictEqual(cancelHarness.errors, []);

    const sameHarness = createHarness({
      document: { text: initialText, isCommentDocument: false },
      projects: SAMPLE_PROJECTS,
      pickProjectId: 1,
    });
    const sameResult = await changeTicketProject(sameHarness.deps);
    assert.deepStrictEqual(sameResult, { status: "unchanged", projectId: 1 });
    assert.strictEqual(sameHarness.getText(), initialText);
    assert.deepStrictEqual(sameHarness.errors, []);
  });

  test("AC6: rejects missing editor, missing issue frontmatter, and comment documents without opening QuickPick", async () => {
    const noEditorHarness = createHarness({ document: undefined, projects: SAMPLE_PROJECTS });
    assert.deepStrictEqual(await changeTicketProject(noEditorHarness.deps), { status: "ineligible" });
    assert.strictEqual(noEditorHarness.wasQuickPickCalled(), false);
    assert.deepStrictEqual(noEditorHarness.warnings, [
      "Open a Redmine ticket editor to change its project.",
    ]);

    const commentHarness = createHarness({
      document: { text: "---\nmode: comment-update\n---\nComment body", isCommentDocument: true },
      projects: SAMPLE_PROJECTS,
    });
    assert.deepStrictEqual(await changeTicketProject(commentHarness.deps), { status: "ineligible" });
    assert.strictEqual(commentHarness.wasQuickPickCalled(), false);
    assert.deepStrictEqual(commentHarness.warnings, [
      "Open a Redmine ticket editor to change its project.",
    ]);

    const plainMdHarness = createHarness({
      document: { text: "# Plain markdown\n\nNo frontmatter", isCommentDocument: false },
      projects: SAMPLE_PROJECTS,
    });
    assert.deepStrictEqual(await changeTicketProject(plainMdHarness.deps), { status: "ineligible" });
    assert.strictEqual(plainMdHarness.wasQuickPickCalled(), false);
    assert.deepStrictEqual(plainMdHarness.warnings, [
      "Redmine ticket metadata block is missing.",
    ]);
  });

  test("AC7: shows error and leaves document untouched when project list fails or is empty", async () => {
    const initialText = "---\nproject_id: 1\nissue:\n  tracker: Bug\n---\n# T";

    const failHarness = createHarness({
      document: { text: initialText, isCommentDocument: false },
      listProjectsError: new Error("Network timeout"),
    });
    const failResult = await changeTicketProject(failHarness.deps);
    assert.deepStrictEqual(failResult, {
      status: "error",
      message: "Failed to load projects: Network timeout",
    });
    assert.strictEqual(failHarness.getText(), initialText);
    assert.deepStrictEqual(failHarness.errors, [
      "Failed to load projects: Network timeout",
    ]);

    const emptyHarness = createHarness({
      document: { text: initialText, isCommentDocument: false },
      projects: [],
    });
    const emptyResult = await changeTicketProject(emptyHarness.deps);
    assert.deepStrictEqual(emptyResult, {
      status: "error",
      message: "No projects available.",
    });
    assert.strictEqual(emptyHarness.getText(), initialText);
    assert.deepStrictEqual(emptyHarness.errors, ["No projects available."]);
  });
});
