import { Router } from "express";
import { prisma } from "../config/prisma";
import { ACTIVE_EMERGENCY_STATUSES } from "../config/constants";
import { requireAuth, requireRole } from "../middleware/auth";
import { asyncHandler } from "../middleware/errorHandler";
import { sendSuccess } from "../utils/response";

const router = Router();

/**
 * GET /api/dashboard/overview
 * Single aggregated payload for admin / doctor / dispatch control center frontends.
 */
router.get(
  "/overview",
  requireAuth,
  requireRole("DOCTOR", "AMBULANCE", "HOSPITAL_ADMIN"),
  asyncHandler(async (_req, res) => {
    const [
      activeEmergencies,
      ambulances,
      beds,
      openConsultations,
      openDeliveries,
      allStock,
      facilityCount,
      remoteOutpostCount,
    ] = await Promise.all([
      prisma.emergencyCase.findMany({
        where: { status: { in: ACTIVE_EMERGENCY_STATUSES } },
        select: { triageLevel: true, assignedAmbulanceId: true, isRemoteArea: true },
      }),
      prisma.ambulance.findMany({ select: { status: true, type: true } }),
      prisma.bedInventory.findMany({ select: { bedType: true, totalBeds: true, availableBeds: true } }),
      prisma.consultation.count({
        where: { status: { in: ["PENDING", "ASSIGNED", "IN_PROGRESS"] } },
      }),
      prisma.medicineDeliveryRequest.count({
        where: { status: { in: ["REQUESTED", "APPROVED", "DISPATCHED", "IN_TRANSIT"] } },
      }),
      prisma.medicineStock.findMany({
        include: {
          hospital: { select: { id: true, name: true, region: true } },
          medicine: { select: { id: true, name: true, unit: true } },
        },
      }),
      prisma.hospital.count(),
      prisma.hospital.count({ where: { isRuralOutpost: true } }),
    ]);

    const bedsByType: Record<string, { total: number; available: number }> = {};
    for (const b of beds) {
      if (!bedsByType[b.bedType]) bedsByType[b.bedType] = { total: 0, available: 0 };
      bedsByType[b.bedType].total += b.totalBeds;
      bedsByType[b.bedType].available += b.availableBeds;
    }

    const lowStockAlerts = allStock
      .filter((s) => s.quantity <= s.reorderLevel)
      .map((s) => ({
        hospitalId: s.hospitalId,
        hospitalName: s.hospital.name,
        region: s.hospital.region,
        medicineId: s.medicineId,
        medicineName: s.medicine.name,
        quantity: s.quantity,
        reorderLevel: s.reorderLevel,
        unit: s.medicine.unit,
      }));

    return sendSuccess(res, {
      emergencies: {
        totalActive: activeEmergencies.length,
        byTriageLevel: {
          CRITICAL: activeEmergencies.filter((e) => e.triageLevel === "CRITICAL").length,
          HIGH: activeEmergencies.filter((e) => e.triageLevel === "HIGH").length,
          MODERATE: activeEmergencies.filter((e) => e.triageLevel === "MODERATE").length,
          LOW: activeEmergencies.filter((e) => e.triageLevel === "LOW").length,
        },
        unassignedAmbulance: activeEmergencies.filter((e) => !e.assignedAmbulanceId).length,
        remoteAreaCases: activeEmergencies.filter((e) => e.isRemoteArea).length,
      },
      ambulances: {
        total: ambulances.length,
        available: ambulances.filter((a) => a.status === "AVAILABLE").length,
        busy: ambulances.filter((a) => a.status !== "AVAILABLE" && a.status !== "MAINTENANCE").length,
        maintenance: ambulances.filter((a) => a.status === "MAINTENANCE").length,
      },
      facilities: {
        total: facilityCount,
        remoteOutposts: remoteOutpostCount,
        bedsByType,
      },
      coordination: {
        openConsultations,
        openMedicineDeliveries: openDeliveries,
      },
      lowStockAlerts,
    });
  })
);

export default router;
