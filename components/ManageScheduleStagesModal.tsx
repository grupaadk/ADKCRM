"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import toast from "react-hot-toast";
import { api } from "@/convex/_generated/api";
import {
  CORE_SCHEDULE_STAGES,
  type ScheduleStageDef,
} from "@/lib/scheduleStages";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Layers,
  Lock,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";

type ClientPolicy = "visible" | "hidden" | "internal";

const COLOR_PRESETS = [
  "#0284c7",
  "#059669",
  "#7c3aed",
  "#d97706",
  "#e11d48",
  "#0891b2",
  "#4f46e5",
  "#65a30d",
  "#ea580c",
  "#475569",
];

function policyFromStage(
  stage: Pick<ScheduleStageDef, "clientAllowed" | "defaultClientVisible">,
): ClientPolicy {
  if (!stage.clientAllowed) return "internal";
  return stage.defaultClientVisible ? "visible" : "hidden";
}

function flagsFromPolicy(policy: ClientPolicy): {
  clientAllowed: boolean;
  defaultClientVisible: boolean;
} {
  if (policy === "internal") {
    return { clientAllowed: false, defaultClientVisible: false };
  }
  if (policy === "hidden") {
    return { clientAllowed: true, defaultClientVisible: false };
  }
  return { clientAllowed: true, defaultClientVisible: true };
}

function PolicyBadge({
  stage,
}: Readonly<{
  stage: Pick<ScheduleStageDef, "clientAllowed" | "defaultClientVisible">;
}>) {
  const policy = policyFromStage(stage);
  if (policy === "internal") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200/80">
        <Lock className="size-3 shrink-0" />
        Wewnętrzny (niedostępny dla klienta)
      </span>
    );
  }
  if (policy === "hidden") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
        <EyeOff className="size-3 shrink-0" />
        Dostępny (domyślnie ukryty)
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/80">
      <Eye className="size-3 shrink-0" />
      Widoczny dla klienta
    </span>
  );
}

function PolicySelector({
  value,
  onChange,
}: Readonly<{
  value: ClientPolicy;
  onChange: (next: ClientPolicy) => void;
}>) {
  const options: Array<{
    id: ClientPolicy;
    label: string;
    hint: string;
    icon: React.ReactNode;
    activeClass: string;
  }> = [
    {
      id: "visible",
      label: "Widoczny dla klienta",
      hint: "Domyślnie widoczny w linku klienta (można ukryć na zleceniu)",
      icon: <Eye className="size-3.5 shrink-0" />,
      activeClass: "border-emerald-500 bg-emerald-50 text-emerald-900",
    },
    {
      id: "hidden",
      label: "Dostępny (domyślnie ukryty)",
      hint: "Ukryty w linku klienta, ale można go włączyć na wybranym zleceniu",
      icon: <EyeOff className="size-3.5 shrink-0" />,
      activeClass: "border-slate-500 bg-slate-100 text-slate-900",
    },
    {
      id: "internal",
      label: "Wewnętrzny (niedostępny)",
      hint: "Nigdy nie pojawi się w linku klienta — brak możliwości udostępnienia",
      icon: <Lock className="size-3.5 shrink-0" />,
      activeClass: "border-amber-500 bg-amber-50 text-amber-900",
    },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
      {options.map((opt) => {
        const selected = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChange(opt.id)}
            className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
              selected
                ? opt.activeClass
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            <div className="flex items-center gap-1.5 text-xs font-bold">
              {opt.icon}
              <span>{opt.label}</span>
            </div>
            <div className="mt-1 text-[10.5px] leading-snug opacity-80">
              {opt.hint}
            </div>
          </button>
        );
      })}
    </div>
  );
}

type ManageScheduleStagesModalProps = Readonly<{
  onClose: () => void;
}>;

