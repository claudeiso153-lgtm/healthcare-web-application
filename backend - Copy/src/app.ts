import express from "express";
import cors from "cors";
import helmet from "helmet";
import swaggerUi from "swagger-ui-express";
import { z } from "zod";
import { env } from "./config/env";
import { prisma } from "./config/prisma";
import { openApiSpec } from "./docs/openapi";
import { asyncHandler, errorHandler, notFoundHandler, validateBody } from "./middleware/errorHandler";
import { assessTriage } from "./services/triage.service";
import { sendSuccess } from "./utils/response";

import authRoutes from "./routes/auth.routes";
import emergencyRoutes from "./routes/emergency.routes";
import facilityRoutes from "./routes/facility.routes";
import medicineRoutes from "./routes/medicine.routes";
import ambulanceRoutes from "./routes/ambulance.routes";
import consultationRoutes from "./routes/consultation.routes";
import medicineDeliveryRoutes from "./routes/medicineDelivery.routes";
import dashboardRoutes from "./routes/dashboard.routes";

export const app = express();

// Security & CORS (configured cleanly for local React/Next/Vite frontends)
app.use(helmet({ contentSecurityPolicy: false }));
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || env.corsOrigins.includes("*") || env.corsOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(null, true); // permissive in dev; tighten CORS_ORIGIN in prod
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);
app.use(express.json({ limit: "2mb" }));

// Interactive API docs & raw OpenAPI spec for frontend codegen
app.get("/api/openapi.json", (_req, res) => {
  res.json(openApiSpec);
});
app.use("/api/docs", swaggerUi.serve, swaggerUi.setup(openApiSpec));

// System health check
app.get(
  "/api/health",
  asyncHandler(async (_req, res) => {
    await prisma.$queryRaw`SELECT 1`;
    return sendSuccess(res, {
      service: "medlink-backend",
      status: "ok",
      database: "connected",
      timestamp: new Date().toISOString(),
    });
  })
);

// Stateless triage preview endpoint (for instant UI severity badges before submitting SOS)
const triagePreviewSchema = z.object({
  chiefComplaint: z.string().min(2).max(500),
  symptoms: z.array(z.string()).default([]),
  vitals: z
    .object({
      heartRate: z.number().min(0).max(300).optional(),
      spo2: z.number().min(0).max(100).optional(),
      systolicBp: z.number().min(0).max(300).optional(),
      diastolicBp: z.number().min(0).max(200).optional(),
      temperatureC: z.number().min(25).max(46).optional(),
      respiratoryRate: z.number().min(0).max(80).optional(),
      consciousness: z.enum(["ALERT", "CONFUSED", "DROWSY", "UNRESPONSIVE"]).optional(),
    })
    .optional(),
  patientAge: z.number().int().min(0).max(130).optional(),
  isRemoteArea: z.boolean().default(false),
});

app.post(
  "/api/triage/assess",
  validateBody(triagePreviewSchema),
  (req, res) => {
    const result = assessTriage(req.body);
    return sendSuccess(res, result);
  }
);

// Core REST API routes
app.use("/api/auth", authRoutes);
app.use("/api/emergencies", emergencyRoutes);
app.use("/api/facilities", facilityRoutes);
app.use("/api/medicines", medicineRoutes);
app.use("/api/ambulances", ambulanceRoutes);
app.use("/api/consultations", consultationRoutes);
app.use("/api/medicine-deliveries", medicineDeliveryRoutes);
app.use("/api/dashboard", dashboardRoutes);

// Root helper
app.get("/", (_req, res) => {
  res.json({
    name: "MedLink Backend API",
    docs: "/api/docs",
    openApiSpec: "/api/openapi.json",
    health: "/api/health",
  });
});

// 404 & centralized error handler
app.use(notFoundHandler);
app.use(errorHandler);
