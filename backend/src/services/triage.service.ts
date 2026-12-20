import { TriageLevel } from "../config/constants";

export interface VitalsInput {
  heartRate?: number; // bpm
  spo2?: number; // %
  systolicBp?: number; // mmHg
  diastolicBp?: number; // mmHg
  temperatureC?: number; // Celsius
  respiratoryRate?: number; // breaths/min
  consciousness?: "ALERT" | "CONFUSED" | "DROWSY" | "UNRESPONSIVE";
}

export interface TriageInput {
  chiefComplaint: string;
  symptoms?: string[];
  vitals?: VitalsInput;
  patientAge?: number;
  isRemoteArea?: boolean;
}

export interface TriageResult {
  severityScore: number; // 0 - 100
  triageLevel: TriageLevel;
  reasons: string[];
  recommendedBedType: "VENTILATOR" | "ICU" | "EMERGENCY" | "OXYGEN" | "MATERNITY" | "PEDIATRIC" | "GENERAL";
  recommendedAmbulanceType: "ALS" | "BLS" | "MOBILE_CLINIC" | "RURAL_BIKE";
}

const SYMPTOM_RULES: Array<{ keywords: string[]; points: number; label: string }> = [
  { keywords: ["cardiac_arrest", "cardiac arrest", "no pulse", "not breathing", "stopped breathing"], points: 65, label: "Possible cardiac/respiratory arrest" },
  { keywords: ["stroke", "facial droop", "slurred speech", "paralysis"], points: 50, label: "Stroke indicator" },
  { keywords: ["severe_bleeding", "severe bleeding", "uncontrolled bleeding", "hemorrhage"], points: 48, label: "Severe bleeding" },
  { keywords: ["anaphylaxis", "throat swelling", "allergic shock"], points: 50, label: "Possible anaphylaxis" },
  { keywords: ["chest_pain", "chest pain", "heart attack"], points: 42, label: "Chest pain / cardiac risk" },
  { keywords: ["shortness_of_breath", "shortness of breath", "difficulty breathing", "breathless", "asthma attack"], points: 38, label: "Respiratory distress" },
  { keywords: ["snake_bite", "snake bite", "venom", "poisoning", "overdose"], points: 45, label: "Envenomation / poisoning" },
  { keywords: ["seizure", "convulsion", "fits"], points: 35, label: "Active seizure" },
  { keywords: ["trauma_major", "major trauma", "head injury", "road accident", "crash", "fracture compound"], points: 40, label: "Major trauma / head injury" },
  { keywords: ["burn_severe", "severe burn", "electrical burn"], points: 40, label: "Severe burn injury" },
  { keywords: ["pregnancy_emergency", "pregnancy bleeding", "labor pain", "obstetric"], points: 42, label: "Obstetric emergency" },
  { keywords: ["drowning", "choking", "suffocation"], points: 55, label: "Airway obstruction / drowning" },
  { keywords: ["high_fever", "high fever", "severe dehydration"], points: 22, label: "High fever / dehydration" },
  { keywords: ["fracture", "broken bone", "sprain severe"], points: 20, label: "Suspected fracture" },
  { keywords: ["vomiting", "diarrhea", "abdominal pain", "stomach pain"], points: 16, label: "Gastrointestinal distress" },
  { keywords: ["fever", "cough", "cold", "headache", "rash", "mild pain"], points: 10, label: "General acute symptom" },
];

export function scoreToTriageLevel(score: number): TriageLevel {
  if (score >= 75) return "CRITICAL";
  if (score >= 50) return "HIGH";
  if (score >= 25) return "MODERATE";
  return "LOW";
}

/**
 * Deterministic, explainable medical triage engine.
 * Computes severityScore (0-100) so the backend can sort patients by urgency.
 */
