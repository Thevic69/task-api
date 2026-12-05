import "dotenv/config";
import { loadConfig } from "../src/config.js";
import { createPrisma } from "../src/lib/db.js";

const email = process.argv[2]?.trim().toLowerCase();
if (!email) {
  console.error("Uso: npm run make-admin -- <email>");
  process.exit(1);
}

const prisma = createPrisma(loadConfig(process.env).databaseUrl);
const { count } = await prisma.user.updateMany({ where: { email }, data: { role: "admin" } });
await prisma.$disconnect();

console.log(count === 1 ? "Usuário promovido a admin." : "Usuário não encontrado.");
process.exit(count === 1 ? 0 : 1);
