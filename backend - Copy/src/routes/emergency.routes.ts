import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma";
import {
  ACTIVE_EMERGENCY_STATUSES,
  EMERGENCY_STATUSES,
  TRIAGE_LEVELS,
} from "../config/constants";
import { optionalAuth, requireAuth, requireRole } from "../middleware/auth";
import { asyncHandler, validateBody } from "../middleware/errorHandler";
import { assessTriage, scoreToTriageLevel } from "../services/triage.service";
import { badRequest, forbidden, notFound } from "../utils/errors";
import { estimateEtaMinutes, haversineDistanceKm } from "../utils/geo";
import { generateCode, safeJsonParse, sendSuccess } from "../utils/response";

const router = Router();

const vitalsSchema = z
  .object({
    heartRate: z.number().min(0).max(300).optional(),
    spo2: z.number().min(0).max(100).optional(),
    systolicBp: z.number().min(0).max(300).optional(),
    diastolicBp: z.number().min(0).max(200).optional(),
    temperatureC: z.number().min(25).max(46).optional(),
    respiratoryRate: z.number().min(0).max(80).optional(),
    consciousness: z.enum(["ALERT", "CONFUSED", "DROWSY", "UNRESPONSIVE"]).optional(),
  })
  .optional();

const createEmergencySchema = z.object({
  patientName: z.string().min(2).max(120),
  patientPhone: z.string().min(6).max(30),
  patientAge: z.number().int().min(0).max(130).optional(),
  chiefComplaint: z.string().min(3).max(500),
  symptoms: z.array(z.string().min(1).max(60)).default([]),
  vitals: vitalsSchema,
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  locationNote: z.string().max(300).optional(),
  isRemoteArea: z.boolean().default(false),
  notes: z.string().max(500).optional(),
});

const overrideTriageSchema = z.object({
  severityScore: z.number().int().min(0).max(100).optional(),
  triageLevel: z.enum(TRIAGE_LEVELS).optional(),
  reason: z.string().min(3).max(300),
});

const statusUpdateSchema = z.object({
  status: z.enum(EMERGENCY_STATUSES),
  note: z.string().max(300).optional(),
});

const dispatchSchema = z.object({
  ambulanceId: z.string().uuid().optional(),
  destinationHospitalId: z.string().uuid().optional(),
  assignedDoctorId: z.string().uuid().optional(),
  autoAssignNearest: z.boolean().default(true),
  note: z.string().max(300).optional(),
});

const noteSchema = z.object({
  message: z.string().min(2).max(500),
});

function formatEmergency(record: any, refLat?: number, refLng?: number) {
  const distanceKm =
    typeof refLat === "number" && typeof refLng === "number"
      ? haversineDistanceKm(refLat, refLng, record.latitude, record.longitude)
      : undefined;

  return {
    ...record,
    symptoms: safeJsonParse<string[]>(record.symptoms, []),
    vitals: safeJsonParse(record.vitalsJson, null),
    triageReasons: safeJsonParse<string[]>(record.triageReasons, []),
    ...(distanceKm !== undefined
      ? {
          distanceKm,
          estimatedEtaMinutes: estimateEtaMinutes(distanceKm, record.isRemoteArea),
        }
      : {}),
  };
}

const emergencyInclude = {
  assignedAmbulance: {
    select: {
      id: true,
      vehicleNumber: true,
      type: true,
      status: true,
      currentLat: true,
      currentLng: true,
      hasOxygen: true,
      hasDefibrillator: true,
    },
  },
  destinationHospital: {
    select: {
      id: true,
      name: true,
      type: true,
      address: true,
      phone: true,
      latitude: true,
      longitude: true,
    },
  },
  assignedDoctor: {
    select: {
      id: true,
      fullName: true,
      phone: true,
      doctorProfile: { select: { specialty: true, licenseNumber: true } },
    },
  },
};

/**
 * POST /api/emergencies
 * Works with or without authentication so an SOS panic button always succeeds.
 * Automatically scores severity and inserts into the triage priority queue.
 */
