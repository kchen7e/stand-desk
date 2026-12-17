/**
 * Next calls register() once when a server instance starts.
 *
 * Only import the BLE runtime in the Node.js runtime. The runtime itself
 * decides whether a configured desk exists in SQLite before attempting a
 * connection, so an unconfigured app stays idle until an explicit connect.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // Do not open BLE during a production build.
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  const { getDeskRuntime } = await import("@/lib/server/runtime");
  getDeskRuntime().startAutoConnectOnStartup();
}
