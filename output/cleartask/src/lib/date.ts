import {
  startOfDay,
  isToday,
  isThisWeek,
  isBefore,
  parseISO,
  format,
  isValid,
} from 'date-fns';

export function parseDate(dateString: string | null): Date | null {
  if (!dateString) return null;
  const date = parseISO(dateString);
  return isValid(date) ? date : null;
}

export function formatDate(date: Date | null): string {
  if (!date) return '';
  return format(date, 'yyyy-MM-dd');
}

export function formatDateDisplay(date: Date | null): string {
  if (!date) return '无日期';
  if (isToday(date)) return '今天';
  return format(date, 'M月d日');
}

export function isTaskToday(dateString: string | null): boolean {
  const date = parseDate(dateString);
  if (!date) return false;
  return isToday(date);
}

export function isTaskThisWeek(dateString: string | null): boolean {
  const date = parseDate(dateString);
  if (!date) return false;
  return isThisWeek(date, { weekStartsOn: 1 }); // Week starts on Monday
}

export function isTaskOverdue(dateString: string | null): boolean {
  const date = parseDate(dateString);
  if (!date) return false;
  return isBefore(date, startOfDay(new Date()));
}

export function getTodayString(): string {
  return format(new Date(), 'yyyy-MM-dd');
}

export function getRelativeDateLabel(dateString: string | null): string {
  const date = parseDate(dateString);
  if (!date) return '无日期';
  if (isToday(date)) return '今天';
  if (isTaskOverdue(dateString)) return '已逾期';
  return format(date, 'M月d日');
}
