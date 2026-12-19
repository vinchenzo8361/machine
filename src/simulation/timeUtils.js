/**
 * Calendar & era formatting utilities.
 * Uses a clean 360-day year (12 months × 30 days × 24 hours) so tick math stays exact.
 */

import {
  DAYS_PER_MONTH,
  HISTORICAL_ERAS,
  HOURS_PER_DAY,
  HOURS_PER_YEAR,
  MONTHS_PER_YEAR,
} from '../data/constants.js';

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function tickToDateParts(tick, startYear = 1) {
  const safeTick = Math.max(0, Math.floor(tick));
  const totalHoursFromStartYear = safeTick + (startYear - 1) * HOURS_PER_YEAR;
  const year = Math.floor(totalHoursFromStartYear / HOURS_PER_YEAR) + 1;
  const remYear = totalHoursFromStartYear % HOURS_PER_YEAR;
  const monthIndex = Math.floor(remYear / (DAYS_PER_MONTH * HOURS_PER_DAY)) % MONTHS_PER_YEAR;
  const remMonth = remYear % (DAYS_PER_MONTH * HOURS_PER_DAY);
  const day = Math.floor(remMonth / HOURS_PER_DAY) + 1;
  const hour = remMonth % HOURS_PER_DAY;
  return { year, monthIndex, monthName: MONTH_NAMES[monthIndex], day, hour };
}

export function formatSimDate(tick, startYear = 1) {
  const { year, monthName, day } = tickToDateParts(tick, startYear);
  const yearStr = year < 1000 ? `Yr ${String(year).padStart(4, '0')}` : String(year);
  return `${day} ${monthName} ${yearStr}`;
}

export function formatSimDateTime(tick, startYear = 1) {
  const { year, monthName, day, hour } = tickToDateParts(tick, startYear);
  const yearStr = year < 1000 ? `Yr ${String(year).padStart(4, '0')}` : String(year);
  const hourStr = `${String(hour).padStart(2, '0')}:00`;
  return { date: `${day} ${monthName} ${yearStr}`, time: hourStr, hour, year };
}

export function getEraForYear(year) {
  return (
    HISTORICAL_ERAS.find((era) => year >= era.minYear && year <= era.maxYear) ??
    HISTORICAL_ERAS[HISTORICAL_ERAS.length - 1]
  );
}
