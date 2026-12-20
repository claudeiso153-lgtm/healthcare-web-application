import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { DELIVERY_STATUSES, TRIAGE_LEVELS } from "../config/constants";
import { requireAuth, requireRole } from "../middleware/auth";
import { asyncHandler, validateBody } from "../middleware/errorHandler";
import { assessTextUrgency } from "../services/triage.service";
import { badRequest, conflict, forbidden, notFound } from "../utils/errors";
import { haversineDistanceKm } from "../utils/geo";
import { generateCode, sendSuccess } from "../utils/response";

const router = Router();

const createDeliverySchema = z.object({
  medicineId: z.string().uuid(),
  quantity: z.number().int().min(1).max(100).default(1),
  consultationId: z.string().uuid().optional(),
  deliveryAddress: z.string().min(4).max(300),
  region: z.string().min(2).max(120),
  isRemoteArea: z.boolean().default(true),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  urgencyLevel: z.enum(TRIAGE_LEVELS).optional(),
  notes: z.string().max(400).optional(),
});

const dispatchDeliverySchema = z.object({
  fulfillingHospitalId: z.string().uuid().optional(),
  assignedAmbulanceId: z.string().uuid().optional(),
  autoSelectNearest: z.boolean().default(true),
  notes: z.string().max(400).optional(),
});

const updateStatusSchema = z.object({
  status: z.enum(DELIVERY_STATUSES),
  notes: z.string().max(400).optional(),
});

const deliveryInclude = {
  patient: { select: { id: true, fullName: true, phone: true, region: true } },
  medicine: true,
  fulfillingHospital: { select: { id: true, name: true, type: true, phone: true, region: true } },
  assignedAmbulance: { select: { id: true, vehicleNumber: true, type: true, status: true } },
  approvedByDoctor: { select: { id: true, fullName: true } },
};

/**
 * POST /api/medicine-deliveries
 * Request medicine distribution (especially for remote/rural areas).
 */
router.post(
  "/",
  requireAuth,
  validateBody(createDeliverySchema),
  asyncHandler(async (req, res) => {
    const data = req.body as z.infer<typeof createDeliverySchema>;
    const medicine = await prisma.medicine.findUnique({ where: { id: data.medicineId } });
    if (!medicine) throw notFound("Medicine not found");

    const urgency = assessTextUrgency(
      `${medicine.name} ${medicine.category} ${data.notes || ""}`,
      data.isRemoteArea,
      data.urgencyLevel
    );

    const isDoctorCreated = req.user!.role === "DOCTOR";

    const request = await prisma.medicineDeliveryRequest.create({
      data: {
        requestCode: generateCode("MED"),
        patientId: req.user!.userId,
        consultationId: data.consultationId,
        medicineId: medicine.id,
        quantity: data.quantity,
        deliveryAddress: data.deliveryAddress,
        region: data.region,
        isRemoteArea: data.isRemoteArea,
        latitude: data.latitude,
        longitude: data.longitude,
        urgencyLevel: urgency.urgencyLevel,
        urgencyScore: urgency.urgencyScore,
        status: !medicine.requiresPrescription || isDoctorCreated ? "APPROVED" : "REQUESTED",
        approvedByDoctorId: isDoctorCreated ? req.user!.userId : null,
        notes: data.notes,
      },
      include: deliveryInclude,
    });

    return sendSuccess(res, request, 201);
  })
);

/**
 * GET /api/medicine-deliveries
 * Sorted by urgencyScore DESC, createdAt ASC.
 */
router.get(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const status = typeof req.query.status === "string" ? req.query.status : undefined;
    const region = typeof req.query.region === "string" ? req.query.region : undefined;

    const where: any = {};
    if (req.user!.role === "PATIENT") {
      where.patientId = req.user!.userId;
    }
    if (status && DELIVERY_STATUSES.includes(status as any)) {
      where.status = status;
    }
    if (region) {
      where.region = { contains: region };
    }

    const list = await prisma.medicineDeliveryRequest.findMany({
      where,
      include: deliveryInclude,
      orderBy: [{ urgencyScore: "desc" }, { createdAt: "asc" }],
    });

    return sendSuccess(res, list, 200, { count: list.length });
  })
);

router.get(
  "/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const record = await prisma.medicineDeliveryRequest.findUnique({
      where: { id: req.params.id },
      include: deliveryInclude,
    });
    if (!record) throw notFound("Medicine delivery request not found");

    if (req.user!.role === "PATIENT" && record.patientId !== req.user!.userId) {
      throw forbidden("Patients can only view their own delivery requests");
    }

    return sendSuccess(res, record);
  })
);

router.post(
  "/:id/approve",
  requireAuth,
  requireRole("DOCTOR", "HOSPITAL_ADMIN"),
  asyncHandler(async (req, res) => {
    const existing = await prisma.medicineDeliveryRequest.findUnique({
      where: { id: req.params.id },
    });
    if (!existing) throw notFound("Medicine delivery request not found");

    const updated = await prisma.medicineDeliveryRequest.update({
      where: { id: existing.id },
      data: {
        status: "APPROVED",
        approvedByDoctorId: req.user!.userId,
      },
      include: deliveryInclude,
    });

    return sendSuccess(res, updated);
  })
);

