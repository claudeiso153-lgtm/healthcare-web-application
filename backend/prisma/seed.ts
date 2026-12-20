import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";
import { assessTriage } from "../src/services/triage.service";

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding MedLink database...");

  // Clean existing records in dependency order for idempotent re-seeding
  await prisma.consultationMessage.deleteMany();
  await prisma.medicineDeliveryRequest.deleteMany();
  await prisma.consultation.deleteMany();
  await prisma.emergencyEvent.deleteMany();
  await prisma.emergencyCase.deleteMany();
  await prisma.ambulance.deleteMany();
  await prisma.medicineStock.deleteMany();
  await prisma.bedInventory.deleteMany();
  await prisma.doctorProfile.deleteMany();
  await prisma.hospital.deleteMany();
  await prisma.medicine.deleteMany();
  await prisma.user.deleteMany();

  const passwordHash = await bcrypt.hash("Password@123", 10);

  // 1. Users (all 4 roles)
  const adminUser = await prisma.user.create({
    data: {
      email: "admin@medlink.local",
      passwordHash,
      fullName: "Priya Nair",
      phone: "+91-9800000001",
      role: "HOSPITAL_ADMIN",
      latitude: 28.6139,
      longitude: 77.209,
      region: "Central District",
    },
  });

  const doctor1 = await prisma.user.create({
    data: {
      email: "dr.sharma@medlink.local",
      passwordHash,
      fullName: "Dr. Arjun Sharma",
      phone: "+91-9800000002",
      role: "DOCTOR",
      latitude: 28.628,
      longitude: 77.218,
      region: "Central District",
      isAvailable: true,
    },
  });

  const doctor2 = await prisma.user.create({
    data: {
      email: "dr.khan@medlink.local",
      passwordHash,
      fullName: "Dr. Meera Khan",
      phone: "+91-9800000003",
      role: "DOCTOR",
      latitude: 28.7041,
      longitude: 77.1025,
      region: "North Rural Belt",
      isAvailable: true,
    },
  });

  const ambDriver1 = await prisma.user.create({
    data: {
      email: "ambulance1@medlink.local",
      passwordHash,
      fullName: "Rakesh Verma",
      phone: "+91-9800000004",
      role: "AMBULANCE",
      latitude: 28.62,
      longitude: 77.21,
      region: "Central District",
      isAvailable: true,
    },
  });

  const ambDriver2 = await prisma.user.create({
    data: {
      email: "rural.responder@medlink.local",
      passwordHash,
      fullName: "Sunita Devi",
      phone: "+91-9800000005",
      role: "AMBULANCE",
      latitude: 28.82,
      longitude: 77.05,
      region: "North Rural Belt",
      isAvailable: true,
    },
  });

  const patient1 = await prisma.user.create({
    data: {
      email: "patient@medlink.local",
      passwordHash,
      fullName: "Amit Patel",
      phone: "+91-9800000006",
      role: "PATIENT",
      latitude: 28.618,
      longitude: 77.215,
      region: "Central District",
    },
  });

  const patient2 = await prisma.user.create({
    data: {
      email: "village.patient@medlink.local",
      passwordHash,
      fullName: "Kavita Singh",
      phone: "+91-9800000007",
      role: "PATIENT",
      latitude: 28.845,
      longitude: 77.04,
      region: "Khera Village (Remote)",
    },
  });

  // 2. Hospitals & nearby healthcare facilities
  const cityGeneral = await prisma.hospital.create({
    data: {
      name: "City General Trauma Hospital",
      type: "HOSPITAL",
      address: "14 Connaught Medical Marg",
      city: "New Delhi",
      region: "Central District",
      phone: "+91-11-23001100",
      latitude: 28.6289,
      longitude: 77.2065,
      isRuralOutpost: false,
      emergencyCapable: true,
      isOpen24x7: true,
      adminUserId: adminUser.id,
    },
  });

  const lifecareHospital = await prisma.hospital.create({
    data: {
      name: "LifeCare Multi-Specialty Hospital",
      type: "HOSPITAL",
      address: "88 Ring Road East",
      city: "New Delhi",
      region: "East District",
      phone: "+91-11-23002200",
      latitude: 28.635,
      longitude: 77.29,
      isRuralOutpost: false,
      emergencyCapable: true,
      isOpen24x7: true,
      adminUserId: adminUser.id,
    },
  });

  const northPhc = await prisma.hospital.create({
    data: {
      name: "North Belt Primary Health Center",
      type: "PRIMARY_HEALTH_CENTER",
      address: "Main Bazaar Road, Sector 12",
      city: "Narela",
      region: "North Rural Belt",
      phone: "+91-11-23003300",
      latitude: 28.812,
      longitude: 77.078,
      isRuralOutpost: true,
      emergencyCapable: true,
      isOpen24x7: true,
      adminUserId: adminUser.id,
    },
  });

  const villagePharmacy = await prisma.hospital.create({
    data: {
      name: "Khera Rural Community Pharmacy & Clinic",
      type: "PHARMACY",
      address: "Panchayat Chowk, Khera",
      city: "Khera",
      region: "Khera Village (Remote)",
      phone: "+91-11-23004400",
      latitude: 28.842,
      longitude: 77.046,
      isRuralOutpost: true,
      emergencyCapable: false,
      isOpen24x7: false,
      adminUserId: adminUser.id,
    },
  });

  // 3. Doctor profiles
  await prisma.doctorProfile.createMany({
    data: [
      {
        userId: doctor1.id,
        specialty: "Emergency Medicine",
        licenseNumber: "MED-IND-10021",
        hospitalId: cityGeneral.id,
        languages: "English,Hindi",
        supportsRemoteAdvice: true,
      },
      {
        userId: doctor2.id,
        specialty: "General Physician",
        licenseNumber: "MED-IND-10088",
        hospitalId: northPhc.id,
        languages: "English,Hindi,Urdu",
        supportsRemoteAdvice: true,
      },
    ],
  });

  // 4. Bed inventory across facilities
  await prisma.bedInventory.createMany({
    data: [
      // City General
      { hospitalId: cityGeneral.id, bedType: "GENERAL", totalBeds: 120, availableBeds: 34 },
      { hospitalId: cityGeneral.id, bedType: "ICU", totalBeds: 24, availableBeds: 5 },
      { hospitalId: cityGeneral.id, bedType: "EMERGENCY", totalBeds: 18, availableBeds: 6 },
      { hospitalId: cityGeneral.id, bedType: "OXYGEN", totalBeds: 40, availableBeds: 11 },
      { hospitalId: cityGeneral.id, bedType: "VENTILATOR", totalBeds: 10, availableBeds: 2 },
      // LifeCare
      { hospitalId: lifecareHospital.id, bedType: "GENERAL", totalBeds: 90, availableBeds: 22 },
      { hospitalId: lifecareHospital.id, bedType: "ICU", totalBeds: 16, availableBeds: 3 },
      { hospitalId: lifecareHospital.id, bedType: "EMERGENCY", totalBeds: 12, availableBeds: 4 },
      { hospitalId: lifecareHospital.id, bedType: "OXYGEN", totalBeds: 25, availableBeds: 7 },
      { hospitalId: lifecareHospital.id, bedType: "MATERNITY", totalBeds: 15, availableBeds: 5 },
      { hospitalId: lifecareHospital.id, bedType: "PEDIATRIC", totalBeds: 14, availableBeds: 6 },
      // North PHC
      { hospitalId: northPhc.id, bedType: "GENERAL", totalBeds: 20, availableBeds: 9 },
      { hospitalId: northPhc.id, bedType: "EMERGENCY", totalBeds: 4, availableBeds: 2 },
      { hospitalId: northPhc.id, bedType: "OXYGEN", totalBeds: 6, availableBeds: 3 },
      { hospitalId: northPhc.id, bedType: "MATERNITY", totalBeds: 4, availableBeds: 2 },
    ],
  });

  // 5. Medicines catalog
  const medicines = await Promise.all([
    prisma.medicine.create({
      data: { name: "Paracetamol 500mg", genericName: "Acetaminophen", category: "Analgesic", requiresPrescription: false, unit: "strip" },
    }),
    prisma.medicine.create({
      data: { name: "ORS Electrolyte Kit", genericName: "Oral Rehydration Salts", category: "Hydration", requiresPrescription: false, unit: "kit" },
    }),
    prisma.medicine.create({
      data: { name: "Insulin Glargine Pen", genericName: "Insulin Glargine", category: "Diabetes", requiresPrescription: true, unit: "pen" },
    }),
    prisma.medicine.create({
      data: { name: "Anti-Snake Venom Vial", genericName: "Polyvalent ASV", category: "Emergency", requiresPrescription: true, unit: "vial" },
    }),
    prisma.medicine.create({
      data: { name: "Amoxicillin 500mg", genericName: "Amoxicillin", category: "Antibiotic", requiresPrescription: true, unit: "strip" },
    }),
    prisma.medicine.create({
      data: { name: "Salbutamol Inhaler", genericName: "Albuterol", category: "Respiratory", requiresPrescription: true, unit: "inhaler" },
    }),
    prisma.medicine.create({
      data: { name: "Aspirin 75mg", genericName: "Acetylsalicylic Acid", category: "Cardiac", requiresPrescription: false, unit: "strip" },
    }),
  ]);

  const [paracetamol, ors, insulin, asv, amox, inhaler, aspirin] = medicines;

  // 6. Medicine stock per facility (with a couple of low-stock alerts!)
  await prisma.medicineStock.createMany({
    data: [
      { hospitalId: cityGeneral.id, medicineId: paracetamol.id, quantity: 300, reorderLevel: 50 },
      { hospitalId: cityGeneral.id, medicineId: ors.id, quantity: 180, reorderLevel: 40 },
      { hospitalId: cityGeneral.id, medicineId: insulin.id, quantity: 45, reorderLevel: 15 },
      { hospitalId: cityGeneral.id, medicineId: asv.id, quantity: 18, reorderLevel: 10 },
      { hospitalId: cityGeneral.id, medicineId: amox.id, quantity: 120, reorderLevel: 25 },
      { hospitalId: cityGeneral.id, medicineId: inhaler.id, quantity: 35, reorderLevel: 10 },
      { hospitalId: cityGeneral.id, medicineId: aspirin.id, quantity: 200, reorderLevel: 30 },

      { hospitalId: lifecareHospital.id, medicineId: paracetamol.id, quantity: 220, reorderLevel: 50 },
      { hospitalId: lifecareHospital.id, medicineId: insulin.id, quantity: 28, reorderLevel: 12 },
      { hospitalId: lifecareHospital.id, medicineId: inhaler.id, quantity: 22, reorderLevel: 10 },
      { hospitalId: lifecareHospital.id, medicineId: aspirin.id, quantity: 150, reorderLevel: 30 },

      { hospitalId: northPhc.id, medicineId: paracetamol.id, quantity: 80, reorderLevel: 20 },
      { hospitalId: northPhc.id, medicineId: ors.id, quantity: 60, reorderLevel: 25 },
      { hospitalId: northPhc.id, medicineId: asv.id, quantity: 4, reorderLevel: 8 }, // low stock alert
      { hospitalId: northPhc.id, medicineId: amox.id, quantity: 40, reorderLevel: 15 },

      { hospitalId: villagePharmacy.id, medicineId: paracetamol.id, quantity: 25, reorderLevel: 20 },
      { hospitalId: villagePharmacy.id, medicineId: ors.id, quantity: 8, reorderLevel: 20 }, // low stock alert
      { hospitalId: villagePharmacy.id, medicineId: aspirin.id, quantity: 18, reorderLevel: 10 },
    ],
  });

  // 7. Ambulances & rural responder units
  const ambAls = await prisma.ambulance.create({
    data: {
      vehicleNumber: "DL-01-ALS-101",
      type: "ALS",
      status: "AVAILABLE",
      currentLat: 28.625,
      currentLng: 77.209,
      baseHospitalId: cityGeneral.id,
      driverUserId: ambDriver1.id,
      hasOxygen: true,
      hasDefibrillator: true,
      canDeliverMedicine: true,
    },
  });

  await prisma.ambulance.create({
    data: {
      vehicleNumber: "DL-01-BLS-204",
      type: "BLS",
      status: "AVAILABLE",
      currentLat: 28.64,
      currentLng: 77.28,
      baseHospitalId: lifecareHospital.id,
      hasOxygen: true,
      hasDefibrillator: false,
      canDeliverMedicine: true,
    },
  });

  const ambRural = await prisma.ambulance.create({
    data: {
      vehicleNumber: "DL-NB-RUR-09",
      type: "RURAL_BIKE",
      status: "AVAILABLE",
      currentLat: 28.82,
      currentLng: 77.055,
      baseHospitalId: northPhc.id,
      driverUserId: ambDriver2.id,
      hasOxygen: false,
      hasDefibrillator: false,
      canDeliverMedicine: true,
    },
  });

  await prisma.ambulance.create({
    data: {
      vehicleNumber: "DL-NB-MOB-03",
      type: "MOBILE_CLINIC",
      status: "AVAILABLE",
      currentLat: 28.8,
      currentLng: 77.09,
      baseHospitalId: northPhc.id,
      hasOxygen: true,
      hasDefibrillator: true,
      canDeliverMedicine: true,
    },
  });

  // 8. Sample emergency cases across severity levels (sorted by severityScore in /queue)
  const cases = [
    {
      caseCode: "EMG-2026-100001",
      patientId: patient1.id,
      patientName: "Amit Patel",
      patientPhone: "+91-9800000006",
      patientAge: 68,
      chiefComplaint: "Severe chest pain radiating to left arm with shortness of breath",
      symptoms: ["chest_pain", "shortness_of_breath"],
      vitals: { spo2: 88, heartRate: 132, systolicBp: 185, consciousness: "ALERT" as const },
      latitude: 28.618,
      longitude: 77.215,
      locationNote: "Near Metro Gate 3",
      isRemoteArea: false,
      status: "TRIAGED",
    },
    {
      caseCode: "EMG-2026-100002",
      patientId: patient2.id,
      patientName: "Kavita Singh",
      patientPhone: "+91-9800000007",
      patientAge: 34,
      chiefComplaint: "Snake bite on right ankle while working in the field",
      symptoms: ["snake_bite"],
      vitals: { heartRate: 118, consciousness: "ALERT" as const },
      latitude: 28.845,
      longitude: 77.04,
      locationNote: "West edge of Khera village near canal bridge",
      isRemoteArea: true,
      status: "DISPATCHED",
      assignedAmbulanceId: ambRural.id,
      destinationHospitalId: northPhc.id,
      assignedDoctorId: doctor2.id,
    },
    {
      caseCode: "EMG-2026-100003",
      patientId: null,
      patientName: "Rohan Mehta",
      patientPhone: "+91-9811112233",
      patientAge: 29,
      chiefComplaint: "Suspected wrist fracture after slipping on stairs",
      symptoms: ["fracture"],
      vitals: { spo2: 98, heartRate: 88, consciousness: "ALERT" as const },
      latitude: 28.632,
      longitude: 77.24,
      locationNote: "Block C Apartment",
      isRemoteArea: false,
      status: "TRIAGED",
    },
    {
      caseCode: "EMG-2026-100004",
      patientId: null,
      patientName: "Baby Aarav",
      patientPhone: "+91-9822223344",
      patientAge: 3,
      chiefComplaint: "High fever and dehydration since morning",
      symptoms: ["high_fever", "vomiting"],
      vitals: { temperatureC: 39.4, heartRate: 122, consciousness: "DROWSY" as const },
      latitude: 28.79,
      longitude: 77.06,
      locationNote: "Opposite Government School",
      isRemoteArea: true,
      status: "TRIAGED",
    },
  ];

  for (const c of cases) {
    const triage = assessTriage({
      chiefComplaint: c.chiefComplaint,
      symptoms: c.symptoms,
      vitals: c.vitals,
      patientAge: c.patientAge,
      isRemoteArea: c.isRemoteArea,
    });

    const created = await prisma.emergencyCase.create({
      data: {
        caseCode: c.caseCode,
        patientId: c.patientId,
        patientName: c.patientName,
        patientPhone: c.patientPhone,
        patientAge: c.patientAge,
        chiefComplaint: c.chiefComplaint,
        symptoms: JSON.stringify(c.symptoms),
        vitalsJson: JSON.stringify(c.vitals),
        severityScore: triage.severityScore,
        triageLevel: triage.triageLevel,
        triageReasons: JSON.stringify(triage.reasons),
        status: c.status,
        latitude: c.latitude,
        longitude: c.longitude,
        locationNote: c.locationNote,
        isRemoteArea: c.isRemoteArea,
        assignedAmbulanceId: c.assignedAmbulanceId,
        destinationHospitalId: c.destinationHospitalId,
        assignedDoctorId: c.assignedDoctorId,
      },
    });

    await prisma.emergencyEvent.create({
      data: {
        emergencyCaseId: created.id,
        actorRole: "SYSTEM",
        eventType: "CREATED",
        message: `Case triaged as ${triage.triageLevel} (score ${triage.severityScore}/100).`,
      },
    });
  }

  // Update ambRural status to match dispatched case
  await prisma.ambulance.update({
    where: { id: ambRural.id },
    data: { status: "DISPATCHED" },
  });

  // 9. Remote consultation sample
  const consult = await prisma.consultation.create({
    data: {
      patientId: patient2.id,
      doctorId: doctor2.id,
      villageOrRegion: "Khera Village (Remote)",
      isRemoteArea: true,
      subject: "Persistent asthma wheezing, inhaler running low",
      symptomsDescription: "Mild difficulty breathing at night for 2 days, inhaler almost empty.",
      urgencyLevel: "HIGH",
      urgencyScore: 58,
      status: "IN_PROGRESS",
      recommendedAction: "PRESCRIPTION_SENT",
      messages: {
        create: [
          {
            senderId: patient2.id,
            senderRole: "PATIENT",
            body: "My father is wheezing at night and our local pharmacy does not have a Salbutamol inhaler.",
            isPrescription: false,
          },
          {
            senderId: doctor2.id,
            senderRole: "DOCTOR",
            body: "Approving a replacement Salbutamol Inhaler via rural delivery. If lips turn blue or SpO2 drops below 92%, press SOS immediately.",
            isPrescription: true,
          },
        ],
      },
    },
  });

  // 10. Remote medicine delivery sample
  await prisma.medicineDeliveryRequest.create({
    data: {
      requestCode: "MED-2026-200001",
      patientId: patient2.id,
      consultationId: consult.id,
      medicineId: inhaler.id,
      quantity: 1,
      deliveryAddress: "House 14, Near Panchayat Well, Khera Village",
      region: "Khera Village (Remote)",
      isRemoteArea: true,
      latitude: 28.845,
      longitude: 77.04,
      urgencyLevel: "HIGH",
      urgencyScore: 65,
      status: "APPROVED",
      approvedByDoctorId: doctor2.id,
      fulfillingHospitalId: cityGeneral.id,
      notes: "Urgent refill approved by Dr. Meera Khan.",
    },
  });

  await prisma.medicineDeliveryRequest.create({
    data: {
      requestCode: "MED-2026-200002",
      patientId: patient2.id,
      medicineId: insulin.id,
      quantity: 2,
      deliveryAddress: "House 22, West Lane, Khera Village",
      region: "Khera Village (Remote)",
      isRemoteArea: true,
      latitude: 28.847,
      longitude: 77.042,
      urgencyLevel: "HIGH",
      urgencyScore: 62,
      status: "REQUESTED",
      notes: "Keep refrigerated during transit.",
    },
  });

  console.log("Seed complete!");
  console.log("Demo accounts (all use password: Password@123):");
  console.log("  HOSPITAL_ADMIN : admin@medlink.local");
  console.log("  DOCTOR         : dr.sharma@medlink.local / dr.khan@medlink.local");
  console.log("  AMBULANCE      : ambulance1@medlink.local / rural.responder@medlink.local");
  console.log("  PATIENT        : patient@medlink.local / village.patient@medlink.local");
  console.log(`Available ALS ambulance sample id: ${ambAls.id}`);
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
