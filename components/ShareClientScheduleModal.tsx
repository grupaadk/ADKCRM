"use client";

import { useState } from "react";
import { useQuery, useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import toast from "react-hot-toast";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import {
  X,
  Share2,
  Copy,
  Check,
  RefreshCw,
  Dices,
  Power,
  Trash2,
  ExternalLink,
  MessageSquareText,
  KeyRound,
} from "lucide-react";

function suggestLoginFromClientName(clientName: string): string {
  const normalized = clientName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ł/g, "l")
    .replace(/Ł/g, "l")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return normalized.slice(0, 24) || "klient";
}

function generateRandomPin(length = 4): string {
  const digits: string[] = [];
  for (let i = 0; i < length; i++) {
    digits.push(String(Math.floor(Math.random() * 10)));
  }
  return digits.join("");
}

type ShareClientScheduleModalProps = Readonly<{
  clientId: Id<"clients">;
  clientName: string;
  onClose: () => void;
}>;

export default function ShareClientScheduleModal({
  clientId,
  clientName,
  onClose,
}: ShareClientScheduleModalProps) {
  const share = useQuery(api.clients.getScheduleShareByClient, { clientId });
  const upsertShare = useMutation(api.clients.upsertScheduleShare);
  const setShareActive = useMutation(api.clients.setScheduleShareActive);
  const deleteShare = useMutation(api.clients.deleteScheduleShare);

  const [loginInput, setLoginInput] = useState<string | null>(null);
  const [pinInput, setPinInput] = useState<string>(() => generateRandomPin(4));
  const [lastSavedCredentials, setLastSavedCredentials] = useState<{
    token: string;
    login: string;
    pin: string;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedLogin, setCopiedLogin] = useState(false);
  const [copiedPin, setCopiedPin] = useState(false);
  const [copiedMessage, setCopiedMessage] = useState(false);

  const effectiveLogin =
    loginInput ?? share?.login ?? suggestLoginFromClientName(clientName);

  const activeToken = lastSavedCredentials?.token ?? share?.token ?? null;
  const shareUrl =
    activeToken && typeof window !== "undefined"
      ? `${window.location.origin}/harmonogram-klienta/${activeToken}`
      : activeToken
        ? `/harmonogram-klienta/${activeToken}`
        : null;

  const handleSave = async (e: React.FormEvent, regenerateToken = false) => {
    e.preventDefault();
    if (saving) return;
    setError(null);

    const trimmedLogin = effectiveLogin.trim();
    const trimmedPin = pinInput.trim();
    if (trimmedLogin.length < 2) {
      setError("Login musi mieć co najmniej 2 znaki.");
      return;
    }
    if (!/^\d{4,8}$/.test(trimmedPin)) {
      setError("PIN musi składać się z 4 do 8 cyfr.");
      return;
    }

    setSaving(true);
    try {
      const result = await upsertShare({
        clientId,
        login: trimmedLogin,
        pin: trimmedPin,
        regenerateToken,
      });
      setLastSavedCredentials({
        token: result.token,
        login: result.login,
        pin: trimmedPin,
      });
      setLoginInput(result.login);
      toast.success(
        share ? "Zaktualizowano dane dostępowe harmonogramu." : "Utworzono link do harmonogramu klienta.",
      );
    } catch (err: unknown) {
      setError(
        err instanceof ConvexError && typeof err.data === "string"
          ? err.data
          : "Nie udało się zapisać udostępnienia.",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleCopyLink = async () => {
    if (!shareUrl) return;
    await navigator.clipboard.writeText(shareUrl);
    setCopiedLink(true);
    toast.success("Skopiowano link do schowka");
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleCopyLogin = async (value: string) => {
    await navigator.clipboard.writeText(value);
    setCopiedLogin(true);
    toast.success("Skopiowano login do schowka");
    setTimeout(() => setCopiedLogin(false), 2000);
  };

  const handleCopyPin = async (value: string) => {
    await navigator.clipboard.writeText(value);
    setCopiedPin(true);
    toast.success("Skopiowano PIN do schowka");
    setTimeout(() => setCopiedPin(false), 2000);
  };

  const handleCopyClientMessage = async () => {
    if (!shareUrl) return;
    const loginToShare = lastSavedCredentials?.login ?? share?.login ?? effectiveLogin;
    const pinLine = lastSavedCredentials?.pin
      ? `\nPIN: ${lastSavedCredentials.pin}`
      : "\n(PIN został przekazany wcześniej — użyj formularza powyżej, aby ustawić nowy)";
    const text = `Dzień dobry,\n\nudostępniamy harmonogram realizacji dla: ${clientName}.\nLink: ${shareUrl}\nLogin: ${loginToShare}${pinLine}\n\nPozdrawiamy,\nGrupa ADK`;
    await navigator.clipboard.writeText(text);
    setCopiedMessage(true);
    toast.success("Skopiowano wiadomość z linkiem i danymi dostępowymi");
    setTimeout(() => setCopiedMessage(false), 2000);
  };

  const handleToggleActive = async () => {
    if (!share) return;
    try {
      await setShareActive({ clientId, isActive: !share.isActive });
      toast.success(share.isActive ? "Dostęp klienta został wyłączony." : "Dostęp klienta został włączony.");
    } catch (err: unknown) {
      toast.error(
        err instanceof ConvexError && typeof err.data === "string"
          ? err.data
          : "Błąd zmiany statusu.",
      );
    }
  };

  const handleDelete = async () => {
    if (!confirm("Usunąć udostępnienie harmonogramu dla tego klienta? Dotychczasowy link przestanie działać.")) {
      return;
    }
    await deleteShare({ clientId });
    setLastSavedCredentials(null);
    setLoginInput(null);
    setPinInput(generateRandomPin(4));
    toast.success("Usunięto udostępnienie harmonogramu.");
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[2px] p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3 bg-slate-50/70">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="size-9 rounded-xl bg-teal-500/10 text-[#4dbdc6] flex items-center justify-center shrink-0">
              <Share2 className="size-4.5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 truncate">
                Udostępnij harmonogram klienta
              </h3>
              <p className="text-xs text-slate-500 truncate">{clientName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-5 max-h-[80vh] overflow-y-auto">
          {share === undefined ? (
            <div className="py-8 text-center text-xs text-slate-400">
              Ładowanie ustawień udostępniania...
            </div>
          ) : (
            <>
              {/* Active link panel */}
              {share && shareUrl && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-bold ${
                          share.isActive
                            ? "bg-emerald-100 text-emerald-700"
                            : "bg-slate-200 text-slate-600"
                        }`}
                      >
                        <span
                          className={`size-1.5 rounded-full ${
                            share.isActive ? "bg-emerald-500" : "bg-slate-400"
                          }`}
                        />
                        {share.isActive ? "Link aktywny" : "Link wyłączony"}
                      </span>
                      {share.lastAccessedAt && (
                        <span className="text-[11px] text-slate-400">
                          Ostatnie wejście:{" "}
                          {new Date(share.lastAccessedAt).toLocaleDateString("pl-PL", {
                            day: "2-digit",
                            month: "2-digit",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      )}
                    </div>
                    <a
                      href={shareUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#3caeb7] hover:underline"
                    >
                      Otwórz
                      <ExternalLink className="size-3" />
                    </a>
                  </div>

                  {/* URL row */}
                  <div className="flex items-center gap-1.5">
                    <input
                      readOnly
                      value={shareUrl}
                      onFocus={(e) => e.currentTarget.select()}
                      className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-mono text-slate-700 outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void handleCopyLink()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition shrink-0"
                    >
                      {copiedLink ? (
                        <>
                          <Check className="size-3.5 text-emerald-600" />
                          Skopiowano
                        </>
                      ) : (
                        <>
                          <Copy className="size-3.5" />
                          Kopiuj link
                        </>
                      )}
                    </button>
                  </div>

                  {/* Credentials with separate copy CTAs */}
                  {lastSavedCredentials ? (
                    <div className="rounded-lg border border-teal-200 bg-teal-50/70 p-2.5 text-xs text-slate-700 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate">
                          Login:{" "}
                          <strong className="font-mono text-slate-900">
                            {lastSavedCredentials.login}
                          </strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopyLogin(lastSavedCredentials.login)}
                          className="inline-flex items-center gap-1 rounded-md border border-teal-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-teal-50 transition shrink-0"
                        >
                          {copiedLogin ? (
                            <>
                              <Check className="size-3 text-emerald-600" />
                              Skopiowano
                            </>
                          ) : (
                            <>
                              <Copy className="size-3" />
                              Kopiuj login
                            </>
                          )}
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span>
                          PIN:{" "}
                          <strong className="font-mono text-slate-900 tracking-wider">
                            {lastSavedCredentials.pin}
                          </strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopyPin(lastSavedCredentials.pin)}
                          className="inline-flex items-center gap-1 rounded-md border border-teal-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-teal-50 transition shrink-0"
                        >
                          {copiedPin ? (
                            <>
                              <Check className="size-3 text-emerald-600" />
                              Skopiowano
                            </>
                          ) : (
                            <>
                              <Copy className="size-3" />
                              Kopiuj PIN
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-700 flex items-center justify-between gap-2">
                      <span className="truncate">
                        Login:{" "}
                        <strong className="font-mono text-slate-900">{share.login}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopyLogin(share.login)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 transition shrink-0"
                      >
                        {copiedLogin ? (
                          <>
                            <Check className="size-3 text-emerald-600" />
                            Skopiowano
                          </>
                        ) : (
                          <>
                            <Copy className="size-3" />
                            Kopiuj login
                          </>
                        )}
                      </button>
                    </div>
                  )}

                  {/* Copy message + quick controls */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => void handleCopyClientMessage()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#4dbdc6] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#3caeb7] transition shadow-2xs"
                    >
                      {copiedMessage ? (
                        <>
                          <Check className="size-3.5" />
                          Skopiowano wiadomość
                        </>
                      ) : (
                        <>
                          <MessageSquareText className="size-3.5" />
                          Kopiuj wiadomość dla klienta
                        </>
                      )}
                    </button>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleToggleActive()}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 transition"
                        title={share.isActive ? "Wyłącz dostęp" : "Włącz dostęp"}
                      >
                        <Power className="size-3" />
                        {share.isActive ? "Wyłącz" : "Włącz"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete()}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-red-600 hover:bg-red-50 transition"
                        title="Usuń udostępnienie"
                      >
                        <Trash2 className="size-3" />
                        Usuń
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Create / Update credentials form */}
              <form onSubmit={(e) => void handleSave(e, false)} className="space-y-4">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <KeyRound className="size-3.5 text-[#4dbdc6]" />
                  {share ? "Zmień login lub ustaw nowy PIN" : "Utwórz login i PIN dla klienta"}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Login klienta *
                    </label>
                    <input
                      type="text"
                      required
                      value={effectiveLogin}
                      onChange={(e) => setLoginInput(e.target.value)}
                      placeholder="np. unostal"
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-900 outline-none focus:border-[#4dbdc6] focus:ring-2 focus:ring-[#4dbdc6]/20"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      PIN (4–8 cyfr) *
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        inputMode="numeric"
                        required
                        maxLength={8}
                        value={pinInput}
                        onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ""))}
                        placeholder="np. 4821"
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono font-bold tracking-widest text-slate-900 outline-none focus:border-[#4dbdc6] focus:ring-2 focus:ring-[#4dbdc6]/20"
                      />
                      <button
                        type="button"
                        onClick={() => setPinInput(generateRandomPin(4))}
                        className="p-2 rounded-lg border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition shrink-0"
                        title="Wylosuj 4-cyfrowy PIN"
                      >
                        <Dices className="size-4" />
                      </button>
                    </div>
                  </div>
                </div>

                <p className="text-[11px] text-slate-500">
                  Klient zobaczy wyłącznie harmonogram swoich zleceń (Kompletacja i Montaż) w trybie tylko do odczytu — bez danych finansowych i wewnętrznych.
                </p>

                {error && (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                    {error}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  {share ? (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={(e) => void handleSave(e, true)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50 transition"
                      title="Unieważnij poprzedni adres URL i wygeneruj nowy token"
                    >
                      <RefreshCw className="size-3.5" />
                      Nowy link + zapisz
                    </button>
                  ) : (
                    <span />
                  )}

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={onClose}
                      className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition"
                    >
                      Zamknij
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className="px-4 py-2 text-xs font-bold bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50 transition"
                    >
                      {saving
                        ? "Zapisywanie..."
                        : share
                          ? "Zapisz nowy login / PIN"
                          : "Utwórz link i dostęp"}
                    </button>
                  </div>
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
