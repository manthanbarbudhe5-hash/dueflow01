require("dotenv").config();
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const { z } = require("zod");
const path = require("path");
const prisma = require("./db");
const { register, login, requireAuth } = require("./auth");
const { startAutomation, runDailyReminders } = require("./automation");

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  throw new Error("Set JWT_SECRET to a random value of at least 32 characters");
}
const app = express();
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: process.env.APP_ORIGIN || "http://localhost:4000" }));
app.use(express.json({ limit: "100kb" }));
app.use("/api/auth", rateLimit({ windowMs: 15 * 60 * 1000, limit: 20 }));
app.use(express.static(path.join(__dirname, "../../public")));

app.get("/api/health", (_req, res) => res.json({ ok: true, service: "dueflow-api" }));
app.post("/api/auth/register", register);
app.post("/api/auth/login", login);

app.use("/api", requireAuth);

app.get("/api/me", async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.userId },
      select: { id: true, name: true, email: true, businessName: true, timezone: true } });
    res.json(user);
  } catch (e) { next(e); }
});

app.get("/api/customers", async (req, res, next) => {
  try { res.json(await prisma.customer.findMany({ where: { userId: req.userId }, orderBy: { name: "asc" } })); }
  catch (e) { next(e); }
});
app.post("/api/customers", async (req, res, next) => {
  try {
    const v = z.object({ name: z.string().trim().min(2).max(100), phone: z.string().min(10).max(20),
      email: z.string().email().optional().or(z.literal("")), company: z.string().max(120).optional() }).parse(req.body);
    res.status(201).json(await prisma.customer.create({ data: { ...v, userId: req.userId } }));
  } catch (e) { next(e); }
});
app.patch("/api/customers/:id", async (req, res, next) => {
  try {
    const v = z.object({ name: z.string().trim().min(2).max(100).optional(), phone: z.string().min(10).max(20).optional(),
      email: z.string().email().optional().or(z.literal("")), company: z.string().max(120).optional() }).parse(req.body);
    const owned = await prisma.customer.findFirst({ where: { id: req.params.id, userId: req.userId } });
    if (!owned) return res.status(404).json({ error: "Customer not found" });
    res.json(await prisma.customer.update({ where: { id: owned.id }, data: v }));
  } catch (e) { next(e); }
});

app.get("/api/invoices", async (req, res, next) => {
  try { res.json(await prisma.invoice.findMany({ where: { userId: req.userId },
    include: { customer: true, reminders: { orderBy: { createdAt: "desc" }, take: 3 } },
    orderBy: { dueDate: "asc" } })); }
  catch (e) { next(e); }
});
app.post("/api/invoices", async (req, res, next) => {
  try {
    const v = z.object({ customerId: z.string(), invoiceNo: z.string().trim().min(1).max(50),
      description: z.string().max(250).optional(), amountPaise: z.number().int().positive(),
      dueDate: z.string().date() }).parse(req.body);
    const customer = await prisma.customer.findFirst({ where: { id: v.customerId, userId: req.userId } });
    if (!customer) return res.status(404).json({ error: "Customer not found" });
    res.status(201).json(await prisma.invoice.create({ data: { ...v, dueDate: new Date(`${v.dueDate}T00:00:00.000Z`), userId: req.userId } }));
  } catch (e) { next(e); }
});
app.patch("/api/invoices/:id/paid", async (req, res, next) => {
  try {
    const invoice = await prisma.invoice.findFirst({ where: { id: req.params.id, userId: req.userId } });
    if (!invoice) return res.status(404).json({ error: "Invoice not found" });
    res.json(await prisma.invoice.update({ where: { id: invoice.id }, data: { status: "PAID", paidAt: new Date() } }));
  } catch (e) { next(e); }
});
app.get("/api/reminders", async (req, res, next) => {
  try {
    res.json(await prisma.reminderLog.findMany({ where: { invoice: { userId: req.userId } },
      include: { invoice: { include: { customer: true } } }, orderBy: { createdAt: "desc" }, take: 100 }));
  } catch (e) { next(e); }
});
// Manual trigger is useful for testing. Only works while dry-run is enabled in non-production.
app.post("/api/automation/run", async (_req, res, next) => {
  try {
    if (process.env.NODE_ENV === "production") return res.status(403).json({ error: "Manual run disabled in production" });
    await runDailyReminders();
    res.json({ ok: true, message: "Automation check completed. Review reminder logs." });
  } catch (e) { next(e); }
});

app.use((err, _req, res, _next) => {
  if (err instanceof z.ZodError) return res.status(400).json({ error: "Invalid input", details: err.issues });
  console.error(err);
  res.status(500).json({ error: "Something went wrong" });
});

const port = Number(process.env.PORT || 4000);
app.listen(port, () => {
  console.log(`DueFlow running at http://localhost:${port}`);
  startAutomation();
});
process.on("SIGTERM", async () => { await prisma.$disconnect(); process.exit(0); });
