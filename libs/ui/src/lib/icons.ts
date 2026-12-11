import {
  AppWindowIcon,
  BlocksIcon,
  BotIcon,
  BoxIcon,
  BrainIcon,
  BugIcon,
  CloudIcon,
  CodeIcon,
  CogIcon,
  CpuIcon,
  DatabaseIcon,
  FactoryIcon,
  FlaskConicalIcon,
  FolderIcon,
  GlobeIcon,
  HammerIcon,
  LayersIcon,
  LayoutDashboardIcon,
  type LucideIcon,
  PaletteIcon,
  PawPrintIcon,
  RocketIcon,
  ServerIcon,
  ShieldIcon,
  ShoppingCartIcon,
  SmartphoneIcon,
  SparklesIcon,
  TerminalIcon,
  WorkflowIcon,
  WrenchIcon,
  ZapIcon,
} from "lucide-react"

/** Curated icon set for workspaces and factories. Keys are stored in data. */
export const icons = {
  paw: PawPrintIcon,
  app: AppWindowIcon,
  globe: GlobeIcon,
  server: ServerIcon,
  database: DatabaseIcon,
  cloud: CloudIcon,
  code: CodeIcon,
  terminal: TerminalIcon,
  palette: PaletteIcon,
  layers: LayersIcon,
  blocks: BlocksIcon,
  box: BoxIcon,
  smartphone: SmartphoneIcon,
  cart: ShoppingCartIcon,
  dashboard: LayoutDashboardIcon,
  shield: ShieldIcon,
  bug: BugIcon,
  flask: FlaskConicalIcon,
  rocket: RocketIcon,
  zap: ZapIcon,
  sparkles: SparklesIcon,
  brain: BrainIcon,
  bot: BotIcon,
  cpu: CpuIcon,
  cog: CogIcon,
  wrench: WrenchIcon,
  hammer: HammerIcon,
  factory: FactoryIcon,
  workflow: WorkflowIcon,
  folder: FolderIcon,
} satisfies Record<string, LucideIcon>

export type IconName = keyof typeof icons

export const iconNames = Object.keys(icons) as IconName[]

/**
 * The ten entity accents a person picks for a workspace, factory or agent.
 * Fixed across themes (they read on light and dark). Also exposed as
 * `--entity-<name>` CSS variables and `bg-entity-<name>` utilities.
 */
export const entityColors = {
  blue: "#3b82f6",
  cyan: "#06b6d4",
  emerald: "#10b981",
  lime: "#84cc16",
  yellow: "#eab308",
  orange: "#f97316",
  red: "#ef4444",
  pink: "#ec4899",
  purple: "#a855f7",
  slate: "#64748b",
} as const

export type EntityColorName = keyof typeof entityColors

/** Accent colors for entity icons, in picker order. */
export const accentColors: string[] = Object.values(entityColors)
