import * as vscode from "vscode";
import { EditorDefaultField } from "../config/settings";
import {
  getTicketEditorDefaults,
  resetTicketEditorDefaultFields,
  updateTicketEditorDefaultField,
} from "./ticketEditorDefaultsStore";
import {
  normalizeEditorDefaultValue,
  validateEditorDefaultValue,
} from "./ticketEditorDefaultsValidation";

const EDITOR_DEFAULT_FIELDS: readonly EditorDefaultField[] = [
  "subject",
  "description",
  "tracker",
  "priority",
  "status",
  "start_date",
  "due_date",
];

const DEFAULT_FIELD_LABELS: Record<EditorDefaultField, string> = {
  subject: "Subject",
  description: "Description",
  tracker: "Tracker",
  priority: "Priority",
  status: "Status",
  start_date: "Start date",
  due_date: "Due date",
};

const getFieldValue = (
  field: EditorDefaultField,
  defaults = getTicketEditorDefaults(),
): string => {
  switch (field) {
    case "subject":
      return defaults.subject;
    case "description":
      return defaults.description;
    case "tracker":
      return defaults.metadata.tracker;
    case "priority":
      return defaults.metadata.priority;
    case "status":
      return defaults.metadata.status;
    case "start_date":
      return defaults.metadata.start_date ?? "";
    case "due_date":
      return defaults.metadata.due_date;
  }
};

const getFieldPrompt = (field: EditorDefaultField): string =>
  field === "start_date" || field === "due_date"
    ? vscode.l10n.t(
        "Enter default {0} as relative day offset (e.g. 0, +7; leave blank for none)",
        DEFAULT_FIELD_LABELS[field].toLowerCase(),
      )
    : vscode.l10n.t("Enter default {0} (leave blank for none)", DEFAULT_FIELD_LABELS[field].toLowerCase());

export const configureEditorDefaultField = async (
  field: EditorDefaultField,
): Promise<void> => {
  const current = getFieldValue(field);
  const next = await vscode.window.showInputBox({
    prompt: getFieldPrompt(field),
    value: current,
  });

  if (next === undefined) {
    return;
  }

  const normalized = normalizeEditorDefaultValue(field, next);
  const error = validateEditorDefaultValue(field, normalized);
  if (error) {
    await vscode.window.showErrorMessage(error);
    return;
  }

  updateTicketEditorDefaultField(field, normalized);
};

export const resetEditorDefaults = async (): Promise<void> => {
  const items = EDITOR_DEFAULT_FIELDS.map((field) => ({
    label: DEFAULT_FIELD_LABELS[field],
    field,
  }));

  const picked = await vscode.window.showQuickPick(items, {
    canPickMany: true,
    title: vscode.l10n.t("Reset editor defaults"),
  });

  if (!picked || picked.length === 0) {
    return;
  }

  resetTicketEditorDefaultFields(picked.map((item) => item.field));
};

type EditorDefaultsQuickPickItem = vscode.QuickPickItem & {
  action?: "field" | "reset";
  field?: EditorDefaultField;
};

export interface ConfigureEditorDefaultsDeps {
  showQuickPick?: (
    items: readonly EditorDefaultsQuickPickItem[],
    options: vscode.QuickPickOptions,
  ) => Thenable<EditorDefaultsQuickPickItem | undefined>;
  configureField?: (field: EditorDefaultField) => Promise<void>;
  resetDefaults?: () => Promise<void>;
  getDefaults?: typeof getTicketEditorDefaults;
}

export const configureEditorDefaults = async (
  deps: ConfigureEditorDefaultsDeps = {},
): Promise<void> => {
  const showQuickPick =
    deps.showQuickPick ??
    ((items, options) => vscode.window.showQuickPick(items, options));
  const configureField = deps.configureField ?? configureEditorDefaultField;
  const resetDefaults = deps.resetDefaults ?? resetEditorDefaults;
  const defaults = (deps.getDefaults ?? getTicketEditorDefaults)();

  const fieldItems: EditorDefaultsQuickPickItem[] = EDITOR_DEFAULT_FIELDS.map((field) => {
    const value = getFieldValue(field, defaults);
    return {
      label: DEFAULT_FIELD_LABELS[field],
      description: value.length > 0 ? value : vscode.l10n.t("(not set)"),
      action: "field",
      field,
    };
  });

  const items: EditorDefaultsQuickPickItem[] = [
    ...fieldItems,
    { label: "", kind: vscode.QuickPickItemKind.Separator },
    {
      label: vscode.l10n.t("Reset editor defaults"),
      action: "reset",
    },
  ];

  const picked = await showQuickPick(items, {
    title: vscode.l10n.t("Configure editor defaults"),
    placeHolder: vscode.l10n.t("Select a field to configure or reset"),
  });

  if (!picked) {
    return;
  }
  if (picked.action === "reset") {
    await resetDefaults();
    return;
  }
  if (picked.action === "field" && picked.field) {
    await configureField(picked.field);
  }
};