router.post(
  "/",
  optionalAuth,
  validateBody(createEmergencySchema),
  asyncHandler(async (req, res) => {
    const data = req.body as z.infer<typeof createEmergencySchema>;
    const triage = assessTriage({
      chiefComplaint: data.chiefComplaint,
      symptoms: data.symptoms,
      vitals: data.vitals,
      patientAge: data.patientAge,
      isRemoteArea: data.isRemoteArea,
    });

    const emergency = await prisma.emergencyCase.create({
      data: {
        caseCode: generateCode("EMG"),
        patientId: req.user?.userId || null,
        patientName: data.patientName,
        patientPhone: data.patientPhone,
        patientAge: data.patientAge,
        chiefComplaint: data.chiefComplaint,
        symptoms: JSON.stringify(data.symptoms),
        vitalsJson: data.vitals ? JSON.stringify(data.vitals) : null,
        severityScore: triage.severityScore,
        triageLevel: triage.triageLevel,
        triageReasons: JSON.stringify(triage.reasons),
        status: "TRIAGED",
        latitude: data.latitude,
        longitude: data.longitude,
        locationNote: data.locationNote,
        isRemoteArea: data.isRemoteArea,
        notes: data.notes,
        events: {
          create: {
            actorUserId: req.user?.userId || null,
            actorRole: req.user?.role || "PATIENT_GUEST",
            eventType: "CREATED",
            message: `Emergency reported and auto-triaged as ${triage.triageLevel} (score ${triage.severityScore}/100). Recommended bed: ${triage.recommendedBedType}, ambulance: ${triage.recommendedAmbulanceType}.`,
          },
        },
      },
      include: emergencyInclude,
    });

    // Also attach nearest available ambulance & hospital suggestions to help frontend UI immediately
    const [availableAmbulances, hospitals] = await Promise.all([
      prisma.ambulance.findMany({ where: { status: "AVAILABLE" } }),
      prisma.hospital.findMany({
        where: { emergencyCapable: true },
        include: { beds: true },
      }),
    ]);

    const nearestAmbulance = availableAmbulances
      .map((a) => {
        const distanceKm = haversineDistanceKm(data.latitude, data.longitude, a.currentLat, a.currentLng);
        return {
          id: a.id,
          vehicleNumber: a.vehicleNumber,
          type: a.type,
          distanceKm,
          estimatedEtaMinutes: estimateEtaMinutes(distanceKm, data.isRemoteArea),
        };
      })
      .sort((a, b) => a.distanceKm - b.distanceKm)[0] || null;

    const nearestHospital = hospitals
      .map((h) => {
        const matchingBed = h.beds.find((b) => b.bedType === triage.recommendedBedType);
        const totalAvailableBeds = h.beds.reduce((sum, b) => sum + b.availableBeds, 0);
        const distanceKm = haversineDistanceKm(data.latitude, data.longitude, h.latitude, h.longitude);
        return {
          id: h.id,
          name: h.name,
          phone: h.phone,
          distanceKm,
          recommendedBedAvailable: matchingBed?.availableBeds ?? 0,
          totalAvailableBeds,
        };
      })
      .filter((h) => h.totalAvailableBeds > 0)
      .sort((a, b) => a.distanceKm - b.distanceKm)[0] || null;

    return sendSuccess(
      res,
      {
        emergency: formatEmergency(emergency),
        triageRecommendation: {
          recommendedBedType: triage.recommendedBedType,
          recommendedAmbulanceType: triage.recommendedAmbulanceType,
          nearestAvailableAmbulance: nearestAmbulance,
          nearestHospitalWithBeds: nearestHospital,
        },
      },
      201
    );
  })
);

/**
 * GET /api/emergencies/queue
 * Priority-sorted active emergencies: highest severityScore first, longest waiting first.
 */
router.get(
  "/queue",
  requireAuth,
  requireRole("DOCTOR", "AMBULANCE", "HOSPITAL_ADMIN"),
  asyncHandler(async (req, res) => {
    const triageLevel =
      typeof req.query.triageLevel === "string" &&
      TRIAGE_LEVELS.includes(req.query.triageLevel as any)
        ? req.query.triageLevel
        : undefined;
    const isRemoteArea =
      req.query.isRemoteArea === "true"
        ? true
        : req.query.isRemoteArea === "false"
        ? false
        : undefined;
    const refLat = req.query.lat !== undefined ? Number(req.query.lat) : undefined;
    const refLng = req.query.lng !== undefined ? Number(req.query.lng) : undefined;

    const cases = await prisma.emergencyCase.findMany({
      where: {
        status: { in: ACTIVE_EMERGENCY_STATUSES },
        ...(triageLevel ? { triageLevel } : {}),
        ...(isRemoteArea !== undefined ? { isRemoteArea } : {}),
      },
      include: emergencyInclude,
      orderBy: [{ severityScore: "desc" }, { createdAt: "asc" }],
    });

    const formatted = cases.map((c, index) => ({
      queueRank: index + 1,
      ...formatEmergency(c, refLat, refLng),
    }));

    const summary = {
      totalActive: formatted.length,
      critical: formatted.filter((c) => c.triageLevel === "CRITICAL").length,
      high: formatted.filter((c) => c.triageLevel === "HIGH").length,
      moderate: formatted.filter((c) => c.triageLevel === "MODERATE").length,
      low: formatted.filter((c) => c.triageLevel === "LOW").length,
      unassignedAmbulance: formatted.filter((c) => !c.assignedAmbulanceId).length,
    };

    return sendSuccess(res, formatted, 200, { summary });
  })
);

