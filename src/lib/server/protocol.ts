/**
 * Jiecang BLE protocol helpers (ported from the original desk_control.py).
 * Protocol reference: https://github.com/librick/uplift-ble
 */

export interface DeskVariant {
  name: string;
  serviceUuid: string;
  inputCharUuid: string;
  outputCharUuid: string;
  requiresWake: boolean;
}

/** Keys are the 16-bit UUID suffixes used by noble on macOS. */
export const DESK_VARIANTS: Record<string, DeskVariant> = {
  ff00: {
    name: "JIECANG_0xFF00",
    serviceUuid: "ff00",
    inputCharUuid: "ff01",
    outputCharUuid: "ff02",
    requiresWake: true,
  },
  fe60: {
    name: "JIECANG_0xFE60",
    serviceUuid: "fe60",
    inputCharUuid: "fe61",
    outputCharUuid: "fe62",
    requiresWake: true,
  },
  "00ff": {
    name: "JIECANG_0x00FF",
    serviceUuid: "00ff",
    inputCharUuid: "01ff",
    outputCharUuid: "02ff",
    requiresWake: true,
  },
  ff12: {
    name: "JIECANG_0xFF12",
    serviceUuid: "ff12",
    inputCharUuid: "ff01",
    outputCharUuid: "ff02",
    requiresWake: true,
  },
};

export const DEFAULT_VARIANT = DESK_VARIANTS.ff00;

/** Reduce a 128-bit Bluetooth UUID to its 16-bit suffix, or normalise a short one. */
export function shortUuid(uuid: string): string {
  const compact = uuid.toLowerCase().replace(/-/g, "");
  const match = /^0000([0-9a-f]{4})00001000800000805f9b34fb$/.exec(compact);
  return match ? match[1] : compact;
}

export function variantForName(name: string): DeskVariant | null {
  const wanted = name.trim();
  return Object.values(DESK_VARIANTS).find((variant) => variant.name === wanted) ?? null;
}

export function variantForServiceUuid(uuid: string): DeskVariant | null {
  return DESK_VARIANTS[shortUuid(uuid)] ?? null;
}

/** Normalise a cached macOS CoreBluetooth UUID or Bluetooth address for comparison. */
export function normalizeAddress(address: string): string {
  return address.toLowerCase().replace(/[^0-9a-f]/g, "");
}

/** Format suitable for noble.connectAsync — macOS uses the lowercase UUID without dashes. */
export function nobleIdFromAddress(address: string): string {
  return normalizeAddress(address);
}

export const OPCODE = {
  wake: 0x00,
  moveUp: 0x01,
  moveDown: 0x02,
  preset1: 0x05,
  preset2: 0x06,
  moveToHeight: 0x1b,
  stop: 0x2b,
} as const;

/**
 * Frame: [0xF1, 0xF1] [opcode] [length] [payload...] [checksum] [0x7E]
 * Checksum = (opcode + length + sum(payload)) & 0xFF
 */
export function createCommandPacket(opcode: number, payload: Buffer = Buffer.alloc(0)): Buffer {
  const checksum = (opcode + payload.length + payload.reduce((sum, byte) => sum + byte, 0)) & 0xff;
  return Buffer.concat([Buffer.from([0xf1, 0xf1, opcode, payload.length]), payload, Buffer.from([checksum, 0x7e])]);
}

export const COMMAND_PACKETS = {
  wake: createCommandPacket(OPCODE.wake),
  // Protocol presets: sit = preset 1 (key 1), stand = preset 2 (key 2).
  // The web layer swaps these two to match how this desk is programmed.
  sit: createCommandPacket(OPCODE.preset1),
  stand: createCommandPacket(OPCODE.preset2),
  up: createCommandPacket(OPCODE.moveUp),
  down: createCommandPacket(OPCODE.moveDown),
  stop: createCommandPacket(OPCODE.stop),
} as const;

export type ProtocolCommand = keyof typeof COMMAND_PACKETS;

/** Web-facing sit/stand are reversed relative to this desk's programmed preset keys. */
export const WEB_PRESET_SWAP: Record<string, string> = {
  sit: "stand",
  stand: "sit",
};

export const ADDRESS_CACHE_FILE = ".desk_address";
export const CONFIG_CACHE_FILE = ".desk_config";
export const LOG_FILE = ".desk_log";
