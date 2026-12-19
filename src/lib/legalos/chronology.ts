import { Temporal } from "@js-temporal/polyfill";
import { z } from "zod";
import { scheduleZone } from "./scheduling";
import { buildCrmCsv } from "./crm-utils";

export const period = z
  .strictObject({
    firmId: z.uuid(),
    clientId: z.uuid(),
    matterId: z.uuid(),
    zone: z
      .string()
      .max(100)
      .refine((v) => scheduleZone(v) === v),
    from: z.iso.date(),
    to: z.iso.date(),
  })
  .refine((v) => v.from <= v.to && v.from >= "0001-01-01" && v.to < "9999-12-31");
export function boundaries(from: string, to: string, zone: string) {
  const start = Temporal.PlainDate.from(from).toZonedDateTime(zone).toInstant().toString();
  const end = Temporal.PlainDate.from(to)
    .add({ days: 1 })
    .toZonedDateTime(zone)
    .toInstant()
    .toString();
  return { start, end };
}
export type MomentRow = {
  key: string;
  day: string;
  time: string;
  instant: string;
  kind: string;
  title: string;
  detail: string;
};
export function moment(
  zone: string,
  id: string,
  kind: string,
  date: string,
  title: string,
  detail: string,
): MomentRow {
  const stamp = date.length === 10 ? null : Temporal.Instant.from(date);
  const local = stamp?.toZonedDateTimeISO(zone);
  return {
    key: kind + ":" + id,
    day: local?.toPlainDate().toString() ?? date,
    time: local
      ? local.toPlainTime().toString({ smallestUnit: "minute" }) + " " + local.offset
      : "",
    instant: stamp?.toString() ?? "",
    kind,
    title,
    detail: detail.replaceAll("_", " "),
  };
}
export function ordered(rows: MomentRow[]) {
  return rows.sort(
    (a, b) =>
      a.day.localeCompare(b.day) ||
      (a.instant && b.instant
        ? Temporal.Instant.compare(a.instant, b.instant)
        : a.instant.localeCompare(b.instant)) ||
      a.key.localeCompare(b.key),
  );
}
export function chronologyCsv(rows: MomentRow[], zone: string, reference: string) {
  return buildCrmCsv(
    ["Matter", "Date", "Time and offset", "Zone", "Event", "Title", "Details", "Source key"],
    rows.map((r) => [reference, r.day, r.time, zone, r.kind, r.title, r.detail, r.key]),
  );
}
