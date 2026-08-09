import "dotenv/config";
import { prisma } from "../lib/prisma";

const s = await prisma.siteSetting.findUnique({
  where: { id: "site-settings" },
  select: { siteName: true, pageContent: true },
});
console.log("siteName:", s?.siteName);
console.log("pageContent present:", s?.pageContent ? "YES" : "NO");
console.log("pageContent:", s?.pageContent);
await prisma.$disconnect();
