import { buildTicketEditorContent } from "../../layers/extension-host/features/sync-core";
import { IssueMetadata } from "../../layers/extension-host/features/ticket-workspace";
import { buildIssueMetadataFixture } from "./ticketMetadataFixtures";

export const buildTicketEditorMetadataContent = (
  subject: string,
  description: string,
  overrides: Partial<IssueMetadata> = {},
): string =>
  buildTicketEditorContent({
    subject,
    description,
    metadata: buildIssueMetadataFixture(overrides),
  });

export const buildTicketEditorMetadataContentWithChildren = (
  subject: string,
  description: string,
  children: string[],
  overrides: Partial<IssueMetadata> = {},
): string => {
  const metadata = buildIssueMetadataFixture(overrides);
  const metadataLines = [
    "issue:",
    `  tracker:   ${metadata.tracker}`,
    `  priority:  ${metadata.priority}`,
    `  status:    ${metadata.status}`,
    `  due_date:  ${metadata.due_date}`,
  ];
  if (metadata.parent !== undefined) {
    metadataLines.push(`  parent:    ${metadata.parent}`);
  }
  metadataLines.push(
    "  children:",
    ...children.map((child) => `    - ${child}`),
  );
  const metadataBlock = `---\n${metadataLines.join("\n")}\n---`;
  return `${metadataBlock}\n\n# ${subject}\n\n${description}`;
};
