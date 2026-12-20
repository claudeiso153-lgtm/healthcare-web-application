import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { USER_ROLES } from "../config/constants";
import { requireAuth, signToken } from "../middleware/auth";
import { asyncHandler, validateBody } from "../middleware/errorHandler";
import { conflict, notFound, unauthorized } from "../utils/errors";
import { sendSuccess } from "../utils/response";

const router = Router();

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6, "Password must be at least 6 characters"),
  fullName: z.string().min(2).max(120),
  phone: z.string().min(6).max(30),
  role: z.enum(USER_ROLES).default("PATIENT"),
  region: z.string().max(120).optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  // Optional fields when registering as a DOCTOR
  specialty: z.string().max(100).optional(),
  licenseNumber: z.string().max(80).optional(),
  hospitalId: z.string().uuid().optional(),
  languages: z.string().max(120).optional(),
  supportsRemoteAdvice: z.boolean().optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const updateMeSchema = z.object({
  fullName: z.string().min(2).max(120).optional(),
  phone: z.string().min(6).max(30).optional(),
  region: z.string().max(120).optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  isAvailable: z.boolean().optional(),
});

const publicUserSelect = {
  id: true,
  email: true,
  fullName: true,
  phone: true,
  role: true,
  latitude: true,
  longitude: true,
  region: true,
  isAvailable: true,
  createdAt: true,
  doctorProfile: {
    include: {
      hospital: { select: { id: true, name: true, city: true, region: true } },
    },
  },
  ambulanceProfile: {
    select: {
      id: true,
      vehicleNumber: true,
      type: true,
      status: true,
      baseHospitalId: true,
    },
  },
};

router.post(
  "/register",
  validateBody(registerSchema),
  asyncHandler(async (req, res) => {
    const data = req.body as z.infer<typeof registerSchema>;
    const existing = await prisma.user.findUnique({ where: { email: data.email.toLowerCase() } });
    if (existing) {
      throw conflict("An account with this email already exists");
    }

    const passwordHash = await bcrypt.hash(data.password, 10);

    const user = await prisma.user.create({
      data: {
        email: data.email.toLowerCase(),
        passwordHash,
        fullName: data.fullName,
        phone: data.phone,
        role: data.role,
        region: data.region,
        latitude: data.latitude,
        longitude: data.longitude,
        ...(data.role === "DOCTOR" && data.specialty && data.licenseNumber
          ? {
              doctorProfile: {
                create: {
                  specialty: data.specialty,
                  licenseNumber: data.licenseNumber,
                  hospitalId: data.hospitalId,
                  languages: data.languages || "English",
                  supportsRemoteAdvice: data.supportsRemoteAdvice ?? true,
                },
              },
            }
          : {}),
      },
      select: publicUserSelect,
    });

    const token = signToken({
      userId: user.id,
      email: user.email,
      role: user.role as (typeof USER_ROLES)[number],
      fullName: user.fullName,
    });

    return sendSuccess(res, { token, user }, 201);
  })
);

router.post(
  "/login",
  validateBody(loginSchema),
  asyncHandler(async (req, res) => {
    const { email, password } = req.body as z.infer<typeof loginSchema>;
    const userWithHash = await prisma.user.findUnique({
      where: { email: email.toLowerCase() },
      include: {
        doctorProfile: {
          include: {
            hospital: { select: { id: true, name: true, city: true, region: true } },
          },
        },
        ambulanceProfile: {
          select: {
            id: true,
            vehicleNumber: true,
            type: true,
            status: true,
            baseHospitalId: true,
          },
        },
      },
    });

    if (!userWithHash) {
      throw unauthorized("Invalid email or password");
    }

    const valid = await bcrypt.compare(password, userWithHash.passwordHash);
    if (!valid) {
      throw unauthorized("Invalid email or password");
    }

    const { passwordHash: _removed, ...user } = userWithHash;
    const token = signToken({
      userId: user.id,
      email: user.email,
      role: user.role as (typeof USER_ROLES)[number],
      fullName: user.fullName,
    });

    return sendSuccess(res, { token, user });
  })
);

router.get(
  "/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.userId },
      select: publicUserSelect,
    });
    if (!user) throw notFound("User not found");
    return sendSuccess(res, user);
  })
);

router.patch(
  "/me",
  requireAuth,
  validateBody(updateMeSchema),
  asyncHandler(async (req, res) => {
    const user = await prisma.user.update({
      where: { id: req.user!.userId },
      data: req.body,
      select: publicUserSelect,
    });
    return sendSuccess(res, user);
  })
);

router.get(
  "/doctors",
  asyncHandler(async (req, res) => {
    const specialty = typeof req.query.specialty === "string" ? req.query.specialty : undefined;
    const availableOnly = req.query.available === "true";
    const remoteOnly = req.query.supportsRemoteAdvice === "true";

    const doctors = await prisma.user.findMany({
      where: {
        role: "DOCTOR",
        ...(availableOnly ? { isAvailable: true } : {}),
        doctorProfile: {
          ...(specialty ? { specialty: { contains: specialty } } : {}),
          ...(remoteOnly ? { supportsRemoteAdvice: true } : {}),
        },
      },
      select: publicUserSelect,
      orderBy: { fullName: "asc" },
    });

    return sendSuccess(res, doctors, 200, { count: doctors.length });
  })
);

export default router;
