import sdkLock from "../../sdk.lock.json";

export const SDK_RELEASE: string = sdkLock.release;
export const SDK_RELEASE_URL: string = sdkLock.releaseUrl;
export const SDK_PACKAGES: { name: string; version: string }[] = sdkLock.packages.map((entry) => ({
  name: entry.name,
  version: entry.version,
}));
