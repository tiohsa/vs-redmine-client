import {
  buildUpdatedProjectIdEdit,
  parseTicketProjectFrontmatter,
  type ProjectIdEditOperation,
} from "./frontmatterProjectEdit";

export interface ProjectOption {
  id: number;
  name: string;
  identifier: string;
}

export interface TicketProjectDocument {
  text: string;
  isCommentDocument: boolean;
}

export interface ProjectQuickPickItem {
  label: string;
  description: string;
  projectId: number;
}

export type ChangeTicketProjectResult =
  | { status: "updated"; previousProjectId?: number; newProjectId: number; projectName: string }
  | { status: "cancelled" }
  | { status: "unchanged"; projectId: number }
  | { status: "ineligible" }
  | { status: "error"; message: string };

export interface ChangeTicketProjectDeps {
  getActiveDocument: () => TicketProjectDocument | undefined;
  listProjects: () => Promise<ProjectOption[]>;
  showQuickPick: (
    items: ProjectQuickPickItem[],
    placeHolder: string,
  ) => Promise<ProjectQuickPickItem | undefined>;
  applyEdit: (edit: ProjectIdEditOperation) => Promise<boolean>;
  onProjectIdApplied?: (projectId: number) => void;
  showWarning: (message: string) => void | Promise<unknown>;
  showError: (message: string) => void | Promise<unknown>;
  t: (message: string, ...args: Array<string | number>) => string;
}

const buildProjectQuickPickItems = (
  projects: ProjectOption[],
  currentProjectId: number | undefined,
  t: ChangeTicketProjectDeps["t"],
): ProjectQuickPickItem[] =>
  projects.map((project) => {
    const baseDescription = `${project.identifier} (#${project.id})`;
    const description = project.id === currentProjectId
      ? `${baseDescription} — ${t("Current")}`
      : baseDescription;
    return {
      label: project.name,
      description,
      projectId: project.id,
    };
  });

export const changeTicketProject = async (
  deps: ChangeTicketProjectDeps,
): Promise<ChangeTicketProjectResult> => {
  const doc = deps.getActiveDocument();
  if (!doc || doc.isCommentDocument) {
    await deps.showWarning(deps.t("Open a Redmine ticket editor to change its project."));
    return { status: "ineligible" };
  }

  const parsed = parseTicketProjectFrontmatter(doc.text);
  if (!parsed) {
    await deps.showWarning(deps.t("Redmine ticket metadata block is missing."));
    return { status: "ineligible" };
  }

  let projects: ProjectOption[];
  try {
    projects = await deps.listProjects();
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    const message = deps.t("Failed to load projects: {0}", detail);
    await deps.showError(message);
    return { status: "error", message };
  }

  if (projects.length === 0) {
    const message = deps.t("No projects available.");
    await deps.showError(message);
    return { status: "error", message };
  }

  const items = buildProjectQuickPickItems(projects, parsed.projectId, deps.t);
  const picked = await deps.showQuickPick(items, deps.t("Select project for this ticket"));
  if (!picked) {
    return { status: "cancelled" };
  }

  if (picked.projectId === parsed.projectId) {
    return { status: "unchanged", projectId: picked.projectId };
  }

  const edit = buildUpdatedProjectIdEdit(parsed, picked.projectId);
  const applied = await deps.applyEdit(edit);
  if (!applied) {
    const message = deps.t("Failed to update project_id in the ticket frontmatter.");
    await deps.showError(message);
    return { status: "error", message };
  }

  deps.onProjectIdApplied?.(picked.projectId);
  return {
    status: "updated",
    previousProjectId: parsed.projectId,
    newProjectId: picked.projectId,
    projectName: picked.label,
  };
};
