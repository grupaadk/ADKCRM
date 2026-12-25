"use client";

import { useState } from "react";
import { useAction, useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Doc } from "@/convex/_generated/dataModel";
import { formatClientFolderName, type ClientType } from "@/convex/lib/clientIdentity";

interface ChangeClientTypeModalProps {
  client: Doc<"clients">;
  onClose: () => void;
}

export default function ChangeClientTypeModal({
  client,
  onClose,
}: ChangeClientTypeModalProps) {
  const currentType: ClientType =
    client.clientType === "business" ? "business" : "individual";
  const [targetType, setTargetType] = useState<ClientType>(
    currentType === "business" ? "individual" : "business",
  );
  const [companyName, setCompanyName] = useState(client.companyName ?? "");
  const [nip, setNip] = useState(client.nip ?? "");
  const [companyAddress, setCompanyAddress] = useState<{
    street?: string;
    buildingNumber?: string;
    apartmentNumber?: string;
    postalCode?: string;
    city?: string;
  } | null>(null);
  const [nipLoading, setNipLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const updateClient = useMutation(api.clients.update);
  const lookupNip = useAction(api.whitelist.lookupNip);

  const oldFolderName = formatClientFolderName(client);
  const newFolderName = formatClientFolderName({
    clientType: targetType,
    firstName: client.firstName,
    lastName: client.lastName,
    companyName: targetType === "business" ? companyName.trim() : undefined,
  });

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
      setCompanyAddress({
        street: data.street || undefined,
        buildingNumber: data.buildingNumber || undefined,
        apartmentNumber: data.apartmentNumber || undefined,
        postalCode: data.postalCode || undefined,
        city: data.city || undefined,
      });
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
    if (targetType === "business" && !companyName.trim()) {
      setError("Nazwa firmy jest wymagana.");
      return;
    }

    setSaving(true);
    try {
      if (targetType === "business") {
        await updateClient({
          clientId: client._id,
          clientType: "business",
          companyName: companyName.trim(),
          nip: nip.trim() || null,
          ...(companyAddress
            ? {
                street: companyAddress.street ?? null,
                buildingNumber: companyAddress.buildingNumber ?? null,
                apartmentNumber: companyAddress.apartmentNumber ?? null,
                postalCode: companyAddress.postalCode ?? null,
                city: companyAddress.city ?? null,
              }
            : {}),
        });
      } else {
        await updateClient({
          clientId: client._id,
          clientType: "individual",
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
        style={{ width: "100%", maxWidth: 460, padding: 24 }}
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
          Zmień typ klienta
        </h2>
        <p style={{ fontSize: 12.5, color: "var(--text-mute)", margin: "0 0 16px" }}>
          Zmiana dotyczy całego rekordu klienta oraz nazwy jego głównego folderu w
          Google Drive. Dla pojedynczego zlecenia użyj opcji „Dane nabywcy” na
          widoku zlecenia.
        </p>

        <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
          <button
            type="button"
            className={targetType === "individual" ? "btn primary" : "btn"}
            style={{ flex: 1, fontSize: 12, justifyContent: "center" }}
            onClick={() => {
              setTargetType("individual");
              setError(null);
            }}
          >
            Osoba prywatna
          </button>
          <button
            type="button"
            className={targetType === "business" ? "btn primary" : "btn"}
            style={{ flex: 1, fontSize: 12, justifyContent: "center" }}
            onClick={() => {
              setTargetType("business");
              setError(null);
            }}
          >
            Firma
          </button>
        </div>

        {targetType === "business" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12, marginBottom: 16 }}>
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
          </div>
        )}

        {client.clientFolderId && oldFolderName !== newFolderName && (
          <div
            style={{
              padding: "10px 12px",
              borderRadius: 6,
              background: "var(--panel-2)",
              fontSize: 12,
              color: "var(--text-dim)",
              marginBottom: 16,
            }}
          >
            Folder Google Drive zostanie przemianowany:
            <div style={{ marginTop: 4, fontFamily: "monospace", fontSize: 11.5 }}>
              {oldFolderName} → <strong>{newFolderName}</strong>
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
            {saving ? "Zapisywanie…" : "Zapisz zmianę"}
          </button>
        </div>
      </div>
    </div>
  );
}
