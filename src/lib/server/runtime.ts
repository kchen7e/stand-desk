import noble, { type Characteristic, type Peripheral } from "@stoprocent/noble";
import type { DeskSettings, DeskStatus, DeskUnit, HoldDirection } from "@/lib/desk";
import {
  getDeskIdentityForAddress,
  getKnownDeskIdentities,
  SAMPLE_HEARTBEAT_MS,
  registerDeskConnection,
  recordHeightSample,
} from "./activity";
import {
  COMMAND_PACKETS,
  DEFAULT_VARIANT,
  DESK_VARIANTS,
  createCommandPacket,
  nobleIdFromAddress,
  shortUuid,
  variantForName,
  variantForServiceUuid,
  type DeskVariant,
  type ProtocolCommand,
} from "./protocol";
import { emitDeskStatus } from "./desk-events";

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const HOLD_TICK_MS = 150;
// The desk decelerates for roughly 2 cm after a stop; keep a safety buffer.
const HOLD_LIMIT_MARGIN_MM = 30;
const HOLD_MAX_MS = 45_000;
const HOLD_STALL_MS = 4_000;
const AUTO_CONNECT_RETRY_MS = 10_000;
// noble's macOS binding ignores ConnectOptions.timeout, so guard the promise
// ourselves; otherwise a connect attempt that never calls back leaves
// connectingPromise (and therefore auto-reconnect) stuck forever.
const CONNECT_TIMEOUT_MS = 20_000;
const CONNECT_WATCHDOG_MS = CONNECT_TIMEOUT_MS + 5_000;

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}

function u16be(value: number): Buffer {
  const buf = Buffer.alloc(2);
  buf.writeUInt16BE(value);
  return buf;
}

export class DeskRuntime {
  // BLE connection state
  private peripheral: Peripheral | null = null;
  private inputChar: Characteristic | null = null;
  private outputChar: Characteristic | null = null;
  private connectingPromise: Promise<void> | null = null;
  private needsScanBeforeConnect = false;
  private bluetoothWasPoweredOn = false;

  constructor() {
    noble.on("stateChange", (state) => {
      if (state === "poweredOn") {
        this.bluetoothWasPoweredOn = true;
        // A radio reset (e.g. waking from sleep) clears noble's JS peripheral
        // map. Let any pending auto-connect retry resume now that it is back.
        this.scheduleAutoConnect(1_000);
      } else {
        if (this.bluetoothWasPoweredOn) this.needsScanBeforeConnect = true;
        this.bluetoothWasPoweredOn = false;
      }
    });
  }

  // State exposed through /api/status and /api/settings
  connected = false;
  heightMm = 0;
  variant: DeskVariant | null = null;
  unit: DeskUnit = "cm";
  unitKnown = false;
  limitFlags: number | null = null;
  limitMaxMm: number | null = null;
  limitMinMm: number | null = null;
  locked: boolean | null = null;
  limitsSaveInProgress = false;
  limitsSaveAbort = false;
  private holdDirection: HoldDirection | null = null;
  private holdPromise: Promise<void> | null = null;
  private holdStartedAt = 0;
  holdStopReason: string | null = null;
  private activityTimer: ReturnType<typeof setInterval> | null = null;
  private autoConnectTimer: ReturnType<typeof setTimeout> | null = null;
  private autoConnectEnabled = false;
  private autoConnectStarted = false;

  /** Notification listener (stable arrow so it can be removed on disconnect). */
  private readonly onNotification = (data: Buffer) => {
    this.handleNotification(data);
  };

  private readonly onPeripheralDisconnect = () => {
    this.holdDirection = null;
    this.stopActivityHeartbeat();
    this.connected = false;
    this.peripheral = null;
    this.inputChar = null;
    this.outputChar = null;
    console.log("Disconnected from desk");
    emitDeskStatus(this.statusPayload());
    this.scheduleAutoConnect();
  };

  public isConnected(): boolean {
    return this.connected && this.peripheral !== null;
  }

  /**
   * Called once by Next instrumentation at server startup. Only a desk already
   * known to SQLite is auto-connected; a fresh install waits for an explicit
   * /api/connect request.
   */
  public startAutoConnectOnStartup(): void {
    if (this.autoConnectStarted) return;
    this.autoConnectStarted = true;
    const known = getKnownDeskIdentities();
    if (known.length === 0) {
      console.log("No desk configured in SQLite; auto-connect is idle until an explicit connect.");
      return;
    }
    this.autoConnectEnabled = true;
    console.log(`Auto-connecting to known desk ${known[0].variant} (${known[0].address})`);
    void this.runAutoConnect();
  }

