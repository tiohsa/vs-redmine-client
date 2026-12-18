import type { IssueCreateInput, IssueUpdateInput, IssueUploadInput } from "../../../../redmine-api";
import type { TicketUpdateFields } from "../../../../../../../contracts/redmineTypes";
import type { TicketEditorContent } from "../../views/ticketEditorContent";
import type { TicketCreateRequestSnapshot, TicketUpdateRequestSnapshot } from "../syncEffects";

export type PreparedTicketCreate = {
  parsed: TicketEditorContent;
  projectId: number;
  uploadTokens: IssueUploadInput[];
  imageLinks?: PreparedTicketUpdate["imageLinks"];
  resolved?: any;
  request?: IssueCreateInput;
  snapshot?: TicketCreateRequestSnapshot;
};

export interface PreparedTicketUpdate {
  ticketId: number;
  projectId?: number;
  changes: TicketUpdateFields;
  uniqueChildren: string[];
  imageLinks: Array<{ path: string; range: { start: number; end: number }; resolvedPath: string }>;
  request?: IssueUpdateInput;
  snapshot?: TicketUpdateRequestSnapshot;
  uploadSummary?: any;
  conflictContext?: any;
}
