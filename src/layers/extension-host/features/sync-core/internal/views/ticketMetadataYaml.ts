import {
  ISSUE_METADATA_KEYS,
  ISSUE_METADATA_REQUIRED_KEYS,
  IssueMetadata,
  IssueMetadataKey,
} from "../../../ticket-workspace";
import { FrontmatterControlFields } from "./ticketMetadataControlFields";
import { TicketMode } from "./ticketSaveTypes";

const VALID_TICKET_MODES: TicketMode[] = ["new-ticket", "ticket-create", "ticket-update", "comment"];

/**
 * メタデータブロック全体テキストから `issue:` より前の制御フィールド部分と
 * `issue:` ブロック部分を分離する。
 */
export const splitMetadataBlockText = (
  text: string,
): { controlText: string; issueText: string } => {
  const lines = text.split(/\r?\n/);
  const issueLineIndex = lines.findIndex((line) => line.trim() === "issue:");
  if (issueLineIndex === -1) {
    return { controlText: text, issueText: "" };
  }
  return {
    controlText: lines.slice(0, issueLineIndex).join("\n"),
    issueText: lines.slice(issueLineIndex).join("\n"),
  };
};

/**
 * 制御フィールドの flat YAML テキストをパースする。
 * 未知のキーは warn-and-ignore。
 */
export const parseFrontmatterControlFields = (text: string): FrontmatterControlFields => {
  const fields: FrontmatterControlFields = {};
  const lines = text.split(/\r?\n/);

  for (const line of lines) {
    if (line.trim().length === 0) { continue; }
    const match = line.match(/^([a-z_]+):\s*(.*)$/);
    if (!match) { continue; }

    const key = match[1];
    const value = match[2].trim();

    switch (key) {
      case "mode":
        if ((VALID_TICKET_MODES as string[]).includes(value)) {
          fields.mode = value as TicketMode;
        }
        break;
      case "project_id":
        if (/^\d+$/.test(value)) { fields.project_id = Number(value); }
        break;
      case "issue_id":
        if (value.length === 0) {
          fields.issue_id = null;
        } else if (/^\d+$/.test(value)) {
          fields.issue_id = Number(value);
        }
        break;
      case "parent_issue_id":
        if (/^\d+$/.test(value)) { fields.parent_issue_id = Number(value); }
        break;
      case "draft_id":
        if (value.length > 0) { fields.draft_id = value; }
        break;
      case "last_synced_at":
        if (value.length > 0) { fields.last_synced_at = value; }
        break;
      case "lock_version":
        if (/^\d+$/.test(value)) { fields.lock_version = Number(value); }
        break;
      default:
        break;
    }
  }

  return fields;
};

/**
 * 制御フィールドを flat YAML テキストにシリアライズする。
 */
export const serializeFrontmatterControlFields = (fields: FrontmatterControlFields): string => {
  const lines: string[] = [];
  if (fields.mode !== undefined) { lines.push(`mode: ${fields.mode}`); }
  if (fields.project_id !== undefined) { lines.push(`project_id: ${fields.project_id}`); }
  if (fields.issue_id === null) {
    lines.push("issue_id:");
  } else if (fields.issue_id !== undefined) {
    lines.push(`issue_id: ${fields.issue_id}`);
  }
  if (fields.parent_issue_id !== undefined) { lines.push(`parent_issue_id: ${fields.parent_issue_id}`); }
  if (fields.draft_id !== undefined) { lines.push(`draft_id: ${fields.draft_id}`); }
  if (fields.last_synced_at !== undefined) { lines.push(`last_synced_at: ${fields.last_synced_at}`); }
  if (fields.lock_version !== undefined) { lines.push(`lock_version: ${fields.lock_version}`); }
  return lines.join("\n");
};

const stripInlineComment = (value: string): string => {
  const index = value.indexOf(" #");
  if (index === -1) {
    return value;
  }
  return value.slice(0, index).trimEnd();
};

