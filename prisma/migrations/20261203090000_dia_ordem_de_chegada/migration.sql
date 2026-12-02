-- Dias abertos por ordem de chegada (sem agendamento pela página)
ALTER TABLE "WorkingHour" ADD COLUMN "walkIn" BOOLEAN NOT NULL DEFAULT false;
