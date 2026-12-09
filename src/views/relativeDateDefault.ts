export const RELATIVE_DAYS_PATTERN = /^[+-]?\d+$/;

export const isRelativeDaysValue = (value: string): boolean =>
  value === "" || RELATIVE_DAYS_PATTERN.test(value);

const formatLocalIsoDate = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

export const resolveRelativeDateDefault = (
  value: string | undefined,
  now: Date = new Date(),
): string => {
  if (!value || !RELATIVE_DAYS_PATTERN.test(value)) {
    return "";
  }
  const offsetDays = Number.parseInt(value, 10);
  if (!Number.isSafeInteger(offsetDays)) {
    return "";
  }
  const resolved = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + offsetDays,
  );
  if (Number.isNaN(resolved.getTime())) {
    return "";
  }
  return formatLocalIsoDate(resolved);
};

export const resolveDefaultDateMetadata = <
  T extends { start_date?: string; due_date?: string },
>(
  metadata: T,
  now: Date = new Date(),
): T => ({
  ...metadata,
  start_date: resolveRelativeDateDefault(metadata.start_date, now),
  due_date: resolveRelativeDateDefault(metadata.due_date, now),
});
