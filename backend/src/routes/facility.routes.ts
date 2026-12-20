import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { BED_TYPES, FACILITY_TYPES } from "../config/constants";
import { requireAuth, requireRole } from "../middleware/auth";
import { asyncHandler, validateBody } from "../middleware/errorHandler";
import { badRequest, notFound } from "../utils/errors";
import { haversineDistanceKm } from "../utils/geo";
import { sendSuccess } from "../utils/response";

const router = Router();

const createFacilitySchema = z.object({
  name: z.string().min(2).max(160),
  type: z.enum(FACILITY_TYPES).default("HOSPITAL"),
  address: z.string().min(3).max(240),
  city: z.string().min(2).max(100),
  region: z.string().min(2).max(100),
  phone: z.string().min(6).max(30),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  isRuralOutpost: z.boolean().default(false),
  emergencyCapable: z.boolean().default(true),
  isOpen24x7: z.boolean().default(true),
});

const updateBedsSchema = z.object({
  beds: z
    .array(
      z.object({
        bedType: z.enum(BED_TYPES),
        totalBeds: z.number().int().min(0),
        availableBeds: z.number().int().min(0),
      })
    )
    .min(1),
});

const updateMedicinesSchema = z.object({
  items: z
    .array(
      z.object({
        medicineId: z.string().uuid(),
        quantity: z.number().int().min(0),
        reorderLevel: z.number().int().min(0).default(10),
      })
    )
    .min(1),
});

/**
 * GET /api/facilities/nearby
 * Pillar 3: Locate hospitals, available beds, medicines, and nearby healthcare facilities.
 */
router.get(
  "/nearby",
  asyncHandler(async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (Number.isNaN(lat) || Number.isNaN(lng)) {
      throw badRequest("Query parameters 'lat' and 'lng' are required numeric coordinates");
    }

    const radiusKm = req.query.radiusKm !== undefined ? Number(req.query.radiusKm) : 50;
    const type = typeof req.query.type === "string" ? req.query.type : undefined;
    const bedType = typeof req.query.bedType === "string" ? req.query.bedType : undefined;
    const minAvailableBeds =
      req.query.minAvailableBeds !== undefined ? Number(req.query.minAvailableBeds) : 1;
    const medicineName =
      typeof req.query.medicineName === "string" ? req.query.medicineName.trim() : undefined;
    const medicineId =
      typeof req.query.medicineId === "string" ? req.query.medicineId.trim() : undefined;
    const emergencyCapable = req.query.emergencyCapable === "true";
    const isRuralOutpost =
      req.query.isRuralOutpost === "true"
        ? true
        : req.query.isRuralOutpost === "false"
        ? false
        : undefined;

    const facilities = await prisma.hospital.findMany({
      where: {
        ...(type && FACILITY_TYPES.includes(type as any) ? { type } : {}),
        ...(emergencyCapable ? { emergencyCapable: true } : {}),
        ...(isRuralOutpost !== undefined ? { isRuralOutpost } : {}),
      },
      include: {
        beds: true,
        medicines: {
          include: { medicine: true },
        },
        ambulances: {
          select: { id: true, vehicleNumber: true, type: true, status: true },
        },
      },
    });

    const results = facilities
      .map((f) => {
        const distanceKm = haversineDistanceKm(lat, lng, f.latitude, f.longitude);
        const totalAvailableBeds = f.beds.reduce((sum, b) => sum + b.availableBeds, 0);
        const matchingMedicines = f.medicines.filter((ms) => {
          if (ms.quantity <= 0) return false;
          if (medicineId && ms.medicineId !== medicineId) return false;
          if (medicineName) {
            const q = medicineName.toLowerCase();
            return (
              ms.medicine.name.toLowerCase().includes(q) ||
              ms.medicine.genericName.toLowerCase().includes(q)
            );
          }
          return true;
        });

        return {
          ...f,
          distanceKm,
          totalAvailableBeds,
          availableAmbulances: f.ambulances.filter((a) => a.status === "AVAILABLE").length,
          matchedMedicines:
            medicineName || medicineId
              ? matchingMedicines.map((ms) => ({
                  medicineId: ms.medicineId,
                  name: ms.medicine.name,
                  quantity: ms.quantity,
                  unit: ms.medicine.unit,
                }))
              : undefined,
        };
      })
      .filter((f) => f.distanceKm <= radiusKm)
      .filter((f) => {
        if (!bedType) return true;
        const entry = f.beds.find((b) => b.bedType === bedType);
        return entry ? entry.availableBeds >= minAvailableBeds : false;
      })
      .filter((f) => {
        if (!medicineName && !medicineId) return true;
        return (f.matchedMedicines?.length ?? 0) > 0;
      })
      .sort((a, b) => a.distanceKm - b.distanceKm);

    return sendSuccess(res, results, 200, {
      count: results.length,
      center: { lat, lng },
      radiusKm,
    });
  })
);

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const type = typeof req.query.type === "string" ? req.query.type : undefined;
    const region = typeof req.query.region === "string" ? req.query.region : undefined;
    const facilities = await prisma.hospital.findMany({
      where: {
        ...(type && FACILITY_TYPES.includes(type as any) ? { type } : {}),
        ...(region ? { region: { contains: region } } : {}),
      },
      include: {
        beds: true,
        _count: { select: { ambulances: true, doctors: true, medicines: true } },
      },
      orderBy: { name: "asc" },
    });

    const formatted = facilities.map((f) => ({
      ...f,
      totalAvailableBeds: f.beds.reduce((sum, b) => sum + b.availableBeds, 0),
    }));

    return sendSuccess(res, formatted, 200, { count: formatted.length });
  })
);

