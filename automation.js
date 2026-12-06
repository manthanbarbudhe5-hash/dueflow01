const cron = require("node-cron");
const prisma = require("./db");
const { sendPaymentReminder } = require("./whatsapp");

function reminderStage(daysOverdue) {
  if (daysOverdue <= -2) return "PRE_DUE";       // two days before due date
  if (daysOverdue === 0) return "DUE_TODAY";
  if (daysOverdue >= 1 && daysOverdue <= 3) return "OVERDUE_1_3";
  if (daysOverdue >= 4 && daysOverdue <= 7) return "OVERDUE_4_7";
  if (daysOverdue > 7) return "OVERDUE_7_PLUS";
  return null;
}
function startOfLocalDay(timeZone = "Asia/Kolkata") {
  // Cron executes in the configured timezone; use a stable UTC date key for idempotency.
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}
function dayDiff(dueDate, today) {
  return Math.round((Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()) -
    Date.UTC(dueDate.getUTCFullYear(), dueDate.getUTCMonth(), dueDate.getUTCDate())) / 86400000);
}
async function runDailyReminders() {
  const today = startOfLocalDay();
  const invoices = await prisma.invoice.findMany({
    where: { status: "UNPAID" },
    include: { customer: true, user: true }
  });

  let processed = 0;
  for (const invoice of invoices) {
    const daysOverdue = dayDiff(invoice.dueDate, today);
    const stage = reminderStage(daysOverdue);
    if (!stage) continue;

    const key = `${invoice.id}:${today.toISOString().slice(0, 10)}:${stage}`;
    const already = await prisma.reminderLog.findUnique({ where: { idempotencyKey: key } });
    if (already) continue;

    const log = await prisma.reminderLog.create({
      data: {
        invoiceId: invoice.id,
        channel: "WHATSAPP",
        stage,
        scheduledAt: new Date(),
        status: "QUEUED",
        idempotencyKey: key
      }
    });

    try {
      if (process.env.AUTOMATION_DRY_RUN !== "false") {
        await prisma.reminderLog.update({ where: { id: log.id }, data: { status: "SKIPPED" } });
      } else {
        const result = await sendPaymentReminder({
          phone: invoice.customer.phone,
          customerName: invoice.customer.name,
          businessName: invoice.user.businessName,
          amount: `${invoice.currency} ${(invoice.amountPaise / 100).toFixed(2)}`,
          dueDate: invoice.dueDate.toISOString().slice(0, 10),
          invoiceNo: invoice.invoiceNo
        });
        await prisma.reminderLog.update({
          where: { id: log.id },
          data: result.skipped
            ? { status: "SKIPPED", error: result.reason }
            : { status: "SENT", sentAt: new Date(), providerId: result.providerId }
        });
      }
      processed++;
    } catch (error) {
      await prisma.reminderLog.update({
        where: { id: log.id },
        data: { status: "FAILED", error: String(error.message).slice(0, 500) }
      });
      console.error("Reminder failed:", invoice.invoiceNo, error.message);
    }
  }
  console.log(`[automation] checked ${invoices.length} unpaid invoices; processed ${processed}`);
}
function startAutomation() {
  const expression = process.env.AUTOMATION_CRON || "0 9 * * *";
  const timezone = process.env.AUTOMATION_TIMEZONE || "Asia/Kolkata";
  if (!cron.validate(expression)) throw new Error("AUTOMATION_CRON is not a valid cron expression");
  cron.schedule(expression, () => runDailyReminders().catch(console.error), { timezone });
  console.log(`[automation] scheduled "${expression}" (${timezone}); dry-run=${process.env.AUTOMATION_DRY_RUN !== "false"}`);
}
module.exports = { startAutomation, runDailyReminders, reminderStage };
