"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { sortColumnsAlphabetically } from "@/lib/sort-columns";

export type ColumnOption<T extends string = string> = {
  key: T;
  label: string;
  locked?: boolean;
};

type ColumnsDropdownProps<T extends string> = {
  columns: Array<ColumnOption<T>>;
  hiddenKeys: T[];
  onToggle: (key: T) => void;
  onShowAll: () => void;
  onReset: () => void;
  ariaLabel: string;
};

export function ColumnsDropdown<T extends string>({
  columns,
  hiddenKeys,
  onToggle,
  onShowAll,
  onReset,
  ariaLabel,
}: ColumnsDropdownProps<T>) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Array<HTMLInputElement | null>>([]);

  const sortedColumns = useMemo(() => sortColumnsAlphabetically(columns), [columns]);
  const menuId = `${ariaLabel.replace(/\s+/g, "-").toLowerCase()}-columns-menu`;

  useEffect(() => {
    if (!open) return;

    function onPointerDown(event: MouseEvent | TouchEvent) {
      const target = event.target as Node;
      if (containerRef.current && !containerRef.current.contains(target)) {
        setOpen(false);
      }
    }

    function onEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }

    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    document.addEventListener("keydown", onEscape);

    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
      document.removeEventListener("keydown", onEscape);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold hover:bg-slate-50"
      >
        <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="h-4 w-4 text-slate-600">
          <rect x="3" y="4" width="14" height="12" rx="2" stroke="currentColor" strokeWidth="1.5" />
          <path d="M7 4v12M13 4v12M3 9h14" stroke="currentColor" strokeWidth="1.5" />
        </svg>
        Columns
        <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5 text-slate-500">
          <path d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 11.12l3.71-3.9a.75.75 0 1 1 1.08 1.04l-4.25 4.47a.75.75 0 0 1-1.08 0L5.2 8.27a.75.75 0 0 1 .02-1.06Z" />
        </svg>
      </button>

      {open ? (
        <div
          id={menuId}
          role="menu"
          aria-label={ariaLabel}
          className="absolute right-0 z-30 mt-2 w-72 rounded-xl border border-slate-200 bg-white p-2 shadow-xl"
          onKeyDown={(event) => {
            const enabled = itemRefs.current.filter(Boolean) as HTMLInputElement[];
            if (!enabled.length) return;
            const index = enabled.findIndex((input) => input === document.activeElement);

            if (event.key === "ArrowDown") {
              event.preventDefault();
              const next = index < 0 ? 0 : Math.min(index + 1, enabled.length - 1);
              enabled[next]?.focus();
            }
            if (event.key === "ArrowUp") {
              event.preventDefault();
              const next = index <= 0 ? 0 : index - 1;
              enabled[next]?.focus();
            }
          }}
        >
          <div className="mb-2 flex items-center justify-between border-b border-slate-200 px-2 pb-2 text-xs">
            <button type="button" onClick={onShowAll} className="font-semibold text-slate-700 hover:text-slate-900">Show All</button>
            <button type="button" onClick={onReset} className="font-semibold text-slate-700 hover:text-slate-900">Reset to Default</button>
          </div>

          <ul className="max-h-80 space-y-0.5 overflow-y-auto px-1 pb-1">
            {sortedColumns.map((column, idx) => {
              const checked = column.locked || !hiddenKeys.includes(column.key);
              return (
                <li key={column.key}>
                  <label className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-slate-50">
                    <span className="text-slate-300">⋮⋮</span>
                    <input
                      ref={(element) => {
                        itemRefs.current[idx] = element;
                      }}
                      type="checkbox"
                      checked={checked}
                      disabled={column.locked}
                      aria-label={`Toggle ${column.label} column`}
                      onChange={() => onToggle(column.key)}
                    />
                    <span className="text-slate-700">{column.label}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
