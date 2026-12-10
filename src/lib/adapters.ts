// Integration boundary. Real systems plug in by implementing these interfaces.
// The demo ships one read-only implementation of each, backed by the simulated dataset, in lib/server/adapters.ts.
// First real adapters (built from public API documentation, tested on sample responses only, not connected to a live
// account): Lightspeed Restaurant K Series (PosAdapter) and Mews (PmsAdapter), in lib/server/integrations.
import type { CatalogueLine, ContractPrice, CountRecord, Delivery, OccupancyDay, Order, ReservationDay, RoomCharge, SupplierApproval, WasteLog } from "./types";

export interface PosAdapter {
  /** Orders with every line, modification, discount, refund and void, for one business date. */
  fetchOrders(outletId: string, businessDate: string): Promise<Order[]>;
}

export interface PmsAdapter {
  /** Lines posted to guest bills, matched to the charge the source system recorded. */
  fetchRoomCharges(propertyId: string, businessDate: string): Promise<RoomCharge[]>;
  fetchOccupancy(propertyId: string, from: string, to: string): Promise<OccupancyDay[]>;
}

export interface ReservationsAdapter {
  fetchCovers(outletId: string, from: string, to: string): Promise<ReservationDay[]>;
}

export interface InventoryAdapter {
  fetchDeliveries(propertyId: string, from: string, to: string): Promise<Delivery[]>;
  fetchCounts(propertyId: string, from: string, to: string): Promise<CountRecord[]>;
  fetchWaste(outletId: string, from: string, to: string): Promise<WasteLog[]>;
}

export interface AccountingAdapter {
  /** Returns null until a ledger is connected. Tyll then labels profit as an estimate. */
  fetchPostedLabor(outletId: string, from: string, to: string): Promise<number | null>;
}

/**
 * A group purchasing platform (Step 4, planned): where approved suppliers, catalogues and contract prices would come from
 * once one is connected. Not built. Today they come from the Excel or CSV import on Suppliers, and the shapes below are
 * the same records that import writes, so a connection would replace the import without changing any screen.
 */
export interface PurchasingPlatformAdapter {
  fetchApprovedSuppliers(groupId: string): Promise<SupplierApproval[]>;
  fetchCatalogue(propertyId: string, supplierId: string): Promise<CatalogueLine[]>;
  fetchContractPrices(propertyId: string, supplierId: string, on: string): Promise<ContractPrice[]>;
}

// ---- Photo capture --------------------------------------------------------------------------------------------------

/** What a photo is of. The screens ask for one kind; the provider also says what the photo looks like. */
export type ScanKind = "requisition" | "delivery_note" | "menu" | "recipe" | "empties" | "scale" | "damage" | "label";

/** A value read from a photo with how sure the reader is, from 0 to 1, and the words as printed or written. */
export interface Read<T> { value: T; confidence: number; text?: string }

export interface ScanRequisition {
  outlet: Read<string>;
  date: Read<string | null>;
  writtenBy: Read<string | null>;
  lines: { text: string; qty: Read<number | null>; unit: string }[];
}
export interface ScanMenu {
  outlet: Read<string>;
  title: string;
  /** The sections printed on the menu. Dishes in sections that are not printed are not compared. */
  sections: string[];
  items: { text: string; section: string; price: Read<number | null> }[];
}
export interface ScanRecipe {
  name: Read<string>;
  language: "en" | "pt" | "ar";
  portions: Read<number | null>;
  lines: { text: string; qty: Read<number | null>; unit: string }[];
  method: string;
}
export interface ScanScale { weight: Read<number | null>; unit: "kg" }
export interface ScanDamage { what: Read<string> }
export interface ScanLabel { product: Read<string>; useBy: Read<string | null>; batch: Read<string | null>; allergens: Read<string[]> }
export interface ScanEmpties { bottles: { label: string; count: number; uncertain: number }[] }
export interface ScanData { requisition: ScanRequisition; delivery_note: unknown; menu: ScanMenu; recipe: ScanRecipe; empties: ScanEmpties; scale: ScanScale; damage: ScanDamage; label: ScanLabel }

/** One photo to read: a sample picked on screen, or a photo taken or uploaded (the demo matches it to a sample). */
export interface ScanImage { sampleId?: string; uploaded?: boolean; /** The sample to match an uploaded photo to. */ fallbackSampleId?: string }

export interface ScanResult<K extends ScanKind = ScanKind> {
  kind: K;
  /** What the photo looks like, so a delivery note photographed as a requisition slip is caught. */
  looksLike: ScanKind | "unknown";
  /** "blurred": nothing could be read. Retake, or enter by hand. */
  quality: "ok" | "blurred";
  /** The image Tyll keeps with the record. */
  image: string;
  sampleId: string;
  /** Set when a taken or uploaded photo was matched to a sample (the demo reads samples only, and says so). */
  matchedToSample: boolean;
  data: ScanData[K] | null;
}