  private clearAutoConnectTimer(): void {
    if (this.autoConnectTimer) {
      clearTimeout(this.autoConnectTimer);
      this.autoConnectTimer = null;
    }
  }

  private scheduleAutoConnect(delay = AUTO_CONNECT_RETRY_MS): void {
    if (!this.autoConnectEnabled || this.autoConnectTimer) return;
    this.autoConnectTimer = setTimeout(() => {
      this.autoConnectTimer = null;
      void this.runAutoConnect();
    }, delay);
    this.autoConnectTimer.unref?.();
  }

  private async runAutoConnect(): Promise<void> {
    this.clearAutoConnectTimer();
    if (!this.autoConnectEnabled || this.isConnected()) return;
    try {
      await this.connect();
    } catch (error) {
      console.warn(
        "Auto-connect failed:",
        error instanceof Error ? error.message : String(error),
      );
    }
    if (this.autoConnectEnabled && !this.isConnected()) {
      this.scheduleAutoConnect();
    }
  }

  private recordHeightSample(heartbeat = false): void {
    if (!this.connected || this.heightMm <= 0) return;
    try {
      recordHeightSample(this.heightMm, Date.now(), heartbeat);
    } catch (error) {
      console.error("Could not record height sample:", error);
    }
  }

  private startActivityHeartbeat(): void {
    if (this.activityTimer) return;
    this.activityTimer = setInterval(() => this.recordHeightSample(true), SAMPLE_HEARTBEAT_MS);
    this.activityTimer.unref?.();
  }

  private stopActivityHeartbeat(): void {
    if (!this.activityTimer) return;
    clearInterval(this.activityTimer);
    this.activityTimer = null;
  }

  /** Connect to the desk, reusing a single in-flight attempt. */
  public async connect(): Promise<void> {
    if (this.isConnected()) return;
    if (this.connectingPromise) return this.connectingPromise;
    this.connectingPromise = this.doConnect().finally(() => {
      this.connectingPromise = null;
    });
    return this.connectingPromise;
  }

  /** Try to connect, logging rather than throwing. Used by command/settings handlers. */
  public async ensureConnected(): Promise<boolean> {
    if (this.isConnected()) return true;
    try {
      await this.connect();
      return true;
    } catch (error) {
      console.error("Auto-connect failed:", error);
      return false;
    }
  }