/**
 * POST /api/medicine-deliveries/:id/dispatch
 * Atomically selects nearest hospital with sufficient stock (or uses provided one),
 * decrements stock, and assigns an available ambulance / rural bike unit.
 */
router.post(
  "/:id/dispatch",
  requireAuth,
  requireRole("HOSPITAL_ADMIN", "DOCTOR", "AMBULANCE"),
  validateBody(dispatchDeliverySchema),
  asyncHandler(async (req, res) => {
    const data = req.body as z.infer<typeof dispatchDeliverySchema>;
    const existing = await prisma.medicineDeliveryRequest.findUnique({
      where: { id: req.params.id },
      include: { medicine: true },
    });
    if (!existing) throw notFound("Medicine delivery request not found");

    if (existing.medicine.requiresPrescription && existing.status === "REQUESTED") {
      throw badRequest(
        "This medicine requires doctor approval before dispatch. Call POST /:id/approve first."
      );
    }

    if (["DISPATCHED", "IN_TRANSIT", "DELIVERED"].includes(existing.status)) {
      throw conflict(`Order is already in status '${existing.status}'`);
    }

    let hospitalId = data.fulfillingHospitalId;
    let ambulanceId = data.assignedAmbulanceId;

    if (!hospitalId && data.autoSelectNearest) {
      const stockList = await prisma.medicineStock.findMany({
        where: {
          medicineId: existing.medicineId,
          quantity: { gte: existing.quantity },
        },
        include: { hospital: true },
      });
      if (stockList.length === 0) {
        throw conflict("No facility currently has sufficient stock for this medicine");
      }
      stockList.sort(
        (a, b) =>
          haversineDistanceKm(existing.latitude, existing.longitude, a.hospital.latitude, a.hospital.longitude) -
          haversineDistanceKm(existing.latitude, existing.longitude, b.hospital.latitude, b.hospital.longitude)
      );
      hospitalId = stockList[0].hospitalId;
    }

    if (!ambulanceId && data.autoSelectNearest) {
      const units = await prisma.ambulance.findMany({
        where: { status: "AVAILABLE", canDeliverMedicine: true },
      });
      if (units.length > 0) {
        units.sort(
          (a, b) =>
            haversineDistanceKm(existing.latitude, existing.longitude, a.currentLat, a.currentLng) -
            haversineDistanceKm(existing.latitude, existing.longitude, b.currentLat, b.currentLng)
        );
        ambulanceId = units[0].id;
      }
    }

    if (!hospitalId) {
      throw badRequest("Specify fulfillingHospitalId or enable autoSelectNearest");
    }

    const updated = await prisma.$transaction(async (tx) => {
      const stock = await tx.medicineStock.findUnique({
        where: {
          hospitalId_medicineId: {
            hospitalId: hospitalId!,
            medicineId: existing.medicineId,
          },
        },
      });

      if (!stock || stock.quantity < existing.quantity) {
        throw conflict("Selected facility does not have enough stock for this medicine");
      }

      await tx.medicineStock.update({
        where: { id: stock.id },
        data: { quantity: { decrement: existing.quantity } },
      });

      if (ambulanceId) {
        await tx.ambulance.update({
          where: { id: ambulanceId },
          data: { status: "DISPATCHED" },
        });
      }

      return tx.medicineDeliveryRequest.update({
        where: { id: existing.id },
        data: {
          fulfillingHospitalId: hospitalId,
          assignedAmbulanceId: ambulanceId ?? existing.assignedAmbulanceId,
          status: "DISPATCHED",
          notes: data.notes ?? existing.notes,
        },
        include: deliveryInclude,
      });
    });

    return sendSuccess(res, updated);
  })
);

router.patch(
  "/:id/status",
  requireAuth,
  requireRole("AMBULANCE", "DOCTOR", "HOSPITAL_ADMIN"),
  validateBody(updateStatusSchema),
  asyncHandler(async (req, res) => {
    const { status, notes } = req.body as z.infer<typeof updateStatusSchema>;
    const existing = await prisma.medicineDeliveryRequest.findUnique({
      where: { id: req.params.id },
    });
    if (!existing) throw notFound("Medicine delivery request not found");

    const updated = await prisma.$transaction(async (tx) => {
      if (existing.assignedAmbulanceId) {
        if (status === "IN_TRANSIT") {
          await tx.ambulance.update({
            where: { id: existing.assignedAmbulanceId },
            data: { status: "EN_ROUTE" },
          });
        } else if (["DELIVERED", "CANCELLED"].includes(status)) {
          await tx.ambulance.update({
            where: { id: existing.assignedAmbulanceId },
            data: { status: "AVAILABLE" },
          });
        }
      }

      return tx.medicineDeliveryRequest.update({
        where: { id: existing.id },
        data: {
          status,
          notes: notes ?? existing.notes,
          deliveredAt: status === "DELIVERED" ? new Date() : existing.deliveredAt,
        },
        include: deliveryInclude,
      });
    });

    return sendSuccess(res, updated);
  })
);

export default router;