/**
 * GET /api/emergencies
 * Role-scoped listing, sorted by severityScore DESC, createdAt ASC.
 */
router.get(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const status = typeof req.query.status === "string" ? req.query.status : undefined;
    const triageLevel = typeof req.query.triageLevel === "string" ? req.query.triageLevel : undefined;

    const where: any = {};
    if (req.user!.role === "PATIENT") {
      where.patientId = req.user!.userId;
    }
    if (status && EMERGENCY_STATUSES.includes(status as any)) {
      where.status = status;
    }
    if (triageLevel && TRIAGE_LEVELS.includes(triageLevel as any)) {
      where.triageLevel = triageLevel;
    }

    const cases = await prisma.emergencyCase.findMany({
      where,
      include: emergencyInclude,
      orderBy: [{ severityScore: "desc" }, { createdAt: "asc" }],
    });

    return sendSuccess(
      res,
      cases.map((c) => formatEmergency(c)),
      200,
      { count: cases.length }
    );
  })
);

router.get(
  "/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const record = await prisma.emergencyCase.findUnique({
      where: { id: req.params.id },
      include: {
        ...emergencyInclude,
        events: { orderBy: { createdAt: "desc" } },
      },
    });
    if (!record) throw notFound("Emergency case not found");

    if (req.user!.role === "PATIENT" && record.patientId !== req.user!.userId) {
      throw forbidden("Patients can only view their own emergency cases");
    }

    return sendSuccess(res, formatEmergency(record));
  })
);

/**
 * PATCH /api/emergencies/:id/triage
 * Doctor/Hospital Admin manual override or severity adjustment.
 */
router.patch(
  "/:id/triage",
  requireAuth,
  requireRole("DOCTOR", "HOSPITAL_ADMIN"),
  validateBody(overrideTriageSchema),
  asyncHandler(async (req, res) => {
    const { severityScore, triageLevel, reason } = req.body as z.infer<typeof overrideTriageSchema>;
    if (severityScore === undefined && !triageLevel) {
      throw badRequest("Provide at least one of severityScore or triageLevel");
    }

    const existing = await prisma.emergencyCase.findUnique({ where: { id: req.params.id } });
    if (!existing) throw notFound("Emergency case not found");

    const defaultScores = { CRITICAL: 90, HIGH: 65, MODERATE: 40, LOW: 15 };
    const newScore =
      severityScore !== undefined ? severityScore : defaultScores[triageLevel!];
    const newLevel = triageLevel || scoreToTriageLevel(newScore);

    const updated = await prisma.emergencyCase.update({
      where: { id: req.params.id },
      data: {
        severityScore: newScore,
        triageLevel: newLevel,
        manualOverride: true,
        events: {
          create: {
            actorUserId: req.user!.userId,
            actorRole: req.user!.role,
            eventType: "TRIAGE_UPDATED",
            message: `Triage manually updated from ${existing.triageLevel} (${existing.severityScore}) to ${newLevel} (${newScore}). Reason: ${reason}`,
          },
        },
      },
      include: emergencyInclude,
    });

    return sendSuccess(res, formatEmergency(updated));
  })
);

/**
 * POST /api/emergencies/:id/dispatch
 * Assign ambulance, destination hospital, and/or doctor.
 * Can automatically pick nearest available ambulance & hospital with open beds.
 */