  private async scanForDesk(timeoutMs = 10_000): Promise<Peripheral | null> {
    return new Promise((resolve) => {
      let done = false;
      const finish = (peripheral: Peripheral | null) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        noble.removeListener("discover", onDiscover);
        // A stale stopScanning callback must not hold the reconnect retry.
        void withTimeout(noble.stopScanningAsync(), 2_000, "Timed out stopping desk scan.")
          .catch(() => undefined)
          .finally(() => resolve(peripheral));
      };
      const onDiscover = (peripheral: Peripheral) => {
        const name = peripheral.advertisement?.localName ?? "";
        const services = (peripheral.advertisement?.serviceUuids ?? []).map(shortUuid);
        const matchesService = services.some((uuid) => uuid in DESK_VARIANTS);
        const matchesName = /BLE Device/i.test(name);
        if (matchesService || matchesName) finish(peripheral);
      };
      const timer = setTimeout(() => finish(null), timeoutMs);
      noble.on("discover", onDiscover);
      noble.startScanningAsync([], true).catch((error) => {
        console.error("Bluetooth scan failed:", error);
        finish(null);
      });
    });
  }

  private async resolvePeripheral(): Promise<Peripheral> {
    await noble.waitForPoweredOnAsync();

    // On macOS, `desk.address` is already the CoreBluetooth peripheral UUID.
    // After sleep/Bluetooth reset, noble clears its JS peripheral map while the
    // native "discovered" set can still contain the old UUID. A direct
    // connectAsync(uuid) then connects but never resolves, because noble emits
    // connect:<uuid> only for a peripheral that is back in its JS map. Scan
    // first in that state: a scan clears the native set and repopulates the map.
    if (!this.needsScanBeforeConnect) {
      // Try every known address for this desk setup, most recently connected first.
      for (const desk of getKnownDeskIdentities()) {
        try {
          return await withTimeout(
            noble.connectAsync(nobleIdFromAddress(desk.address), { timeout: CONNECT_TIMEOUT_MS }),
            CONNECT_WATCHDOG_MS,
            `Timed out connecting to known desk ${desk.address}.`,
          );
        } catch (error) {
          console.warn(`Known desk address ${desk.address} did not connect; trying the next option:`, error);
        }
      }
    } else {
      console.log("Bluetooth radio reset — scanning for the known desk before reconnecting.");
      // A sleep/wake can leave the native CoreBluetooth link open even though
      // noble has cleared its JS peripheral map. A scan cannot discover an
      // already-connected peripheral, so cancel the orphaned native link first;
      // the desk then advertises again and the scan below rebuilds noble's map.
      for (const desk of getKnownDeskIdentities()) {
        try {
          noble.cancelConnect(nobleIdFromAddress(desk.address));
        } catch (error) {
          console.warn(`Could not cancel stale desk link ${desk.address}:`, error);
        }
      }
      await delay(750);
    }

    const found = await this.scanForDesk(10_000);
    if (!found) {
      throw new Error("Desk not found. Make sure it is powered on and press a button on the desk to wake it.");
    }
    const connected = await withTimeout(
      noble.connectAsync(found.id, { timeout: CONNECT_TIMEOUT_MS }),
      CONNECT_WATCHDOG_MS,
      `Timed out connecting to discovered desk ${found.id}.`,
    );
    this.needsScanBeforeConnect = false;
    return connected;
  }

  private async doConnect(): Promise<void> {
    let peripheral: Peripheral | null = null;
    try {
      peripheral = await this.resolvePeripheral();

      const { services, characteristics } = await withTimeout(
        peripheral.discoverAllServicesAndCharacteristicsAsync(),
        20_000,
        "Timed out discovering desk services.",
      );

      let variant: DeskVariant | null = null;
      for (const service of services) {
        variant = variantForServiceUuid(service.uuid);
        if (variant) break;
      }
      if (!variant) {
        const known = getDeskIdentityForAddress(peripheral.id);
        if (known) variant = variantForName(known.variant);
      }
      if (!variant) variant = DEFAULT_VARIANT;

      const input = characteristics.find((c) => shortUuid(c.uuid) === variant!.inputCharUuid);
      const output = characteristics.find((c) => shortUuid(c.uuid) === variant!.outputCharUuid);
      if (!input || !output) {
        throw new Error(`Desk characteristics for ${variant.name} were not found.`);
      }

      this.peripheral = peripheral;
      this.inputChar = input;
      this.outputChar = output;
      this.variant = variant;

      output.on("data", this.onNotification);
      peripheral.on("disconnect", this.onPeripheralDisconnect);
      await withTimeout(output.subscribeAsync(), 10_000, "Timed out subscribing to desk notifications.");
      this.connected = true;
      this.needsScanBeforeConnect = false;
      this.bluetoothWasPoweredOn = true;
      registerDeskConnection(variant.name, peripheral.id);
      this.autoConnectEnabled = true;
      this.clearAutoConnectTimer();
      this.startActivityHeartbeat();

      console.log(`Connected to desk at ${peripheral.id} (${variant.name})`);
      emitDeskStatus(this.statusPayload());
    } catch (error) {
      this.stopActivityHeartbeat();
      if (peripheral) {
        try {
          await withTimeout(
            peripheral.disconnectAsync(),
            5_000,
            "Timed out cleaning up the failed desk connection.",
          );
        } catch {
          // ignore cleanup errors
        }
      }
      this.peripheral = null;
      this.inputChar = null;
      this.outputChar = null;
      this.connected = false;
      emitDeskStatus(this.statusPayload());
      throw error;
    }
  }

  public async disconnect(): Promise<void> {
    // An explicit disconnect stops automatic reconnection until the next
    // explicit /api/connect (which re-enables it).
    this.autoConnectEnabled = false;
    this.clearAutoConnectTimer();
    if (this.holdDirection !== null) await this.stopHold();
    this.stopActivityHeartbeat();
    const peripheral = this.peripheral;
    this.connected = false;
    this.peripheral = null;
    this.inputChar = null;
    this.outputChar = null;
    if (peripheral) {
      try {
        peripheral.removeListener("disconnect", this.onPeripheralDisconnect);
        if (peripheral.state === "connected") await peripheral.disconnectAsync();
      } catch (error) {
        console.error("Error while disconnecting desk:", error);
      }
    }
    console.log("Disconnected from desk");
    emitDeskStatus(this.statusPayload());
  }

  private handleNotification(data: Buffer): void {
    if (data.length < 4 || data[0] !== 0xf2 || data[1] !== 0xf2) return;
    const opcode = data[2];
    const length = data[3];
    if (data.length < 4 + length) return;
    const payload = data.subarray(4, 4 + length);

    if (opcode === 0x01 && payload.length >= 2) {
      // Height in tenths of the desk's display unit (big-endian).
      const raw = payload.readUInt16BE(0);
      // Tenths of cm are 3-4 digits at desk heights; tenths of inches are 2-3.
      // Re-infer on every report so a stale pre-switch notification cannot leave
      // us converting the new unit's raw value twice.
      this.unit = raw < 600 ? "in" : "cm";
      this.unitKnown = true;
      this.heightMm = this.unit === "in" ? raw * 2.54 : raw;
      this.recordHeightSample();
    } else if (opcode === 0x0e && payload.length >= 1) {
      this.unit = payload[0] === 1 ? "in" : "cm";
      this.unitKnown = true;
    } else if (opcode === 0x20 && payload.length >= 1) {
      this.limitFlags = payload[0];
    } else if (opcode === 0x21 && payload.length === 2) {
      const raw = payload.readUInt16BE(0);
      this.limitMaxMm = this.unit === "in" ? raw * 2.54 : raw;
    } else if (opcode === 0x22 && payload.length === 2) {
      const raw = payload.readUInt16BE(0);
      this.limitMinMm = this.unit === "in" ? raw * 2.54 : raw;
    } else if (opcode === 0x1f && payload.length >= 1) {
      this.locked = payload[0] === 1;
    }
    emitDeskStatus(this.statusPayload());
  }

  private async sendWakeSequence(count = 3): Promise<void> {
    if (!this.inputChar) return;
    for (let i = 0; i < count; i += 1) {
      try {
        await this.inputChar.writeAsync(COMMAND_PACKETS.wake, true);
      } catch {
        // Wake commands may fail; that is okay.
      }
      await delay(100);
    }
  }

  private async sendProtocolCommand(command: ProtocolCommand): Promise<boolean> {
    const config = this.variant;
    const input = this.inputChar;
    if (!this.isConnected() || !config || !input) throw new Error("Not connected to the desk.");

    try {
      if (config.requiresWake) await this.sendWakeSequence();
      const packet = Buffer.from(COMMAND_PACKETS[command]);
      await input.writeAsync(packet, true);
      await delay(150);
      await input.writeAsync(packet, true);
      return true;
    } catch (error) {
      console.error("Error sending command:", error);
      return false;
    }
  }

  public async sendDeskCommand(command: string): Promise<boolean> {
    if (!this.isConnected() || !this.variant) throw new Error("Not connected to the desk.");
    if (!(command in COMMAND_PACKETS)) return false;
    return this.sendProtocolCommand(command as ProtocolCommand);
  }

  public async sendSettingPacket(opcode: number, payload: Buffer = Buffer.alloc(0)): Promise<void> {
    if (!this.isConnected() || !this.inputChar || !this.variant) {
      throw new Error("Not connected to the desk.");
    }
    const packet = createCommandPacket(opcode, payload);
    if (this.variant.requiresWake) await this.sendWakeSequence();
    await this.inputChar.writeAsync(packet, true);
    await delay(150);
    await this.inputChar.writeAsync(packet, true);
  }

  public isHolding(): boolean {
    return this.holdDirection !== null;
  }

  /** The active configured limit for a direction, if that limit flag is set. */
  private activeLimit(direction: HoldDirection): number | null {
    const flags = this.limitFlags ?? 0;
    if (direction === "up" && (flags & 0x01) !== 0) return this.limitMaxMm;
    if (direction === "down" && (flags & 0x10) !== 0) return this.limitMinMm;
    return null;
  }

  /** At or beyond the configured limit — a move must not start from here. */
  private atOrPastLimit(direction: HoldDirection): boolean {
    const limit = this.activeLimit(direction);
    if (limit === null) return false;
    if (direction === "up") return this.heightMm >= limit;
    return this.heightMm <= limit;
  }

  /**
   * Pre-emptive stop for a hold. The 3 cm margin only applies when the hold
   * started far enough away to absorb the desk's deceleration; starting
   * inside the margin still allows moving towards the actual limit.
   */
  private shouldStopForLimit(direction: HoldDirection, startHeight: number): boolean {
    const limit = this.activeLimit(direction);
    if (limit === null) return false;
    const remaining = direction === "up" ? limit - this.heightMm : this.heightMm - limit;
    if (remaining <= 0) return true;
    const startRemaining = direction === "up" ? limit - startHeight : startHeight - limit;
    return startRemaining > HOLD_LIMIT_MARGIN_MM && remaining <= HOLD_LIMIT_MARGIN_MM;
  }

  private async sendStopTicks(): Promise<void> {
    const input = this.inputChar;
    if (!input || !this.isConnected()) return;
    try {
      await input.writeAsync(COMMAND_PACKETS.stop, true);
      await delay(100);
      await input.writeAsync(COMMAND_PACKETS.stop, true);
    } catch (error) {
      console.error("Could not send stop to the desk:", error);
    }
  }

  /**
   * Begin hold-to-move: tick 0x01/0x02 every 150 ms until release, limit or
   * timeout. Returns null on success, or an error message.
   */
  public async startHold(direction: HoldDirection): Promise<string | null> {
    if (!this.isConnected()) return "Not connected to the desk.";
    if (this.limitsSaveInProgress) return "Height limits are being saved.";
    if (this.holdPromise) {
      return this.holdDirection === direction ? null : "The desk is already moving.";
    }
    if (this.heightMm <= 0) return "No height reading from the desk yet.";
    if (this.limitFlags === null) return "Height limits are not loaded yet.";
    if (this.atOrPastLimit(direction)) {
      return direction === "up" ? "Maximum height limit reached." : "Minimum height limit reached.";
    }

    this.holdDirection = direction;
    this.holdStopReason = null;
    this.holdStartedAt = Date.now();
    this.holdPromise = this.runHoldLoop(direction).finally(() => {
      this.holdDirection = null;
      this.holdPromise = null;
    });
    return null;
  }

  public async stopHold(): Promise<void> {
    this.holdDirection = null;
    const loop = this.holdPromise;
    // Pre-empt the loop's 150 ms sleep and ask the desk to stop right away.
    await this.sendStopTicks();
    if (loop) await loop;
  }

  /** Send exactly one direction tick — the smallest move unit. */
  public async stepHold(direction: HoldDirection): Promise<string | null> {
    if (!this.isConnected()) return "Not connected to the desk.";
    if (this.limitsSaveInProgress) return "Height limits are being saved.";
    if (this.holdPromise) return "The desk is already moving.";
    if (this.heightMm <= 0) return "No height reading from the desk yet.";
    if (this.limitFlags === null) return "Height limits are not loaded yet.";
    if (this.atOrPastLimit(direction)) {
      return direction === "up" ? "Maximum height limit reached." : "Minimum height limit reached.";
    }

    try {
      await this.sendWakeSequence();
      if (this.atOrPastLimit(direction)) {
        return direction === "up" ? "Maximum height limit reached." : "Minimum height limit reached.";
      }
      if (!this.inputChar || !this.isConnected()) return "Not connected to the desk.";
      await this.inputChar.writeAsync(COMMAND_PACKETS[direction], true);
      return null;
    } catch (error) {
      console.error("Single-step move failed:", error);
      return error instanceof Error ? error.message : String(error);
    }
  }

  private async runHoldLoop(direction: HoldDirection): Promise<void> {
    const input = this.inputChar;
    if (!input) return;
    try {
      await this.sendWakeSequence();
      const startHeight = this.heightMm;
      let lastSeenHeight = this.heightMm;
      let lastMovementAt = Date.now();

      while (this.holdDirection === direction && this.isConnected()) {
        if (this.shouldStopForLimit(direction, startHeight)) {
          this.holdStopReason = "limit";
          break;
        }
        if (Date.now() - this.holdStartedAt > HOLD_MAX_MS) {
          this.holdStopReason = "timeout";
          break;
        }
        if (Math.abs(this.heightMm - lastSeenHeight) >= 1) {
          lastSeenHeight = this.heightMm;
          lastMovementAt = Date.now();
        } else if (Date.now() - lastMovementAt > HOLD_STALL_MS) {
          this.holdStopReason = "stalled";
          break;
        }
        await input.writeAsync(COMMAND_PACKETS[direction], true);
        await delay(HOLD_TICK_MS);
      }
    } catch (error) {
      this.holdStopReason = "error";
      console.error("Hold-to-move failed:", error);
    } finally {
      await this.sendStopTicks();
    }
  }

  public settingsPayload(): DeskSettings {
    return {
      unit: this.unit,
      unit_known: this.unitKnown,
      limit_flags: this.limitFlags,
      max_mm: this.limitMaxMm,
      min_mm: this.limitMinMm,
      locked: this.locked,
    };
  }

  public statusPayload(): DeskStatus & { variant: string | null } {
    return {
      connected: this.connected,
      height: this.connected ? this.heightMm : null,
      variant: this.variant?.name ?? null,
      unit: this.unit,
    };
  }

  private async waitForHeight(targetMm: number, timeoutMs = 60_000): Promise<boolean> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (this.limitsSaveAbort) return false;
      if (Math.abs(this.heightMm - targetMm) <= 10) {
        await delay(400);
        if (Math.abs(this.heightMm - targetMm) <= 10) return true;
      }
      await delay(200);
    }
    return false;
  }

  /**
   * Store new numeric limits. The firmware has no working numeric limit-set
   * command on this desk, so travel to each target with 0x1B and store it with
   * "set current height as min/max" commands (0x22 / 0x21).
   * Returns null on success, or an error string.
   */
  public async saveHeightLimits(minMm: number, maxMm: number): Promise<string | null> {
    if (this.limitsSaveInProgress) return "Height limits are already being saved.";
    if (!(minMm >= 300 && minMm < maxMm && maxMm <= 2000)) {
      return "Height limits must be between 30 and 200 cm, with the minimum below the maximum.";
    }
    if (this.heightMm <= 0) return "No height reading from the desk yet.";

    const startMm = Math.round(this.heightMm);
    this.limitsSaveInProgress = true;
    this.limitsSaveAbort = false;
    let success = false;
    try {
      // Old limits could block travel to the new targets: clear both first.
      await this.sendSettingPacket(0x23, Buffer.from([0x01]));
      await delay(150);
      await this.sendSettingPacket(0x23, Buffer.from([0x02]));
      this.limitFlags = 0;
      await delay(300);

      await this.sendSettingPacket(0x1b, u16be(minMm));
      if (!(await this.waitForHeight(minMm))) {
        return this.limitsSaveAbort ? "Cancelled." : "The desk did not reach the new minimum height.";
      }
      await this.sendSettingPacket(0x22);
      await delay(300);

      await this.sendSettingPacket(0x1b, u16be(maxMm));
      if (!(await this.waitForHeight(maxMm))) {
        return this.limitsSaveAbort ? "Cancelled." : "The desk did not reach the new maximum height.";
      }
      await this.sendSettingPacket(0x21);
      await delay(300);

      if (minMm <= startMm && startMm <= maxMm) {
        await this.sendSettingPacket(0x1b, u16be(startMm));
        await this.waitForHeight(startMm);
      }

      await this.sendSettingPacket(0x20);
      await delay(500);
      success = true;
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    } finally {
      if (!success) {
        // Do not leave a half-applied limit behind.
        try {
          await this.sendSettingPacket(0x23, Buffer.from([0x01]));
          await delay(150);
          await this.sendSettingPacket(0x23, Buffer.from([0x02]));
          this.limitFlags = 0;
        } catch {
          // ignore cleanup errors
        }
      }
      this.limitsSaveInProgress = false;
    }
  }
}

declare global {
  var __standDeskRuntime: DeskRuntime | undefined;
}

/** One runtime per Node process, shared across all App Router route handlers. */
export function getDeskRuntime(): DeskRuntime {
  if (!globalThis.__standDeskRuntime) {
    globalThis.__standDeskRuntime = new DeskRuntime();
  }
  return globalThis.__standDeskRuntime;
}
