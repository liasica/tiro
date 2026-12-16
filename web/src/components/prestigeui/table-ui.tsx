import * as React from "react";
import { motion } from "motion/react";
import { cn } from "@/lib/utils";
import { ring, settingsVars } from "@/components/prestigeui/settings-ui";

/*
 * Shared kit for the Data Table family: a table driven by column
 * definitions, status badges and view tabs.
 *
 * Adapted from Prestige UI (MIT, see LICENSE in this folder).
 */

/** Monochrome, like the settings pages: value carries state, red means a problem. */
export const tableVars = settingsVars;

/* ------------------------------------------------------------------ */
/*  Columns                                                            */
/* ------------------------------------------------------------------ */

/** Container widths at which a column joins the table, as the table's own container query. */
export type Breakpoint = "md" | "lg" | "xl" | "2xl" | "3xl" | "4xl" | "5xl";

const breakpointPx: Record<Breakpoint, number> = { md: 448, lg: 512, xl: 576, "2xl": 672, "3xl": 768, "4xl": 896, "5xl": 1024 };

// Whole class names, so Tailwind can see them.
const showFromClass: Record<Breakpoint, string> = {
  md: "hidden @md/table:table-cell",
  lg: "hidden @lg/table:table-cell",
  xl: "hidden @xl/table:table-cell",
  "2xl": "hidden @2xl/table:table-cell",
  "3xl": "hidden @3xl/table:table-cell",
  "4xl": "hidden @4xl/table:table-cell",
  "5xl": "hidden @5xl/table:table-cell",
};

export type Column<T> = {
  id: string;
  /** The header, said once above the column. */
  header: React.ReactNode;
  cell: (row: T) => React.ReactNode;
  /** A fixed width in px, padding included. */
  width?: number;
  /**
   * For a column without a fixed width: the narrowest it may get. Columns
   * share the spare room, and when there isn't enough the table scrolls
   * sideways instead of letting cells run into each other.
   */
  minWidth?: number;
  /** Hidden until the table is this wide, e.g. a description on phones. */
  showFrom?: Breakpoint;
  /** Numbers align to the end so their digits line up. */
  align?: "start" | "end";
  /** Extra classes for the header and cells, e.g. more space before the column. */
  className?: string;
  /** The detail behind a cell, shown on hover (an exact date, an email). */
  title?: (row: T) => string | undefined;
};

/* ------------------------------------------------------------------ */
/*  The table                                                          */
/* ------------------------------------------------------------------ */

/** The table's width, once it is on screen. */
function useWidth(ref: React.RefObject<HTMLElement | null>) {
  const [width, setWidth] = React.useState(0);
  React.useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}

/**
 * Rows are 44px plus a hairline. The header is its own tinted band and stays
 * at the top of the page while the rows scroll under it, unless the table is
 * too narrow for its columns and scrolls sideways.
 */
