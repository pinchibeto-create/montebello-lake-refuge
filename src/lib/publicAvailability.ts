// Public, read-only availability. Same aggregate RPC as /agencias/.
// The RPC returns cabin names, capacity, dates, availability and rate only.
const RPC = "https://jybfyuaxcewbecmbaibu.supabase.co/rest/v1/rpc/cinco_lagos_agency_week";
const PUBLISHABLE_KEY = "sb_publishable_Lc90p_iA0gGGQKHW6PvADA_SvoEa975";
export const MAX_NIGHTS = 31;
export const MAX_GUESTS = 43;
const DAY = 86400000;

export type NightRow = { cabin: string; capacity: number; night: string; available: boolean; price: number | string | null };
export type CabinQuote = { name: string; capacity: number; status: "available" | "occupied" | "unknown"; total: number; rates: number[] };
export type Stay = { arrival: string; departure: string; guests: number; nights: number };
export type CabinGroup = { id: string; units: CabinQuote[] };
export type Combination = { units: CabinQuote[]; capacity: number; total: number };

export function localToday() {
  return new Date().toLocaleDateString("sv-SE", { timeZone: "America/Mexico_City" });
}
export function shiftDay(day: string, amount: number) {
  return new Date(Date.parse(day) + DAY * amount).toISOString().slice(0, 10);
}
export function nightCount(arrival: string, departure: string) {
  return (Date.parse(departure) - Date.parse(arrival)) / DAY;
}
export function isDate(day: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(Date.parse(day)) && shiftDay(day, 0) === day;
}
export function cabinType(name: string) {
  const n = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  if (/^(?:cabana[s]? )?pequena[s]?(?:\s+\d+)?$/.test(n)) return "cabanas-pequenas";
  if (/^(?:cabana )?(?:de )?cristal$/.test(n)) return "cabana-cristal";
  if (/^(?:cabana )?grande$/.test(n)) return "cabana-grande";
  if (/^(?:cabana )?mayor$/.test(n)) return "cabana-mayor";
  return "other:" + name;
}

export function buildStay(arrival: string, departure: string, guests: number, today = localToday()): Stay {
  if (!isDate(arrival) || !isDate(departure) || arrival < today || departure <= arrival || departure > "9999-12-24") {
    throw new Error("Selecciona una llegada desde hoy y una salida posterior.");
  }
  const nights = nightCount(arrival, departure);
  if (!Number.isInteger(nights) || nights > MAX_NIGHTS) throw new Error("Consulta hasta " + MAX_NIGHTS + " noches por vez. Para estancias más largas, escríbenos.");
  if (!Number.isInteger(guests) || guests < 0 || guests > MAX_GUESTS) throw new Error("Indica un número válido de huéspedes.");
  return { arrival, departure, guests, nights };
}

function parseRows(raw: unknown): NightRow[] {
  if (!Array.isArray(raw) || !raw.length) throw new Error("No se recibió disponibilidad.");
  return raw.map((r: unknown) => {
    if (!r || typeof r !== "object") throw new Error("Respuesta de disponibilidad incompleta.");
    const row = r as Partial<NightRow>;
    if (typeof row.cabin !== "string" || !row.cabin.trim() || !Number.isInteger(row.capacity) || Number(row.capacity) < 1 || typeof row.night !== "string" || !isDate(row.night) || typeof row.available !== "boolean") throw new Error("Respuesta de disponibilidad inválida.");
    const price = row.price == null ? null : Number(row.price);
    return { cabin: row.cabin, capacity: Number(row.capacity), night: row.night, available: row.available, price: price !== null && Number.isFinite(price) && price > 0 ? price : null };
  });
}
export function summarizeStay(rows: NightRow[], stay: Stay): CabinQuote[] {
  const byCabin = new Map<string, Map<string, NightRow>>();
  for (const row of rows) {
    if (row.night < stay.arrival || row.night >= stay.departure) continue;
    let nights = byCabin.get(row.cabin);
    if (!nights) { nights = new Map(); byCabin.set(row.cabin, nights); }
    if (nights.has(row.night)) throw new Error("Respuesta duplicada; vuelve a consultar.");
    nights.set(row.night, row);
  }
  if (!byCabin.size) throw new Error("No se recibió disponibilidad para tus fechas.");
  const nights = Array.from({ length: stay.nights }, (_, i) => shiftDay(stay.arrival, i));
  return Array.from(byCabin.entries(), ([name, dates]): CabinQuote => {
    const records = nights.map(night => dates.get(night));
    const capacity = Math.min(...Array.from(dates.values(), r => r.capacity));
    // A cabin must be free AND have a valid rate for EVERY night.
    const occupied = records.some(r => r && !r.available);
    const complete = records.every(r => r && r.available && Number(r.price) > 0 && Number.isFinite(Number(r.price)));
    const rates = complete ? records.map(r => Number(r!.price)) : [];
    return { name, capacity, status: occupied ? "occupied" : complete ? "available" : "unknown", total: rates.reduce((a, b) => a + b, 0), rates };
  });
}
export async function fetchAvailability(stay: Stay, signal: AbortSignal) {
  const starts = Array.from({ length: Math.ceil(stay.nights / 7) }, (_, i) => shiftDay(stay.arrival, i * 7));
  const weeks = await Promise.all(starts.map(async start => {
    const response = await fetch(RPC, {
      method: "POST",
      headers: { apikey: PUBLISHABLE_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ p_start: start }),
      cache: "no-store",
      signal,
    });
    if (!response.ok) throw new Error("No se pudo consultar la disponibilidad.");
    return parseRows(await response.json());
  }));
  return summarizeStay(weeks.flat(), stay);
}
export function groupQuotes(quotes: CabinQuote[]): CabinGroup[] {
  const groups = new Map<string, CabinQuote[]>();
  for (const unit of quotes) {
    const id = cabinType(unit.name);
    const units = groups.get(id) || [];
    units.push(unit);
    groups.set(id, units);
  }
  const order = ["cabanas-pequenas", "cabana-cristal", "cabana-grande", "cabana-mayor"];
  return Array.from(groups.entries(), ([id, units]) => ({ id, units })).sort((a, b) => {
    const i = order.indexOf(a.id), j = order.indexOf(b.id);
    return (i < 0 ? 99 : i) - (j < 0 ? 99 : j);
  });
}
export function combinations(quotes: CabinQuote[], guests: number): Combination[] {
  if (guests < 1) return [];
  // Current inventory is eight separate units. Bound the enumeration defensively.
  const free = quotes.filter(q => q.status === "available").sort((a,b) => a.total-b.total).slice(0, 16);
  const choices: Combination[] = [];
  for (let mask = 1; mask < 2 ** free.length; mask++) {
    const units = free.filter((_, i) => mask & (1 << i));
    if (units.length < 2) continue;
    const capacity = units.reduce((sum, unit) => sum + unit.capacity, 0);
    if (capacity < guests || units.some(unit => capacity - unit.capacity >= guests)) continue;
    const total = units.reduce((sum, unit) => sum + unit.total, 0);
    choices.push({ units, capacity, total });
  }
  choices.sort((a,b) => a.total-b.total || a.units.length-b.units.length || a.capacity-b.capacity);
  const seen = new Set<string>();
  return choices.filter(c => {
    const key = c.units.map(u => cabinType(u.name)).sort().join("|");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0,3);
}