export default function ManageScheduleStagesModal({
  onClose,
}: ManageScheduleStagesModalProps) {
  const stages = useQuery(api.stageChecklists.listScheduleStages, {});
  const createStage = useMutation(api.stageChecklists.createScheduleStage);
  const updateStage = useMutation(api.stageChecklists.updateScheduleStage);
  const removeStage = useMutation(api.stageChecklists.removeScheduleStage);

  const stageList: ScheduleStageDef[] = stages ?? [...CORE_SCHEDULE_STAGES];

  // Formularz nowego etapu
  const [newLabel, setNewLabel] = useState("");
  const [newColor, setNewColor] = useState("#7c3aed");
  const [newDays, setNewDays] = useState("2");
  const [newPolicy, setNewPolicy] = useState<ClientPolicy>("visible");
  const [creating, setCreating] = useState(false);

  // Edycja inline istniejącego etapu
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState("");
  const [editColor, setEditColor] = useState("#0284c7");
  const [editDays, setEditDays] = useState("2");
  const [editPolicy, setEditPolicy] = useState<ClientPolicy>("visible");
  const [savingEdit, setSavingEdit] = useState(false);

  const startEdit = (st: ScheduleStageDef) => {
    setEditingKey(st.key);
    setEditLabel(st.label);
    setEditColor(st.color);
    setEditDays(String(st.defaultDays));
    setEditPolicy(policyFromStage(st));
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating) return;
    const label = newLabel.trim();
    const days = Number(newDays);
    if (!label) {
      toast.error("Podaj nazwę etapu.");
      return;
    }
    if (!Number.isFinite(days) || days < 1 || days > 60) {
      toast.error("Domyślna liczba dni musi być z zakresu 1–60.");
      return;
    }

    setCreating(true);
    try {
      const flags = flagsFromPolicy(newPolicy);
      await createStage({
        label,
        color: newColor,
        defaultDays: Math.round(days),
        clientAllowed: flags.clientAllowed,
        defaultClientVisible: flags.defaultClientVisible,
      });
      setNewLabel("");
      setNewDays("2");
      toast.success(`Dodano etap „${label}”.`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Nie udało się dodać etapu.");
    } finally {
      setCreating(false);
    }
  };

  const handleSaveEdit = async () => {
    if (!editingKey || savingEdit) return;
    const label = editLabel.trim();
    const days = Number(editDays);
    if (!label) {
      toast.error("Nazwa etapu nie może być pusta.");
      return;
    }
    if (!Number.isFinite(days) || days < 1 || days > 60) {
      toast.error("Domyślna liczba dni musi być z zakresu 1–60.");
      return;
    }

    setSavingEdit(true);
    try {
      const flags = flagsFromPolicy(editPolicy);
      await updateStage({
        key: editingKey,
        label,
        color: editColor,
        defaultDays: Math.round(days),
        clientAllowed: flags.clientAllowed,
        defaultClientVisible: flags.defaultClientVisible,
      });
      setEditingKey(null);
      toast.success("Zapisano zmiany etapu.");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Nie udało się zapisać etapu.");
    } finally {
      setSavingEdit(false);
    }
  };

  const handleMove = async (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= stageList.length) return;
    const current = stageList[index];
    const swapWith = stageList[targetIdx];
    try {
      await Promise.all([
        updateStage({ key: current.key, sortOrder: swapWith.sortOrder }),
        updateStage({ key: swapWith.key, sortOrder: current.sortOrder }),
      ]);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Nie udało się zmienić kolejności.");
    }
  };

  const handleRemove = async (st: ScheduleStageDef) => {
    if (st.isCore) return;
    if (
      !confirm(
        `Usunąć etap „${st.label}”? Jeśli jest już umieszczony na zleceniach, zostanie zarchiwizowany (istniejące paski pozostaną zachowane).`,
      )
    ) {
      return;
    }
    try {
      const res = await removeStage({ key: st.key });
      if (editingKey === st.key) setEditingKey(null);
      toast.success(
        res.archived
          ? `Zarchiwizowano etap „${st.label}” (był używany na zleceniach).`
          : `Usunięto etap „${st.label}”.`,
      );
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Nie udało się usunąć etapu.");
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="size-9 rounded-xl bg-slate-900 text-white flex items-center justify-center">
              <Layers className="size-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Etapy harmonogramu i widoczność dla klienta
              </h2>
              <p className="text-xs text-slate-500">
                Definiuj dodatkowe etapy, domyślny czas trwania oraz to, czy mogą być widoczne pod linkiem klienta.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Existing stages list */}
          <div className="space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Skonfigurowane etapy ({stageList.length})
            </div>

            <div className="divide-y divide-slate-200/80 rounded-xl border border-slate-200 overflow-hidden bg-white">
              {stageList.map((st, idx) => {
                const isEditing = editingKey === st.key;
                return (
                  <div key={st.key} className="p-3 bg-white">
                    {!isEditing ? (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="size-3.5 rounded-full shrink-0 ring-2 ring-black/5"
                            style={{ background: st.color }}
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-bold text-slate-900">
                                {st.label}
                              </span>
                              <span className="text-[11px] text-slate-400 tabular-nums">
                                dom. {st.defaultDays} dn.
                              </span>
                              {st.isCore && (
                                <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                                  Bazowy
                                </span>
                              )}
                            </div>
                            <div className="mt-1">
                              <PolicyBadge stage={st} />
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => void handleMove(idx, -1)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                            title="Przesuń wyżej"
                          >
                            <ChevronUp className="size-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === stageList.length - 1}
                            onClick={() => void handleMove(idx, 1)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                            title="Przesuń niżej"
                          >
                            <ChevronDown className="size-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => startEdit(st)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                            title="Edytuj etap"
                          >
                            <Pencil className="size-3.5" />
                          </button>
                          {!st.isCore && (
                            <button
                              type="button"
                              onClick={() => void handleRemove(st)}
                              className="p-1.5 rounded-lg text-rose-500 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                              title="Usuń etap"
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-3 bg-slate-50/80 -m-3 p-3.5">
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                          <div className="sm:col-span-7">
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Nazwa etapu
                            </label>
                            <input
                              type="text"
                              value={editLabel}
                              onChange={(e) => setEditLabel(e.target.value)}
                              className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:border-slate-500"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Dni
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={60}
                              value={editDays}
                              onChange={(e) => setEditDays(e.target.value)}
                              className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:border-slate-500 tabular-nums"
                            />
                          </div>
                          <div className="sm:col-span-3">
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Kolor
                            </label>
                            <div className="flex items-center gap-1.5">
                              <input
                                type="color"
                                value={editColor}
                                onChange={(e) => setEditColor(e.target.value)}
                                className="h-8 w-9 rounded border border-slate-300 bg-white cursor-pointer"
                              />
                              <input
                                type="text"
                                value={editColor}
                                onChange={(e) => setEditColor(e.target.value)}
                                className="w-full px-2 py-1.5 text-xs font-mono rounded-lg border border-slate-300 bg-white"
                              />
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {COLOR_PRESETS.map((hex) => (
                            <button
                              key={hex}
                              type="button"
                              onClick={() => setEditColor(hex)}
                              style={{ background: hex }}
                              className={`size-5 rounded-full cursor-pointer transition ${
                                editColor.toLowerCase() === hex
                                  ? "ring-2 ring-offset-1 ring-slate-900 scale-110"
                                  : "opacity-80 hover:opacity-100"
                              }`}
                            />
                          ))}
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1.5">
                            Dostępność pod linkiem klienta
                          </label>
                          <PolicySelector
                            value={editPolicy}
                            onChange={setEditPolicy}
                          />
                        </div>

                        <div className="flex items-center justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setEditingKey(null)}
                            className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-200/70 transition cursor-pointer"
                          >
                            Anuluj
                          </button>
                          <button
                            type="button"
                            disabled={savingEdit}
                            onClick={() => void handleSaveEdit()}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50 transition cursor-pointer"
                          >
                            <Check className="size-3.5" />
                            Zapisz zmiany
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Create new stage form */}
          <form
            onSubmit={(e) => void handleCreate(e)}
            className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3"
          >
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <Plus className="size-3.5" />
              Dodaj nowy etap
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <div className="sm:col-span-7">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Nazwa etapu
                </label>
                <input
                  type="text"
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  placeholder="np. Pomiar, Zamówienie szkła, Produkcja, Odbiór..."
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:border-slate-500"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Dom. dni
                </label>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={newDays}
                  onChange={(e) => setNewDays(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:border-slate-500 tabular-nums"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Kolor
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="color"
                    value={newColor}
                    onChange={(e) => setNewColor(e.target.value)}
                    className="h-8 w-9 rounded border border-slate-300 bg-white cursor-pointer"
                  />
                  <input
                    type="text"
                    value={newColor}
                    onChange={(e) => setNewColor(e.target.value)}
                    className="w-full px-2 py-1.5 text-xs font-mono rounded-lg border border-slate-300 bg-white"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {COLOR_PRESETS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setNewColor(hex)}
                  style={{ background: hex }}
                  className={`size-5 rounded-full cursor-pointer transition ${
                    newColor.toLowerCase() === hex
                      ? "ring-2 ring-offset-1 ring-slate-900 scale-110"
                      : "opacity-80 hover:opacity-100"
                  }`}
                />
              ))}
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1.5">
                Dostępność pod linkiem klienta
              </label>
              <PolicySelector value={newPolicy} onChange={setNewPolicy} />
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={creating || !newLabel.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-[#4dbdc6] text-white hover:bg-[#3caeb7] disabled:opacity-50 transition cursor-pointer shadow-xs"
              >
                <Plus className="size-3.5" />
                {creating ? "Dodawanie..." : "Dodaj etap do słownika"}
              </button>
            </div>
          </form>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-[11px] text-slate-500 shrink-0">
          <span>
            Widoczność pojedynczego paska można też przełączać prawym przyciskiem myszy na osi czasu.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 transition cursor-pointer"
          >
            Zamknij
          </button>
        </div>
      </div>
    </div>
  );
}
