// Reading and writing .ics calendar files (the format is RFC 5545).
import { parseDate, toISODate } from './dates.js';

/** Commas, semicolons and backslashes have meanings of their own in these files. */
const escapeText = (text) =>
  text
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, ' ')
    .replace(/([,;])/g, '\\$1');
const unescapeText = (text) =>
  text
    .replace(/\\n/gi, ' ')
    .replace(/\\([,;\\])/g, '$1')
    .trim();

const toUTC = (date) => date.toISOString().replace(/[-:]|\.\d+/g, '');
const toDay = (date) => toISODate(date).replace(/-/g, '');

const LONGEST_LINE = 74; // The format allows 75 bytes, and one is the space before a carried-on line.
function foldLine(line) {
  const encoder = new TextEncoder();
  let folded = '';
  let length = 0;
  for (const character of line) {
    const bytes = encoder.encode(character).length;
    if (length + bytes > LONGEST_LINE) {
      folded += '\r\n ';
      length = 1;
    }
    folded += character;
    length += bytes;
  }
  return folded;
}

/**
 * Due dates as a calendar file, each asking for a reminder: 24 hours before for timed items, and
 * 6 PM the evening before for all-day ones.
 */
export function toICS(tasks, className, now) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Form and Flow Studio//Campus Flow//EN',
  ];
  for (const task of tasks) {
    const start = parseDate(task.date);
    const course = className(task);
    lines.push('BEGIN:VEVENT', `UID:${task.id}@campusflow`, `DTSTAMP:${toUTC(now)}`);
    if (task.time) {
      start.setHours(...task.time.split(':'));
      const end = new Date(+start + 15 * 60_000);
      lines.push(`DTSTART:${toUTC(start)}`, `DTEND:${toUTC(end)}`);
    } else {
      const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1);
      lines.push(`DTSTART;VALUE=DATE:${toDay(start)}`, `DTEND;VALUE=DATE:${toDay(end)}`);
    }
    lines.push(
      `SUMMARY:${escapeText(course ? `${task.title} (${course})` : task.title)}`,
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeText(task.title)}`,
      `TRIGGER:${task.time ? '-P1D' : '-PT6H'}`,
      'END:VALARM',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return `${lines.map(foldLine).join('\r\n')}\r\n`;
}

const MAX_UID = 200;
/**
 * Some calendars use very long event ids, which the database would refuse. Long ones are cut, with
 * a short hash of the whole id on the end so two that start the same don't get mixed up.
 */
export function shortUid(uid) {
  if (uid.length <= MAX_UID) return uid;
  let hash = 5381;
  for (let i = 0; i < uid.length; i++) hash = ((hash * 33) ^ uid.charCodeAt(i)) >>> 0;
  return `${uid.slice(0, MAX_UID - 9)}~${hash.toString(16).padStart(8, '0')}`;
}

/** A time in a named zone, like "America/New_York", as an instant. Null if the zone is unknown. */
function inZone([year, month, day, hour, minute], zone) {
  try {
    const guess = Date.UTC(year, month - 1, day, hour, minute);
    const shown = new Date(guess).toLocaleString('en-US', { timeZone: zone, hourCycle: 'h23' });
    const [mo, d, y, h, mi] = shown.match(/\d+/g).map(Number);
    return new Date(guess - (Date.UTC(y, mo - 1, d, h, mi) - guess));
  } catch {
    return null; // Outlook uses names like "Central Standard Time". Read those as local time.
  }
}

const PROPERTY = /^([A-Z-]+)((?:;(?:"[^"]*"|[^":])*)?):(.*)$/;
const DATE_TIME = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)\d\d(Z)?)?/;

/** The date and time of a DTSTART line, moved into this device's time zone. */
function readStart(options, value) {
  const match = value.match(DATE_TIME);
  if (!match) return {};
  const [, year, month, day, hour, minute, isUTC] = match;
  // A damaged file can hold a day like month 13. Leave that event out instead of saving it.
  const written = `${year}-${month}-${day}`;
  if (toISODate(parseDate(written)) !== written || hour > 23 || minute > 59) return {};
  // Some feeds add a time to all-day events, so go by what the line says it is.
  const isAllDay = !hour || /;VALUE=DATE(;|$)/.test(options);
  if (isAllDay) return { date: written, time: '' };

  const zone = isUTC ? 'UTC' : options.match(/;TZID="?([^";]+)/)?.[1];
  const instant = zone && inZone([year, month, day, hour, minute], zone);
  if (!instant) return { date: written, time: `${hour}:${minute}` };
  const pad = (n) => String(n).padStart(2, '0');
  return {
    date: toISODate(instant),
    time: `${pad(instant.getHours())}:${pad(instant.getMinutes())}`,
  };
}

/** Events from a calendar file. Repeating events are counted, not expanded. */
export function parseICS(text) {
  const lines = text.replace(/\r?\n[ \t]/g, '').split(/\s*\r?\n/);
  const events = [];
  let repeat = 0;
  let event = null; // The one being read.
  let depth = 0; // Above 0 inside something nested in the event, such as its alarm.

  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') {
      event = { isRepeat: false, isSkipped: false };
      depth = 0;
    } else if (!event) continue;
    else if (line === 'END:VEVENT') {
      const { isRepeat, isSkipped, ...found } = event;
      if (isRepeat) repeat++;
      else if (!isSkipped && found.date && found.title) events.push(found);
      event = null;
    } else if (line.startsWith('BEGIN:')) depth++;
    else if (line.startsWith('END:')) depth--;
    else if (!depth) {
      const [, name, options, value] = line.match(PROPERTY) || [];
      if (name === 'SUMMARY') event.title = unescapeText(value);
      else if (name === 'UID') event.uid = shortUid(value);
      else if (name === 'URL') event.url = value;
      else if (name === 'DTSTART') Object.assign(event, readStart(options, value));
      else if (name === 'RRULE') event.isRepeat = true;
      // One changed date of a repeating event, which is being skipped anyway.
      else if (name === 'RECURRENCE-ID') event.isSkipped = true;
      else if (name === 'STATUS' && value === 'CANCELLED') event.isSkipped = true;
    }
  }
  return { events, repeat };
}
