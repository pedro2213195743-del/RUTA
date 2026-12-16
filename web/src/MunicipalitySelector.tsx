import { useMemo, useState } from "react";
import {
  COVERAGE_MUNICIPALITIES,
  INITIAL_OPERATING_HUB,
  PUEBLA_MUNICIPALITY_COUNT,
  TLAXCALA_MUNICIPALITY_COUNT,
  formatMunicipalityDisplay
} from "./municipalitiesCatalog";
import type { CoverageMunicipality } from "./municipalitiesCatalog";

const NATIONAL_EXTRA_STATES: CoverageMunicipality[] = [
  ["01001", "01", "Aguascalientes", "001", "Aguascalientes", "Aguascalientes"],
  ["02002", "02", "Baja California", "002", "Mexicali", "Mexicali"],
  ["02004", "02", "Baja California", "004", "Tijuana", "Tijuana"],
  ["03003", "03", "Baja California Sur", "003", "La Paz", "La Paz"],
  ["03008", "03", "Baja California Sur", "008", "Los Cabos", "San José del Cabo"],
  ["04002", "04", "Campeche", "002", "Campeche", "San Francisco de Campeche"],
  ["05030", "05", "Coahuila", "030", "Saltillo", "Saltillo"],
  ["05035", "05", "Coahuila", "035", "Torreón", "Torreón"],
  ["06002", "06", "Colima", "002", "Colima", "Colima"],
  ["07101", "07", "Chiapas", "101", "Tuxtla Gutiérrez", "Tuxtla Gutiérrez"],
  ["08019", "08", "Chihuahua", "019", "Chihuahua", "Chihuahua"],
  ["08037", "08", "Chihuahua", "037", "Juárez", "Ciudad Juárez"],
  ["09015", "09", "Ciudad de México", "015", "Cuauhtémoc (CDMX)", "Ciudad de México"],
  ["09003", "09", "Ciudad de México", "003", "Coyoacán (CDMX)", "Ciudad de México"],
  ["09017", "09", "Ciudad de México", "017", "Venustiano Carranza / AICM", "Ciudad de México"],
  ["10005", "10", "Durango", "005", "Durango", "Victoria de Durango"],
  ["11020", "11", "Guanajuato", "020", "León", "León de los Aldama"],
  ["12001", "12", "Guerrero", "001", "Acapulco de Juárez", "Acapulco"],
  ["13048", "13", "Hidalgo", "048", "Pachuca de Soto", "Pachuca"],
  ["14039", "14", "Jalisco", "039", "Guadalajara", "Guadalajara"],
  ["14120", "14", "Jalisco", "120", "Zapopan", "Zapopan"],
  ["15106", "15", "Estado de México", "106", "Toluca", "Toluca de Lerdo"],
  ["15033", "15", "Estado de México", "033", "Ecatepec de Morelos", "Ecatepec"],
  ["16053", "16", "Michoacán", "053", "Morelia", "Morelia"],
  ["17007", "17", "Morelos", "007", "Cuernavaca", "Cuernavaca"],
  ["18017", "18", "Nayarit", "017", "Tepic", "Tepic"],
  ["19039", "19", "Nuevo León", "039", "Monterrey", "Monterrey"],
  ["20067", "20", "Oaxaca", "067", "Oaxaca de Juárez", "Oaxaca de Juárez"],
  ["22014", "22", "Querétaro", "014", "Querétaro", "Santiago de Querétaro"],
  ["23005", "23", "Quintana Roo", "005", "Benito Juárez (Cancún)", "Cancún"],
  ["24028", "24", "San Luis Potosí", "028", "San Luis Potosí", "San Luis Potosí"],
  ["25006", "25", "Sinaloa", "006", "Culiacán", "Culiacán Rosales"],
  ["25012", "25", "Sinaloa", "012", "Mazatlán", "Mazatlán"],
  ["26030", "26", "Sonora", "030", "Hermosillo", "Hermosillo"],
  ["27004", "27", "Tabasco", "004", "Centro (Villahermosa)", "Villahermosa"],
  ["28038", "28", "Tamaulipas", "038", "Tampico", "Tampico"],
  ["30193", "30", "Veracruz", "193", "Veracruz", "Veracruz"],
  ["30087", "30", "Veracruz", "087", "Xalapa", "Xalapa-Enríquez"],
  ["31050", "31", "Yucatán", "050", "Mérida", "Mérida"],
  ["32056", "32", "Zacatecas", "056", "Zacatecas", "Zacatecas"]
].map(([inegiCode, stateCode, stateName, municipalityCode, name, seatName]) => ({
  inegiCode, stateCode: stateCode as any, stateName: stateName as any, municipalityCode, name, seatName, isInitialHub: false, initialLocality: null
}));

