/** Android trusts the app only when the site names its package and signing certificate. Both are public values. */
export function assetLinks(packageName: string | undefined, fingerprints: string | undefined) {
  const prints = (fingerprints ?? "").split(",").map((f) => f.trim().toUpperCase()).filter((f) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(f));
  if (!packageName || !/^[a-zA-Z]\w*(\.[a-zA-Z]\w*)+$/.test(packageName) || !prints.length) return [];
  return [{
    relation: ["delegate_permission/common.handle_all_urls"],
    target: { namespace: "android_app", package_name: packageName, sha256_cert_fingerprints: prints },
  }];
}
