"use client";

import { use, useState } from "react";
import { useQuery, useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import { api } from "@/convex/_generated/api";
import { Lock, Eye, EyeOff, Calendar, AlertCircle } from "lucide-react";
import ClientScheduleView from "@/components/ClientScheduleView";

interface StoredCredentials {
  login: string;
  pin: string;
}

function getSessionKey(token: string): string {
  return `adk_client_schedule_${token}`;
}

function readStoredCredentials(token: string): StoredCredentials | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(getSessionKey(token));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredCredentials>;
    if (typeof parsed.login === "string" && typeof parsed.pin === "string") {
      return { login: parsed.login, pin: parsed.pin };
    }
    return null;
  } catch {
    return null;
  }
}

export default function PublicClientSchedulePage({
  params,
}: Readonly<{
  params: Promise<{ token: string }>;
}>) {
  const { token } = use(params);

  const shareInfo = useQuery(api.clients.getPublicScheduleShareInfo, { token });
  const verifyAccess = useMutation(api.clients.verifyClientScheduleAccess);

  const [credentials, setCredentials] = useState<StoredCredentials | null>(() =>
    readStoredCredentials(token),
  );
  const [loginInput, setLoginInput] = useState("");
  const [pinInput, setPinInput] = useState("");
  const [showPin, setShowPin] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const sharedSchedule = useQuery(
    api.clients.getSharedClientSchedule,
    credentials
      ? { token, login: credentials.login, pin: credentials.pin }
      : "skip",
  );

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg(null);

    const trimmedLogin = loginInput.trim();
    const trimmedPin = pinInput.trim();
    if (!trimmedLogin || !trimmedPin) {
      setErrorMsg("Wpisz login oraz PIN.");
      return;
    }

    setSubmitting(true);
    try {
      await verifyAccess({ token, login: trimmedLogin, pin: trimmedPin });
      const nextCreds = { login: trimmedLogin, pin: trimmedPin };
      window.sessionStorage.setItem(getSessionKey(token), JSON.stringify(nextCreds));
      setCredentials(nextCreds);
    } catch (err: unknown) {
      if (err instanceof ConvexError && typeof err.data === "string") {
        setErrorMsg(err.data);
      } else {
        setErrorMsg("Wystąpił błąd podczas logowania. Spróbuj ponownie.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = () => {
    window.sessionStorage.removeItem(getSessionKey(token));
    setCredentials(null);
    setPinInput("");
    setErrorMsg(null);
  };

  // Loading state
  if (shareInfo === undefined) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="text-sm font-medium text-slate-500">
          Ładowanie harmonogramu...
        </div>
      </div>
    );
  }

  // Invalid or disabled link
  if (!shareInfo.exists || !shareInfo.isActive) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm space-y-3">
          <div className="size-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
            <AlertCircle className="size-6" />
          </div>
          <h1 className="text-lg font-bold text-slate-900">
            Link do harmonogramu jest nieaktywny
          </h1>
          <p className="text-sm text-slate-500">
            Ten adres wygasł lub został wyłączony. Skontaktuj się z opiekunem w Grupie ADK, aby otrzymać aktualny link.
          </p>
        </div>
      </div>
    );
  }

  // Authenticated & loaded schedule
  if (credentials && sharedSchedule) {
    return (
      <ClientScheduleView
        clientName={sharedSchedule.clientName}
        orders={sharedSchedule.orders}
        visibleLegend={sharedSchedule.visibleLegend}
        stageStatuses={sharedSchedule.stageStatuses}
        onLogout={handleLogout}
      />
    );
  }

  // Credentials stored in sessionStorage but schedule returned null (e.g. PIN was changed by admin)
  const sessionExpired = credentials !== null && sharedSchedule === null;

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white shadow-xl overflow-hidden">
        {/* Branded header */}
        <div
          className="px-6 py-7 text-center text-white"
          style={{ background: "linear-gradient(135deg, #4dbdc6, #359ea7)" }}
        >
          <div className="size-13 rounded-2xl bg-white/20 backdrop-blur-xs flex items-center justify-center mx-auto mb-3">
            <Calendar className="size-7 text-white" />
          </div>
          <h1 className="text-lg font-bold tracking-tight">
            Harmonogram realizacji
          </h1>
          <p className="text-xs text-white/85 mt-1">
            Grupa ADK • Zaloguj się, aby zobaczyć swoje zlecenia
          </p>
        </div>

        {/* Form */}
        <form onSubmit={handleLogin} className="p-6 space-y-4">
          {sessionExpired && !errorMsg && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
              Dane dostępowe uległy zmianie. Zaloguj się ponownie.
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Login
            </label>
            <input
              autoFocus
              type="text"
              required
              autoComplete="username"
              value={loginInput}
              onChange={(e) => setLoginInput(e.target.value)}
              placeholder="Wpisz login otrzymany od opiekuna"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-[#4dbdc6] focus:ring-2 focus:ring-[#4dbdc6]/20 transition"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              PIN
            </label>
            <div className="relative">
              <input
                type={showPin ? "text" : "password"}
                inputMode="numeric"
                required
                autoComplete="current-password"
                maxLength={8}
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ""))}
                placeholder="••••"
                className="w-full rounded-xl border border-slate-200 pl-3.5 pr-10 py-2.5 text-sm font-mono tracking-widest text-slate-900 outline-none focus:border-[#4dbdc6] focus:ring-2 focus:ring-[#4dbdc6]/20 transition"
              />
              <button
                type="button"
                onClick={() => setShowPin((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600"
                title={showPin ? "Ukryj PIN" : "Pokaż PIN"}
              >
                {showPin ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-50 transition shadow-xs"
          >
            <Lock className="size-4" />
            {submitting ? "Sprawdzanie..." : "Otwórz harmonogram"}
          </button>
        </form>
      </div>
    </div>
  );
}