const ALL_REPUBLIC_COVERAGE: CoverageMunicipality[] = [...COVERAGE_MUNICIPALITIES, ...NATIONAL_EXTRA_STATES];
const norm = (s: string) => (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

interface MunicipalitySelectorProps {
  label: string;
  value: string;
  onChange: (municipality: CoverageMunicipality) => void;
  helperActionLabel?: string;
  onHelperAction?: (municipality: CoverageMunicipality) => void;
}

export function MunicipalitySelector({ label, value, onChange, helperActionLabel, onHelperAction }: MunicipalitySelectorProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [stateFilter, setStateFilter] = useState<"all" | "Puebla" | "Tlaxcala" | "Interior">("all");

  const selected = useMemo(
    () => ALL_REPUBLIC_COVERAGE.find((m) => m.inegiCode === value) || ALL_REPUBLIC_COVERAGE.find((m) => m.inegiCode === INITIAL_OPERATING_HUB.inegiCode)!,
    [value]
  );

  const matches = useMemo(() => {
    const q = norm(query);
    return ALL_REPUBLIC_COVERAGE.filter((m) => {
      if (stateFilter === "Puebla" && m.stateCode !== "21") return false;
      if (stateFilter === "Tlaxcala" && m.stateCode !== "29") return false;
      if (stateFilter === "Interior" && (m.stateCode === "21" || m.stateCode === "29")) return false;
      if (!q) return true;
      return norm(`${m.name} ${m.seatName} ${m.stateName} ${m.inegiCode} ${m.initialLocality || ""}`).includes(q);
    }).slice(0, 350);
  }, [query, stateFilter]);

  return (
    <div style={{ background: "#f8fafc", border: "1px solid #cbd5e1", borderRadius: 13, padding: "8px 10px", display: "grid", gap: 7 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 10.5, fontWeight: 800, color: "#475569", textTransform: "uppercase" }}>{label} · Cobertura Nacional (32 Estados)</div>
          <div style={{ fontSize: 13, fontWeight: 800, color: "#0f172a" }}>{formatMunicipalityDisplay(selected)}</div>
        </div>
        <div style={{ display: "flex", gap: 5 }}>
          {helperActionLabel && onHelperAction && (
            <button type="button" className="ghostBtn" style={{ padding: "5px 9px", fontSize: 11 }} onClick={() => onHelperAction(selected)}>{helperActionLabel}</button>
          )}
          <button type="button" className="ghostBtn" style={{ padding: "5px 9px", fontSize: 11, background: open ? "#0f172a" : "#ffffff", color: open ? "#ffffff" : "#0f172a" }} onClick={() => setOpen((p) => !p)}>
            {open ? "Cerrar" : "Cambiar ciudad / estado"}
          </button>
        </div>
      </div>
      {open && (
        <div style={{ display: "grid", gap: 7, borderTop: "1px solid #e2e8f0", paddingTop: 8 }}>
          <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
            {([
              { key: "all", text: "Toda la República (32 estados)" },
              { key: "Puebla", text: `Puebla (${PUEBLA_MUNICIPALITY_COUNT})` },
              { key: "Tlaxcala", text: `Tlaxcala (${TLAXCALA_MUNICIPALITY_COUNT})` },
              { key: "Interior", text: "CDMX y 30 estados" }
            ] as const).map((tab) => (
              <button key={tab.key} type="button" className="ghostBtn" style={{ padding: "4px 9px", fontSize: 11, background: stateFilter === tab.key ? "#0f172a" : "#ffffff", color: stateFilter === tab.key ? "#ffffff" : "#334155" }} onClick={() => setStateFilter(tab.key)}>{tab.text}</button>
            ))}
          </div>
          <input className="textInput" style={{ padding: "8px 10px", fontSize: 13, background: "#ffffff" }} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Busca cualquier ciudad, municipio o estado (ej. CDMX, Monterrey, Cancún, Puebla, Guadalajara)…" autoFocus />
          <div style={{ fontSize: 11, color: "#047857", fontWeight: 800 }}>
            Km 1–2: $50 · Km 3: $60 · Km 4: $70 · Km 5+: $15/km · + Casetas ida y regreso · Siempre redondeo ↑ a decenas
          </div>
          <div style={{ maxHeight: 205, overflowY: "auto", border: "1px solid #cbd5e1", borderRadius: 11, background: "#ffffff" }}>
            {matches.map((m) => (
              <button key={m.inegiCode} type="button" onClick={() => { onChange(m); setOpen(false); setQuery(""); }} style={{ width: "100%", textAlign: "left", padding: "8px 10px", border: "none", borderBottom: "1px solid #f1f5f9", background: m.inegiCode === selected.inegiCode ? "#ecfdf5" : "#ffffff", cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 800, color: "#0f172a" }}>{m.name}</div>
                  <div style={{ fontSize: 11, color: "#64748b" }}>{m.seatName} · Clave {m.inegiCode}</div>
                </div>
                <span style={{ fontSize: 10.5, fontWeight: 800, padding: "3px 7px", borderRadius: 8, background: "#eff6ff", color: "#1d4ed8", flexShrink: 0 }}>{m.stateName}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
