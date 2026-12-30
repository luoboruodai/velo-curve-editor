import type { HostId, HostStripProps } from "@/contracts";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@/components/base/segmented-control/segmented-control";
import { HostGlyph } from "@/components/AppChrome";

const HOST_LABELS: Record<HostId, string> = {
  afterEffects: "After Effects",
  touchdesigner: "TouchDesigner",
  cavalry: "Cavalry",
  blender: "Blender",
  cinema4d: "Cinema 4D",
};

export function HostStrip({
  lang,
  hosts,
  selected,
  onSelect,
  disabled,
}: HostStripProps) {
  return (
    <div className="px-4 pb-2">
      <SegmentedControl
        selectedKeys={[selected]}
        onSelectionChange={(keys) => {
          if (disabled) return;
          const first = Array.from(keys)[0];
          if (first) onSelect(String(first) as HostId);
        }}
        isDisabled={disabled}
        aria-label={lang === "zh" ? "选择目标宿主" : "Select host application"}
        className="flex w-full items-center gap-1 rounded-xl"
      >
        {hosts.map((host) => {
          const label = HOST_LABELS[host.id] ?? host.name;
          return (
            <SegmentedControlItem
              key={host.id}
              id={host.id}
              isDisabled={disabled}
              className="min-w-0 flex-1 rounded-lg px-2 py-1 outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring"
            >
              <span className="flex items-center justify-center gap-2 whitespace-nowrap">
                <HostGlyph icon={host.icon} className="size-4" />
                <span className="text-body-2-regular">{label}</span>
              </span>
            </SegmentedControlItem>
          );
        })}
      </SegmentedControl>
    </div>
  );
}