const requireValue = (key: IssueMetadataKey, value: string): void => {
  if (key !== "due_date" && key !== "start_date" && value.length === 0) {
    throw new Error(`Metadata value required: ${key}`);
  }
  if (key === "due_date" && value.length > 0 && !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error("due_date must be YYYY-MM-DD");
  }
  if (key === "parent" && value.length > 0 && !/^\d+$/.test(value)) {
    throw new Error("parent must be a numeric ID.");
  }
  if (key === "start_date" && value.length > 0 && !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error("start_date must be YYYY-MM-DD");
  }
  if (key === "done_ratio" && value.length > 0) {
    const ratio = Number(value);
    if (Number.isNaN(ratio) || ratio < 0 || ratio > 100) {
      throw new Error("done_ratio must be a number between 0 and 100.");
    }
  }
  if (key === "estimated_hours" && value.length > 0) {
    const hours = Number(value);
    if (Number.isNaN(hours)) {
      throw new Error("estimated_hours must be a number.");
    }
  }
};

export const parseIssueMetadataYaml = (text: string, allowEmptyStatus = false): IssueMetadata => {
  const lines = text.split(/\r?\n/);
  const values: Partial<IssueMetadata> = {};
  const seen = new Set<IssueMetadataKey>();
  const keyOrder: IssueMetadataKey[] = [];
  let sawIssue = false;
  let readingChildren = false;

  lines.forEach((line, index) => {
    if (line.trim().length === 0) {
      if (readingChildren) {
        throw new Error("children entries cannot be empty.");
      }
      return;
    }

    if (!sawIssue) {
      const trimmed = line.trim();
      if (trimmed === "issue:") {
        sawIssue = true;
        return;
      }
      if (
        trimmed.startsWith("mode:") ||
        trimmed.startsWith("issue_id:") ||
        trimmed.startsWith("project_id:")
      ) {
        return;
      }
      throw new Error("Metadata must start with 'issue:'");
    }

    if (!line.startsWith("  ")) {
      throw new Error("Only issue block keys are allowed.");
    }
    if (line.startsWith("   ")) {
      if (!line.startsWith("    -")) {
        throw new Error("Nested keys are not allowed.");
      }
    }

    if (line.startsWith("    -")) {
      if (!readingChildren) {
        throw new Error("Arrays are not allowed.");
      }
      const childValue = line.replace(/^ {4}-\s*/, "").trim();
      if (childValue.length === 0) {
        throw new Error("children entries cannot be empty.");
      }
      if (!values.children) {
        values.children = [];
      }
      values.children.push(childValue);
      return;
    }

    const trimmed = line.trim();
    if (trimmed.startsWith("-")) {
      throw new Error("Arrays are not allowed.");
    }

    const match = line.match(/^ {2}([a-z_]+):(.*)$/);
    if (!match) {
      throw new Error(`Invalid metadata line at ${index + 1}`);
    }

    const key = match[1] as IssueMetadataKey;
    if (!ISSUE_METADATA_KEYS.includes(key)) {
      throw new Error(`Unknown metadata key: ${key}`);
    }
    if (seen.has(key)) {
      throw new Error(`Duplicate metadata key: ${key}`);
    }
    seen.add(key);
    keyOrder.push(key);

    const rawValue = stripInlineComment(match[2]);
    const value = rawValue.trim();

    if (key === "children") {
      if (value.length > 0) {
        throw new Error("children must be a list.");
      }
      readingChildren = true;
      values.children = [];
      return;
    }

    if (key === "parent") {
      readingChildren = false;
      requireValue(key, value);
      values.parent = Number(value);
      return;
    }

    if (key === "done_ratio") {
      readingChildren = false;
      if (value.length > 0) {
        const ratio = Number(value);
        if (Number.isNaN(ratio) || ratio < 0 || ratio > 100) {
          throw new Error("done_ratio must be a number between 0 and 100.");
        }
        values.done_ratio = ratio;
      }
      return;
    }

    if (key === "estimated_hours") {
      readingChildren = false;
      if (value.length > 0) {
        const hours = Number(value);
        if (Number.isNaN(hours)) {
          throw new Error("estimated_hours must be a number.");
        }
        values.estimated_hours = hours;
      }
      return;
    }

    if (key === "assignee_id") {
      readingChildren = false;
      if (value.length === 0) {
        return;
      }
      const id = Number(value);
      if (Number.isNaN(id) || !Number.isInteger(id) || id <= 0) {
        throw new Error("assignee_id must be a positive integer.");
      }
      values.assignee_id = id;
      return;
    }

    if (key === "assignee") {
      readingChildren = false;
      if (value.length > 0) {
        values.assignee = value;
      }
      return;
    }

    readingChildren = false;
    if (key !== "status" || !allowEmptyStatus) { requireValue(key, value); }
    values[key] = value;
  });

  if (!sawIssue) {
    throw new Error("Metadata must include issue block.");
  }

  if (values.children && values.children.length === 0) {
    throw new Error("children entries cannot be empty.");
  }
  if (values.children && values.children.length > 50) {
    throw new Error("children exceeds limit (50).");
  }

  ISSUE_METADATA_REQUIRED_KEYS.forEach((key) => {
    if (values[key] === undefined) {
      throw new Error(`Missing metadata key: ${key}`);
    }
  });

  return { ...values, keyOrder } as IssueMetadata;
};