router.post(
  "/",
  requireAuth,
  requireRole("HOSPITAL_ADMIN"),
  validateBody(createFacilitySchema),
  asyncHandler(async (req, res) => {
    const facility = await prisma.hospital.create({
      data: {
        ...req.body,
        adminUserId: req.user!.userId,
      },
    });
    return sendSuccess(res, facility, 201);
  })
);

router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const facility = await prisma.hospital.findUnique({
      where: { id: req.params.id },
      include: {
        beds: true,
        medicines: {
          include: { medicine: true },
          orderBy: { medicine: { name: "asc" } },
        },
        ambulances: true,
        doctors: {
          include: {
            user: { select: { id: true, fullName: true, phone: true, isAvailable: true } },
          },
        },
      },
    });
    if (!facility) throw notFound("Healthcare facility not found");
    return sendSuccess(res, facility);
  })
);

/**
 * PATCH /api/facilities/:id/beds
 * Update live bed availability counts.
 */
router.patch(
  "/:id/beds",
  requireAuth,
  requireRole("HOSPITAL_ADMIN", "DOCTOR"),
  validateBody(updateBedsSchema),
  asyncHandler(async (req, res) => {
    const facility = await prisma.hospital.findUnique({ where: { id: req.params.id } });
    if (!facility) throw notFound("Healthcare facility not found");

    const { beds } = req.body as z.infer<typeof updateBedsSchema>;
    for (const b of beds) {
      if (b.availableBeds > b.totalBeds) {
        throw badRequest(
          `availableBeds (${b.availableBeds}) cannot exceed totalBeds (${b.totalBeds}) for ${b.bedType}`
        );
      }
    }

    const updated = await prisma.$transaction(
      beds.map((b) =>
        prisma.bedInventory.upsert({
          where: {
            hospitalId_bedType: {
              hospitalId: facility.id,
              bedType: b.bedType,
            },
          },
          update: {
            totalBeds: b.totalBeds,
            availableBeds: b.availableBeds,
          },
          create: {
            hospitalId: facility.id,
            bedType: b.bedType,
            totalBeds: b.totalBeds,
            availableBeds: b.availableBeds,
          },
        })
      )
    );

    return sendSuccess(res, updated);
  })
);

/**
 * PATCH /api/facilities/:id/medicines
 * Upsert medicine stock quantities at a hospital/pharmacy/PHC.
 */
router.patch(
  "/:id/medicines",
  requireAuth,
  requireRole("HOSPITAL_ADMIN"),
  validateBody(updateMedicinesSchema),
  asyncHandler(async (req, res) => {
    const facility = await prisma.hospital.findUnique({ where: { id: req.params.id } });
    if (!facility) throw notFound("Healthcare facility not found");

    const { items } = req.body as z.infer<typeof updateMedicinesSchema>;
    const updated = await prisma.$transaction(
      items.map((item) =>
        prisma.medicineStock.upsert({
          where: {
            hospitalId_medicineId: {
              hospitalId: facility.id,
              medicineId: item.medicineId,
            },
          },
          update: {
            quantity: item.quantity,
            reorderLevel: item.reorderLevel,
          },
          create: {
            hospitalId: facility.id,
            medicineId: item.medicineId,
            quantity: item.quantity,
            reorderLevel: item.reorderLevel,
          },
          include: { medicine: true },
        })
      )
    );

    return sendSuccess(res, updated);
  })
);

export default router;
