import type { NoteLocation } from "@forget-me-not/schema";
import * as Location from "expo-location";

/**
 * Where the phone is, if it already has permission and can tell quickly.
 * Never asks, never throws and never takes long: location is a bonus on a note.
 * That goes for Google's own question about Location Accuracy too. It lies over
 * the page, and a recording stops under it.
 */
export async function currentLocation(): Promise<NoteLocation | null> {
  try {
    const permission = await Location.getForegroundPermissionsAsync();
    if (!permission.granted) return null;
    const recent = await Location.getLastKnownPositionAsync({ maxAge: 5 * 60_000, requiredAccuracy: 500 });
    const fix =
      recent ??
      (await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced, mayShowUserSettingsDialog: false }),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000)),
      ]));
    if (!fix) return null;
    const { latitude, longitude, accuracy } = fix.coords;
    return { lat: latitude, lng: longitude, ...(accuracy !== null ? { accuracyM: accuracy } : {}) };
  } catch {
    return null;
  }
}

export async function locationPermission(): Promise<"granted" | "denied" | "undetermined"> {
  try {
    const permission = await Location.getForegroundPermissionsAsync();
    if (permission.granted) return "granted";
    return permission.canAskAgain ? "undetermined" : "denied";
  } catch {
    return "denied";
  }
}

export async function askForLocation(): Promise<boolean> {
  try {
    return (await Location.requestForegroundPermissionsAsync()).granted;
  } catch {
    return false;
  }
}
