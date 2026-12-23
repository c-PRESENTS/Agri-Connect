import type { Shipment } from "@shared/schema";
import type { CarrierAdapter, CarrierBookingResult } from "./types";
import { royalMailAdapter } from "./royal-mail";
import { dpdAdapter } from "./dpd";

/**
 * Generic mock adapter used for partners that don't yet have a dedicated
 * integration (Evri, FedEx, DHL, UPS, Stuart, AgriConnect Cold-Chain Network,
 * Farmer Milk Run). It returns deterministic carrier-prefixed tracking
 * numbers so the rest of the platform (events, emails, WhatsApp templates)
 * has a tracking number to render.
 */
function mockAdapter(partnerId: string): CarrierAdapter {
  return {
    name: `mock-${partnerId}`,
    handles: [partnerId],
    isLive: () => false,
    async bookShipment(_shipment: Shipment): Promise<CarrierBookingResult> {
      throw new Error(`No live shipping provider is configured for ${partnerId}`);
    },
  };
}

const ADAPTERS: CarrierAdapter[] = [royalMailAdapter, dpdAdapter];

export function getAdapter(partnerId: string): CarrierAdapter {
  return ADAPTERS.find((a) => a.handles.includes(partnerId)) ?? mockAdapter(partnerId);
}

export function listAdapters(): { name: string; handles: string[]; live: boolean }[] {
  return ADAPTERS.map((a) => ({ name: a.name, handles: a.handles, live: a.isLive() }));
}
