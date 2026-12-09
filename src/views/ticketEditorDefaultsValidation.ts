import { EditorDefaultField } from "../config/settings";
import { isRelativeDaysValue } from "./relativeDateDefault";
import { TicketEditorDefaults } from "./ticketEditorTypes";

const hasNewline = (value: string): boolean => /[\r\n]/.test(value);

export const normalizeEditorDefaultValue = (
  field: EditorDefaultField,
  value: string,
): string => field === "description" ? value : value.trim();

export const validateEditorDefaultValue = (
  field: EditorDefaultField,
  value: string,
): string | undefined => {
  switch (field) {
    case "subject":
      if (hasNewline(value)) {
        return "Subject must be a single line.";
      }
      return undefined;
    case "tracker":
    case "priority":
    case "status":
      if (hasNewline(value)) {
        return "Metadata values must be a single line.";
      }
      return undefined;
    case "start_date":
    case "due_date":
      if (!isRelativeDaysValue(value)) {
        return `${field} must be a relative day offset (e.g. 0, +7).`;
      }
      return undefined;
    case "description":
    default:
      return undefined;
  }
};

export const validateTicketEditorDefaults = (
  defaults: TicketEditorDefaults,
): string | undefined => {
  const subjectError = validateEditorDefaultValue("subject", defaults.subject);
  if (subjectError) {
    return subjectError;
  }

  const trackerError = validateEditorDefaultValue("tracker", defaults.metadata.tracker);
  if (trackerError) {
    return trackerError;
  }

  const priorityError = validateEditorDefaultValue(
    "priority",
    defaults.metadata.priority,
  );
  if (priorityError) {
    return priorityError;
  }

  const statusError = validateEditorDefaultValue("status", defaults.metadata.status);
  if (statusError) {
    return statusError;
  }

  const startDateError = validateEditorDefaultValue(
    "start_date",
    defaults.metadata.start_date ?? "",
  );
  if (startDateError) {
    return startDateError;
  }

  const dueDateError = validateEditorDefaultValue(
    "due_date",
    defaults.metadata.due_date,
  );
  if (dueDateError) {
    return dueDateError;
  }

  return undefined;
};
