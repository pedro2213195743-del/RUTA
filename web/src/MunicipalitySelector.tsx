import { useMemo, useState } from "react";
import {
  INITIAL_OPERATING_HUB,
  PUEBLA_MUNICIPALITY_COUNT,
  TLAXCALA_MUNICIPALITY_COUNT,
  TOTAL_COVERAGE_MUNICIPALITY_COUNT,
  formatMunicipalityDisplay,
  getMunicipalityByCode,
  searchCoverageMunicipalities
} from "./municipalitiesCatalog";
import type { CoverageMunicipality } from "./municipalitiesCatalog";

interface MunicipalitySelectorProps {
  label: string;
  value: string;
  onChange: (municipality: CoverageMunicipality) => void;
  helperActionLabel?: string;
  onHelperAction?: (municipality: CoverageMunicipality) => void;
}

export function MunicipalitySelector({
  label,
  value,
  onChange,
  helperActionLabel,
  onHelperAction
}: MunicipalitySelectorProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [stateFilter, setStateFilter] = useState<"all" | "Puebla" | "Tlaxcala">("all");

  const selected = useMemo(
    () => getMunicipalityByCode(value) || getMunicipalityByCode(INITIAL_OPERATING_HUB.inegiCode)!,
    [value]
  );

  const matches = useMemo(
    () =>
      searchCoverageMunicipalities({
        query,
        state: stateFilter,
        limit: 300
      }),
    [query, stateFilter]
  );

  const handleSelect = (item: CoverageMunicipality) => {
    onChange(item);
    setOpen(false);
    setQuery("");
  };

  return (
    <div
      style={{
        background: "#f8fafc",
        border: "1px solid #cbd5e1",
        borderRadius: 13,
        padding: "8px 10px",
        display: "grid",
        gap: 7
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 8,
          flexWrap: "wrap"
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 10.5, fontWeight: 800, color: "#475569", textTransform: "uppercase" }}>
            {label}
          </div>
          <div style={{ fontSize: 13, fontWeight: 800, color: "#0f172a" }}>
            {formatMunicipalityDisplay(selected)}
          </div>
        </div>

        <div style={{ display: "flex", gap: 5 }}>
          {helperActionLabel && onHelperAction && (
            <button
              type="button"
              className="ghostBtn"
              style={{ padding: "5px 9px", fontSize: 11 }}
              onClick={() => onHelperAction(selected)}
            >
              {helperActionLabel}
            </button>
          )}
          <button
            type="button"
            className="ghostBtn"
            style={{
              padding: "5px 9px",
              fontSize: 11,
              background: open ? "#0f172a" : "#ffffff",
              color: open ? "#ffffff" : "#0f172a"
            }}
            onClick={() => setOpen((prev) => !prev)}
          >
            {open ? "Cerrar" : "Buscar municipio"}
          </button>
        </div>
      </div>

      {open && (
        <div style={{ display: "grid", gap: 7, borderTop: "1px solid #e2e8f0", paddingTop: 8 }}>
          <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
            {(
              [
                { key: "all", text: `Todos (${TOTAL_COVERAGE_MUNICIPALITY_COUNT})` },
                { key: "Puebla", text: `Puebla (${PUEBLA_MUNICIPALITY_COUNT})` },
                { key: "Tlaxcala", text: `Tlaxcala (${TLAXCALA_MUNICIPALITY_COUNT})` }
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                className="ghostBtn"
                style={{
                  padding: "4px 9px",
                  fontSize: 11,
                  background: stateFilter === tab.key ? "#0f172a" : "#ffffff",
                  color: stateFilter === tab.key ? "#ffffff" : "#334155"
                }}
                onClick={() => setStateFilter(tab.key)}
              >
                {tab.text}
              </button>
            ))}

            <button
              type="button"
              className="ghostBtn"
              style={{
                padding: "4px 9px",
                fontSize: 11,
                background: "#ecfdf5",
                color: "#047857",
                borderColor: "#a7f3d0"
              }}
              onClick={() => {
                const hub = getMunicipalityByCode(INITIAL_OPERATING_HUB.inegiCode);
                if (hub) handleSelect(hub);
              }}
            >
              Punto inicial: San Bernabé Temoxtitla
            </button>
          </div>

          <input
            className="textInput"
            style={{ padding: "8px 10px", fontSize: 13, background: "#ffffff" }}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Escribe el nombre del municipio o cabecera (ej. Ocoyucan, Atlixco, Apizaco)…"
            autoFocus
          />

          <div style={{ fontSize: 11, color: "#64748b", fontWeight: 700 }}>
            Mostrando {matches.length} municipio(s) oficial(es) INEGI · Tarifa única $15.00 MXN/km dentro y fuera del municipio
          </div>

          <div
            style={{
              maxHeight: 205,
              overflowY: "auto",
              border: "1px solid #cbd5e1",
              borderRadius: 11,
              background: "#ffffff"
            }}
          >
            {matches.length === 0 ? (
              <div style={{ padding: 12, fontSize: 12.5, color: "#64748b", textAlign: "center" }}>
                Ningún municipio de Puebla o Tlaxcala coincide con «{query}».
              </div>
            ) : (
              matches.map((m) => {
                const isSelected = m.inegiCode === selected.inegiCode;
                return (
                  <button
                    key={m.inegiCode}
                    type="button"
                    onClick={() => handleSelect(m)}
                    style={{
                      width: "100%",
                      textAlign: "left",
                      padding: "8px 10px",
                      border: "none",
                      borderBottom: "1px solid #f1f5f9",
                      background: isSelected ? "#ecfdf5" : "#ffffff",
                      cursor: "pointer",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 8
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 800, color: "#0f172a" }}>
                        {m.name}
                        {m.isInitialHub && (
                          <span
                            style={{
                              marginLeft: 6,
                              fontSize: 10.5,
                              padding: "2px 6px",
                              borderRadius: 999,
                              background: "#10b981",
                              color: "#ffffff"
                            }}
                          >
                            San Bernabé Temoxtitla
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 11, color: "#64748b" }}>
                        Cabecera: {m.seatName} · Clave INEGI {m.inegiCode}
                      </div>
                    </div>
                    <span
                      style={{
                        fontSize: 10.5,
                        fontWeight: 800,
                        padding: "3px 7px",
                        borderRadius: 8,
                        background: m.stateCode === "21" ? "#eff6ff" : "#fef3c7",
                        color: m.stateCode === "21" ? "#1d4ed8" : "#b45309",
                        flexShrink: 0
                      }}
                    >
                      {m.stateName}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
