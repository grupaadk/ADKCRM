"use client";

import { useState } from "react";
import { useAction, useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Doc } from "@/convex/_generated/dataModel";

interface OrderBillingModalProps {
  client: Doc<"clients">;
  order: Doc<"orders">;
  onClose: () => void;
}

export default function OrderBillingModal({
  client,
  order,
  onClose,
}: OrderBillingModalProps) {
  const existing = order.billingOverride;
  const [mode, setMode] = useState<"default" | "business">(
    existing?.clientType === "business" ? "business" : "default",
  );
  const [companyName, setCompanyName] = useState(
    existing?.companyName ?? client.companyName ?? "",
  );
  const [nip, setNip] = useState(existing?.nip ?? client.nip ?? "");
  const [street, setStreet] = useState(existing?.street ?? client.street ?? "");
  const [buildingNumber, setBuildingNumber] = useState(
    existing?.buildingNumber ?? client.buildingNumber ?? "",
  );
  const [apartmentNumber, setApartmentNumber] = useState(
    existing?.apartmentNumber ?? client.apartmentNumber ?? "",
  );
  const [postalCode, setPostalCode] = useState(
    existing?.postalCode ?? client.postalCode ?? "",
  );
  const [city, setCity] = useState(existing?.city ?? client.city ?? "");
  const [nipLoading, setNipLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const updateBillingOverride = useMutation(api.orders.updateBillingOverride);
  const lookupNip = useAction(api.whitelist.lookupNip);

  async function handleNipLookup(rawNip?: string) {
    const trimmed = (rawNip ?? nip).trim();
    const digits = trimmed.replace(/[\s-]/g, "");
    if (!/^\d{10}$/.test(digits)) {
      setError("Podaj poprawny 10-cyfrowy NIP, aby pobrać dane firmy.");
      return;
    }
    setNipLoading(true);
    setError(null);
    try {
      const data = await lookupNip({ nip: digits });
      if (data.companyName) setCompanyName(data.companyName);
      if (data.street) setStreet(data.street);
      if (data.buildingNumber) setBuildingNumber(data.buildingNumber);
      setApartmentNumber(data.apartmentNumber ?? "");
      if (data.postalCode) setPostalCode(data.postalCode);
      if (data.city) setCity(data.city);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Nie udało się pobrać danych po NIP",
      );
    } finally {
      setNipLoading(false);
    }
  }

  async function handleSave() {
    setError(null);
    if (mode === "business" && !companyName.trim()) {
      setError("Nazwa firmy jest wymagana.");
      return;
    }

    setSaving(true);
    try {
      if (mode === "default") {
        await updateBillingOverride({
          orderId: order._id,
          billingOverride: null,
        });
      } else {
        await updateBillingOverride({
          orderId: order._id,
          billingOverride: {
            clientType: "business",
            companyName: companyName.trim(),
            nip: nip.trim() || undefined,
            street: street.trim() || undefined,
            buildingNumber: buildingNumber.trim() || undefined,
            apartmentNumber: apartmentNumber.trim() || undefined,
            postalCode: postalCode.trim() || undefined,
            city: city.trim() || undefined,
          },
        });
      }
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Błąd podczas zapisywania zmian",
      );
    } finally {
      setSaving(false);
    }
  }

  const clientDefaultLabel =
    client.clientType === "business" && client.companyName
      ? `Firma: ${client.companyName}`
      : `Osoba prywatna: ${client.firstName} ${client.lastName}`;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 50,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "rgba(0,0,0,0.4)",
        padding: 16,
      }}
      onClick={onClose}
    >
      <div
        className="panel"
        style={{ width: "100%", maxWidth: 480, padding: 24 }}
        onClick={(e) => e.stopPropagation()}
      >
        <h2
          style={{
            fontSize: 16,
            fontWeight: 700,
            margin: "0 0 6px",
            color: "var(--text-strong)",
          }}
        >
          Dane nabywcy dla tego zlecenia
        </h2>
        <p style={{ fontSize: 12.5, color: "var(--text-mute)", margin: "0 0 16px" }}>
          Używane w Fakturowni i generowanych dokumentach tylko dla tego zlecenia.
          Karta klienta i jego folder główny w Google Drive pozostają bez zmian.
        </p>

        <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
          <button
            type="button"
            className={mode === "default" ? "btn primary" : "btn"}
            style={{ flex: 1, fontSize: 12, justifyContent: "center" }}
            onClick={() => {
              setMode("default");
              setError(null);
            }}
          >
            Z karty klienta
          </button>
          <button
            type="button"
            className={mode === "business" ? "btn primary" : "btn"}
            style={{ flex: 1, fontSize: 12, justifyContent: "center" }}
            onClick={() => {
              setMode("business");
              setError(null);
            }}
          >
            Na firmę (to zlecenie)
          </button>
        </div>

        {mode === "default" ? (
          <div
            style={{
              padding: "10px 12px",
              borderRadius: 6,
              background: "var(--panel-2)",
              fontSize: 12.5,
              color: "var(--text-dim)",
              marginBottom: 16,
            }}
          >
            Domyślnie użyte zostaną dane z karty klienta:
            <div style={{ marginTop: 4, fontWeight: 600 }}>{clientDefaultLabel}</div>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 16 }}>
            <div>
              <label
                style={{
                  display: "block",
                  fontSize: 11,
                  fontWeight: 600,
                  color: "var(--text-mute)",
                  textTransform: "uppercase",
                  marginBottom: 4,
                }}
              >
                NIP
              </label>
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  type="text"
                  className="input"
                  style={{ flex: 1, fontSize: 13 }}
                  placeholder="np. 1234567890"
                  value={nip}
                  onChange={(e) => {
                    const next = e.target.value;
                    setNip(next);
                    const digits = next.replace(/[\s-]/g, "");
                    if (/^\d{10}$/.test(digits) && digits !== nip.replace(/[\s-]/g, "")) {
                      void handleNipLookup(digits);
                    }
                  }}
                />
                <button
                  type="button"
                  className="btn"
                  style={{ fontSize: 12 }}
                  disabled={nipLoading}
                  onClick={() => void handleNipLookup()}
                >
                  {nipLoading ? "Szukam…" : "Pobierz z GUS"}
                </button>
              </div>
            </div>

            <div>
              <label
                style={{
                  display: "block",
                  fontSize: 11,
                  fontWeight: 600,
                  color: "var(--text-mute)",
                  textTransform: "uppercase",
                  marginBottom: 4,
                }}
              >
                Nazwa firmy *
              </label>
              <input
                type="text"
                className="input"
                style={{ width: "100%", fontSize: 13 }}
                placeholder="Pełna nazwa firmy"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
              />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr", gap: 8 }}>
              <input
                type="text"
                className="input"
                style={{ fontSize: 12.5 }}
                placeholder="Ulica"
                value={street}
                onChange={(e) => setStreet(e.target.value)}
              />
              <input
                type="text"
                className="input"
                style={{ fontSize: 12.5 }}
                placeholder="Nr bud."
                value={buildingNumber}
                onChange={(e) => setBuildingNumber(e.target.value)}
              />
              <input
                type="text"
                className="input"
                style={{ fontSize: 12.5 }}
                placeholder="Nr lok."
                value={apartmentNumber}
                onChange={(e) => setApartmentNumber(e.target.value)}
              />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr", gap: 8 }}>
              <input
                type="text"
                className="input"
                style={{ fontSize: 12.5 }}
                placeholder="XX-XXX"
                value={postalCode}
                onChange={(e) => setPostalCode(e.target.value)}
              />
              <input
                type="text"
                className="input"
                style={{ fontSize: 12.5 }}
                placeholder="Miasto"
                value={city}
                onChange={(e) => setCity(e.target.value)}
              />
            </div>
          </div>
        )}

        {error && (
          <div
            style={{
              padding: "8px 12px",
              borderRadius: 6,
              background: "oklch(0.72 0.18 25 / 0.12)",
              color: "var(--bad)",
              fontSize: 12,
              marginBottom: 16,
            }}
          >
            {error}
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button type="button" className="btn" onClick={onClose} disabled={saving}>
            Anuluj
          </button>
          <button
            type="button"
            className="btn primary"
            onClick={handleSave}
            disabled={saving}
          >
            {saving ? "Zapisywanie…" : "Zapisz"}
          </button>
        </div>
      </div>
    </div>
  );
}