export const serializeIssueMetadataYaml = (metadata: IssueMetadata): string => {
  const lines = ["issue:"];
  const defaultOrder: IssueMetadataKey[] = [
    "tracker",
    "priority",
    "status",
    "assignee",
    "assignee_id",
    "start_date",
    "due_date",
    "done_ratio",
    "estimated_hours",
    "parent",
    "children",
  ];

  const rawOrder = metadata.keyOrder && metadata.keyOrder.length > 0 ? metadata.keyOrder : defaultOrder;
  // Ensure start_date always precedes due_date regardless of stored keyOrder
  const order = (() => {
    const dueDateIdx = rawOrder.indexOf("due_date");
    const startDateIdx = rawOrder.indexOf("start_date");
    if (dueDateIdx === -1) {
      return rawOrder;
    }
    if (startDateIdx === -1) {
      // start_date missing: insert just before due_date
      const result = [...rawOrder];
      result.splice(dueDateIdx, 0, "start_date");
      return result;
    }
    if (startDateIdx > dueDateIdx) {
      // start_date is after due_date: move it to just before due_date
      const result = rawOrder.filter((k) => k !== "start_date") as IssueMetadataKey[];
      const newDueDateIdx = result.indexOf("due_date");
      result.splice(newDueDateIdx, 0, "start_date");
      return result;
    }
    return rawOrder;
  })();
  const processed = new Set<IssueMetadataKey>();

  // Process keys in order
  order.forEach((key) => {
    if (processed.has(key)) {
      return;
    }
    serializeField(lines, key, metadata);
    processed.add(key);
  });

  // Process any remaining keys (e.g. newly added optional fields not in template)
  defaultOrder.forEach((key) => {
    if (processed.has(key)) {
      return;
    }
    serializeField(lines, key, metadata);
    processed.add(key);
  });

  return lines.join("\n");
};

const serializeField = (lines: string[], key: IssueMetadataKey, metadata: IssueMetadata): void => {
  const value = metadata[key];
  const alwaysShow = key === "start_date" || key === "due_date" || key === "assignee" || key === "assignee_id";
  if (value === undefined && !alwaysShow) {
    return;
  }

  switch (key) {
    case "tracker":
      lines.push(`  tracker:   ${value}`);
      break;
    case "priority":
      lines.push(`  priority:  ${value}`);
      break;
    case "status":
      lines.push(`  status:    ${value}`);
      break;
    case "due_date":
      lines.push(`  due_date:  ${value ?? ""}`);
      break;
    case "start_date":
      lines.push(`  start_date: ${value ?? ""}`);
      break;
    case "done_ratio":
      lines.push(`  done_ratio: ${value}`);
      break;
    case "estimated_hours":
      lines.push(`  estimated_hours: ${value}`);
      break;
    case "parent":
      lines.push(`  parent:    ${value}`);
      break;
    case "children":
      if (Array.isArray(value) && value.length > 0) {
        lines.push("  children:");
        value.forEach((child: string) => {
          lines.push(`    - ${child}`);
        });
      }
      break;
    case "assignee":
      lines.push(`  assignee:  ${value ?? ""}`);
      break;
    case "assignee_id":
      lines.push(`  assignee_id: ${value ?? ""}`);
      break;
  }
};
