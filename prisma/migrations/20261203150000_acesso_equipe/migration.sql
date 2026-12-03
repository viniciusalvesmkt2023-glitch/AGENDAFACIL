-- Acesso da equipe: profissional com login próprio (só agenda e novo agendamento)
ALTER TABLE "User" ADD COLUMN "professionalId" TEXT;
CREATE UNIQUE INDEX "User_professionalId_key" ON "User"("professionalId");
ALTER TABLE "User" ADD CONSTRAINT "User_professionalId_fkey" FOREIGN KEY ("professionalId") REFERENCES "Professional"("id") ON DELETE CASCADE ON UPDATE CASCADE;
