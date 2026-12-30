import { useId, useState } from "react";
import type { ProgressiveOptionsProps } from "@/contracts";
import { RADIUS, TAILWIND_SCALE } from "@/designTokens";
import { Button } from "@/components/base/buttons/button";
import { IconChevronDown } from "@/icons";
import { cx } from "@/utils/cx";

const CSXS_VERSIONS = ["7", "8", "9", "10", "11", "12"] as const;

const COPY = {
  zh: {
    advanced: "高级选项",
    backup: "替换前备份当前版本",
    allowUnsigned: "允许未签名面板（CSXS）",
    csxsLabel: "CSXS",
  },
  en: {
    advanced: "Advanced options",
    backup: "Back up current version before replacing",
    allowUnsigned: "Allow unsigned panels (CSXS)",
    csxsLabel: "CSXS",
  },
} as const;

const CHECKBOX_CLASS =
  "size-4 shrink-0 cursor-pointer accent-blue-600 disabled:cursor-not-allowed disabled:opacity-60";

const CONTROL_STYLE = { borderRadius: RADIUS.control } as const;

export function ProgressiveOptions(props: ProgressiveOptionsProps) {
  const { lang, host, options, onOptionsChange, disabled = false } = props;
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const backupId = useId();
  const cepId = useId();
  const copy = lang === "zh" ? COPY.zh : COPY.en;

  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
        className={cx(
          "flex w-full cursor-pointer items-center justify-between rounded-lg py-2 text-left text-caption-1-medium text-text-secondary transition-colors hover:text-text-primary",
          "outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring",
          "disabled:cursor-not-allowed disabled:opacity-60",
        )}
        style={CONTROL_STYLE}
      >
        <span>{copy.advanced}</span>
        <IconChevronDown
          aria-hidden
          className={cx(
            "size-4 shrink-0 text-text-secondary transition-transform duration-200 motion-reduce:transition-none",
            open && "rotate-180",
          )}
        />
      </button>

      {open ? (
        <div id={panelId} className="pt-2 space-y-3">
          <label
            htmlFor={backupId}
            className={cx(
              "flex items-center gap-2 text-body-2-regular text-text-primary",
              disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer",
            )}
          >
            <input
              id={backupId}
              type="checkbox"
              checked={options.backupBeforeInstall}
              disabled={disabled}
              onChange={(e) => onOptionsChange({ backupBeforeInstall: e.target.checked })}
              className={CHECKBOX_CLASS}
            />
            <span>{copy.backup}</span>
          </label>

          {host.usesCepOptions ? (
            <label
              htmlFor={cepId}
              className={cx(
                "flex items-center gap-2 text-body-2-regular text-text-primary",
                disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer",
              )}
            >
              <input
                id={cepId}
                type="checkbox"
                checked={options.allowUnsignedCep}
                disabled={disabled}
                onChange={(e) => onOptionsChange({ allowUnsignedCep: e.target.checked })}
                className={CHECKBOX_CLASS}
              />
              <span>{copy.allowUnsigned}</span>
            </label>
          ) : null}

          {host.usesCepOptions && options.allowUnsignedCep ? (
            <div className="flex items-center gap-3">
              <span className={cx("w-24 shrink-0", TAILWIND_SCALE.caption)}>
                {copy.csxsLabel}
              </span>
              <div
                role="group"
                aria-label={copy.csxsLabel}
                className="flex flex-wrap items-center gap-1"
              >
                {CSXS_VERSIONS.map((version) => {
                  const active = options.csxsVersion === version;
                  return (
                    <Button
                      key={version}
                      variant="secondary"
                      size="xs"
                      disabled={disabled}
                      aria-pressed={active}
                      onClick={() => onOptionsChange({ csxsVersion: version })}
                      className={cx(
                        "w-8 rounded-lg px-1 tabular-nums",
                        active && "border-border-focus-ring bg-background-secondary-default",
                      )}
                      style={CONTROL_STYLE}
                    >
                      {version}
                    </Button>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
