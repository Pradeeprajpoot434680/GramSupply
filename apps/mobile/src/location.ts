import * as Location from "expo-location";

export async function deviceLocation() {
  const access = await Location.requestForegroundPermissionsAsync();
  if (!access.granted)
    throw new Error("Allow location access to share your position.");
  const { coords } = await Location.getCurrentPositionAsync({
    accuracy: Location.Accuracy.Balanced,
  });
  return {
    latitude: coords.latitude,
    longitude: coords.longitude,
    accuracyMeters: coords.accuracy ?? undefined,
  };
}
