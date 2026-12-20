import { app } from "./app";
import { env } from "./config/env";
import { prisma } from "./config/prisma";

const server = app.listen(env.port, () => {
  console.log(`MedLink API running on http://localhost:${env.port}`);
  console.log(`Swagger UI docs:    http://localhost:${env.port}/api/docs`);
  console.log(`OpenAPI JSON spec:  http://localhost:${env.port}/api/openapi.json`);
});

async function shutdown() {
  console.log("Shutting down MedLink API...");
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
