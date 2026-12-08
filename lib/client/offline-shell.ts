export async function prepareOfflineShell() {
  if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator))
    return;
  await navigator.serviceWorker.register("/journal-offline.js", { scope: "/" });
  const ready = await navigator.serviceWorker.ready;
  const assets = performance
    .getEntriesByType("resource")
    .map((r) => r.name)
    .filter((name) => {
      const url = new URL(name);
      return (
        url.origin === location.origin &&
        url.pathname.startsWith("/_next/static/")
      );
    });
  ready.active?.postMessage({
    type: "cache-journal",
    assets: [...new Set(assets)],
  });
}
