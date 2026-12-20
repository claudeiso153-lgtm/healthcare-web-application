import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma";
import {
  ACTIVE_EMERGENCY_STATUSES,
  AMBULANCE_STATUSES,
  AMBULANCE_TYPES,
} from "../config/constants";
import { requireAuth, requireRole } from "../middleware/auth";
import { asyncHandler, validateBody } from "../middleware/errorHandler";
import { badRequest, notFound } from "../utils/errors";
import { estimateEtaMinutes, haversineDistanceKm } from "../utils/geo";
import { sendSuccess } from "../utils/response";

const router = Router();

const createAmbulanceSchema = z.object({
  vehicleNumber: z.string().min(3).max(40),
  type: z.enum(AMBULANCE_TYPES).default("BLS"),
  currentLat: z.number().min(-90).max(90),
  currentLng: z.number().min(-180).max(180),
  baseHospitalId: z.string().uuid().optional(),
  driverUserId: z.string().uuid().optional(),
  hasOxygen: z.boolean().default(true),
  hasDefibrillator: z.boolean().default(false),
  canDeliverMedicine: z.boolean().default(true),
});

const updateLocationSchema = z.object({
  currentLat: z.number().min(-90).max(90),
  currentLng: z.number().min(-180).max(180),
  status: z.enum(AMBULANCE_STATUSES).optional(),
});

router.get(
  "/nearest",
  asyncHandler(async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (Number.isNaN(lat) || Number.isNaN(lng)) {
      throw badRequest("Query parameters 'lat' and 'lng' are required");
    }

    const type = typeof req.query.type === "string" ? req.query.type : undefined;
    const isRemote = req.query.isRemoteArea === "true";
    const canDeliverMedicine = req.query.canDeliverMedicine === "true";
    const limit = Math.min(20, Math.max(1, Number(req.query.limit) || 5));

    const ambulances = await prisma.ambulance.findMany({
      where: {
        status: "AVAILABLE",
        ...(type && AMBULANCE_TYPES.includes(type as any) ? { type } : {}),
        ...(canDeliverMedicine ? { canDeliverMedicine: true } : {}),
      },
      include: {
        baseHospital: { select: { id: true, name: true, region: true, phone: true } },
        driver: { select: { id: true, fullName: true, phone: true } },
      },
    });

    const sorted = ambulances
      .map((a) => {
        const distanceKm = haversineDistanceKm(lat, lng, a.currentLat, a.currentLng);
        return {
          ...a,
          distanceKm,
          estimatedEtaMinutes: estimateEtaMinutes(distanceKm, isRemote),
        };
      })
      .sort((a, b) => a.distanceKm - b.distanceKm)
      .slice(0, limit);

    return sendSuccess(res, sorted, 200, { count: sorted.length });
  })
);

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const status = typeof req.query.status === "string" ? req.query.status : undefined;
    const type = typeof req.query.type === "string" ? req.query.type : undefined;
    const canDeliverMedicine =
      req.query.canDeliverMedicine === "true" ? true : undefined;

    const ambulances = await prisma.ambulance.findMany({
      where: {
        ...(status && AMBULANCE_STATUSES.includes(status as any) ? { status } : {}),
        ...(type && AMBULANCE_TYPES.includes(type as any) ? { type } : {}),
        ...(canDeliverMedicine !== undefined ? { canDeliverMedicine } : {}),
      },
      include: {
        baseHospital: { select: { id: true, name: true, region: true } },
        driver: { select: { id: true, fullName: true, phone: true } },
      },
      orderBy: [{ status: "asc" }, { vehicleNumber: "asc" }],
    });

    return sendSuccess(res, ambulances, 200, { count: ambulances.length });
  })
);

router.post(
  "/",
  requireAuth,
  requireRole("HOSPITAL_ADMIN"),
  validateBody(createAmbulanceSchema),
  asyncHandler(async (req, res) => {
    const ambulance = await prisma.ambulance.create({ data: req.body });
    return sendSuccess(res, ambulance, 201);
  })
);

router.patch(
  "/:id/location",
  requireAuth,
  requireRole("AMBULANCE", "HOSPITAL_ADMIN"),
  validateBody(updateLocationSchema),
  asyncHandler(async (req, res) => {
    const existing = await prisma.ambulance.findUnique({ where: { id: req.params.id } });
    if (!existing) throw notFound("Ambulance not found");

    const updated = await prisma.ambulance.update({
      where: { id: existing.id },
      data: req.body,
    });
    return sendSuccess(res, updated);
  })
);

router.get(
  "/:id/assignments",
  requireAuth,
  requireRole("AMBULANCE", "DOCTOR", "HOSPITAL_ADMIN"),
  asyncHandler(async (req, res) => {
    const ambulance = await prisma.ambulance.findUnique({ where: { id: req.params.id } });
    if (!ambulance) throw notFound("Ambulance not found");

    const [emergencies, medicineDeliveries] = await Promise.all([
      prisma.emergencyCase.findMany({
        where: {
          assignedAmbulanceId: ambulance.id,
          status: { in: ACTIVE_EMERGENCY_STATUSES },
        },
        include: {
          destinationHospital: { select: { id: true, name: true, address: true, phone: true } },
        },
        orderBy: [{ severityScore: "desc" }, { createdAt: "asc" }],
      }),
      prisma.medicineDeliveryRequest.findMany({
        where: {
          assignedAmbulanceId: ambulance.id,
          status: { in: ["DISPATCHED", "IN_TRANSIT"] },
        },
        include: {
          medicine: true,
          fulfillingHospital: { select: { id: true, name: true, address: true, phone: true } },
        },
        orderBy: [{ urgencyScore: "desc" }, { createdAt: "asc" }],
      }),
    ]);

    return sendSuccess(res, {
      ambulance,
      activeEmergencies: emergencies,
      activeMedicineDeliveries: medicineDeliveries,
    });
  })
);

export default router;
