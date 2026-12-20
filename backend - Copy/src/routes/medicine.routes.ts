import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { requireAuth, requireRole } from "../middleware/auth";
import { asyncHandler, validateBody } from "../middleware/errorHandler";
import { notFound } from "../utils/errors";
import { haversineDistanceKm } from "../utils/geo";
import { sendSuccess } from "../utils/response";

const router = Router();

const createMedicineSchema = z.object({
  name: z.string().min(2).max(120),
  genericName: z.string().min(2).max(120),
  category: z.string().min(2).max(80),
  requiresPrescription: z.boolean().default(false),
  unit: z.string().min(1).max(30).default("strip"),
});

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q.trim() : undefined;
    const category = typeof req.query.category === "string" ? req.query.category.trim() : undefined;
    const rx =
      req.query.requiresPrescription === "true"
        ? true
        : req.query.requiresPrescription === "false"
        ? false
        : undefined;

    const medicines = await prisma.medicine.findMany({
      where: {
        ...(category ? { category: { contains: category } } : {}),
        ...(rx !== undefined ? { requiresPrescription: rx } : {}),
        ...(q
          ? {
              OR: [
                { name: { contains: q } },
                { genericName: { contains: q } },
                { category: { contains: q } },
              ],
            }
          : {}),
      },
      include: {
        stock: {
          where: { quantity: { gt: 0 } },
          select: { quantity: true, hospitalId: true },
        },
      },
      orderBy: { name: "asc" },
    });

    const formatted = medicines.map((m) => ({
      id: m.id,
      name: m.name,
      genericName: m.genericName,
      category: m.category,
      requiresPrescription: m.requiresPrescription,
      unit: m.unit,
      facilitiesInStock: m.stock.length,
      totalNetworkQuantity: m.stock.reduce((sum, s) => sum + s.quantity, 0),
    }));

    return sendSuccess(res, formatted, 200, { count: formatted.length });
  })
);

router.post(
  "/",
  requireAuth,
  requireRole("HOSPITAL_ADMIN", "DOCTOR"),
  validateBody(createMedicineSchema),
  asyncHandler(async (req, res) => {
    const medicine = await prisma.medicine.create({ data: req.body });
    return sendSuccess(res, medicine, 201);
  })
);

router.get(
  "/:id/availability",
  asyncHandler(async (req, res) => {
    const medicine = await prisma.medicine.findUnique({ where: { id: req.params.id } });
    if (!medicine) throw notFound("Medicine not found");

    const lat = req.query.lat !== undefined ? Number(req.query.lat) : undefined;
    const lng = req.query.lng !== undefined ? Number(req.query.lng) : undefined;

    const stockEntries = await prisma.medicineStock.findMany({
      where: { medicineId: medicine.id, quantity: { gt: 0 } },
      include: { hospital: true },
    });

    const facilities = stockEntries
      .map((entry) => ({
        hospitalId: entry.hospitalId,
        name: entry.hospital.name,
        type: entry.hospital.type,
        address: entry.hospital.address,
        region: entry.hospital.region,
        phone: entry.hospital.phone,
        latitude: entry.hospital.latitude,
        longitude: entry.hospital.longitude,
        isRuralOutpost: entry.hospital.isRuralOutpost,
        quantity: entry.quantity,
        unit: medicine.unit,
        lowStock: entry.quantity <= entry.reorderLevel,
        ...(typeof lat === "number" && !Number.isNaN(lat) && typeof lng === "number" && !Number.isNaN(lng)
          ? { distanceKm: haversineDistanceKm(lat, lng, entry.hospital.latitude, entry.hospital.longitude) }
          : {}),
      }))
      .sort((a: any, b: any) =>
        a.distanceKm !== undefined ? a.distanceKm - b.distanceKm : b.quantity - a.quantity
      );

    return sendSuccess(res, { medicine, facilities }, 200, { count: facilities.length });
  })
);

export default router;
