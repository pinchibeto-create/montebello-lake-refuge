import * as React from "react";
import { cabins } from "@/lib/cabins";
import { whatsappLink } from "@/lib/site";
import { IconCalendar, IconUsers, IconWhatsapp, IconArrow } from "@/components/Icons";
import {
  buildStay, fetchAvailability, groupQuotes, combinations, localToday, shiftDay, isDate,
  MAX_GUESTS, MAX_NIGHTS, type CabinQuote, type CabinGroup, type Stay,
} from "@/lib/publicAvailability";
import { cn } from "@/lib/utils";

const currency = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", minimumFractionDigits: 0, maximumFractionDigits: 2 });
const fmt = (date: string) => new Date(date + "T00:00:00Z").toLocaleDateString("es-MX", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
const money = (value: number) => currency.format(value);
const field = "block min-w-0 rounded-xl bg-warm-white px-3 py-3 text-forest-deep ring-1 ring-forest-deep/10 focus-within:ring-2 focus-within:ring-turquoise";
const control = "mt-1 block w-full min-w-0 bg-transparent text-[15px] font-semibold text-forest-deep outline-none";
const primary = "inline-flex items-center justify-center gap-2 rounded-xl bg-turquoise px-5 py-3 text-sm font-semibold text-primary-foreground transition hover:opacity-90 disabled:opacity-50";

function TypeCard({ group, stay, onSelect }: { group: CabinGroup; stay: Stay; onSelect: (units: CabinQuote[]) => void }) {
  const cabin = cabins.find(c => c.id === group.id);
  const free = group.units.filter(u => u.status === "available").sort((a,b) => a.total-b.total || a.name.localeCompare(b.name));
  const unknown = group.units.some(u => u.status === "unknown");
  const status = free.length ? "available" : unknown ? "unknown" : "occupied";
  const fits = free.filter(u => !stay.guests || u.capacity >= stay.guests);
  const candidates = fits.length ? fits : free;
  const [chosen, setChosen] = React.useState("");
  const unit = candidates.find(u => u.name === chosen) ?? candidates[0];
  const capacity = Math.max(...group.units.map(u => u.capacity));
  const label = cabin?.name ?? group.units[0].name;
  const color = status === "available" ? "border-emerald-400/35 bg-emerald-950/35" : status === "occupied" ? "border-red-400/40 bg-red-950/35" : "border-amber-400/35 bg-amber-950/20";
  const badge = status === "available" ? "bg-emerald-100 text-emerald-900" : status === "occupied" ? "bg-red-100 text-red-900" : "bg-amber-100 text-amber-900";
  const sameRate = unit?.rates.every(rate => rate === unit.rates[0]);
  return (
    <article className={cn("grid min-w-0 grid-cols-[minmax(0,34%)_minmax(0,1fr)] overflow-hidden rounded-xl border sm:flex sm:flex-col", color)}>
      <div className="relative min-h-36 overflow-hidden bg-forest sm:aspect-[16/10]">
        {cabin && <img src={cabin.hero.url} alt={cabin.hero.alt} loading="lazy" className={cn("absolute inset-0 h-full w-full object-cover", status === "occupied" && "opacity-65")} />}
        <span className={cn("absolute left-2 top-2 max-w-[calc(100%-1rem)] rounded-full px-2 py-1 text-[10px] font-bold leading-tight", badge)}>
          {status === "available" ? group.units.length > 1 ? free.length + (free.length === 1 ? " disponible" : " disponibles") : "Disponible" : status === "occupied" ? "Ocupada" : "Por confirmar"}
        </span>
      </div>
      <div className="flex min-w-0 flex-col gap-2 p-3 sm:p-4">
        <h3 className="text-lg leading-tight sm:text-xl">{label}</h3>
        <p className="flex items-center gap-1 text-xs text-muted-foreground"><IconUsers className="h-4 w-4 shrink-0" /> Hasta {capacity} personas por cabaña</p>
        {unit ? <>
          {candidates.length > 1 && <label className="text-[11px] text-muted-foreground">Cabaña
            <select aria-label={"Selecciona " + label} value={unit.name} onChange={e => setChosen(e.target.value)} className="mt-1 block w-full min-w-0 rounded-lg border border-warm-white/20 bg-forest-deep p-2 text-xs text-warm-white">
              {candidates.map(u => <option key={u.name} value={u.name}>{u.name}</option>)}
            </select>
          </label>}
          <p className="text-xl font-semibold text-turquoise">{money(unit.total)} <span className="text-xs font-normal text-muted-foreground">MXN / estancia</span></p>
          <p className="text-xs text-muted-foreground">{sameRate ? money(unit.rates[0]) + " MXN por noche" : unit.rates.map((r,i) => "Noche " + (i+1) + ": " + money(r)).join(" · ")}</p>
          {fits.length ? <button type="button" onClick={() => onSelect([unit])} className={cn(primary, "mt-auto w-full px-3 py-2.5")}>Elegir <IconArrow className="h-4 w-4"/></button> : <p className="mt-auto rounded-lg bg-warm-white/10 px-2 py-2 text-xs">Para combinar: capacidad insuficiente para todo el grupo.</p>}
        </> : <p className="text-sm text-muted-foreground">{status === "occupied" ? "No está libre durante toda la estancia." : "No hay una tarifa verificable para todas las noches."}</p>}
      </div>
    </article>
  );
}

export function AvailabilitySearch({ variant = "section", className }: { variant?: "hero" | "section"; className?: string }) {
  const uid = React.useId();
  const [open, setOpen] = React.useState(variant !== "hero");
  const [arrival, setArrival] = React.useState("");
  const [departure, setDeparture] = React.useState("");
  const [guests, setGuests] = React.useState("0");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const [result, setResult] = React.useState<{ stay: Stay; quotes: CabinQuote[] } | null>(null);
  const [availableOnly, setAvailableOnly] = React.useState(false);
  const [selected, setSelected] = React.useState<CabinQuote[]>([]);
  const [name, setName] = React.useState("");
  const [requestGuests, setRequestGuests] = React.useState("");
  const [acknowledged, setAcknowledged] = React.useState(false);
  const [requestError, setRequestError] = React.useState("");
  const requestRef = React.useRef<HTMLDivElement | null>(null);
  const nameRef = React.useRef<HTMLInputElement | null>(null);
  const controller = React.useRef<AbortController | null>(null);
  const requestVersion = React.useRef(0);
  const today = localToday();

  React.useEffect(() => {
    const openFromHash = () => { if (window.location.hash === "#disponibilidad") setOpen(true); };
    const handleClick = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target.closest("a") : null;
      if (target?.getAttribute("href") === "#disponibilidad" || (window.location.pathname === "/" && target?.getAttribute("href") === "/#disponibilidad")) setOpen(true);
    };
    openFromHash();
    window.addEventListener("hashchange", openFromHash);
    document.addEventListener("click", handleClick);
    return () => { window.removeEventListener("hashchange", openFromHash); document.removeEventListener("click", handleClick); controller.current?.abort(); };
  }, []);

  function invalidate() {
    ++requestVersion.current;
    controller.current?.abort();
    setBusy(false); setResult(null); setSelected([]); setError(""); setRequestError("");
  }
  async function search(event: React.FormEvent) {
    event.preventDefault();
    invalidate();
    const version = requestVersion.current;
    let stay: Stay;
    try { stay = buildStay(arrival, departure, Number(guests)); }
    catch (e) { setError(e instanceof Error ? e.message : "Revisa las fechas."); return; }
    const cancel = new AbortController();
    controller.current = cancel;
    const timeout = window.setTimeout(() => cancel.abort(), 15000);
    setBusy(true);
    try {
      const quotes = await fetchAvailability(stay, cancel.signal);
      if (version !== requestVersion.current) return;
      setResult({ stay, quotes }); setAvailableOnly(false);
    } catch {
      if (version === requestVersion.current) setError("No pudimos consultar la disponibilidad. Intenta nuevamente o escríbenos por WhatsApp.");
    } finally {
      window.clearTimeout(timeout);
      if (version === requestVersion.current) setBusy(false);
    }
  }
  function choose(units: CabinQuote[]) {
    if (!result) return;
    setSelected(units); setRequestGuests(result.stay.guests ? String(result.stay.guests) : "");
    setRequestError(""); setAcknowledged(false);
    window.requestAnimationFrame(() => requestRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }
  function send(event: React.FormEvent) {
    event.preventDefault();
    if (!result || !selected.length) return;
    const cleanName = name.trim().replace(/\s+/g, " ");
    const count = Number(requestGuests);
    const capacity = selected.reduce((sum, u) => sum + u.capacity, 0);
    if (cleanName.length < 2) { setRequestError("Escribe tu nombre para identificar la solicitud."); nameRef.current?.focus(); return; }
    if (!Number.isInteger(count) || count < 1 || count > capacity) { setRequestError("Esta selección admite hasta " + capacity + " personas. Ajusta el número de huéspedes."); return; }
    if (!acknowledged) { setRequestError("Confirma que has leído las políticas de hospedaje."); return; }
    const stay = result.stay;
    const total = selected.reduce((sum, u) => sum + u.total, 0);
    const message = [
      "Hola, Cinco Lagos. Quisiera solicitar una reservación desde la página web.",
      "Nombre: " + cleanName, "Cabaña(s): " + selected.map(u => u.name).join(" + "),
      "Llegada: " + fmt(stay.arrival), "Salida: " + fmt(stay.departure), "Noches: " + stay.nights,
      "Huéspedes: " + count, "Total estimado: " + money(total) + " MXN",
      "He consultado las políticas: https://cabanascincolagos.com/politicas",
      "¿Podrían confirmar disponibilidad, tarifa final y anticipo requerido? Gracias.",
    ].join("\n");
    window.location.href = whatsappLink(message);
  }
  const quotes = result?.quotes ?? [];
  const groups = groupQuotes(quotes);
  const free = quotes.filter(u => u.status === "available");
  const singleFits = result && free.some(u => u.capacity >= result.stay.guests);
  const showCombos = result && result.stay.guests > 0 && !singleFits;
  const combos = showCombos ? combinations(quotes, result.stay.guests) : [];
  const capacity = selected.reduce((sum,u) => sum+u.capacity,0);

  return <section className={cn("overflow-hidden rounded-2xl border border-turquoise/30 bg-forest-deep/95 shadow-2xl backdrop-blur md:rounded-3xl", className)}>
    <button type="button" aria-expanded={open} aria-controls={uid + "-content"} onClick={() => setOpen(v => !v)} className="flex w-full items-center justify-between gap-3 px-4 py-5 text-left transition hover:bg-warm-white/5 sm:px-6 sm:py-6">
      <span className="flex min-w-0 items-center gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-turquoise/15 text-turquoise sm:h-14 sm:w-14"><IconCalendar className="h-6 w-6"/></span>
        <span className="min-w-0">
          <span className="block font-display text-2xl leading-tight md:text-3xl">Disponibilidad y precios</span>
          <span className="mt-1 block text-xs leading-snug text-muted-foreground sm:text-sm">Selecciona tus fechas y compara nuestras cabañas.</span>
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-2 text-sm font-semibold text-turquoise"><span className="hidden sm:inline">{open ? "Ocultar buscador" : "Consultar fechas"}</span><span aria-hidden="true" className={cn("text-2xl leading-none transition-transform", open && "rotate-180")}>⌄</span></span>
    </button>
    <div id={uid + "-content"} hidden={!open} className="border-t border-warm-white/15 p-4 md:p-6">
      <form onSubmit={search} className="grid grid-cols-2 gap-3 lg:grid-cols-[1fr_1fr_0.85fr_auto] lg:items-stretch">
        <label className={field}><span className="block text-[11px] font-semibold uppercase tracking-wider">Llegada</span><input required type="date" aria-label="Llegada" min={today} max="9999-12-23" value={arrival} onChange={e => { const value=e.target.value; invalidate(); setArrival(value); if (isDate(value) && departure <= value) setDeparture(shiftDay(value,1)); }} className={control}/></label>
        <label className={field}><span className="block text-[11px] font-semibold uppercase tracking-wider">Salida</span><input required type="date" aria-label="Salida" min={isDate(arrival) ? shiftDay(arrival,1) : shiftDay(today,1)} max="9999-12-24" value={departure} onChange={e => { invalidate(); setDeparture(e.target.value); }} className={control}/></label>
        <label className={cn(field, "col-span-2 lg:col-span-1")}><span className="block text-[11px] font-semibold uppercase tracking-wider">Huéspedes (opcional)</span><select value={guests} onChange={e => { invalidate(); setGuests(e.target.value); }} className={control}><option value="0">Sin definir</option>{Array.from({ length: MAX_GUESTS }, (_,i) => <option key={i+1} value={i+1}>{i+1} {i ? "personas" : "persona"}</option>)}</select></label>
        <button className={cn(primary, "col-span-2 lg:col-span-1")} type="submit" disabled={busy}>{busy ? "Consultando…" : "Buscar cabañas"}<IconArrow className="h-4 w-4"/></button>
      </form>
      <p className="mt-3 text-xs text-muted-foreground">Consulta hasta {MAX_NIGHTS} noches. No necesitas elegir primero una cabaña.</p>
      {error && <div role="alert" className="mt-3 rounded-xl border border-red-400/30 bg-red-950/40 p-3 text-sm text-red-100">{error} <a href={whatsappLink()} target="_blank" rel="noopener noreferrer" className="font-semibold underline">WhatsApp</a></div>}
      {busy && <p className="mt-4 text-sm text-turquoise" role="status">Verificando disponibilidad y tarifas para toda tu estancia…</p>}
      {result && <div className="mt-6 border-t border-warm-white/15 pt-5">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div><h2 className="text-2xl">Opciones para tus fechas</h2><p className="mt-1 text-sm text-muted-foreground">{fmt(result.stay.arrival)} – {fmt(result.stay.departure)} · {result.stay.nights} {result.stay.nights === 1 ? "noche" : "noches"}{result.stay.guests ? " · " + result.stay.guests + " huéspedes" : ""}</p></div>
          <div className="inline-flex rounded-full border border-warm-white/20 p-1 text-xs font-semibold"><button type="button" aria-pressed={!availableOnly} onClick={() => setAvailableOnly(false)} className={cn("rounded-full px-3 py-2", !availableOnly && "bg-turquoise text-primary-foreground")}>Todas</button><button type="button" aria-pressed={availableOnly} onClick={() => setAvailableOnly(true)} className={cn("rounded-full px-3 py-2", availableOnly && "bg-turquoise text-primary-foreground")}>Solo disponibles</button></div>
        </div>
        <p className="mb-3 text-xs text-muted-foreground" role="status">{free.length} {free.length === 1 ? "cabaña disponible" : "cabañas disponibles"} para toda la estancia. Tarifas en MXN, sujetas a confirmación.</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{groups.filter(g => !availableOnly || g.units.some(u => u.status === "available")).map(group => <TypeCard key={group.id + result.stay.arrival + result.stay.departure} group={group} stay={result.stay} onSelect={choose}/>)}</div>
        {!free.length && <p className="mt-4 rounded-xl border border-warm-white/15 p-3 text-sm text-muted-foreground">No encontramos cabañas con tarifa y disponibilidad verificables para todas las noches. Prueba otras fechas o <a className="text-turquoise underline" href={whatsappLink()} target="_blank" rel="noopener noreferrer">consúltanos por WhatsApp</a>.</p>}
        {showCombos && <aside className="mt-5 rounded-xl border border-turquoise/30 bg-forest p-4">
          <h3 className="text-xl">Alternativas para tu grupo</h3>
          {combos.length ? <><p className="mt-1 text-xs text-muted-foreground">Cabañas que, juntas, tienen capacidad para tus {result.stay.guests} huéspedes durante toda la estancia.</p>{combos.map(combo => <div key={combo.units.map(u => u.name).join("|")} className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-warm-white/15 pt-3"><div className="min-w-0"><p className="text-sm font-semibold">{combo.units.map(u => u.name).join(" + ")}</p><p className="text-xs text-muted-foreground">Hasta {combo.capacity} personas · {money(combo.total)} MXN por estancia</p></div><button onClick={() => choose(combo.units)} type="button" className={primary}>Elegir combinación</button></div>)}</> : <p className="mt-2 text-sm text-muted-foreground">No hay una combinación verificable suficiente para estas fechas. <a href={whatsappLink("Hola, quiero consultar opciones para " + result.stay.guests + " personas del " + fmt(result.stay.arrival) + " al " + fmt(result.stay.departure) + ".")} target="_blank" rel="noopener noreferrer" className="text-turquoise underline">Consulta otras alternativas por WhatsApp.</a></p>}
        </aside>}
        {selected.length > 0 && <div ref={requestRef} className="mt-6 scroll-mt-24 rounded-xl border border-turquoise/40 bg-forest p-4 sm:p-5">
          <h3 className="text-2xl">Solicitar reservación</h3>
          <p className="mt-2 font-semibold">{selected.map(u => u.name).join(" + ")}</p>
          <p className="mt-1 text-sm text-muted-foreground">{money(selected.reduce((s,u) => s+u.total,0))} MXN · {result.stay.nights} {result.stay.nights === 1 ? "noche" : "noches"} · hasta {capacity} huéspedes</p>
          <form onSubmit={send} className="mt-4 space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className={field}><span className="block text-[11px] font-semibold uppercase tracking-wider">Tu nombre</span><input ref={nameRef} required minLength={2} maxLength={100} value={name} onChange={e => { setName(e.target.value); setRequestError(""); }} autoComplete="name" placeholder="Nombre de quien reserva" className={control}/></label>
              <label className={field}><span className="block text-[11px] font-semibold uppercase tracking-wider">Huéspedes</span><input required type="number" min={1} max={capacity} step={1} value={requestGuests} onChange={e => setRequestGuests(e.target.value)} className={control}/></label>
            </div>
            <div className="rounded-xl border border-warm-white/15 bg-warm-white/5 p-3 text-xs leading-relaxed text-warm-white/90">
              <p>Anticipo del 50% para confirmar · cambios con al menos 24 horas de anticipación · cancelaciones con 72 horas de anticipación. El anticipo no es reembolsable por cancelación voluntaria, sin perjuicio de los derechos legales aplicables.</p>
              <p className="mt-1">Entrada desde las 2:00 p. m. · salida hasta las 12:00 p. m. · no se admiten mascotas, salvo animales de asistencia · wifi satelital gratuito de velocidad variable.</p>
              <label className="mt-3 flex items-start gap-2"><input type="checkbox" required checked={acknowledged} onChange={e => setAcknowledged(e.target.checked)} className="mt-1 h-4 w-4 shrink-0 accent-[#4fd5c3]"/><span>He leído las condiciones principales y las <a href="/politicas" target="_blank" rel="noopener noreferrer" className="font-semibold text-turquoise underline">políticas de hospedaje</a>.</span></label>
            </div>
            {requestError && <p className="text-sm text-red-200" role="alert">{requestError}</p>}
            <button type="submit" className={cn(primary,"w-full sm:w-auto")}><IconWhatsapp className="h-5 w-5"/>Solicitar por WhatsApp</button>
            <p className="text-xs text-muted-foreground">Tu nombre se incluye únicamente en el mensaje que tú decidas enviar. La solicitud no confirma ni cobra la reserva.</p>
          </form>
        </div>}
      </div>}
    </div>
  </section>;
}
