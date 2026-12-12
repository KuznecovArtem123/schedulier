import { useEffect, useState } from 'react';

// Листы и подписи меняются редко, храним в браузере.
const SHEETS_KEY = 'reports.weekly-xlsx';
const SIGNERS_KEY = 'reports.signers';
export const MAX_SHEETS = 20;
const MAX_SHEET_NAME = 31;

export interface DraftSheet {
  id: number;
  first: string;
  second: string;
  name: string;
}

export interface Signers {
  deputy: string;
  director: string;
  dispatcher: string;
}

interface Draft {
  sheets: DraftSheet[];
  signers: Signers;
}

let nextId = 1;

const sheet = (first = '', second = '', name = ''): DraftSheet => ({ id: nextId++, first, second, name });
const text = (value: unknown) => (typeof value === 'string' ? value : '');

function read(key: string): Record<string, unknown> {
  try {
    const raw = JSON.parse(localStorage.getItem(key) ?? '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // без хранилища форма тоже работает
  }
}

function load(): Draft {
  const stored = read(SHEETS_KEY);
  const sheets = Array.isArray(stored.sheets)
    ? stored.sheets.map((s: Partial<DraftSheet>) => sheet(text(s?.first), text(s?.second), text(s?.name)))
    : [];
  const signers = read(SIGNERS_KEY);
  return { sheets, signers: { deputy: text(signers.deputy), director: text(signers.director), dispatcher: text(signers.dispatcher) } };
}

export const sheetGroups = (s: DraftSheet) => [s.first, s.second].filter(Boolean);
export const sheetTitle = (s: DraftSheet) => s.name.trim() || sheetGroups(s).join(', ');

export function useExportDraft() {
  const [draft, setDraft] = useState(load);

  useEffect(() => {
    save(SHEETS_KEY, { sheets: draft.sheets.map(({ first, second, name }) => ({ first, second, name })) });
  }, [draft.sheets]);

  useEffect(() => save(SIGNERS_KEY, draft.signers), [draft.signers]);

  const setSheets = (fn: (sheets: DraftSheet[]) => DraftSheet[]) => setDraft((d) => ({ ...d, sheets: fn(d.sheets) }));

  return {
    ...draft,
    addSheet: () => setSheets((list) => [...list, sheet()]),
    updateSheet: (id: number, patch: Partial<DraftSheet>) =>
      setSheets((list) => list.map((s) => (s.id === id ? { ...s, ...patch } : s))),
    removeSheet: (id: number) => setSheets((list) => list.filter((s) => s.id !== id)),
    clearSheets: () => setSheets(() => []),
    addGroups: (codes: string[]) =>
      setSheets((list) => {
        const added: DraftSheet[] = [];
        for (let i = 0; i < codes.length; i += 2) added.push(sheet(codes[i], codes[i + 1] ?? ''));
        return [...list, ...added];
      }),
    setSigner: (key: keyof Signers, value: string) => setDraft((d) => ({ ...d, signers: { ...d.signers, [key]: value } })),
  };
}

export function sheetProblems(sheets: DraftSheet[], knownCodes: Set<string>): Map<number, string> {
  const problems = new Map<number, string>();
  const titles = new Map<string, number>();
  for (const s of sheets) {
    const key = sheetTitle(s).toLocaleLowerCase('ru');
    if (key) titles.set(key, (titles.get(key) ?? 0) + 1);
  }
  for (const s of sheets) {
    const groups = sheetGroups(s);
    const title = sheetTitle(s);
    const unknown = groups.find((code) => !knownCodes.has(code));
    let problem: string | undefined;
    if (groups.length === 0) problem = 'Выберите группу для листа.';
    else if (unknown) problem = `Группы ${unknown} больше нет в справочнике.`;
    else if (s.first === s.second) problem = 'Одна и та же группа указана дважды.';
    else if (title.length > MAX_SHEET_NAME) problem = `Название длиннее ${MAX_SHEET_NAME} символа, сократите его.`;
    else if ((titles.get(title.toLocaleLowerCase('ru')) ?? 0) > 1) problem = 'Лист с таким названием уже есть.';
    if (problem) problems.set(s.id, problem);
  }
  return problems;
}
