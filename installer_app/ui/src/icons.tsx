import { useMemo, type ComponentType, type HTMLAttributes } from "react";
import { toSvg, type KubaiIconData } from "kubai-icons";
import {
  Activity,
  Archive,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Bell,
  BookOpen,
  Bug,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  Circle,
  CircleAlert,
  CircleCheck,
  CircleHelp,
  CircleX,
  Clock,
  Copy,
  DatabaseBackup,
  Download,
  ExternalLink,
  FileCheck,
  FileDiff,
  FlaskRound,
  Folder,
  FolderOpen,
  HardDrive,
  History,
  Info,
  KeyRound,
  Languages,
  Layers,
  ListChecks,
  LockKeyhole,
  Monitor,
  Moon,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  RotateCcw,
  ScanLine,
  Settings,
  ShieldAlert,
  ShieldBan,
  ShieldCheck,
  Sliders,
  Spline,
  SquareTerminal,
  Sun,
  Terminal,
  TriangleAlert,
  Waypoints,
  X,
  Zap,
} from "kubai-icons/line";
import { cx } from "@/utils/cx";

/**
 * kubai-icons exports KubaiIconData descriptors (not React components).
 * Adapt each descriptor once with the official `toSvg` helper so BoardUI's
 * `leadingIcon` / `icon` slots receive stable component references.
 * All icons use the monochrome `line` style and inherit semantic text color.
 */
export interface KubaiIconProps extends Omit<HTMLAttributes<HTMLSpanElement>, "children"> {
  "aria-hidden"?: boolean | "true" | "false";
}

type BoundIcon = ComponentType<KubaiIconProps>;

function fromKubai(data: KubaiIconData, strokeWidth = 1.85): BoundIcon {
  const Comp = ({ className, "aria-hidden": ariaHidden, ...rest }: KubaiIconProps) => {
    const markup = useMemo(
      () =>
        toSvg(data, {
          size: "100%",
          strokeWidth,
          className: "block size-full",
          attrs: { "aria-hidden": "true", focusable: "false" },
        }),
      [data],
    );
    return (
      <span
        {...rest}
        aria-hidden={ariaHidden ?? true}
        className={cx("inline-flex size-5 shrink-0 items-center justify-center leading-none", className)}
        dangerouslySetInnerHTML={{ __html: markup }}
      />
    );
  };
  Comp.displayName = `KubaiIcon(${data.name})`;
  return Comp;
}

export const IconActivity = fromKubai(Activity);
export const IconArchive = fromKubai(Archive);
export const IconArrowLeft = fromKubai(ArrowLeft);
export const IconArrowRight = fromKubai(ArrowRight);
export const IconArrowUpRight = fromKubai(ArrowUpRight);
export const IconBell = fromKubai(Bell);
export const IconBookOpen = fromKubai(BookOpen);
export const IconBug = fromKubai(Bug);
export const IconCheck = fromKubai(Check);
export const IconChevronDown = fromKubai(ChevronDown);
export const IconChevronLeft = fromKubai(ChevronLeft);
export const IconChevronRight = fromKubai(ChevronRight);
export const IconChevronsUpDown = fromKubai(ChevronsUpDown);
export const IconCircle = fromKubai(Circle, 1.6);
export const IconCircleAlert = fromKubai(CircleAlert);
export const IconCircleCheck = fromKubai(CircleCheck);
export const IconCircleHelp = fromKubai(CircleHelp);
export const IconCircleX = fromKubai(CircleX);
export const IconClock = fromKubai(Clock);
export const IconCopy = fromKubai(Copy);
export const IconDatabaseBackup = fromKubai(DatabaseBackup);
export const IconDownload = fromKubai(Download);
export const IconExternalLink = fromKubai(ExternalLink);
export const IconFileCheck = fromKubai(FileCheck);
export const IconFileDiff = fromKubai(FileDiff);
export const IconFlaskRound = fromKubai(FlaskRound);
export const IconFolder = fromKubai(Folder);
export const IconFolderOpen = fromKubai(FolderOpen);
export const IconHardDrive = fromKubai(HardDrive);
export const IconHistory = fromKubai(History);
export const IconInfo = fromKubai(Info);
export const IconKeyRound = fromKubai(KeyRound);
export const IconLanguages = fromKubai(Languages);
export const IconLayers = fromKubai(Layers);
export const IconListChecks = fromKubai(ListChecks);
export const IconLockKeyhole = fromKubai(LockKeyhole);
export const IconMonitor = fromKubai(Monitor);
export const IconMoon = fromKubai(Moon);
export const IconPackage = fromKubai(Package);
export const IconPanelLeftClose = fromKubai(PanelLeftClose);
export const IconPanelLeftOpen = fromKubai(PanelLeftOpen);
export const IconPlay = fromKubai(Play);
export const IconRotateCcw = fromKubai(RotateCcw);
export const IconScanLine = fromKubai(ScanLine);
export const IconSettings = fromKubai(Settings);
export const IconShieldAlert = fromKubai(ShieldAlert);
export const IconShieldBan = fromKubai(ShieldBan);
export const IconShieldCheck = fromKubai(ShieldCheck);
export const IconSliders = fromKubai(Sliders);
export const IconSpline = fromKubai(Spline, 2);
export const IconSquareTerminal = fromKubai(SquareTerminal);
export const IconSun = fromKubai(Sun);
export const IconTerminal = fromKubai(Terminal);
export const IconTriangleAlert = fromKubai(TriangleAlert);
export const IconWaypoints = fromKubai(Waypoints);
export const IconX = fromKubai(X);
export const IconZap = fromKubai(Zap);

/* ---------------------------------------------------------------------------
 * Appended exports only — every line above is unchanged.
 * Separate bottom-level imports bring in new kubai-icons descriptors without
 * editing the original import block. All reuse `fromKubai`, so each icon renders
 * a sized `span` wrapper (default `size-5`, overridable via `className`).
 * ------------------------------------------------------------------------- */
import {
  AudioWaveform,
  Blocks,
  ChartSpline,
  CirclePause,
  Component,
  Cube,
  Cube2,
  Gauge,
  Hexagon,
  Orbit,
  Pause,
  Shapes,
  Sparkles,
  Square,
  Waves,
  Workflow,
} from "kubai-icons/line";

export const IconWave = fromKubai(AudioWaveform);
export const IconWaveform = IconWave;
export const IconWaves = fromKubai(Waves);
export const IconCube = fromKubai(Cube);
export const IconCube2 = fromKubai(Cube2);
export const IconBox = fromKubai(Package);
export const IconSquare = fromKubai(Square);
export const IconChartSpline = fromKubai(ChartSpline);
export const IconShapes = fromKubai(Shapes);
export const IconComponent = fromKubai(Component);
export const IconBlocks = fromKubai(Blocks);
export const IconHexagon = fromKubai(Hexagon);
export const IconOrbit = fromKubai(Orbit);
export const IconWorkflow = fromKubai(Workflow);
export const IconSparkles = fromKubai(Sparkles);
export const IconPause = fromKubai(Pause);
export const IconCirclePause = fromKubai(CirclePause);
export const IconGauge = fromKubai(Gauge);
