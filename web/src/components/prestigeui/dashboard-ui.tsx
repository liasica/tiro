import * as React from "react";
import { Menu as MenuIcon, PanelLeft, X } from "lucide-react";
import { LayoutGroup, motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";
import { popShadow, settingsVars } from "@/components/prestigeui/settings-ui";
import {
  AccountMenu,
  RailTip,
  ring,
  sidebarVars,
  thinScroll,
  useRailTip,
  useSidebarShortcut,
  type SidebarIcon,
  type SidebarMenuItem,
  type SidebarUser,
} from "@/components/prestigeui/sidebar-ui";

/*
 * Shared kit for the Dashboard family: panels and the app shell.
 *
 * Adapted from Prestige UI (MIT, see LICENSE in this folder).
 *
 * Corners read three variables, so a block can set its own shape without
 * touching the kit: --r-panel (panels, 14px), --r-control (buttons, menus and
 * fields, 10px), --r-item (rows and pills inside them, 9px) and --r-bar (meters,
 * round by default).
 */

/**
 * The page's surfaces and lines. The page sits lowest, panels are raised above
 * it, and unselected tabs are recessed into the panel. Green and red only ever
 * say "better" and "worse".
 */
export const dashboardVars = cn(
  settingsVars,
  sidebarVars,
  "[--dash-up:#1a7a4c] [--dash-down:#c23b33] dark:[--dash-up:#5cc792] dark:[--dash-down:#f0716a]",
  "dark:[--background:#0a0a0c] [--dash-panel:#ffffff] dark:[--dash-panel:#151518]",
  "[--dash-recess:color-mix(in_oklab,var(--foreground)_2.5%,var(--dash-panel))] dark:[--dash-recess:#0f0f12]",
  "[--dash-line:color-mix(in_oklab,var(--foreground)_10%,transparent)] dark:[--dash-line:rgba(255,255,255,0.13)]",
  "[--dash-line-soft:color-mix(in_oklab,var(--foreground)_7%,transparent)] dark:[--dash-line-soft:rgba(255,255,255,0.08)]",
);

/**
 * A raised panel. It also resets --background, so anything inside that needs
 * the surface color (a ring around a chart dot, a sticky header) gets the panel's.
 */
export const panelSurface =
  "rounded-[var(--r-panel,14px)] border border-(--dash-line) bg-(--dash-panel) [--background:var(--dash-panel)] shadow-[0_1px_2px_rgba(0,0,0,0.035)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_1px_3px_rgba(0,0,0,0.5),0_16px_32px_-20px_rgba(0,0,0,0.9)]";

/* ------------------------------------------------------------------ */
/*  Panels                                                             */
/* ------------------------------------------------------------------ */

/** A flat, hairlined section of the page. */
export function Panel({
  title,
  action,
  className,
  children,
}: {
  title?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    // clip, not hidden: a hidden box can still be scrolled by focus or scrollIntoView.
    <section className={cn("min-w-0 overflow-clip", panelSurface, className)}>
      {title ? (
        <header className="flex min-h-12 items-center justify-between gap-3 border-b border-(--dash-line-soft) px-4 py-2">
          <h2 className="min-w-0 text-[14px] font-medium">{title}</h2>
          {action}
        </header>
      ) : null}
      {children}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/*  Collapsible shell                                                  */
/* ------------------------------------------------------------------ */

export type SidebarNavItem = {
  id: string;
  label: string;
  icon: SidebarIcon;
  /** A small number or word at the end of the row. */
  badge?: React.ReactNode;
  href?: string;
};

export type SidebarNavGroup = {
  id: string;
  /** Names the group. In the collapsed sidebar it becomes a hairline. */
  label?: string;
  items: SidebarNavItem[];
};

export type CollapsibleShellProps = {
  /** The logo alone. */
  mark: React.ReactNode;
  /** The product's name, beside the logo. */
  name: React.ReactNode;
  groups: SidebarNavGroup[];
  /** Items kept at the foot of the sidebar, e.g. Settings. */
  footerItems?: SidebarNavItem[];
  /** The id of the page being shown. */
  active?: string;
  onNavigate?: (item: SidebarNavItem) => void;
  /** How the current page is marked: a soft pill, or a colored bar on the sidebar's edge. */
  indicator?: "pill" | "edge";
  /** Under the logo, e.g. a site switcher. It's told whether the sidebar is collapsed. */
  header?: (collapsed: boolean) => React.ReactNode;
  /** Above the account, e.g. a usage meter. It folds away with the sidebar, for the room. */
  footer?: React.ReactNode;
  user: SidebarUser;
  /** The account menu's items, and controls above them. */
  accountItems: SidebarMenuItem[];
  accountExtra?: React.ReactNode;
  /** Control the sidebar. Left out, it starts open and the person decides. */
  collapsed?: boolean;
  defaultCollapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
  /** Classes for the sidebar itself, e.g. a block's own theme variables. */
  sidebarClassName?: string;
  children: React.ReactNode;
  className?: string;
};

const OPEN_WIDTH = 248;
const COLLAPSED_WIDTH = 60;
/** Names fade before the sidebar narrows, and after it widens. */
const fadeOf = (collapsed: boolean) =>
  collapsed ? "opacity-0 duration-100" : "opacity-100 delay-150 duration-200";

/**
 * One sidebar that folds down to its icons. The icons never move: only the names
 * fade, and each shows on hover while collapsed. It folds with its button or
 * Ctrl+B, fills the screen, and below 900px wide it becomes a drawer.
 */
export function DashboardCollapsibleShell({
  mark,
  name,
  groups,
  footerItems = [],
  active,
  onNavigate,
  indicator = "pill",
  header,
  footer,
  user,
  accountItems,
  accountExtra,
  collapsed: collapsedProp,
  defaultCollapsed = false,
  onCollapsedChange,
  sidebarClassName,
  children,
  className,
}: CollapsibleShellProps) {
  const reduce = useReducedMotion() ?? false;
  const scope = React.useId();
  const [ownCollapsed, setOwnCollapsed] = React.useState(defaultCollapsed);
  const collapsed = collapsedProp ?? ownCollapsed;
  const [drawer, setDrawer] = React.useState(false);
  const frame = React.useRef<HTMLDivElement>(null);
  const panel = React.useRef<HTMLElement>(null);
  const opener = React.useRef<HTMLButtonElement>(null);
  const foldButton = React.useRef<HTMLButtonElement>(null);
  const refocus = React.useRef(false);
  const { tip, show, hide } = useRailTip(collapsed);
  const page = React.useRef<HTMLDivElement>(null);

  // Another page starts from its top.
  React.useLayoutEffect(() => {
    if (page.current) page.current.scrollTop = 0;
  }, [active]);

  const toggle = () => {
    hide();
    const next = !collapsed;
    if (collapsedProp === undefined) setOwnCollapsed(next);
    onCollapsedChange?.(next);
  };
  useSidebarShortcut(() => {
    if ((frame.current?.clientWidth ?? 0) < 900) setDrawer((value) => !value);
    else toggle();
  });

  // The fold button swaps with the logo, so focus follows it across.
  React.useEffect(() => {
    if (!refocus.current) return;
    refocus.current = false;
    foldButton.current?.focus({ preventScroll: true });
  }, [collapsed]);

  // The drawer takes focus when it opens and gives it back when it closes.
  React.useEffect(() => {
    if (!drawer) return;
    panel.current
      ?.querySelector<HTMLElement>("a, button")
      ?.focus({ preventScroll: true });
    const button = opener.current;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDrawer(false);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      button?.focus({ preventScroll: true });
    };
  }, [drawer]);

  /** The sidebar's insides: the same in the wide sidebar and in the drawer. */
  const body = (rail: boolean, inDrawer: boolean) => {
    const fade = fadeOf(rail);
    const hints = (label: string, detail?: string) =>
      rail
        ? {
            onPointerEnter: (event: React.PointerEvent<HTMLElement>) =>
              show(event.currentTarget, label, detail),
            onPointerLeave: hide,
            // Only for keyboard users: a mouse click also moves focus here, and the
            // label would stay up after the pointer leaves.
            onFocus: (event: React.FocusEvent<HTMLElement>) => {
              if (event.currentTarget.matches(":focus-visible")) show(event.currentTarget, label, detail, true);
            },
            onBlur: hide,
          }
        : {};
    const row = (item: SidebarNavItem) => {
      const on = item.id === active;
      const Icon = item.icon;
      return (
        <li key={item.id} className="relative">
          {on ? (
            <motion.span
              layoutId={`${scope}-${inDrawer ? "drawer" : "wide"}-pill`}
              layoutDependency={active}
              transition={{ type: "spring", bounce: 0, duration: reduce ? 0 : 0.3 }}
              className={
                indicator === "edge"
                  ? "absolute top-1 bottom-1 -left-2.5 w-[3px] rounded-r-full bg-(--accent)"
                  : "absolute inset-0 rounded-[var(--r-item,9px)] bg-foreground/[0.07] dark:bg-foreground/[0.1]"
              }
            />
          ) : null}
          <a
            href={item.href ?? "#"}
            aria-label={rail ? item.label : undefined}
            aria-current={on ? "page" : undefined}
            onClick={(event) => {
              if (onNavigate || !item.href) event.preventDefault();
              onNavigate?.(item);
              setDrawer(false);
            }}
            {...hints(item.label)}
            className={cn(
              "relative flex h-9 items-center gap-2.5 overflow-hidden rounded-[var(--r-item,9px)] pr-2.5 pl-3 text-[13.5px] whitespace-nowrap transition-colors duration-150",
              on
                ? "font-medium text-foreground"
                : "text-foreground/65 hover:bg-foreground/[0.045] hover:text-foreground dark:text-foreground/70",
              ring,
            )}
          >
            <Icon
              className={cn("size-4 shrink-0", on && "text-(--accent)")}
              strokeWidth={1.9}
            />
            <span className={cn("min-w-0 flex-1 truncate transition-opacity", fade)}>
              {item.label}
            </span>
            {item.badge !== undefined ? (
              <span
                className={cn(
                  "shrink-0 text-[12px] font-medium text-foreground/60 tabular-nums transition-opacity",
                  fade,
                )}
              >
                {item.badge}
              </span>
            ) : null}
          </a>
        </li>
      );
    };

    return (
      <div className="flex h-full min-w-0 flex-col">
        {/* The logo and name, and the button that folds the sidebar */}
        <div className="flex h-14 shrink-0 items-center px-2.5">
          {rail ? (
            <button
              ref={foldButton}
              type="button"
              aria-label="展开侧边栏"
              aria-expanded={false}
              onClick={() => {
                refocus.current = true;
                toggle();
              }}
              {...hints("展开侧边栏", "Ctrl B")}
              className={cn(
                "group/fold relative grid size-10 shrink-0 cursor-pointer place-items-center rounded-[var(--r-control,10px)] transition-colors duration-150 hover:bg-foreground/[0.06]",
                ring,
              )}
            >
              {/* The logo turns into the expand icon under the pointer */}
              <span className="grid place-items-center transition-opacity duration-150 group-hover/fold:opacity-0 group-focus-visible/fold:opacity-0">
                {mark}
              </span>
              <PanelLeft
                aria-hidden
                className="absolute size-[18px] text-foreground/70 opacity-0 transition-opacity duration-150 group-hover/fold:opacity-100 group-focus-visible/fold:opacity-100"
                strokeWidth={1.8}
              />
            </button>
          ) : (
            <>
              <span className="grid size-10 shrink-0 place-items-center">{mark}</span>
              <span className="min-w-0 flex-1 truncate pl-1 text-[14px] font-semibold tracking-[-0.01em] whitespace-nowrap">
                {name}
              </span>
              <button
                ref={inDrawer ? undefined : foldButton}
                type="button"
                aria-label={inDrawer ? "关闭菜单" : "收起侧边栏"}
                aria-expanded={inDrawer ? undefined : true}
                title={inDrawer ? undefined : "收起侧边栏（Ctrl B）"}
                onClick={() => {
                  if (inDrawer) setDrawer(false);
                  else {
                    refocus.current = true;
                    toggle();
                  }
                }}
                className={cn(
                  "grid size-8 shrink-0 cursor-pointer place-items-center rounded-[var(--r-item,9px)] text-foreground/55 transition-colors duration-150 hover:bg-foreground/[0.06] hover:text-foreground",
                  ring,
                )}
              >
                {inDrawer ? (
                  <X className="size-4" strokeWidth={2} />
                ) : (
                  <PanelLeft className="size-[18px]" strokeWidth={1.8} />
                )}
              </button>
            </>
          )}
        </div>

        {header ? <div className="shrink-0 px-2.5 pb-1">{header(rail)}</div> : null}

        <nav
          aria-label="页面"
          className={cn(
            "min-h-0 flex-1 overflow-x-clip overflow-y-auto px-2.5 pt-1 pb-3 [mask-image:linear-gradient(to_bottom,transparent,black_4px,black_calc(100%-12px),transparent)]",
            // A scrollbar would take width from the rows and push the icons off center.
            rail ? "[scrollbar-width:none] [&::-webkit-scrollbar]:hidden" : thinScroll,
          )}
        >
          {groups.map((group, index) => (
            <section key={group.id} aria-label={group.label}>
              {group.label || index > 0 ? (
                <div className="relative flex h-8 items-end px-3 pb-1">
                  <h3
                    className={cn(
                      "text-[12px] font-medium whitespace-nowrap text-foreground/50 transition-opacity dark:text-foreground/60",
                      fade,
                    )}
                  >
                    {group.label}
                  </h3>
                  <span
                    aria-hidden
                    className={cn(
                      "absolute inset-x-2 top-1/2 h-px bg-(--dash-line-soft) transition-opacity duration-150",
                      rail ? "opacity-100" : "opacity-0",
                    )}
                  />
                </div>
              ) : null}
              <ul className="flex flex-col gap-px">{group.items.map(row)}</ul>
            </section>
          ))}
        </nav>

        {footerItems.length ? (
          <ul className="mx-2.5 flex shrink-0 flex-col gap-px border-t border-(--dash-line-soft) py-2">
            {footerItems.map(row)}
          </ul>
        ) : null}
        {footer ? (
          <div
            aria-hidden={rail || undefined}
            className={cn(
              "grid shrink-0 transition-[grid-template-rows] duration-[320ms] ease-[cubic-bezier(0.65,0,0.35,1)] motion-reduce:transition-none",
              rail ? "grid-rows-[0fr]" : "grid-rows-[1fr]",
            )}
          >
            <div className="min-h-0 overflow-clip">
              <div
                className={cn(
                  "w-[248px] border-t border-(--dash-line-soft) px-2.5 py-2.5 transition-opacity",
                  fade,
                )}
              >
                {footer}
              </div>
            </div>
          </div>
        ) : null}
        <div className="shrink-0 border-t border-(--dash-line-soft) p-2.5">
          <AccountMenu
            user={user}
            items={accountItems}
            extra={accountExtra}
            compact={rail}
            onHover={rail ? (node) => show(node, user.name, user.email) : undefined}
            onLeave={rail ? hide : undefined}
          />
        </div>
      </div>
    );
  };

  return (
    <div
      ref={frame}
      data-sidebar-frame=""
      className={cn(
        "@container relative h-dvh min-h-[560px] w-full overflow-clip bg-background font-sans text-foreground",
        dashboardVars,
        className,
      )}
    >
      <div className="flex h-full flex-col @[900px]:flex-row">
        {/* Wide: the sidebar */}
        <aside
          aria-label="侧边栏"
          style={{ width: collapsed ? COLLAPSED_WIDTH : OPEN_WIDTH }}
          className={cn(
            "hidden shrink-0 overflow-clip bg-(--sb-panel) shadow-[inset_-1px_0_0_var(--dash-line-soft)] transition-[width] duration-[320ms] ease-[cubic-bezier(0.65,0,0.35,1)] motion-reduce:transition-none @[900px]:block",
            sidebarClassName,
          )}
        >
          <LayoutGroup id={`${scope}-wide`}>{body(collapsed, false)}</LayoutGroup>
        </aside>

        {/* Narrow: a bar with a menu button */}
        <header className="flex h-14 shrink-0 items-center gap-2 border-b border-(--dash-line-soft) bg-(--dash-panel) px-3 @[900px]:hidden">
          <button
            ref={opener}
            type="button"
            aria-label="打开菜单"
            aria-expanded={drawer}
            onClick={() => setDrawer(true)}
            className={cn(
              "grid size-9 cursor-pointer place-items-center rounded-[var(--r-control,10px)] transition-colors duration-150 hover:bg-foreground/[0.05]",
              ring,
            )}
          >
            <MenuIcon className="size-[18px]" strokeWidth={1.9} />
          </button>
          <div className="flex min-w-0 items-center gap-2 text-[14px] font-semibold tracking-[-0.01em]">
            {mark}
            <span className="truncate">{name}</span>
          </div>
        </header>

        <div ref={page} className={cn("min-h-0 min-w-0 flex-1 overflow-y-auto", thinScroll)}>
          {children}
        </div>
      </div>

      <RailTip tip={tip} left={COLLAPSED_WIDTH + 6} />

      {/* The drawer */}
      <div
        aria-hidden
        onClick={() => setDrawer(false)}
        className={cn(
          "absolute inset-0 z-40 bg-black/30 transition-opacity duration-300 @[900px]:hidden",
          drawer ? "opacity-100" : "pointer-events-none opacity-0",
        )}
      />
      <aside
        ref={panel}
        inert={!drawer}
        aria-label="菜单"
        style={{ width: OPEN_WIDTH }}
        className={cn(
          "absolute inset-y-0 left-0 z-50 max-w-[86vw] overflow-clip bg-(--sb-panel) transition-transform duration-[350ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none @[900px]:hidden",
          popShadow,
          sidebarClassName,
          drawer ? "translate-x-0" : "-translate-x-[calc(100%+24px)]",
        )}
      >
        <LayoutGroup id={`${scope}-drawer`}>{body(false, true)}</LayoutGroup>
      </aside>
    </div>
  );
}
