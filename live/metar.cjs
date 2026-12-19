"use strict";
// Port of the frozen parser rules in whiteout/archive.py for live IEM CSV text.
// Same header, same exclusions: on-the-hour reports only, unsupported formats
// (including correction-prefixed reports) dropped, conflicting hours dropped.

const HEADER = new RegExp(
  "^(?:METAR |SPECI )?VIDP (\\d{6})Z (?:(?:AUTO|COR) )*" +
  "(?:\\d{3}|VRB|///)(\\d{2,3}|//)(?:G\\d{2,3})?KT " +
  "(?:\\d{3}V\\d{3} )?(\\d{4}|CAVOK)(?= |$)"
);
const TEMPERATURE = /\b(M?\d{2})\/(M?\d{2})(?= |$)/;
const FORECAST = /\b(?:TREND|TEMPO|BECMG|NOSIG|RMK)\b/;
const VALID = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/;

function stripEnds(text, chars) {
  let start = 0, end = text.length;
  while (start < end && chars.includes(text[start])) start++;
  while (end > start && chars.includes(text[end - 1])) end--;
  return text.slice(start, end);
}

function dayTime(ms) {
  const d = new Date(ms);
  return [d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes()]
    .map(n => String(n).padStart(2, "0")).join("");
}

function observedFields(raw, ms) {
  const observed = raw.split(FORECAST, 1)[0].trim();
  const match = HEADER.exec(observed);
  if (!match || match[1] !== dayTime(ms)) return null;
  const code = match[3];
  const high = code === "9999" || code === "CAVOK";
  const temp = TEMPERATURE.exec(observed);
  const [air, dew] = temp ? [temp[1], temp[2]].map(p => parseInt(p.replace("M", "-"), 10)) : [null, null];
  return {
    visibility: high ? 10000 : parseInt(code, 10),
    low: code === "0000",
    high,
    wind: match[2] === "//" ? null : parseInt(match[2], 10),
    spread: air === null || dew === null ? null : air - dew,
    corrected: observed.split(/\s+/).includes("COR"),
  };
}

/** Parse IEM "onlycomma" METAR CSV. Returns hourly observations keyed by UTC ms. */
function parseCsv(text) {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter(line => line !== "");
  if (lines[0] !== "station,valid,metar") throw new Error("Unexpected IEM CSV header");
  const counts = { raw: 0, invalid_row: 0, invalid_time: 0, off_hour: 0, unsupported_report: 0 };
  const byHour = new Map();
  let latest = null;
  for (const line of lines.slice(1)) {
    counts.raw++;
    const first = line.indexOf(","), second = line.indexOf(",", first + 1);
    const station = line.slice(0, first), valid = line.slice(first + 1, second);
    const metar = second < 0 ? "" : line.slice(second + 1);
    if (first < 0 || second < 0 || station !== "VIDP" || !valid || !metar || line.includes('"')) {
      counts.invalid_row++;
      continue;
    }
    const v = VALID.exec(valid);
    const ms = v ? Date.UTC(+v[1], +v[2] - 1, +v[3], +v[4], +v[5]) : NaN;
    if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 16).replace("T", " ") !== valid) {
      counts.invalid_time++;
      continue;
    }
    latest = latest === null ? ms : Math.max(latest, ms);
    if (new Date(ms).getUTCMinutes()) {
      counts.off_hour++;
      continue;
    }
    const raw = stripEnds(metar, " =");
    const item = observedFields(raw, ms);
    if (!item) {
      counts.unsupported_report++;
      continue;
    }
    if (!byHour.has(ms)) byHour.set(ms, new Map());
    byHour.get(ms).set(raw, item);
  }
  const observations = new Map();
  counts.conflicting_hours = 0;
  for (const [ms, items] of byHour) {
    if (items.size === 1) observations.set(ms, items.values().next().value);
    else counts.conflicting_hours++;
  }
  return { observations, counts, latestReport: latest };
}

module.exports = { parseCsv, observedFields };
