import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import type { CompactHeaderProps } from "@/contracts";
import { IconCheck, IconMoon, IconSettings, IconSun } from "@/icons";

const COPY = {
  zh: {
    subtitle: "安装器",
    toLight: "切换为浅色外观",
    toDark: "切换为深色外观",
    langTarget: "English",
    langAction: "Switch to English",
    more: "更多设置",
    menuLabel: "设置菜单",
    reducedMotion: "减少动态效果",
    currentLive: "当前：实时安装",
    currentSim: "当前：模拟预览",
    toSimulated: "切换为模拟预览",
    toLive: "返回实时安装",
    guide: "安装指南",
    about: "关于 Velo",
  },
  en: {
    subtitle: "Installer",
    toLight: "Switch to light appearance",
    toDark: "Switch to dark appearance",
    langTarget: "中文",
    langAction: "Switch to Chinese",
    more: "More settings",
    menuLabel: "Settings menu",
    reducedMotion: "Reduce motion",
    currentLive: "Current: Live install",
    currentSim: "Current: Simulated preview",
    toSimulated: "Switch to simulated preview",
    toLive: "Return to live install",
    guide: "Installation guide",
    about: "About Velo",
  },
} as const;

const ICON_BUTTON_CLASS =
  "flex size-8 items-center justify-center rounded-lg text-text-secondary transition-colors hover:bg-background-secondary-default hover:text-text-primary outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring cursor-pointer";

const MENU_ROW_CLASS =
  "w-full flex items-center justify-between px-2 py-2 text-body-2-regular hover:bg-background-secondary-default text-text-primary outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring cursor-pointer";

export function CompactHeader({
  lang,
  iconUrl,
  dark,
  reducedMotion,
  liveSupported,
  live,
  onToggleDark,
  onToggleLang,
  onToggleMotion,
  onToggleLive,
  onOpenAbout,
  onOpenGuide,
}: CompactHeaderProps) {
  const copy = COPY[lang];
  const [menuOpen, setMenuOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!menuOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      const root = rootRef.current;
      if (root && event.target instanceof Node && !root.contains(event.target)) {
        setMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setMenuOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  const closeMenu = () => setMenuOpen(false);

  const focusMenuItem = (offset: number) => {
    const menu = rootRef.current?.querySelector<HTMLElement>('[role="menu"]');
    if (!menu) return;
    const items = Array.from(
      menu.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]'),
    );
    if (items.length === 0) return;
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    const nextIndex =
      current === -1
        ? offset >= 0
          ? 0
          : items.length - 1
        : (current + offset + items.length) % items.length;
    items[nextIndex]?.focus();
  };

  const handleMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      focusMenuItem(1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      focusMenuItem(-1);
    }
  };

  const themeLabel = dark ? copy.toLight : copy.toDark;

  return (
    <header className="flex h-14 w-full items-center justify-between border-b border-separator-border bg-background-primary-default px-4 text-text-primary">
      <div className="flex items-center gap-3">
        <img src={iconUrl} alt="" className="size-8 rounded-lg" />
        <div className="flex items-baseline gap-2">
          <span className="text-headline-semibold text-text-primary">Velo</span>
          <span className="text-caption-1-regular text-text-secondary">
            {copy.subtitle}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={onToggleDark}
          title={themeLabel}
          aria-label={themeLabel}
          className={ICON_BUTTON_CLASS}
        >
          {dark ? (
            <IconSun className="size-4" aria-hidden />
          ) : (
            <IconMoon className="size-4" aria-hidden />
          )}
        </button>

        <button
          type="button"
          onClick={onToggleLang}
          title={copy.langAction}
          aria-label={copy.langAction}
          className="h-8 px-2 rounded-lg text-caption-1-medium text-text-secondary hover:bg-background-secondary-default hover:text-text-primary outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring cursor-pointer transition-colors"
        >
          {copy.langTarget}
        </button>

        <div
          ref={rootRef}
          className="relative"
          onBlur={(event) => {
            if (
              menuOpen &&
              !event.currentTarget.contains(event.relatedTarget as Node | null)
            ) {
              closeMenu();
            }
          }}
        >
          <button
            ref={triggerRef}
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown" && menuOpen) {
                event.preventDefault();
                focusMenuItem(1);
              }
            }}
            title={copy.more}
            aria-label={copy.more}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-controls={menuOpen ? menuId : undefined}
            className={ICON_BUTTON_CLASS}
          >
            <IconSettings className="size-4" aria-hidden />
          </button>

          {menuOpen && (
            <div
              id={menuId}
              role="menu"
              aria-label={copy.menuLabel}
              onKeyDown={handleMenuKeyDown}
              className="absolute right-0 top-10 w-48 rounded-xl border border-border-button-default bg-background-primary-default p-2 shadow-md z-50"
            >
              {liveSupported && (
                <p className="px-2 pb-2 text-caption-1-regular text-text-secondary">
                  {live ? copy.currentLive : copy.currentSim}
                </p>
              )}

              <button
                type="button"
                role="menuitemcheckbox"
                aria-checked={reducedMotion}
                onClick={onToggleMotion}
                className={MENU_ROW_CLASS} style={{ borderRadius: 4 }}
              >
                <span>{copy.reducedMotion}</span>
                <span
                  aria-hidden="true"
                  className="flex size-4 items-center justify-center"
                >
                  {reducedMotion && (
                    <IconCheck className="size-4 text-text-primary" />
                  )}
                </span>
              </button>

              {liveSupported && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    closeMenu();
                    onToggleLive();
                  }}
                  className={MENU_ROW_CLASS} style={{ borderRadius: 4 }}
                >
                  <span>{live ? copy.toSimulated : copy.toLive}</span>
                </button>
              )}

              <div
                role="separator"
                className="mx-2 my-1 h-px bg-separator-border"
              />

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  closeMenu();
                  onOpenGuide();
                }}
                className={MENU_ROW_CLASS} style={{ borderRadius: 4 }}
              >
                <span>{copy.guide}</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  closeMenu();
                  onOpenAbout();
                }}
                className={MENU_ROW_CLASS} style={{ borderRadius: 4 }}
              >
                <span>{copy.about}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
