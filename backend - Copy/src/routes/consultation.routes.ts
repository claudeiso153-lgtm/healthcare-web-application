import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { CONSULTATION_STATUSES, TRIAGE_LEVELS } from "../config/constants";
import { requireAuth, requireRole } from "../middleware/auth";
import { asyncHandler, validateBody } from "../middleware/errorHandler";
import { assessTextUrgency, assessTriage } from "../services/triage.service";
import { badRequest, forbidden, notFound } from "../utils/errors";
import { generateCode, sendSuccess } from "../utils/response";

const router = Router();

const createConsultationSchema = z.object({
  subject: z.string().min(3).max(160),
  symptomsDescription: z.string().min(5).max(1500),
  villageOrRegion: z.string().max(120).optional(),
  isRemoteArea: z.boolean().default(true),
  preferredDoctorId: z.string().uuid().optional(),
  urgencyLevel: z.enum(TRIAGE_LEVELS).optional(),
});

const messageSchema = z.object({
  body: z.string().min(1).max(2000),
  isPrescription: z.boolean().default(false),
});

const statusSchema = z.object({
  status: z.enum(CONSULTATION_STATUSES),
  recommendedAction: z
    .enum(["HOME_CARE", "PRESCRIPTION_SENT", "VISIT_CLINIC", "CALL_AMBULANCE"])
    .optional(),
});

const escalateSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  locationNote: z.string().max(300).optional(),
  patientAge: z.number().int().min(0).max(130).optional(),
});

const consultationInclude = {
  patient: { select: { id: true, fullName: true, phone: true, region: true } },
  doctor: {
    select: {
      id: true,
      fullName: true,
      phone: true,
      doctorProfile: { select: { specialty: true, languages: true } },
    },
  },
  _count: { select: { messages: true, medicineRequests: true } },
};

/**
 * POST /api/consultations
 * Request remote advice from a medical professional (especially for remote areas).
 */
router.post(
  "/",
  requireAuth,
  validateBody(createConsultationSchema),
  asyncHandler(async (req, res) => {
    const data = req.body as z.infer<typeof createConsultationSchema>;
    const urgency = assessTextUrgency(
      `${data.subject}. ${data.symptomsDescription}`,
      data.isRemoteArea,
      data.urgencyLevel
    );

    if (data.preferredDoctorId) {
      const doc = await prisma.user.findUnique({ where: { id: data.preferredDoctorId } });
      if (!doc || doc.role !== "DOCTOR") {
        throw badRequest("preferredDoctorId must belong to a DOCTOR user");
      }
    }

    const consultation = await prisma.consultation.create({
      data: {
        patientId: req.user!.userId,
        doctorId: data.preferredDoctorId || null,
        villageOrRegion: data.villageOrRegion,
        isRemoteArea: data.isRemoteArea,
        subject: data.subject,
        symptomsDescription: data.symptomsDescription,
        urgencyLevel: urgency.urgencyLevel,
        urgencyScore: urgency.urgencyScore,
        status: data.preferredDoctorId ? "ASSIGNED" : "PENDING",
        messages: {
          create: {
            senderId: req.user!.userId,
            senderRole: req.user!.role,
            body: data.symptomsDescription,
            isPrescription: false,
          },
        },
      },
      include: {
        ...consultationInclude,
        messages: { orderBy: { createdAt: "asc" } },
      },
    });

    return sendSuccess(res, consultation, 201);
  })
);

/**
 * GET /api/consultations
 * Sorted by urgencyScore DESC, createdAt ASC so doctors answer the most urgent remote cases first.
 */
router.get(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const status = typeof req.query.status === "string" ? req.query.status : undefined;
    const unassigned = req.query.unassigned === "true";

    const where: any = {};
    if (req.user!.role === "PATIENT") {
      where.patientId = req.user!.userId;
    } else if (unassigned) {
      where.doctorId = null;
    }
    if (status && CONSULTATION_STATUSES.includes(status as any)) {
      where.status = status;
    }

    const list = await prisma.consultation.findMany({
      where,
      include: consultationInclude,
      orderBy: [{ urgencyScore: "desc" }, { createdAt: "asc" }],
    });

    return sendSuccess(res, list, 200, { count: list.length });
  })
);

router.get(
  "/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const consultation = await prisma.consultation.findUnique({
      where: { id: req.params.id },
      include: {
        ...consultationInclude,
        messages: {
          include: { sender: { select: { id: true, fullName: true, role: true } } },
          orderBy: { createdAt: "asc" },
        },
        medicineRequests: {
          include: { medicine: true },
        },
      },
    });
    if (!consultation) throw notFound("Consultation not found");

    if (req.user!.role === "PATIENT" && consultation.patientId !== req.user!.userId) {
      throw forbidden("Patients can only view their own consultations");
    }

    return sendSuccess(res, consultation);
  })
);

