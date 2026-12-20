export const USER_ROLES = ["PATIENT", "AMBULANCE", "DOCTOR", "HOSPITAL_ADMIN"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const FACILITY_TYPES = [
  "HOSPITAL",
  "CLINIC",
  "PHARMACY",
  "PRIMARY_HEALTH_CENTER",
  "DIAGNOSTIC_CENTER",
] as const;
export type FacilityType = (typeof FACILITY_TYPES)[number];

export const BED_TYPES = [
  "GENERAL",
  "ICU",
  "EMERGENCY",
  "OXYGEN",
  "VENTILATOR",
  "MATERNITY",
  "PEDIATRIC",
] as const;
export type BedType = (typeof BED_TYPES)[number];

export const AMBULANCE_TYPES = ["BLS", "ALS", "MOBILE_CLINIC", "RURAL_BIKE"] as const;
export type AmbulanceType = (typeof AMBULANCE_TYPES)[number];

export const AMBULANCE_STATUSES = [
  "AVAILABLE",
  "DISPATCHED",
  "EN_ROUTE",
  "AT_SCENE",
  "TRANSPORTING",
  "MAINTENANCE",
] as const;
export type AmbulanceStatus = (typeof AMBULANCE_STATUSES)[number];

export const TRIAGE_LEVELS = ["CRITICAL", "HIGH", "MODERATE", "LOW"] as const;
export type TriageLevel = (typeof TRIAGE_LEVELS)[number];

export const EMERGENCY_STATUSES = [
  "OPEN",
  "TRIAGED",
  "DISPATCHED",
  "EN_ROUTE",
  "AT_SCENE",
  "ADMITTED",
  "RESOLVED",
  "CANCELLED",
] as const;
export type EmergencyStatus = (typeof EMERGENCY_STATUSES)[number];

export const ACTIVE_EMERGENCY_STATUSES: EmergencyStatus[] = [
  "OPEN",
  "TRIAGED",
  "DISPATCHED",
  "EN_ROUTE",
  "AT_SCENE",
  "ADMITTED",
];

export const CONSULTATION_STATUSES = [
  "PENDING",
  "ASSIGNED",
  "IN_PROGRESS",
  "ANSWERED",
  "ESCALATED_TO_EMERGENCY",
  "CLOSED",
] as const;
export type ConsultationStatus = (typeof CONSULTATION_STATUSES)[number];

export const DELIVERY_STATUSES = [
  "REQUESTED",
  "APPROVED",
  "DISPATCHED",
  "IN_TRANSIT",
  "DELIVERED",
  "CANCELLED",
] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];