router.post(
  "/:id/dispatch",
  requireAuth,
  requireRole("DOCTOR", "HOSPITAL_ADMIN", "AMBULANCE"),
  validateBody(dispatchSchema),
  asyncHandler(async (req, res) => {
    const data = req.body as z.infer<typeof dispatchSchema>;
    const existing = await prisma.emergencyCase.findUnique({ where: { id: req.params.id } });
    if (!existing) throw notFound("Emergency case not found");

    let ambulanceId = data.ambulanceId;
    let hospitalId = data.destinationHospitalId;

    if (!ambulanceId && data.autoAssignNearest) {
      const available = await prisma.ambulance.findMany({ where: { status: "AVAILABLE" } });
      if (available.length > 0) {
        available.sort(
          (a, b) =>
            haversineDistanceKm(existing.latitude, existing.longitude, a.currentLat, a.currentLng) -
            haversineDistanceKm(existing.latitude, existing.longitude, b.currentLat, b.currentLng)
        );
        ambulanceId = available[0].id;
      }
    }

    if (!hospitalId && data.autoAssignNearest) {
      const hospitals = await prisma.hospital.findMany({
        where: { emergencyCapable: true },
        include: { beds: true },
      });
      const withBeds = hospitals.filter(
        (h) => h.beds.reduce((sum, b) => sum + b.availableBeds, 0) > 0
      );
      if (withBeds.length > 0) {
        withBeds.sort(
          (a, b) =>
            haversineDistanceKm(existing.latitude, existing.longitude, a.latitude, a.longitude) -
            haversineDistanceKm(existing.latitude, existing.longitude, b.latitude, b.longitude)
        );
        hospitalId = withBeds[0].id;
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (ambulanceId) {
        const amb = await tx.ambulance.findUnique({ where: { id: ambulanceId } });
        if (!amb) throw notFound("Ambulance not found");
        await tx.ambulance.update({
          where: { id: ambulanceId },
          data: { status: "DISPATCHED" },
        });
      }

      if (hospitalId) {
        const hosp = await tx.hospital.findUnique({ where: { id: hospitalId } });
        if (!hosp) throw notFound("Destination hospital not found");
      }

      if (data.assignedDoctorId) {
        const doc = await tx.user.findUnique({ where: { id: data.assignedDoctorId } });
        if (!doc || doc.role !== "DOCTOR") {
          throw badRequest("assignedDoctorId must belong to a DOCTOR user");
        }
      }

      const nextStatus = ambulanceId ? "DISPATCHED" : existing.status;

      return tx.emergencyCase.update({
        where: { id: existing.id },
        data: {
          assignedAmbulanceId: ambulanceId ?? existing.assignedAmbulanceId,
          destinationHospitalId: hospitalId ?? existing.destinationHospitalId,
          assignedDoctorId: data.assignedDoctorId ?? existing.assignedDoctorId,
          status: nextStatus,
          events: {
            create: {
              actorUserId: req.user!.userId,
              actorRole: req.user!.role,
              eventType: "AMBULANCE_DISPATCHED",
              message: data.note || "Resources assigned and dispatched to emergency case.",
            },
          },
        },
        include: emergencyInclude,
      });
    });

    return sendSuccess(res, formatEmergency(updated));
  })
);

/**
 * PATCH /api/emergencies/:id/status
 */
router.patch(
  "/:id/status",
  requireAuth,
  requireRole("DOCTOR", "HOSPITAL_ADMIN", "AMBULANCE"),
  validateBody(statusUpdateSchema),
  asyncHandler(async (req, res) => {
    const { status, note } = req.body as z.infer<typeof statusUpdateSchema>;
    const existing = await prisma.emergencyCase.findUnique({ where: { id: req.params.id } });
    if (!existing) throw notFound("Emergency case not found");

    const updated = await prisma.$transaction(async (tx) => {
      // Sync ambulance status automatically when lifecycle progresses
      if (existing.assignedAmbulanceId) {
        if (status === "EN_ROUTE") {
          await tx.ambulance.update({
            where: { id: existing.assignedAmbulanceId },
            data: { status: "EN_ROUTE" },
          });
        } else if (status === "AT_SCENE") {
          await tx.ambulance.update({
            where: { id: existing.assignedAmbulanceId },
            data: { status: "AT_SCENE" },
          });
        } else if (["ADMITTED", "RESOLVED", "CANCELLED"].includes(status)) {
          await tx.ambulance.update({
            where: { id: existing.assignedAmbulanceId },
            data: { status: "AVAILABLE" },
          });
        }
      }

      return tx.emergencyCase.update({
        where: { id: existing.id },
        data: {
          status,
          resolvedAt: ["RESOLVED", "CANCELLED"].includes(status) ? new Date() : existing.resolvedAt,
          events: {
            create: {
              actorUserId: req.user!.userId,
              actorRole: req.user!.role,
              eventType: "STATUS_CHANGED",
              message: note || `Status changed from ${existing.status} to ${status}.`,
            },
          },
        },
        include: emergencyInclude,
      });
    });

    return sendSuccess(res, formatEmergency(updated));
  })
);

router.post(
  "/:id/notes",
  requireAuth,
  validateBody(noteSchema),
  asyncHandler(async (req, res) => {
    const existing = await prisma.emergencyCase.findUnique({ where: { id: req.params.id } });
    if (!existing) throw notFound("Emergency case not found");

    if (req.user!.role === "PATIENT" && existing.patientId !== req.user!.userId) {
      throw forbidden("Patients can only comment on their own emergency cases");
    }

    const event = await prisma.emergencyEvent.create({
      data: {
        emergencyCaseId: existing.id,
        actorUserId: req.user!.userId,
        actorRole: req.user!.role,
        eventType: "NOTE_ADDED",
        message: (req.body as z.infer<typeof noteSchema>).message,
      },
    });

    return sendSuccess(res, event, 201);
  })
);

export default router;
