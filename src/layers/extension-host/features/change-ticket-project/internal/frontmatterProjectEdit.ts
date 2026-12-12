export interface ParsedProjectFrontmatter {
  issueLine: number;
  frontmatterEndLine: number;
  projectId?: number;
  projectIdLine?: number;
}

export type ProjectIdEditOperation =
  | { kind: "replace"; line: number; text: string }
  | { kind: "insert"; line: number; text: string };

const PROJECT_ID_LINE_PATTERN = /^project_id:\s*(\d*)\s*$/;

export const parseTicketProjectFrontmatter = (
  text: string,
): ParsedProjectFrontmatter | undefined => {
  const lines = text.split(/\r?\n/);
  if (lines.length < 3 || lines[0].trim() !== "---") {
    return undefined;
  }

  let frontmatterEndLine = -1;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === "---") {
      frontmatterEndLine = i;
      break;
    }
  }
  if (frontmatterEndLine === -1) {
    return undefined;
  }

  let issueLine = -1;
  let projectId: number | undefined;
  let projectIdLine: number | undefined;

  for (let i = 1; i < frontmatterEndLine; i++) {
    const trimmed = lines[i].trim();
    if (trimmed === "issue:") {
      issueLine = i;
      break;
    }

    const match = trimmed.match(PROJECT_ID_LINE_PATTERN);
    if (!match) {
      continue;
    }
    projectIdLine = i;
    if (match[1].length > 0) {
      projectId = Number(match[1]);
    }
  }

  if (issueLine === -1) {
    return undefined;
  }

  return {
    issueLine,
    frontmatterEndLine,
    projectId,
    projectIdLine,
  };
};

export const buildUpdatedProjectIdEdit = (
  parsed: ParsedProjectFrontmatter,
  newProjectId: number,
): ProjectIdEditOperation => {
  if (parsed.projectIdLine !== undefined) {
    return {
      kind: "replace",
      line: parsed.projectIdLine,
      text: `project_id: ${newProjectId}`,
    };
  }
  return {
    kind: "insert",
    line: parsed.issueLine,
    text: `project_id: ${newProjectId}\n`,
  };
};
