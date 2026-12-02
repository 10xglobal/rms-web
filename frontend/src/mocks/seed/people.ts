import type { IdType, Tenant } from "@/lib/api/types";
import type { Rng } from "../util/rng";

export interface TenantDef {
  name: string;
  idType: IdType;
  /** Used for the relationship of the emergency contact and the NIC day-of-year offset. */
  female: boolean;
}

/**
 * 32 tenants: indexes 0 to 28 hold leases today, 29 and 30 are former tenants
 * (settled and moved out), 31 is a prospect without a lease.
 * Index 0 is the demo tenant login (tenant@rms.lk).
 */
export const TENANT_DEFS: TenantDef[] = [
  { name: "Dilani Wickramasinghe", idType: "NIC", female: true },
  { name: "Nuwan Gunawardena", idType: "NIC", female: false },
  { name: "Chamari Jayasekara", idType: "NIC", female: true },
  { name: "Thilina Abeysinghe", idType: "NIC", female: false },
  { name: "Sachini Dissanayake", idType: "NIC", female: true },
  { name: "Lakmal Ranasinghe", idType: "NIC", female: false },
  { name: "Ishara Madushani Perera", idType: "NIC", female: true },
  { name: "Pradeep Kumara Herath", idType: "NIC", female: false },
  { name: "Hasini Karunaratne", idType: "NIC", female: true },
  { name: "Ruwan Pathirana", idType: "NIC", female: false },
  { name: "Nilanthi Samarasinghe", idType: "NIC", female: true },
  { name: "Dinesh Wijesekara", idType: "NIC", female: false },
  { name: "Kumar Selvarajah", idType: "NIC", female: false },
  { name: "Priya Nadarajah", idType: "NIC", female: true },
  { name: "Arun Thiyagarajah", idType: "NIC", female: false },
  { name: "Anjali Sivakumar", idType: "NIC", female: true },
  { name: "Vimalan Rajendran", idType: "NIC", female: false },
  { name: "Mohamed Fazil Hameed", idType: "NIC", female: false },
  { name: "Fathima Rizna Cader", idType: "NIC", female: true },
  { name: "Imran Mohideen", idType: "NIC", female: false },
  { name: "Nusrath Jaleel", idType: "NIC", female: true },
  { name: "Shanaka De Silva", idType: "NIC", female: false },
  { name: "Roshani Fernando", idType: "NIC", female: true },
  { name: "Damith Jayaratne", idType: "NIC", female: false },
  { name: "Menaka Liyanage", idType: "NIC", female: true },
  { name: "Gayan Bandara", idType: "NIC", female: false },
  { name: "Tharushi Weerakoon", idType: "NIC", female: true },
  { name: "Priyanka Sharma", idType: "PASSPORT", female: true },
  { name: "Aiko Tanaka", idType: "PASSPORT", female: true },
  { name: "Daniel Whitfield", idType: "PASSPORT", female: false },
  { name: "Kavindi Amarasinghe", idType: "NIC", female: true },
  { name: "Sahan Edirisinghe", idType: "NIC", female: false },
];

const MOBILE_PREFIXES = ["70", "71", "72", "74", "75", "76", "77", "78"];
const DOMAINS = ["gmail.com", "gmail.com", "yahoo.com", "outlook.com", "hotmail.com"];
const RELATIONSHIPS = ["Spouse", "Mother", "Father", "Brother", "Sister", "Friend"];
const STREETS = [
  "Kotte Road, Rajagiriya",
  "Havelock Road, Colombo 05",
  "Galle Road, Dehiwala",
  "Duplication Road, Colombo 03",
  "High Level Road, Nugegoda",
  "Baseline Road, Colombo 09",
  "Negombo Road, Wattala",
  "Marine Drive, Mount Lavinia",
];

export function phone(rng: Rng): string {
  return `+94 ${rng.pick(MOBILE_PREFIXES)} ${rng.int(100, 999)} ${rng.int(1000, 9999)}`;
}

/** A plausible Sri Lankan NIC: old 9 digits and V, or the new 12 digit format. */
function nic(rng: Rng, female: boolean): string {
  const year = rng.int(1968, 2000);
  const day = rng.int(1, 365) + (female ? 500 : 0);
  const dayPart = String(day).padStart(3, "0");
  if (rng.chance(0.6)) {
    return `${String(year).slice(2)}${dayPart}${rng.int(100, 999)}${rng.int(0, 9)}V`;
  }
  return `${year}${dayPart}${rng.int(1000, 9999)}${rng.int(0, 9)}`;
}

function passport(rng: Rng): string {
  return `${rng.pick(["N", "P", "TK", "GB"])}${rng.int(1_000_000, 9_999_999)}`;
}

export function buildTenant(
  def: TenantDef,
  index: number,
  id: string,
  createdAt: string,
  rng: Rng,
): Omit<Tenant, "currentUnitNo"> {
  const parts = def.name.split(" ");
  const first = parts[0].toLowerCase();
  const last = parts[parts.length - 1].toLowerCase();
  const own = phone(rng);
  const lastName = parts[parts.length - 1];
  return {
    id,
    fullName: def.name,
    idType: def.idType,
    idNumber: def.idType === "NIC" ? nic(rng, def.female) : passport(rng),
    phone: own,
    email: index === 0 ? "tenant@rms.lk" : `${first}.${last}@${rng.pick(DOMAINS)}`,
    whatsapp: rng.chance(0.75) ? own : null,
    address:
      def.idType === "PASSPORT"
        ? null
        : `${rng.int(3, 180)}/${rng.int(1, 12)}, ${rng.pick(STREETS)}`,
    emergencyContact: {
      name: `${rng.pick(["Sunil", "Kamala", "Ajith", "Nirmala", "Ravi", "Shalini", "Farook", "Malathi"])} ${lastName}`,
      phone: phone(rng),
      relationship: rng.pick(RELATIONSHIPS),
    },
    status: "ACTIVE",
    createdAt,
  };
}
