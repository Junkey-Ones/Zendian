/** UTC is used only for calendar validation, avoiding local timezone and DST shifts. */
function isCalendarDay(value: string): boolean {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const day = new Date(value + "T00:00:00Z");
  return Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) === value;
}

/** A missing start date means that only the deadline is known, regardless of creation date. */
export function isTaskScheduleValid(due?: string, time?: string, startDate?: string): boolean {
  if (due !== undefined && due !== "" && !isCalendarDay(due)) return false;
  if (startDate !== undefined && startDate !== "" && !isCalendarDay(startDate)) return false;
  if (time !== undefined && time !== "" && (!due || typeof time !== "string" || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time))) return false;
  return !startDate || !due || startDate <= due;
}