export function assessTriage(input: TriageInput): TriageResult {
  let score = 0;
  const reasons: string[] = [];

  const textPool = [
    input.chiefComplaint.toLowerCase(),
    ...(input.symptoms || []).map((s) => s.toLowerCase().replace(/_/g, " ")),
  ].join(" | ");

  const rawTokens = (input.symptoms || []).map((s) => s.toLowerCase());

  // 1. Symptom & chief complaint keyword scoring (take top matches without runaway inflation)
  const matchedRules: Array<{ points: number; label: string }> = [];
  for (const rule of SYMPTOM_RULES) {
    const matched = rule.keywords.some(
      (kw) => textPool.includes(kw) || rawTokens.includes(kw)
    );
    if (matched) {
      matchedRules.push({ points: rule.points, label: rule.label });
    }
  }

  matchedRules.sort((a, b) => b.points - a.points);
  if (matchedRules.length > 0) {
    // Primary symptom counts 100%, secondary adds 40%, tertiary adds 20%
    const weights = [1.0, 0.4, 0.2];
    matchedRules.slice(0, 3).forEach((m, idx) => {
      score += Math.round(m.points * weights[idx]);
      reasons.push(`${m.label} (+${Math.round(m.points * weights[idx])})`);
    });
  } else {
    score += 12;
    reasons.push("General complaint baseline (+12)");
  }

  // 2. Vital signs scoring
  const v = input.vitals;
  if (v) {
    if (v.consciousness === "UNRESPONSIVE") {
      score += 55;
      reasons.push("Patient unresponsive (+55)");
    } else if (v.consciousness === "DROWSY" || v.consciousness === "CONFUSED") {
      score += 25;
      reasons.push(`Altered consciousness: ${v.consciousness} (+25)`);
    }

    if (typeof v.spo2 === "number") {
      if (v.spo2 < 90) {
        score += 35;
        reasons.push(`Critical low SpO2 ${v.spo2}% (+35)`);
      } else if (v.spo2 < 94) {
        score += 20;
        reasons.push(`Low SpO2 ${v.spo2}% (+20)`);
      }
    }

    if (typeof v.heartRate === "number") {
      if (v.heartRate < 40 || v.heartRate > 140) {
        score += 25;
        reasons.push(`Critical heart rate ${v.heartRate} bpm (+25)`);
      } else if (v.heartRate < 50 || v.heartRate > 115) {
        score += 12;
        reasons.push(`Abnormal heart rate ${v.heartRate} bpm (+12)`);
      }
    }

    if (typeof v.systolicBp === "number") {
      if (v.systolicBp < 80 || v.systolicBp > 200) {
        score += 25;
        reasons.push(`Critical systolic BP ${v.systolicBp} mmHg (+25)`);
      } else if (v.systolicBp < 90 || v.systolicBp > 170) {
        score += 12;
        reasons.push(`Abnormal systolic BP ${v.systolicBp} mmHg (+12)`);
      }
    }

    if (typeof v.respiratoryRate === "number") {
      if (v.respiratoryRate < 8 || v.respiratoryRate > 30) {
        score += 25;
        reasons.push(`Critical respiratory rate ${v.respiratoryRate}/min (+25)`);
      } else if (v.respiratoryRate < 12 || v.respiratoryRate > 24) {
        score += 10;
        reasons.push(`Abnormal respiratory rate ${v.respiratoryRate}/min (+10)`);
      }
    }

    if (typeof v.temperatureC === "number") {
      if (v.temperatureC >= 40 || v.temperatureC < 35) {
        score += 15;
        reasons.push(`Extreme body temperature ${v.temperatureC}°C (+15)`);
      } else if (v.temperatureC >= 38.5) {
        score += 8;
        reasons.push(`High fever ${v.temperatureC}°C (+8)`);
      }
    }
  }

  // 3. Vulnerability modifiers
  if (typeof input.patientAge === "number") {
    if (input.patientAge < 5 || input.patientAge >= 70) {
      score += 10;
      reasons.push(`Vulnerable age group (${input.patientAge} yrs) (+10)`);
    }
  }

  if (input.isRemoteArea) {
    score += 5;
    reasons.push("Remote area transit risk (+5)");
  }

  const severityScore = Math.max(0, Math.min(100, score));
  const triageLevel = scoreToTriageLevel(severityScore);

  // 4. Recommend bed & ambulance type
  let recommendedBedType: TriageResult["recommendedBedType"] = "GENERAL";
  if (textPool.includes("pregnancy") || textPool.includes("labor") || textPool.includes("obstetric")) {
    recommendedBedType = "MATERNITY";
  } else if (typeof input.patientAge === "number" && input.patientAge < 12 && severityScore < 75) {
    recommendedBedType = "PEDIATRIC";
  } else if (v?.spo2 !== undefined && v.spo2 < 85) {
    recommendedBedType = "VENTILATOR";
  } else if (severityScore >= 75) {
    recommendedBedType = "ICU";
  } else if (v?.spo2 !== undefined && v.spo2 < 94) {
    recommendedBedType = "OXYGEN";
  } else if (severityScore >= 50) {
    recommendedBedType = "EMERGENCY";
  }

  let recommendedAmbulanceType: TriageResult["recommendedAmbulanceType"] = "BLS";
  if (severityScore >= 70) {
    recommendedAmbulanceType = "ALS";
  } else if (input.isRemoteArea && severityScore < 50) {
    recommendedAmbulanceType = "RURAL_BIKE";
  } else if (input.isRemoteArea) {
    recommendedAmbulanceType = "MOBILE_CLINIC";
  }

  return {
    severityScore,
    triageLevel,
    reasons,
    recommendedBedType,
    recommendedAmbulanceType,
  };
}

/**
 * Lightweight urgency scorer for remote consultations & medicine delivery requests.
 */
export function assessTextUrgency(
  text: string,
  isRemoteArea = true,
  explicitLevel?: TriageLevel
): { urgencyScore: number; urgencyLevel: TriageLevel } {
  if (explicitLevel) {
    const map: Record<TriageLevel, number> = {
      CRITICAL: 90,
      HIGH: 65,
      MODERATE: 40,
      LOW: 15,
    };
    return { urgencyScore: map[explicitLevel], urgencyLevel: explicitLevel };
  }
  const result = assessTriage({
    chiefComplaint: text,
    isRemoteArea,
  });
  return {
    urgencyScore: result.severityScore,
    urgencyLevel: result.triageLevel,
  };
}
