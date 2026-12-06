const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const { z } = require("zod");
const prisma = require("./db");

const registerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().email().transform(v => v.toLowerCase()),
  password: z.string().min(12).max(128)
});

async function register(req, res, next) {
  try {
    const input = registerSchema.parse(req.body);
    const exists = await prisma.user.findUnique({ where: { email: input.email } });
    if (exists) return res.status(409).json({ error: "Email already registered" });
    const passwordHash = await bcrypt.hash(input.password, 12);
    const user = await prisma.user.create({
      data: { name: input.name, email: input.email, passwordHash }
    });
    return res.status(201).json({ token: sign(user.id), user: publicUser(user) });
  } catch (e) { next(e); }
}

async function login(req, res, next) {
  try {
    const input = z.object({ email: z.string().email(), password: z.string().min(1) }).parse(req.body);
    const user = await prisma.user.findUnique({ where: { email: input.email.toLowerCase() } });
    if (!user || !(await bcrypt.compare(input.password, user.passwordHash)))
      return res.status(401).json({ error: "Invalid email or password" });
    return res.json({ token: sign(user.id), user: publicUser(user) });
  } catch (e) { next(e); }
}

function sign(userId) {
  return jwt.sign({ sub: userId }, process.env.JWT_SECRET, { expiresIn: "8h", issuer: "dueflow" });
}
function publicUser(user) {
  return { id: user.id, name: user.name, email: user.email, businessName: user.businessName };
}
function requireAuth(req, res, next) {
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  try {
    if (!token) throw new Error("missing token");
    const payload = jwt.verify(token, process.env.JWT_SECRET, { issuer: "dueflow" });
    req.userId = payload.sub;
    next();
  } catch { res.status(401).json({ error: "Please sign in again" }); }
}
module.exports = { register, login, requireAuth };
