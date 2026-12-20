const EARTH_RADIUS_KM = 6371;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Great-circle distance between two coordinates in kilometers (Haversine formula).
 */
export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_KM * c * 100) / 100;
}

/**
 * Rough ambulance ETA in minutes based on distance and terrain (urban vs remote).
 */
export function estimateEtaMinutes(distanceKm: number, isRemoteArea = false): number {
  const avgSpeedKmh = isRemoteArea ? 30 : 45;
  const minutes = (distanceKm / avgSpeedKmh) * 60 + 2; // +2 min dispatch buffer
  return Math.max(2, Math.ceil(minutes));
}
