-- Agenda da loja por link secreto (iCalendar): o lojista assina no Google Agenda
ALTER TABLE "Store" ADD COLUMN "calendarToken" TEXT;
CREATE UNIQUE INDEX "Store_calendarToken_key" ON "Store"("calendarToken");
