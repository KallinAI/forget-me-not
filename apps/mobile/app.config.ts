import type { ConfigContext, ExpoConfig } from "expo/config";

/**
 * Adds to app.json what depends on how the app is being built.
 *
 * The installed app talks to the server over HTTPS only. Test builds for the
 * emulator talk to a server on this computer over plain HTTP, which Android
 * refuses unless the build says so. ALLOW_HTTP=1 makes such a test build.
 * The setting is always written, so a normal build after a test build turns it off again.
 *
 * Every app has a number, APP_BUILD, that is higher than that of the one before.
 * Android installs none over a newer one, and the app goes by it to know of an update.
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const allowHttp = process.env.ALLOW_HTTP === "1";
  return {
    ...config,
    name: config.name ?? "Forget Me Not",
    slug: config.slug ?? "forget-me-not",
    android: { ...config.android, versionCode: Number(process.env.APP_BUILD ?? 1) },
    plugins: [...(config.plugins ?? []), ["expo-build-properties", { android: { usesCleartextTraffic: allowHttp } }]],
  };
};
