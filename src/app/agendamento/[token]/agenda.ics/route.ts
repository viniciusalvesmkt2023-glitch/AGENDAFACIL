import { db } from "@/lib/db";
import { localToUtc } from "@/lib/time";

/** "Salvar na agenda": arquivo .ics que o celular abre direto no calendário. */
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const a = await db.appointment.findUnique({
    where: { cancelToken: token },
    include: { business: true, service: true, professional: true },
  });
  if (!a || a.status === "CANCELED") return new Response("Agendamento não encontrado.", { status: 404 });
  const b = a.business;
  const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/([,;])/g, "\\$1");
  const start = localToUtc(a.date, a.startMinutes);
  const end = localToUtc(a.date, a.endMinutes);
  const link = new URL(`/agendamento/${token}`, req.url).toString();
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//HoraBoa//Agendamento//PT",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${a.id}@horaboa`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${esc(`${a.service.name} · ${b.name}`)}`,
    `DESCRIPTION:${esc(`Com ${a.professional.name}. Para trocar ou cancelar: ${link}`)}`,
    ...(b.homeService || !b.address ? [] : [`LOCATION:${esc(b.address)}`]),
    `URL:${link}`,
    "BEGIN:VALARM",
    "TRIGGER:-PT1H",
    "ACTION:DISPLAY",
    `DESCRIPTION:${esc(`${a.service.name} daqui a 1 hora`)}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return new Response(lines.join("\r\n") + "\r\n", {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="horario-${a.date}.ics"`,
      "Cache-Control": "no-store",
    },
  });
}