/**
 * Reads photos into fields with a confidence each. Nothing a provider returns changes a record: Tyll matches the words to
 * stock items with its own written rules, shows what it read, and a person confirms. A real provider (document reading
 * and image recognition) plugs in here without changing a screen.
 */
export interface ScanProvider {
  readonly name: string;
  read<K extends ScanKind>(kind: K, image: ScanImage): Promise<ScanResult<K>>;
}

/** `adapter_built`: code written and tested on sample responses, not yet connected to a live account (unverified). */
/** `demo_connection`: the adapter runs in the demo on recorded responses from the system, replayed on a schedule. Not a live account. */
export type ConnectionState = "simulated" | "adapter_built" | "demo_connection" | "not_connected" | "planned";

export interface DataSource {
  id: string;
  system: string;
  kind: string;
  state: ConnectionState;
  supplies: string;
  note: string;
  /** False until the adapter has been tested with real sandbox credentials. */
  verified?: boolean;
  /** A page showing what the adapter reads, for roles that may see it. */
  detail?: string;
}

/** What is and is not connected in this demo. Shown on the Settings page so nothing passes as a live integration. */
export const DATA_SOURCES: DataSource[] = [
  { id: "pos", system: "Point of sale", kind: "PosAdapter", state: "simulated", supplies: "Orders, modifications, discounts, refunds, voids, kitchen and bar tickets", note: "Simulated records. The website lists MICROS Simphony, Sapaad and HMS as systems Tyll can connect to." },
  { id: "pos-simphony", system: "Oracle Simphony (MICROS)", kind: "PosAdapter: SimphonyPos", state: "demo_connection", verified: false, detail: "/settings/adapters", supplies: "Sales (guest checks), menu items and prices, modifiers, voids and discounts", note: "Last sync 06:00, demo connection. Recorded Simphony responses for Mercado are replayed each morning; no Oracle account is connected. The menu sync on Menu and recipes reads from it." },
  { id: "pos-lightspeed", system: "Lightspeed Restaurant K Series", kind: "PosAdapter: LightspeedKSeriesPos", state: "adapter_built", verified: false, detail: "/settings/adapters", supplies: "Bills, lines, voids, discounts, refunds, payments and room charges, per business day", note: "Built from Lightspeed's public API documentation and tested on sample responses only. Unverified until tested with sandbox credentials. The demo keeps using simulated records." },
  { id: "pms", system: "Property management system", kind: "PmsAdapter", state: "simulated", supplies: "Guest bill postings, occupancy, arrivals, room status", note: "Simulated records. The website lists OPERA and Shiji Infrasys." },
  { id: "pms-mews", system: "Mews", kind: "PmsAdapter: MewsPms", state: "adapter_built", verified: false, detail: "/settings/adapters", supplies: "Guest bill postings, rooms in house, guests per room, check-out times", note: "Built from Mews's public Connector API documentation and tested on sample responses only. Unverified until tested with sandbox credentials. The demo keeps using simulated records." },
  { id: "res", system: "Restaurant reservations", kind: "ReservationsAdapter", state: "simulated", supplies: "Booked covers per restaurant and day", note: "Simulated records." },
  { id: "stock", system: "Stock and purchasing", kind: "InventoryAdapter", state: "simulated", supplies: "Purchase orders, deliveries, supplier invoices, counts", note: "Simulated records. Waste, counts and corrections entered in this demo are saved on the demo server." },
  { id: "ledger", system: "Accounting ledger and payroll", kind: "AccountingAdapter", state: "not_connected", supplies: "Posted labor cost, overheads, accounting profit", note: "Not connected. Labor is estimated from rostered hours and overheads are allocated, so every profit figure is labelled an estimate." },
  { id: "payments", system: "Payment reconciliation", kind: "Separate Tyll product", state: "not_connected", supplies: "Till, card company and bank matching", note: "Runs as its own Tyll product and is not rebuilt here." },
  { id: "scan", system: "Photo reading (documents, labels, scales, bottles)", kind: "ScanProvider", state: "simulated", supplies: "Requisition slips, delivery notes, menus, recipe cards, scale displays, product labels, damaged goods and empty bottles, read into fields with a confidence each", note: "Simulated. The demo reads its own sample photos from prepared results; a photo you take or upload is matched to a sample, and the screen says so. A person checks every field and confirms. No OCR or image recognition service is called." },
  { id: "purchasing-platform", system: "Group purchasing platform", kind: "PurchasingPlatformAdapter", state: "planned", supplies: "Approved suppliers, catalogues and contract prices with their dates", note: "Planned, not built. Today these come from the Excel or CSV import on Suppliers, checked in a preview before anything is saved." },
  { id: "ai", system: "Language model for explanations", kind: "ExplanationProvider", state: "planned", supplies: "Free-text investigation summaries", note: "Not called in this demo. Explanations are assembled by rules from the recorded facts." },
  { id: "kds", system: "Kitchen display and waste scales", kind: "KdsAdapter", state: "planned", supplies: "Live ticket status, Winnow and Orbisk waste weights", note: "Planned. Flow uses simulated live tickets." },
];
