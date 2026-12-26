// Reading and writing .ics calendar files (the format is RFC 5545).
import { parseDate, toISODate } from './dates.js';

/** Due dates as a calendar file, each asking for a reminder: 24 hours before for timed
 *  items, and 6 PM the evening before for all-day ones. */
export function toICS(tasks, name, now) {
  const e = (s) =>
      s
        .replace(/\\/g, '\\\\')
        .replace(/\n/g, ' ')
        .replace(/([,;])/g, '\\$1'),
    z = (d) => d.toISOString().replace(/[-:]|\.\d+/g, ''),
    d8 = (d) => toISODate(d).replace(/-/g, ''),
    out = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Form and Flow Studio//Campus Flow//EN'];
  for (const t of tasks) {
    const d = parseDate(t.date),
      c = name(t);
    out.push('BEGIN:VEVENT', 'UID:' + t.id + '@campusflow', 'DTSTAMP:' + z(now));
    if (t.time) {
      const [h, m] = t.time.split(':');
      d.setHours(h, m);
      out.push('DTSTART:' + z(d), 'DTEND:' + z(new Date(+d + 15 * 6e4)));
    } else
      out.push(
        'DTSTART;VALUE=DATE:' + d8(d),
        'DTEND;VALUE=DATE:' + d8(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)),
      );
    out.push(
      'SUMMARY:' + e(t.title + (c ? ' (' + c + ')' : '')),
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      'DESCRIPTION:' + e(t.title),
      'TRIGGER:' + (t.time ? '-P1D' : '-PT6H'),
      'END:VALARM',
      'END:VEVENT',
    );
  }
  out.push('END:VCALENDAR');
  const enc = new TextEncoder();
  return (
    out
      .map((l) => {
        let s = '',
          n = 0;
        for (const ch of l) {
          const b = enc.encode(ch).length;
          if (n + b > 74) {
            s += '\r\n ';
            n = 1;
          }
          s += ch;
          n += b;
        }
        return s;
      })
      .join('\r\n') + '\r\n'
  );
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

/** Events from a calendar file. Repeating events are counted, not expanded. */
export function parseICS(text) {
  const L = text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/),
    out = [];
  let e = null,
    sub = 0,
    repeat = 0;
  for (const l of L) {
    if (l === 'BEGIN:VEVENT') {
      e = {};
      sub = 0;
      continue;
    }
    if (!e) continue;
    if (l.startsWith('BEGIN:')) {
      sub++;
      continue;
    }
    if (l === 'END:VEVENT') {
      if (e.rr) repeat++;
      else if (e.date && e.title) out.push(e);
      e = null;
      continue;
    }
    if (l.startsWith('END:')) {
      sub--;
      continue;
    }
    if (sub) continue;
    const k = l.match(/^([A-Z-]+)(?:;(?:"[^"]*"|[^":])*)?:(.*)$/);
    if (!k) continue;
    const v = k[2];
    if (k[1] === 'SUMMARY')
      e.title = v
        .replace(/\\n/gi, ' ')
        .replace(/\\([,;\\])/g, '$1')
        .trim();
    else if (k[1] === 'UID') e.uid = shortUid(v);
    else if (k[1] === 'RRULE') e.rr = 1;
    else if (k[1] === 'DTSTART') {
      const m = v.match(/^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)\d\d(Z)?)?/);
      if (!m) continue;
      if (m[6]) {
        const d = new Date(Date.UTC(m[1], m[2] - 1, m[3], m[4], m[5]));
        e.date = toISODate(d);
        e.time =
          String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
      } else {
        e.date = m[1] + '-' + m[2] + '-' + m[3];
        e.time = m[4] ? m[4] + ':' + m[5] : '';
      }
    }
  }
  return { events: out, repeat };
}