router.post(
  "/:id/claim",
  requireAuth,
  requireRole("DOCTOR"),
  asyncHandler(async (req, res) => {
    const existing = await prisma.consultation.findUnique({ where: { id: req.params.id } });
    if (!existing) throw notFound("Consultation not found");

    const updated = await prisma.consultation.update({
      where: { id: existing.id },
      data: {
        doctorId: req.user!.userId,
        status: existing.status === "PENDING" ? "ASSIGNED" : existing.status,
      },
      include: consultationInclude,
    });

    return sendSuccess(res, updated);
  })
);

router.post(
  "/:id/messages",
  requireAuth,
  validateBody(messageSchema),
  asyncHandler(async (req, res) => {
    const existing = await prisma.consultation.findUnique({ where: { id: req.params.id } });
    if (!existing) throw notFound("Consultation not found");

    if (req.user!.role === "PATIENT" && existing.patientId !== req.user!.userId) {
      throw forbidden("Patients can only message on their own consultations");
    }

    const { body, isPrescription } = req.body as z.infer<typeof messageSchema>;
    if (isPrescription && req.user!.role !== "DOCTOR") {
      throw forbidden("Only doctors can mark a message as a prescription");
    }

    const [message] = await prisma.$transaction([
      prisma.consultationMessage.create({
        data: {
          consultationId: existing.id,
          senderId: req.user!.userId,
          senderRole: req.user!.role,
          body,
          isPrescription,
        },
        include: { sender: { select: { id: true, fullName: true, role: true } } },
      }),
      prisma.consultation.update({
        where: { id: existing.id },
        data: {
          ...(req.user!.role === "DOCTOR" && !existing.doctorId
            ? { doctorId: req.user!.userId }
            : {}),
          status:
            req.user!.role === "DOCTOR"
              ? "ANSWERED"
              : existing.status === "ANSWERED"
              ? "IN_PROGRESS"
              : existing.status,
          ...(isPrescription ? { recommendedAction: "PRESCRIPTION_SENT" } : {}),
        },
      }),
    ]);

    return sendSuccess(res, message, 201);
  })
);

router.patch(
  "/:id/status",
  requireAuth,
  requireRole("DOCTOR", "HOSPITAL_ADMIN", "PATIENT"),
  validateBody(statusSchema),
  asyncHandler(async (req, res) => {
    const existing = await prisma.consultation.findUnique({ where: { id: req.params.id } });
    if (!existing) throw notFound("Consultation not found");

    if (req.user!.role === "PATIENT" && existing.patientId !== req.user!.userId) {
      throw forbidden("Patients can only update their own consultations");
    }

    const updated = await prisma.consultation.update({
      where: { id: existing.id },
      data: req.body,
      include: consultationInclude,
    });

    return sendSuccess(res, updated);
  })
);

/**
 * POST /api/consultations/:id/escalate
 * One-click escalation from remote advice into the prioritized Emergency Queue.
 */
router.post(
  "/:id/escalate",
  requireAuth,
  requireRole("DOCTOR", "HOSPITAL_ADMIN", "PATIENT"),
  validateBody(escalateSchema),
  asyncHandler(async (req, res) => {
    const existing = await prisma.consultation.findUnique({
      where: { id: req.params.id },
      include: { patient: true },
    });
    if (!existing) throw notFound("Consultation not found");

    if (req.user!.role === "PATIENT" && existing.patientId !== req.user!.userId) {
      throw forbidden("Patients can only escalate their own consultations");
    }

    const { latitude, longitude, locationNote, patientAge } = req.body as z.infer<
      typeof escalateSchema
    >;

    const triage = assessTriage({
      chiefComplaint: `${existing.subject}. ${existing.symptomsDescription}`,
      patientAge,
      isRemoteArea: existing.isRemoteArea,
    });

    // Escalated consultations get a minimum floor of HIGH (score >= 55)
    const severityScore = Math.max(triage.severityScore, 55);
    const triageLevel = severityScore >= 75 ? "CRITICAL" : "HIGH";

    const emergency = await prisma.$transaction(async (tx) => {
      const created = await tx.emergencyCase.create({
        data: {
          caseCode: generateCode("EMG"),
          patientId: existing.patientId,
          patientName: existing.patient.fullName,
          patientPhone: existing.patient.phone,
          patientAge,
          chiefComplaint: existing.subject,
          symptoms: JSON.stringify([]),
          severityScore,
          triageLevel,
          triageReasons: JSON.stringify([
            ...triage.reasons,
            "Escalated from remote consultation",
          ]),
          status: "TRIAGED",
          latitude,
          longitude,
          locationNote: locationNote || existing.villageOrRegion || undefined,
          isRemoteArea: existing.isRemoteArea,
          assignedDoctorId: existing.doctorId,
          events: {
            create: {
              actorUserId: req.user!.userId,
              actorRole: req.user!.role,
              eventType: "CREATED",
              message: `Escalated from remote consultation (${existing.id}) as ${triageLevel} (${severityScore}/100).`,
            },
          },
        },
      });

      await tx.consultation.update({
        where: { id: existing.id },
        data: {
          status: "ESCALATED_TO_EMERGENCY",
          recommendedAction: "CALL_AMBULANCE",
          emergencyCaseId: created.id,
        },
      });

      return created;
    });

    return sendSuccess(res, { consultationId: existing.id, emergency }, 201);
  })
);

export default router;