export function DataTable<T>({
  label,
  columns,
  rows,
  getRowId,
  empty,
  footer,
  onRowClick,
  className,
}: {
  /** Names the table for screen readers, e.g. "Payments". */
  label: string;
  /** The visible columns, in order. */
  columns: Column<T>[];
  /** The rows on this page. */
  rows: T[];
  getRowId: (row: T) => string | number;
  /** Shown in the body when there are no rows. */
  empty?: React.ReactNode;
  /** A strip at the foot of the table card. */
  footer?: React.ReactNode;
  /** Called when a row is clicked anywhere outside its own controls, e.g. to open it in a panel. */
  onRowClick?: (row: T) => void;
  className?: string;
}) {
  const card = React.useRef<HTMLDivElement>(null);
  const width = useWidth(card);

  // The table never gets narrower than its columns need; past that it scrolls.
  const shown = columns.filter((column) => !column.showFrom || width >= breakpointPx[column.showFrom]);
  const needed = shown.reduce((sum, column) => sum + (column.width ?? column.minWidth ?? 120), 0);
  const scrolls = width > 0 && needed > width;

  const cellClass = (column: Column<T>, index: number) =>
    cn(
      "px-3",
      column.align === "end" ? "text-right" : "text-left",
      index === 0 && "pl-4 sm:pl-5",
      index === columns.length - 1 && "pr-4",
      column.showFrom && showFromClass[column.showFrom],
      column.className,
    );

  return (
    <div
      ref={card}
      className={cn(
        // clip, not hidden: a hidden box would keep the header from sticking to the page.
        "@container/table overflow-clip rounded-[var(--r-panel,14px)] border border-(--dash-line) bg-(--dash-panel) [--background:var(--dash-panel)]",
        className,
      )}
    >
      <div
        className={cn(
          scrolls &&
            "overflow-x-auto overflow-y-hidden [scrollbar-color:color-mix(in_oklab,var(--foreground)_20%,transparent)_transparent] [scrollbar-width:thin]",
        )}
      >
        <table
          aria-label={label}
          style={scrolls ? { minWidth: needed } : undefined}
          className="w-full table-fixed border-separate border-spacing-0 text-[13.5px]"
        >
          <thead>
            <tr
              className={cn(
                "[&>th]:h-10 [&>th]:border-b [&>th]:border-foreground/[0.08] [&>th]:text-[12.5px] [&>th]:font-medium [&>th]:whitespace-nowrap [&>th]:text-foreground/55",
                // Pinned, the band has to hide the rows passing under it: a tint over the solid page color.
                "[&>th]:bg-background [&>th]:bg-[linear-gradient(color-mix(in_oklab,var(--foreground)_3.5%,transparent),color-mix(in_oklab,var(--foreground)_3.5%,transparent))]",
                !scrolls && "[&>th]:sticky [&>th]:top-0 [&>th]:z-[5]",
              )}
            >
              {columns.map((column, index) => (
                <th key={column.id} scope="col" style={column.width ? { width: column.width } : undefined} className={cellClass(column, index)}>
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={shown.length} className="px-5 py-14 text-center text-foreground/55">
                  {empty}
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr
                  key={getRowId(row)}
                  onClick={
                    onRowClick
                      ? (event) => {
                          // Links, buttons and menus in the row keep their own clicks.
                          if ((event.target as HTMLElement).closest("a, button")) return;
                          onRowClick(row);
                        }
                      : undefined
                  }
                  className={cn(
                    "transition-colors duration-150 hover:bg-foreground/[0.02] [&:not(:last-child)>td]:border-b [&>td]:border-foreground/[0.06]",
                    onRowClick && "cursor-pointer",
                  )}
                >
                  {columns.map((column, index) => (
                    <td
                      key={column.id}
                      title={column.title?.(row)}
                      className={cn("h-11 py-1.5 align-middle leading-5 whitespace-nowrap", column.align === "end" && "tabular-nums", cellClass(column, index))}
                    >
                      {column.cell(row)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {footer ? (
        <div className="flex min-h-12 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-foreground/[0.07] px-4 py-2 text-[13px] text-foreground/55 sm:px-5">
          {footer}
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Status badge                                                       */
/* ------------------------------------------------------------------ */

/**
 * Each tone is one color: the text uses it, the fill is a 12% mix of it.
 * Deep, muted hues that sit on white, each lifted for dark mode.
 */
const badgeTone = {
  /** Done, as expected. */
  success: "[--badge:#2b7a4b] dark:[--badge:#6fcf97]",
  /** Settled and informational, e.g. money sent back. */
  info: "[--badge:#2f68b0] dark:[--badge:#86b4ee]",
  /** Waiting on someone. */
  warning: "[--badge:#a8620f] dark:[--badge:#f2b56b]",
  /** Went wrong. */
  danger: "[--badge:#c23b33] dark:[--badge:#f0716a]",
  /** In progress or unknown. */
  neutral: "[--badge:color-mix(in_oklab,var(--foreground)_65%,transparent)]",
};

/** A status in one shape for every state; the tone and icon tell them apart. */
export function StatusBadge({
  tone,
  icon,
  compact = false,
  children,
}: {
  tone: keyof typeof badgeTone;
  /** A 12px icon, or a spinner while something is in progress. */
  icon?: React.ReactNode;
  /** Only the icon, in a 22px square, for narrow screens. The label stays for screen readers and on hover. */
  compact?: boolean;
  children: string;
}) {
  return (
    <span
      title={compact ? children : undefined}
      className={cn(
        "inline-flex h-[22px] shrink-0 items-center rounded-[6px] text-[12px] leading-none font-medium whitespace-nowrap [&_svg]:size-3 [&_svg]:shrink-0",
        compact ? "w-[22px] justify-center" : "gap-1 pr-2 pl-1.5",
        "bg-[color-mix(in_oklab,var(--badge)_12%,transparent)] text-(--badge)",
        badgeTone[tone],
      )}
    >
      {icon}
      <span className={cn(compact && "sr-only")}>{children}</span>
    </span>
  );
}

/* ------------------------------------------------------------------ */
/*  View tabs                                                          */
/* ------------------------------------------------------------------ */

export type View = { id: string; label: string; count?: number };

/** Saved views with what each one holds: square boxes in a track, and a pill that glides to the open one. */
export function ViewTabs({
  label,
  views,
  value,
  onChange,
  controls,
}: {
  label: string;
  views: View[];
  value: string;
  onChange: (id: string) => void;
  /** The id of the table these views filter. */
  controls?: string;
}) {
  const id = React.useId();
  const refs = React.useRef<(HTMLButtonElement | null)[]>([]);
  return (
    <div
      role="tablist"
      aria-label={label}
      className="inline-flex max-w-full gap-0.5 overflow-x-auto rounded-[var(--r-control,10px)] bg-foreground/[0.05] p-[3px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      onKeyDown={(event) => {
        const index = views.findIndex((view) => view.id === value);
        const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
        if (!step) return;
        event.preventDefault();
        const next = (index + step + views.length) % views.length;
        onChange(views[next].id);
        refs.current[next]?.focus();
      }}
    >
      {views.map((view, i) => {
        const on = view.id === value;
        return (
          <button
            key={view.id}
            ref={(node) => {
              refs.current[i] = node;
            }}
            type="button"
            role="tab"
            aria-selected={on}
            aria-controls={controls}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(view.id)}
            className={cn(
              "relative flex h-8 shrink-0 cursor-pointer items-center rounded-[var(--r-item,8px)] px-3 text-[13.5px] font-medium whitespace-nowrap",
              // Labels change color over the pill's glide, so they never vanish mid-travel.
              "transition-colors duration-300",
              on ? "text-foreground" : "text-foreground/55 hover:text-foreground/85",
              ring,
            )}
          >
            {on ? (
              <motion.span
                layoutId={`${id}-pill`}
                transition={{ type: "spring", bounce: 0, duration: 0.42 }}
                className="absolute inset-0 rounded-[var(--r-item,8px)] bg-(--st-pop) shadow-[0_0_0_1px_rgba(0,0,0,0.06),0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-[0_0_0_1px_rgba(255,255,255,0.08)]"
              />
            ) : null}
            <span className="relative z-10 flex items-center gap-1.5">
              {view.label}
              {view.count === undefined ? null : (
                <span className={cn("tabular-nums transition-colors duration-300", on ? "text-foreground/45" : "text-foreground/35")}>
                  {view.count.toLocaleString("zh-CN")}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
