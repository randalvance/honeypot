// @primepaw/ui as window.Primepaw: generated from libs/ui by `pnpm design-system`. Do not edit.
//
// Every export of the library is on window.Primepaw. Components are listed
// with the props they declare; each also takes the props of the element or
// Radix part it renders, named in its "Also takes" line. Compose them the way
// the library does (Select + SelectTrigger + SelectContent + SelectItem, and so
// on); see each card's preview.
import type * as React from "react";

/** An agent's photo, or its initials on its accent color. */
export interface AgentAvatarProps {
  name: string;
  /** Entity accent. The fallback is a gradient from it to 55% black. */
  color?: string;
  /** Photo URL. Without one the avatar shows up to two initials. */
  photo?: string;
  size?: 'sm' | 'md' | 'lg';
  /** Small pulsing `info` dot at the bottom right, for an agent that is working. */
  active?: boolean;
  className?: string;
}
export declare function AgentAvatar(props: AgentAvatarProps): React.ReactElement;

/** The app mark in the sidebar header. There is no logo yet: the `workflow` glyph on a 28px `primary` tile beside the name. */
export interface AppMarkProps {
  name?: string;
  tagline?: string;
  className?: string;
}
export declare function AppMark(props: AppMarkProps): React.ReactElement;

export interface AvatarProps {
  size?: 'sm' | 'lg' | 'default';
  // Also takes the props of: HTMLAttributes.
}
export declare function Avatar(props: AvatarProps): React.ReactElement;

export interface AvatarBadgeProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function AvatarBadge(props: AvatarBadgeProps): React.ReactElement;

export interface AvatarFallbackProps {
  // Also takes the props of: AvatarFallbackProps, HTMLAttributes.
}
export declare function AvatarFallback(props: AvatarFallbackProps): React.ReactElement;

export interface AvatarGroupProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function AvatarGroup(props: AvatarGroupProps): React.ReactElement;

export interface AvatarGroupCountProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function AvatarGroupCount(props: AvatarGroupCountProps): React.ReactElement;

export interface AvatarImageProps {
  // Also takes the props of: AvatarImageProps, HTMLAttributes, ImgHTMLAttributes.
}
export declare function AvatarImage(props: AvatarImageProps): React.ReactElement;

export interface BadgeProps {
  variant?: 'link' | 'default' | 'secondary' | 'destructive' | 'outline' | 'ghost' | null;
  asChild?: boolean;
  // Also takes the props of: HTMLAttributes.
}
export declare function Badge(props: BadgeProps): React.ReactElement;

/** A branch's name as a code chip with the branch icon, and optionally the branch it merges into. */
export interface BranchRefProps {
  /** The branch's name: "fix/flaky-checkout". */
  name: string;
  /** The branch it merges into. Adds "into main". */
  into?: string;
  /** Leave out the branch icon, where one is already next to it. */
  hideIcon?: boolean;
  // Also takes the props of: HTMLAttributes.
}
export declare function BranchRef(props: BranchRefProps): React.ReactElement;

export interface ButtonProps {
  variant?: 'link' | 'default' | 'secondary' | 'destructive' | 'outline' | 'ghost' | null;
  size?: 'sm' | 'lg' | 'default' | 'xs' | 'icon' | 'icon-xs' | 'icon-sm' | 'icon-lg' | null;
  asChild?: boolean;
  // Also takes the props of: ButtonHTMLAttributes, HTMLAttributes.
}
export declare function Button(props: ButtonProps): React.ReactElement;

export interface ButtonGroupProps {
  orientation?: 'horizontal' | 'vertical' | null;
  // Also takes the props of: HTMLAttributes.
}
export declare function ButtonGroup(props: ButtonGroupProps): React.ReactElement;

export interface ButtonGroupSeparatorProps {
  // Also takes the props of: SeparatorProps, HTMLAttributes.
}
export declare function ButtonGroupSeparator(props: ButtonGroupSeparatorProps): React.ReactElement;

export interface ButtonGroupTextProps {
  asChild?: boolean;
  // Also takes the props of: HTMLAttributes.
}
export declare function ButtonGroupText(props: ButtonGroupTextProps): React.ReactElement;

export interface CardProps {
  size?: 'sm' | 'default';
  // Also takes the props of: HTMLAttributes.
}
export declare function Card(props: CardProps): React.ReactElement;

export interface CardActionProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function CardAction(props: CardActionProps): React.ReactElement;

export interface CardContentProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function CardContent(props: CardContentProps): React.ReactElement;

export interface CardDescriptionProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function CardDescription(props: CardDescriptionProps): React.ReactElement;

export interface CardFooterProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function CardFooter(props: CardFooterProps): React.ReactElement;

export interface CardHeaderProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function CardHeader(props: CardHeaderProps): React.ReactElement;

export interface CardTitleProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function CardTitle(props: CardTitleProps): React.ReactElement;

export interface CheckboxProps {
  // Also takes the props of: CheckboxProps, ButtonHTMLAttributes, HTMLAttributes.
}
export declare function Checkbox(props: CheckboxProps): React.ReactElement;

/** The checks on a change, such as a CI run: a count, then a bordered row for each. Renders nothing without checks. */
export interface CheckListProps {
  checks: Check[];
  /** The word before the count. Defaults to "Checks". */
  title?: React.ReactNode;
  // Also takes the props of: HTMLAttributes.
}
export declare function CheckList(props: CheckListProps): React.ReactElement;

/** One check: a status icon, its name, then the status in words and how long it took. Put it in a `CheckList`. */
export interface CheckRowProps {
  name: string;
  status: CheckStatus;
  /** Already formatted: "2m 14s". */
  duration?: string;
  /** Where its log or details are. Makes the name a link. */
  href?: string;
  // Also takes the props of: LiHTMLAttributes, HTMLAttributes.
}
export declare function CheckRow(props: CheckRowProps): React.ReactElement;

export interface CodeBlockProps {
  code: string;
  language: BundledLanguage;
  showLineNumbers?: boolean;
  // Also takes the props of: HTMLAttributes.
}
export declare function CodeBlock(props: CodeBlockProps): React.ReactElement;

export interface CodeBlockActionsProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function CodeBlockActions(props: CodeBlockActionsProps): React.ReactElement;

export interface CodeBlockContainerProps {
  language: string;
  // Also takes the props of: HTMLAttributes.
}
export declare function CodeBlockContainer(props: CodeBlockContainerProps): React.ReactElement;

export interface CodeBlockContentProps {
  code: string;
  language: BundledLanguage;
  showLineNumbers?: boolean;
}
export declare function CodeBlockContent(props: CodeBlockContentProps): React.ReactElement;

export interface CodeBlockCopyButtonProps {
  onCopy?: (React.ClipboardEventHandler<HTMLButtonElement> & (() => void));
  onError?: (React.ReactEventHandler<HTMLButtonElement> & ((error: Error) => void));
  variant?: 'link' | 'default' | 'secondary' | 'destructive' | 'outline' | 'ghost' | null;
  size?: 'sm' | 'lg' | 'default' | 'xs' | 'icon' | 'icon-xs' | 'icon-sm' | 'icon-lg' | null;
  asChild?: boolean;
  timeout?: number;
  // Also takes the props of: ButtonHTMLAttributes, HTMLAttributes.
}
export declare function CodeBlockCopyButton(props: CodeBlockCopyButtonProps): React.ReactElement;

export interface CodeBlockFilenameProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function CodeBlockFilename(props: CodeBlockFilenameProps): React.ReactElement;

export interface CodeBlockHeaderProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function CodeBlockHeader(props: CodeBlockHeaderProps): React.ReactElement;

export interface CodeBlockLanguageSelectorProps {
  // Also takes the props of: SelectSharedProps.
}
export declare function CodeBlockLanguageSelector(props: CodeBlockLanguageSelectorProps): React.ReactElement;

export interface CodeBlockLanguageSelectorContentProps {
  // Also takes the props of: SelectContentProps, SelectContentImplProps, HTMLAttributes, PopperContentProps.
}
export declare function CodeBlockLanguageSelectorContent(props: CodeBlockLanguageSelectorContentProps): React.ReactElement;

export interface CodeBlockLanguageSelectorItemProps {
  // Also takes the props of: SelectItemProps, HTMLAttributes.
}
export declare function CodeBlockLanguageSelectorItem(props: CodeBlockLanguageSelectorItemProps): React.ReactElement;

export interface CodeBlockLanguageSelectorTriggerProps {
  size?: 'sm' | 'default';
  // Also takes the props of: ButtonHTMLAttributes, HTMLAttributes.
}
export declare function CodeBlockLanguageSelectorTrigger(props: CodeBlockLanguageSelectorTriggerProps): React.ReactElement;

export interface CodeBlockLanguageSelectorValueProps {
  // Also takes the props of: SelectValueProps, HTMLAttributes.
}
export declare function CodeBlockLanguageSelectorValue(props: CodeBlockLanguageSelectorValueProps): React.ReactElement;

export interface CodeBlockTitleProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function CodeBlockTitle(props: CodeBlockTitleProps): React.ReactElement;

export interface CollapsibleProps {
  // Also takes the props of: CollapsibleProps, HTMLAttributes.
}
export declare function Collapsible(props: CollapsibleProps): React.ReactElement;

export interface CollapsibleContentProps {
  // Also takes the props of: CollapsibleContentProps, HTMLAttributes.
}
export declare function CollapsibleContent(props: CollapsibleContentProps): React.ReactElement;

export interface CollapsibleTriggerProps {
  // Also takes the props of: ButtonHTMLAttributes, HTMLAttributes.
}
export declare function CollapsibleTrigger(props: CollapsibleTriggerProps): React.ReactElement;

export interface CommandProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function Command(props: CommandProps): React.ReactElement;

export interface CommandDialogProps {
  title?: string;
  description?: string;
  className?: string;
  showCloseButton?: boolean;
  // Also takes the props of: DialogProps.
}
export declare function CommandDialog(props: CommandDialogProps): React.ReactElement;

export interface CommandEmptyProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function CommandEmpty(props: CommandEmptyProps): React.ReactElement;

export interface CommandGroupProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function CommandGroup(props: CommandGroupProps): React.ReactElement;

export interface CommandInputProps {
  // Also takes the props of: InputHTMLAttributes, HTMLAttributes.
}
export declare function CommandInput(props: CommandInputProps): React.ReactElement;

export interface CommandItemProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function CommandItem(props: CommandItemProps): React.ReactElement;

export interface CommandListProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function CommandList(props: CommandListProps): React.ReactElement;

export interface CommandSeparatorProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function CommandSeparator(props: CommandSeparatorProps): React.ReactElement;

export interface CommandShortcutProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function CommandShortcut(props: CommandShortcutProps): React.ReactElement;

export interface ContextMenuProps {
  // Also takes the props of: ContextMenuProps.
}
export declare function ContextMenu(props: ContextMenuProps): React.ReactElement;

export interface ContextMenuCheckboxItemProps {
  inset?: boolean;
  // Also takes the props of: HTMLAttributes, MenuItemProps, MenuItemImplProps, MenuCheckboxItemProps.
}
export declare function ContextMenuCheckboxItem(props: ContextMenuCheckboxItemProps): React.ReactElement;

export interface ContextMenuContentProps {
  side?: 'top' | 'right' | 'bottom' | 'left';
  // Also takes the props of: HTMLAttributes, PopperContentProps, MenuContentProps, MenuContentImplProps.
}
export declare function ContextMenuContent(props: ContextMenuContentProps): React.ReactElement;

export interface ContextMenuGroupProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function ContextMenuGroup(props: ContextMenuGroupProps): React.ReactElement;

export interface ContextMenuItemProps {
  inset?: boolean;
  variant?: 'default' | 'destructive';
  // Also takes the props of: HTMLAttributes, MenuItemProps, MenuItemImplProps.
}
export declare function ContextMenuItem(props: ContextMenuItemProps): React.ReactElement;

export interface ContextMenuLabelProps {
  inset?: boolean;
  // Also takes the props of: HTMLAttributes.
}
export declare function ContextMenuLabel(props: ContextMenuLabelProps): React.ReactElement;

export interface ContextMenuPortalProps {
  // Also takes the props of: MenuPortalProps.
}
export declare function ContextMenuPortal(props: ContextMenuPortalProps): React.ReactElement;

export interface ContextMenuRadioGroupProps {
  // Also takes the props of: HTMLAttributes, MenuRadioGroupProps.
}
export declare function ContextMenuRadioGroup(props: ContextMenuRadioGroupProps): React.ReactElement;

export interface ContextMenuRadioItemProps {
  inset?: boolean;
  // Also takes the props of: HTMLAttributes, MenuItemProps, MenuItemImplProps, MenuRadioItemProps.
}
export declare function ContextMenuRadioItem(props: ContextMenuRadioItemProps): React.ReactElement;

export interface ContextMenuSeparatorProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function ContextMenuSeparator(props: ContextMenuSeparatorProps): React.ReactElement;

export interface ContextMenuShortcutProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function ContextMenuShortcut(props: ContextMenuShortcutProps): React.ReactElement;

export interface ContextMenuSubProps {
  // Also takes the props of: ContextMenuSubProps.
}
export declare function ContextMenuSub(props: ContextMenuSubProps): React.ReactElement;

export interface ContextMenuSubContentProps {
  // Also takes the props of: HTMLAttributes, PopperContentProps, MenuSubContentProps, MenuContentImplProps.
}
export declare function ContextMenuSubContent(props: ContextMenuSubContentProps): React.ReactElement;

export interface ContextMenuSubTriggerProps {
  inset?: boolean;
  // Also takes the props of: HTMLAttributes, MenuItemImplProps.
}
export declare function ContextMenuSubTrigger(props: ContextMenuSubTriggerProps): React.ReactElement;

export interface ContextMenuTriggerProps {
  // Also takes the props of: ContextMenuTriggerProps, HTMLAttributes.
}
export declare function ContextMenuTrigger(props: ContextMenuTriggerProps): React.ReactElement;

export interface ConversationProps {
  // Also takes the props of: StickToBottomProps, HTMLAttributes, StickToBottomOptions.
}
export declare function Conversation(props: ConversationProps): React.ReactElement;

export interface ConversationContentProps {
  // Also takes the props of: ContentProps, HTMLAttributes.
}
export declare function ConversationContent(props: ConversationContentProps): React.ReactElement;

export interface ConversationDownloadProps {
  asChild?: boolean;
  variant?: 'link' | 'default' | 'secondary' | 'destructive' | 'outline' | 'ghost' | null;
  size?: 'sm' | 'lg' | 'default' | 'xs' | 'icon' | 'icon-xs' | 'icon-sm' | 'icon-lg' | null;
  messages: UIMessage<unknown, UIDataTypes, UITools>[];
  filename?: string;
  formatMessage?: ((message: UIMessage, index: number) => string);
  // Also takes the props of: ButtonHTMLAttributes, HTMLAttributes.
}
export declare function ConversationDownload(props: ConversationDownloadProps): React.ReactElement;

export interface ConversationEmptyStateProps {
  title?: string;
  description?: string;
  icon?: React.ReactNode;
  // Also takes the props of: HTMLAttributes.
}
export declare function ConversationEmptyState(props: ConversationEmptyStateProps): React.ReactElement;

export interface ConversationScrollButtonProps {
  variant?: 'link' | 'default' | 'secondary' | 'destructive' | 'outline' | 'ghost' | null;
  size?: 'sm' | 'lg' | 'default' | 'xs' | 'icon' | 'icon-xs' | 'icon-sm' | 'icon-lg' | null;
  asChild?: boolean;
  // Also takes the props of: ButtonHTMLAttributes, HTMLAttributes.
}
export declare function ConversationScrollButton(props: ConversationScrollButtonProps): React.ReactElement;

export interface DialogProps {
  // Also takes the props of: DialogProps.
}
export declare function Dialog(props: DialogProps): React.ReactElement;

export interface DialogCloseProps {
  // Also takes the props of: ButtonHTMLAttributes, HTMLAttributes.
}
export declare function DialogClose(props: DialogCloseProps): React.ReactElement;

export interface DialogContentProps {
  showCloseButton?: boolean;
  // Also takes the props of: DialogContentProps, HTMLAttributes, DialogContentImplProps, DismissableLayerProps.
}
export declare function DialogContent(props: DialogContentProps): React.ReactElement;

export interface DialogDescriptionProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function DialogDescription(props: DialogDescriptionProps): React.ReactElement;

export interface DialogFooterProps {
  showCloseButton?: boolean;
  // Also takes the props of: HTMLAttributes.
}
export declare function DialogFooter(props: DialogFooterProps): React.ReactElement;

export interface DialogHeaderProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function DialogHeader(props: DialogHeaderProps): React.ReactElement;

export interface DialogOverlayProps {
  // Also takes the props of: DialogOverlayProps, HTMLAttributes.
}
export declare function DialogOverlay(props: DialogOverlayProps): React.ReactElement;

export interface DialogPortalProps {
  // Also takes the props of: DialogPortalProps.
}
export declare function DialogPortal(props: DialogPortalProps): React.ReactElement;

export interface DialogTitleProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function DialogTitle(props: DialogTitleProps): React.ReactElement;

export interface DialogTriggerProps {
  // Also takes the props of: ButtonHTMLAttributes, HTMLAttributes.
}
export declare function DialogTrigger(props: DialogTriggerProps): React.ReactElement;

/** The size of a change: lines added and removed, as `+14 −9`. A side with nothing is left out, unless both are. */
export interface DiffStatProps {
  /** Lines added. */
  additions: number;
  /** Lines removed. */
  deletions: number;
  // Also takes the props of: HTMLAttributes.
}
export declare function DiffStat(props: DiffStatProps): React.ReactElement;

/** Read-only view of what changed in one file: unified or side by side, with unchanged stretches folded away. */
export interface DiffViewProps {
  /** The path as segments from its root: `["web", "e2e", "checkout.spec.ts"]`. The last one is the file. */
  path: string[];
  /** For a renamed file: the path it had before, as one string. */
  previousPath?: string;
  change?: DiffChange;
  /** What is being compared, in a few words: "Working tree vs HEAD". */
  comparison?: React.ReactNode;
  /** A short note that the diff changed while open: "Tester updated this 8s ago". It is announced. */
  note?: React.ReactNode;
  /** Controls at the end of the bar: a "View file" button, a "…" menu. */
  actions?: React.ReactNode;
  state?: 'loading' | 'ready' | 'error';
  /** What went wrong, when `state` is `error`. */
  error?: string;
  onRetry?: (() => void);
  content?: DiffViewContent;
  /** `unified`: one column, removed and added lines interleaved. `split`: before on the left, after on the right. */
  layout?: DiffLayout;
  /** Called by the Unified and Split switch. Without it the view keeps its own layout. */
  onLayoutChange?: ((layout: DiffLayout) => void);
  /** Called by "Load anyway" on a large diff. */
  onLoadLarge?: (() => void);
  // Also takes the props of: HTMLAttributes.
}
export declare function DiffView(props: DiffViewProps): React.ReactElement;

export interface DropdownMenuProps {
  // Also takes the props of: DropdownMenuProps.
}
export declare function DropdownMenu(props: DropdownMenuProps): React.ReactElement;

export interface DropdownMenuCheckboxItemProps {
  inset?: boolean;
  // Also takes the props of: HTMLAttributes, MenuItemProps, MenuItemImplProps, MenuCheckboxItemProps.
}
export declare function DropdownMenuCheckboxItem(props: DropdownMenuCheckboxItemProps): React.ReactElement;

export interface DropdownMenuContentProps {
  // Also takes the props of: HTMLAttributes, PopperContentProps, MenuContentProps, MenuContentImplProps.
}
export declare function DropdownMenuContent(props: DropdownMenuContentProps): React.ReactElement;

export interface DropdownMenuGroupProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function DropdownMenuGroup(props: DropdownMenuGroupProps): React.ReactElement;

export interface DropdownMenuItemProps {
  inset?: boolean;
  variant?: 'default' | 'destructive';
  // Also takes the props of: HTMLAttributes, MenuItemProps, MenuItemImplProps.
}
export declare function DropdownMenuItem(props: DropdownMenuItemProps): React.ReactElement;

export interface DropdownMenuLabelProps {
  inset?: boolean;
  // Also takes the props of: HTMLAttributes.
}
export declare function DropdownMenuLabel(props: DropdownMenuLabelProps): React.ReactElement;

export interface DropdownMenuPortalProps {
  // Also takes the props of: MenuPortalProps.
}
export declare function DropdownMenuPortal(props: DropdownMenuPortalProps): React.ReactElement;

export interface DropdownMenuRadioGroupProps {
  // Also takes the props of: HTMLAttributes, MenuRadioGroupProps.
}
export declare function DropdownMenuRadioGroup(props: DropdownMenuRadioGroupProps): React.ReactElement;

export interface DropdownMenuRadioItemProps {
  inset?: boolean;
  // Also takes the props of: HTMLAttributes, MenuItemProps, MenuItemImplProps, MenuRadioItemProps.
}
export declare function DropdownMenuRadioItem(props: DropdownMenuRadioItemProps): React.ReactElement;

export interface DropdownMenuSeparatorProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function DropdownMenuSeparator(props: DropdownMenuSeparatorProps): React.ReactElement;

export interface DropdownMenuShortcutProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function DropdownMenuShortcut(props: DropdownMenuShortcutProps): React.ReactElement;

export interface DropdownMenuSubProps {
  // Also takes the props of: DropdownMenuSubProps.
}
export declare function DropdownMenuSub(props: DropdownMenuSubProps): React.ReactElement;

export interface DropdownMenuSubContentProps {
  // Also takes the props of: HTMLAttributes, PopperContentProps, MenuSubContentProps, MenuContentImplProps.
}
export declare function DropdownMenuSubContent(props: DropdownMenuSubContentProps): React.ReactElement;

export interface DropdownMenuSubTriggerProps {
  inset?: boolean;
  // Also takes the props of: HTMLAttributes, MenuItemImplProps.
}
export declare function DropdownMenuSubTrigger(props: DropdownMenuSubTriggerProps): React.ReactElement;

export interface DropdownMenuTriggerProps {
  // Also takes the props of: ButtonHTMLAttributes, HTMLAttributes.
}
export declare function DropdownMenuTrigger(props: DropdownMenuTriggerProps): React.ReactElement;

export interface EmptyProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function Empty(props: EmptyProps): React.ReactElement;

export interface EmptyContentProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function EmptyContent(props: EmptyContentProps): React.ReactElement;

export interface EmptyDescriptionProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function EmptyDescription(props: EmptyDescriptionProps): React.ReactElement;

export interface EmptyHeaderProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function EmptyHeader(props: EmptyHeaderProps): React.ReactElement;

export interface EmptyMediaProps {
  variant?: 'default' | 'icon' | null;
  // Also takes the props of: HTMLAttributes.
}
export declare function EmptyMedia(props: EmptyMediaProps): React.ReactElement;

export interface EmptyTitleProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function EmptyTitle(props: EmptyTitleProps): React.ReactElement;

/** A tinted rounded square with a Lucide glyph. Used for workspaces and factories. */
export interface EntityIconProps {
  icon: 'code' | (string & {}) | 'paw' | 'app' | 'globe' | 'server' | 'database' | 'cloud' | 'terminal' | 'palette' | 'layers' | 'blocks' | 'box' | 'smartphone' | 'cart' | 'dashboard' | 'shield' | 'bug' | 'flask' | 'rocket' | 'zap' | 'sparkles' | 'brain' | 'bot' | 'cpu' | 'cog' | 'wrench' | 'hammer' | 'factory' | 'workflow' | 'folder';
  /** One of the entity accents (`entityColors`), or any CSS color. */
  color: string;
  size?: 'sm' | 'md' | 'lg';
  /** Disabled factory: 50% opacity and grayscale. */
  muted?: boolean;
  className?: string;
}
export declare function EntityIcon(props: EntityIconProps): React.ReactElement;

/** The small muted label above a field inside a Section. */
export interface FieldLabelProps {
  htmlFor?: string;
  children: React.ReactNode;
  className?: string;
}
export declare function FieldLabel(props: FieldLabelProps): React.ReactElement;

/** The letter and colour that mark a changed file, with the word for assistive technology. */
export interface FileChangeMarkProps {
  change: FileChange;
  className?: string;
}
export declare function FileChangeMark(props: FileChangeMarkProps): React.ReactElement;

/** A folder tree for looking around a set of files: folders open in place and can load their entries late, changed files are marked, and each row has a menu of actions. It doesn't scroll by itself; put it in a scrolling container. */
export interface FileTreeProps {
  nodes: FileTreeNode[];
  /** Ids of the folders that are open. */
  expanded: string[];
  /** A folder was opened or closed. Read its entries here if they aren't known yet. */
  onToggle: (node: FileTreeNode, open: boolean) => void;
  /** The file to highlight: the one being shown elsewhere. */
  activeId?: string;
  /** A file was chosen. `preview` is a look (a click, or Space); `keep` means it should stay open (a double-click, or Enter). */
  onOpen?: ((node: FileTreeNode, how: 'preview' | 'keep') => void);
  /** Retry reading a folder that failed. */
  onRetry?: ((node: FileTreeNode) => void);
  /** The actions for a file or folder: its right-click menu, and its "…" button. */
  actions?: ((node: FileTreeNode) => MenuAction[]);
  /** Defines a string value that labels the current element. */
  "aria-label": string;
  // Also takes the props of: HTMLAttributes.
}
export declare function FileTree(props: FileTreeProps): React.ReactElement;

/** The icon for a file, picked from its name: code, data, text, image, font and so on. */
export interface FileTypeGlyphProps {
  /** The file's name or path. Only the name's ending is used. */
  name: string;
  // Also takes the props of: LucideProps, SVGAttributes.
}
export declare function FileTypeGlyph(props: FileTypeGlyphProps): React.ReactElement;

/** Read-only view of one file: where it is, whether it changed, and its contents. */
export interface FileViewProps {
  /** The path as segments from its root: `["web", "e2e", "checkout.spec.ts"]`. The last one is the file. */
  path: string[];
  change?: FileChange;
  /** A short note that the file changed while open: "Tester updated this 8s ago". It is announced. */
  note?: React.ReactNode;
  /** Controls at the end of the bar: an "Open in VS Code" button, a "…" menu. */
  actions?: React.ReactNode;
  /** `deleted`: the file went away while it was open. */
  state?: 'loading' | 'deleted' | 'ready' | 'error';
  /** What went wrong, when `state` is `error`. */
  error?: string;
  onRetry?: (() => void);
  content?: FileViewContent;
  /** The file's size, already formatted: "2.1 KB". */
  size?: string;
  /** Shown when there is no preview, as the one thing left to do with the file. */
  onCopyPath?: (() => void);
  // Also takes the props of: HTMLAttributes.
}
export declare function FileView(props: FileViewProps): React.ReactElement;

export interface HoverCardProps {
  // Also takes the props of: HoverCardProps.
}
export declare function HoverCard(props: HoverCardProps): React.ReactElement;

export interface HoverCardContentProps {
  // Also takes the props of: HoverCardContentProps, HoverCardContentImplProps, HTMLAttributes, PopperContentProps.
}
export declare function HoverCardContent(props: HoverCardContentProps): React.ReactElement;

export interface HoverCardTriggerProps {
  // Also takes the props of: HTMLAttributes, AnchorHTMLAttributes.
}
export declare function HoverCardTrigger(props: HoverCardTriggerProps): React.ReactElement;

/** One of the 30 curated Lucide glyphs a person can pick for a workspace or factory. For any other icon, import it from `lucide-react` directly. */
export interface IconProps {
  /** A key from the curated set (`iconNames`). Unknown names fall back to `folder`. */
  name: 'code' | (string & {}) | 'paw' | 'app' | 'globe' | 'server' | 'database' | 'cloud' | 'terminal' | 'palette' | 'layers' | 'blocks' | 'box' | 'smartphone' | 'cart' | 'dashboard' | 'shield' | 'bug' | 'flask' | 'rocket' | 'zap' | 'sparkles' | 'brain' | 'bot' | 'cpu' | 'cog' | 'wrench' | 'hammer' | 'factory' | 'workflow' | 'folder';
  /** Accessible name. Without one the icon is decorative (`aria-hidden`). */
  label?: string;
  // Also takes the props of: SVGAttributes, LucideProps.
}
export declare function Icon(props: IconProps): React.ReactElement;

/** Click the icon to choose a glyph and accent color. */
export interface IconPickerProps {
  icon: 'code' | 'paw' | 'app' | 'globe' | 'server' | 'database' | 'cloud' | 'terminal' | 'palette' | 'layers' | 'blocks' | 'box' | 'smartphone' | 'cart' | 'dashboard' | 'shield' | 'bug' | 'flask' | 'rocket' | 'zap' | 'sparkles' | 'brain' | 'bot' | 'cpu' | 'cog' | 'wrench' | 'hammer' | 'factory' | 'workflow' | 'folder';
  color: string;
  onChange: (next: { icon: IconName; color: string; }) => void;
  size?: 'sm' | 'md' | 'lg';
}
export declare function IconPicker(props: IconPickerProps): React.ReactElement;

export interface InputProps {
  // Also takes the props of: InputHTMLAttributes, HTMLAttributes.
}
export declare function Input(props: InputProps): React.ReactElement;

export interface InputGroupProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function InputGroup(props: InputGroupProps): React.ReactElement;

export interface InputGroupAddonProps {
  align?: 'inline-start' | 'inline-end' | 'block-start' | 'block-end' | null;
  // Also takes the props of: HTMLAttributes.
}
export declare function InputGroupAddon(props: InputGroupAddonProps): React.ReactElement;

export interface InputGroupButtonProps {
  asChild?: boolean;
  variant?: 'link' | 'default' | 'secondary' | 'destructive' | 'outline' | 'ghost' | null;
  size?: 'sm' | 'xs' | 'icon-xs' | 'icon-sm' | null;
  // Also takes the props of: ButtonHTMLAttributes, HTMLAttributes.
}
export declare function InputGroupButton(props: InputGroupButtonProps): React.ReactElement;

export interface InputGroupInputProps {
  // Also takes the props of: InputHTMLAttributes, HTMLAttributes.
}
export declare function InputGroupInput(props: InputGroupInputProps): React.ReactElement;

export interface InputGroupTextProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function InputGroupText(props: InputGroupTextProps): React.ReactElement;

export interface InputGroupTextareaProps {
  // Also takes the props of: TextareaHTMLAttributes, HTMLAttributes.
}
export declare function InputGroupTextarea(props: InputGroupTextareaProps): React.ReactElement;

/** "Add card" button that turns into a one-line form. */
export interface KanbanAddCardProps {
  onAdd: (title: string) => void;
  placeholder?: string;
}
export declare function KanbanAddCard(props: KanbanAddCardProps): React.ReactElement;

/** One card on a factory board. Spread drag handlers onto it; it is `draggable` by default. */
export interface KanbanCardProps {
  title: React.ReactNode;
  labels?: string[];
  /** Tracker id, shown in mono: `PAW-84`, `#1436`. */
  ticket?: string;
  /** Relative time, already formatted: "2m", "3h". */
  updated?: string;
  agent?: { name: string; color?: string; photo?: string; };
  /** The agent is working on this card: `info` left edge and a pulsing dot on the avatar. */
  active?: boolean;
  /** In the Merge column: a `success` check. */
  ready?: boolean;
  /** Being dragged: 40% opacity. */
  dragging?: boolean;
  /** The agent is stopped on a person: `warning` left edge and a "Needs you" link to the request. Give `href` or `onClick` to open it. */
  needsYou?: { icon?: React.ReactNode; label?: string; href?: string; onClick?: React.MouseEventHandler<HTMLAnchorElement>; };
  /** A person stopped the task. Agents leave the card alone until it is moved. */
  stopped?: boolean;
  /** Ringed, to point at the card after arriving from somewhere else. */
  highlighted?: boolean;
  // Also takes the props of: HTMLAttributes.
}
export declare function KanbanCard(props: KanbanCardProps): React.ReactElement;

/** A column on a factory board (Todo → Plan → Implement → Review → Test → Merge). */
export interface KanbanColumnProps {
  title: string;
  icon?: LucideIcon;
  /** Card count badge. Defaults to the number of children. */
  count?: number;
  /** Short explanation shown in a tooltip on the "?" after the count. */
  hint?: React.ReactNode;
  /** Highlight while a card is dragged over. */
  dropTarget?: boolean;
  /** Shown when there are no cards. */
  emptyText?: string;
  /** Footer slot, usually `KanbanAddCard`. */
  footer?: React.ReactNode;
  // Also takes the props of: HTMLAttributes.
}
export declare function KanbanColumn(props: KanbanColumnProps): React.ReactElement;

export interface KbdProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function Kbd(props: KbdProps): React.ReactElement;

export interface KbdGroupProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function KbdGroup(props: KbdGroupProps): React.ReactElement;

export interface LabelProps {
  // Also takes the props of: LabelHTMLAttributes, HTMLAttributes.
}
export declare function Label(props: LabelProps): React.ReactElement;

export interface LocalReferencedSourcesContextProps {
  // Also takes the props of: ProviderProps.
}
export declare function LocalReferencedSourcesContext(props: LocalReferencedSourcesContextProps): React.ReactElement;

/** Renders a list of actions as the items of a dropdown or context menu. */
export interface MenuActionItemsProps {
  actions: MenuAction[];
  /** Which menu the items go in: a `DropdownMenuContent` or a `ContextMenuContent`. */
  menu: 'dropdown' | 'context';
}
export declare function MenuActionItems(props: MenuActionItemsProps): React.ReactElement;

export interface MessageProps {
  from: 'system' | 'user' | 'assistant';
  // Also takes the props of: HTMLAttributes.
}
export declare function Message(props: MessageProps): React.ReactElement;

export interface MessageActionProps {
  variant?: 'link' | 'default' | 'secondary' | 'destructive' | 'outline' | 'ghost' | null;
  size?: 'sm' | 'lg' | 'default' | 'xs' | 'icon' | 'icon-xs' | 'icon-sm' | 'icon-lg' | null;
  asChild?: boolean;
  tooltip?: string;
  label?: string;
  // Also takes the props of: ButtonHTMLAttributes, HTMLAttributes.
}
export declare function MessageAction(props: MessageActionProps): React.ReactElement;

export interface MessageActionsProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function MessageActions(props: MessageActionsProps): React.ReactElement;

export interface MessageBranchProps {
  defaultBranch?: number;
  onBranchChange?: ((branchIndex: number) => void);
  // Also takes the props of: HTMLAttributes.
}
export declare function MessageBranch(props: MessageBranchProps): React.ReactElement;

export interface MessageBranchContentProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function MessageBranchContent(props: MessageBranchContentProps): React.ReactElement;

export interface MessageBranchNextProps {
  variant?: 'link' | 'default' | 'secondary' | 'destructive' | 'outline' | 'ghost' | null;
  size?: 'sm' | 'lg' | 'default' | 'xs' | 'icon' | 'icon-xs' | 'icon-sm' | 'icon-lg' | null;
  asChild?: boolean;
  // Also takes the props of: ButtonHTMLAttributes, HTMLAttributes.
}
export declare function MessageBranchNext(props: MessageBranchNextProps): React.ReactElement;

export interface MessageBranchPageProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function MessageBranchPage(props: MessageBranchPageProps): React.ReactElement;

export interface MessageBranchPreviousProps {
  variant?: 'link' | 'default' | 'secondary' | 'destructive' | 'outline' | 'ghost' | null;
  size?: 'sm' | 'lg' | 'default' | 'xs' | 'icon' | 'icon-xs' | 'icon-sm' | 'icon-lg' | null;
  asChild?: boolean;
  // Also takes the props of: ButtonHTMLAttributes, HTMLAttributes.
}
export declare function MessageBranchPrevious(props: MessageBranchPreviousProps): React.ReactElement;

export interface MessageBranchSelectorProps {
  orientation?: 'horizontal' | 'vertical' | null;
  // Also takes the props of: HTMLAttributes.
}
export declare function MessageBranchSelector(props: MessageBranchSelectorProps): React.ReactElement;

export interface MessageContentProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function MessageContent(props: MessageContentProps): React.ReactElement;

export interface MessageResponseProps {
  /** Shift the Markdown's heading levels for assistive technology, for a document shown inside a page: with 2, `#` is announced as a level-3 heading. The headings look the same. */
  headingOffset?: number;
  /** Draw an inline code span yourself: a file path as a link, say. Called with the span's text; return nothing to leave it as it is. Code blocks aren't offered. Keep the function's identity stable, or the Markdown re-renders. */
  inlineCode?: ((text: string) => ReactNode);
  // Also takes the props of: Options.
}
export declare function MessageResponse(props: MessageResponseProps): React.ReactElement;

export interface MessageToolbarProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function MessageToolbar(props: MessageToolbarProps): React.ReactElement;

export interface NativeSelectProps {
  size?: 'sm' | 'default';
  // Also takes the props of: SelectHTMLAttributes, HTMLAttributes.
}
export declare function NativeSelect(props: NativeSelectProps): React.ReactElement;

export interface NativeSelectOptGroupProps {
  // Also takes the props of: OptgroupHTMLAttributes, HTMLAttributes.
}
export declare function NativeSelectOptGroup(props: NativeSelectOptGroupProps): React.ReactElement;

export interface NativeSelectOptionProps {
  // Also takes the props of: OptionHTMLAttributes, HTMLAttributes.
}
export declare function NativeSelectOption(props: NativeSelectOptionProps): React.ReactElement;

/** The 48px bar at the top of every page: sidebar toggle, then the page's title and controls. */
export interface PageHeaderProps {
  children?: React.ReactNode;
  /** Show the sidebar toggle. Needs a surrounding `SidebarProvider`. */
  sidebarTrigger?: boolean;
  className?: string;
}
export declare function PageHeader(props: PageHeaderProps): React.ReactElement;

export interface PageTitleProps {
  children: React.ReactNode;
  /** Item count shown after the title, in tabular numbers. */
  count?: number;
  className?: string;
}
export declare function PageTitle(props: PageTitleProps): React.ReactElement;

export interface PopoverProps {
  // Also takes the props of: PopoverProps.
}
export declare function Popover(props: PopoverProps): React.ReactElement;

export interface PopoverAnchorProps {
  // Also takes the props of: HTMLAttributes, PopperAnchorProps.
}
export declare function PopoverAnchor(props: PopoverAnchorProps): React.ReactElement;

export interface PopoverContentProps {
  // Also takes the props of: PopoverContentProps, HTMLAttributes, PopperContentProps, PopoverContentImplProps, DismissableLayerProps.
}
export declare function PopoverContent(props: PopoverContentProps): React.ReactElement;

export interface PopoverDescriptionProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function PopoverDescription(props: PopoverDescriptionProps): React.ReactElement;

export interface PopoverHeaderProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function PopoverHeader(props: PopoverHeaderProps): React.ReactElement;

export interface PopoverTitleProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function PopoverTitle(props: PopoverTitleProps): React.ReactElement;

export interface PopoverTriggerProps {
  // Also takes the props of: ButtonHTMLAttributes, HTMLAttributes.
}
export declare function PopoverTrigger(props: PopoverTriggerProps): React.ReactElement;

export interface PromptInputProps {
  accept?: string;
  multiple?: boolean;
  globalDrop?: boolean;
  syncHiddenInput?: boolean;
  maxFiles?: number;
  maxFileSize?: number;
  onError?: ((err: { code: 'max_files' | 'max_file_size' | 'accept'; message: string; }) => void);
  onSubmit: (message: PromptInputMessage, event: FormEvent<HTMLFormElement>) => void | Promise<void>;
  // Also takes the props of: HTMLAttributes.
}
export declare function PromptInput(props: PromptInputProps): React.ReactElement;

export interface PromptInputActionAddAttachmentsProps {
  inset?: boolean;
  variant?: 'default' | 'destructive';
  label?: string;
  // Also takes the props of: HTMLAttributes, MenuItemProps, MenuItemImplProps.
}
export declare function PromptInputActionAddAttachments(props: PromptInputActionAddAttachmentsProps): React.ReactElement;

export interface PromptInputActionAddScreenshotProps {
  inset?: boolean;
  variant?: 'default' | 'destructive';
  label?: string;
  // Also takes the props of: HTMLAttributes, MenuItemProps, MenuItemImplProps.
}
export declare function PromptInputActionAddScreenshot(props: PromptInputActionAddScreenshotProps): React.ReactElement;

export interface PromptInputActionMenuProps {
  // Also takes the props of: DropdownMenuProps.
}
export declare function PromptInputActionMenu(props: PromptInputActionMenuProps): React.ReactElement;

export interface PromptInputActionMenuContentProps {
  // Also takes the props of: HTMLAttributes, PopperContentProps, MenuContentProps, MenuContentImplProps.
}
export declare function PromptInputActionMenuContent(props: PromptInputActionMenuContentProps): React.ReactElement;

export interface PromptInputActionMenuItemProps {
  inset?: boolean;
  variant?: 'default' | 'destructive';
  // Also takes the props of: HTMLAttributes, MenuItemProps, MenuItemImplProps.
}
export declare function PromptInputActionMenuItem(props: PromptInputActionMenuItemProps): React.ReactElement;

export interface PromptInputActionMenuTriggerProps {
  asChild?: boolean;
  variant?: 'link' | 'default' | 'secondary' | 'destructive' | 'outline' | 'ghost' | null;
  size?: 'sm' | 'xs' | 'icon-xs' | 'icon-sm' | null;
  tooltip?: PromptInputButtonTooltip;
  // Also takes the props of: ButtonHTMLAttributes, HTMLAttributes.
}
export declare function PromptInputActionMenuTrigger(props: PromptInputActionMenuTriggerProps): React.ReactElement;

export interface PromptInputBodyProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function PromptInputBody(props: PromptInputBodyProps): React.ReactElement;

export interface PromptInputButtonProps {
  asChild?: boolean;
  variant?: 'link' | 'default' | 'secondary' | 'destructive' | 'outline' | 'ghost' | null;
  size?: 'sm' | 'xs' | 'icon-xs' | 'icon-sm' | null;
  tooltip?: PromptInputButtonTooltip;
  // Also takes the props of: ButtonHTMLAttributes, HTMLAttributes.
}
export declare function PromptInputButton(props: PromptInputButtonProps): React.ReactElement;

export interface PromptInputCommandProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function PromptInputCommand(props: PromptInputCommandProps): React.ReactElement;

export interface PromptInputCommandEmptyProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function PromptInputCommandEmpty(props: PromptInputCommandEmptyProps): React.ReactElement;

export interface PromptInputCommandGroupProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function PromptInputCommandGroup(props: PromptInputCommandGroupProps): React.ReactElement;

export interface PromptInputCommandInputProps {
  // Also takes the props of: InputHTMLAttributes, HTMLAttributes.
}
export declare function PromptInputCommandInput(props: PromptInputCommandInputProps): React.ReactElement;

export interface PromptInputCommandItemProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function PromptInputCommandItem(props: PromptInputCommandItemProps): React.ReactElement;

export interface PromptInputCommandListProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function PromptInputCommandList(props: PromptInputCommandListProps): React.ReactElement;

export interface PromptInputCommandSeparatorProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function PromptInputCommandSeparator(props: PromptInputCommandSeparatorProps): React.ReactElement;

export interface PromptInputFooterProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function PromptInputFooter(props: PromptInputFooterProps): React.ReactElement;

export interface PromptInputHeaderProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function PromptInputHeader(props: PromptInputHeaderProps): React.ReactElement;

export interface PromptInputHoverCardProps {
  // Also takes the props of: HoverCardProps.
}
export declare function PromptInputHoverCard(props: PromptInputHoverCardProps): React.ReactElement;

export interface PromptInputHoverCardContentProps {
  // Also takes the props of: HoverCardContentProps, HoverCardContentImplProps, HTMLAttributes, PopperContentProps.
}
export declare function PromptInputHoverCardContent(props: PromptInputHoverCardContentProps): React.ReactElement;

export interface PromptInputHoverCardTriggerProps {
  // Also takes the props of: HTMLAttributes, AnchorHTMLAttributes.
}
export declare function PromptInputHoverCardTrigger(props: PromptInputHoverCardTriggerProps): React.ReactElement;

/** Optional global provider that lifts PromptInput state outside of PromptInput. If you don't use it, PromptInput stays fully self-managed. */
export interface PromptInputProviderProps {
  initialInput?: string;
}
export declare function PromptInputProvider(props: PromptInputProviderProps): React.ReactElement;

export interface PromptInputSelectProps {
  // Also takes the props of: SelectSharedProps.
}
export declare function PromptInputSelect(props: PromptInputSelectProps): React.ReactElement;

export interface PromptInputSelectContentProps {
  // Also takes the props of: SelectContentProps, SelectContentImplProps, HTMLAttributes, PopperContentProps.
}
export declare function PromptInputSelectContent(props: PromptInputSelectContentProps): React.ReactElement;

export interface PromptInputSelectItemProps {
  // Also takes the props of: SelectItemProps, HTMLAttributes.
}
export declare function PromptInputSelectItem(props: PromptInputSelectItemProps): React.ReactElement;

export interface PromptInputSelectTriggerProps {
  size?: 'sm' | 'default';
  // Also takes the props of: ButtonHTMLAttributes, HTMLAttributes.
}
export declare function PromptInputSelectTrigger(props: PromptInputSelectTriggerProps): React.ReactElement;

export interface PromptInputSelectValueProps {
  // Also takes the props of: SelectValueProps, HTMLAttributes.
}
export declare function PromptInputSelectValue(props: PromptInputSelectValueProps): React.ReactElement;

export interface PromptInputSubmitProps {
  asChild?: boolean;
  variant?: 'link' | 'default' | 'secondary' | 'destructive' | 'outline' | 'ghost' | null;
  size?: 'sm' | 'xs' | 'icon-xs' | 'icon-sm' | null;
  status?: ChatStatus;
  onStop?: (() => void);
  // Also takes the props of: ButtonHTMLAttributes, HTMLAttributes.
}
export declare function PromptInputSubmit(props: PromptInputSubmitProps): React.ReactElement;

export interface PromptInputTabProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function PromptInputTab(props: PromptInputTabProps): React.ReactElement;

export interface PromptInputTabBodyProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function PromptInputTabBody(props: PromptInputTabBodyProps): React.ReactElement;

export interface PromptInputTabItemProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function PromptInputTabItem(props: PromptInputTabItemProps): React.ReactElement;

export interface PromptInputTabLabelProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function PromptInputTabLabel(props: PromptInputTabLabelProps): React.ReactElement;

export interface PromptInputTabsListProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function PromptInputTabsList(props: PromptInputTabsListProps): React.ReactElement;

export interface PromptInputTextareaProps {
  // Also takes the props of: TextareaHTMLAttributes, HTMLAttributes.
}
export declare function PromptInputTextarea(props: PromptInputTextareaProps): React.ReactElement;

export interface PromptInputToolsProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function PromptInputTools(props: PromptInputToolsProps): React.ReactElement;

export interface ReasoningProps {
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (((open: boolean) => void) & ((open: boolean) => void));
  isStreaming?: boolean;
  duration?: number;
  // Also takes the props of: CollapsibleProps, HTMLAttributes.
}
export declare function Reasoning(props: ReasoningProps): React.ReactElement;

export interface ReasoningContentProps {
  children: ReactNode & string;
  // Also takes the props of: CollapsibleContentProps, HTMLAttributes.
}
export declare function ReasoningContent(props: ReasoningContentProps): React.ReactElement;

export interface ReasoningTriggerProps {
  getThinkingMessage?: ((isStreaming: boolean, duration?: number) => ReactNode);
  // Also takes the props of: ButtonHTMLAttributes, HTMLAttributes.
}
export declare function ReasoningTrigger(props: ReasoningTriggerProps): React.ReactElement;

/** The edge between two panels, for dragging one of them wider or narrower. It is a 1px line with a wider grab area, and works from the keyboard: arrows resize, Home and End jump to the limits. */
export interface ResizeHandleProps {
  /** The panel's width in px. */
  value: number;
  min: number;
  max: number;
  /** Called while dragging and on each key press, with the width clamped to `min` and `max`. */
  onChange: (value: number) => void;
  /** Which side of the handle the panel it sizes is on. Dragging away from the panel makes it wider. */
  panel?: 'right' | 'left';
  /** Double-click or Enter goes back to this width. */
  defaultValue?: number;
  /** Px per arrow key press. */
  step?: number;
  /** Defines a string value that labels the current element. */
  "aria-label": string;
  // Also takes the props of: HTMLAttributes.
}
export declare function ResizeHandle(props: ResizeHandleProps): React.ReactElement;

export interface ScrollAreaProps {
  // Also takes the props of: ScrollAreaProps, HTMLAttributes.
}
export declare function ScrollArea(props: ScrollAreaProps): React.ReactElement;

export interface ScrollBarProps {
  // Also takes the props of: ScrollAreaScrollbarProps, ScrollAreaScrollbarVisibleProps, HTMLAttributes.
}
export declare function ScrollBar(props: ScrollBarProps): React.ReactElement;

/** A titled settings block used by the Workspace and Agent editors. */
export interface SectionProps {
  title: string;
  description?: string;
  /** Right-aligned control in the header, such as an Add button. */
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}
export declare function Section(props: SectionProps): React.ReactElement;

export interface SelectProps {
  // Also takes the props of: SelectSharedProps.
}
export declare function Select(props: SelectProps): React.ReactElement;

export interface SelectContentProps {
  // Also takes the props of: SelectContentProps, SelectContentImplProps, HTMLAttributes, PopperContentProps.
}
export declare function SelectContent(props: SelectContentProps): React.ReactElement;

export interface SelectGroupProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function SelectGroup(props: SelectGroupProps): React.ReactElement;

export interface SelectItemProps {
  // Also takes the props of: SelectItemProps, HTMLAttributes.
}
export declare function SelectItem(props: SelectItemProps): React.ReactElement;

export interface SelectLabelProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function SelectLabel(props: SelectLabelProps): React.ReactElement;

export interface SelectScrollDownButtonProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function SelectScrollDownButton(props: SelectScrollDownButtonProps): React.ReactElement;

export interface SelectScrollUpButtonProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function SelectScrollUpButton(props: SelectScrollUpButtonProps): React.ReactElement;

export interface SelectSeparatorProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function SelectSeparator(props: SelectSeparatorProps): React.ReactElement;

export interface SelectTriggerProps {
  size?: 'sm' | 'default';
  // Also takes the props of: ButtonHTMLAttributes, HTMLAttributes.
}
export declare function SelectTrigger(props: SelectTriggerProps): React.ReactElement;

export interface SelectValueProps {
  // Also takes the props of: SelectValueProps, HTMLAttributes.
}
export declare function SelectValue(props: SelectValueProps): React.ReactElement;

export interface SeparatorProps {
  // Also takes the props of: SeparatorProps, HTMLAttributes.
}
export declare function Separator(props: SeparatorProps): React.ReactElement;

export interface SheetProps {
  // Also takes the props of: DialogProps.
}
export declare function Sheet(props: SheetProps): React.ReactElement;

export interface SheetCloseProps {
  // Also takes the props of: ButtonHTMLAttributes, HTMLAttributes.
}
export declare function SheetClose(props: SheetCloseProps): React.ReactElement;

export interface SheetContentProps {
  side?: 'top' | 'right' | 'bottom' | 'left';
  showCloseButton?: boolean;
  // Also takes the props of: DialogContentProps, HTMLAttributes, DialogContentImplProps, DismissableLayerProps.
}
export declare function SheetContent(props: SheetContentProps): React.ReactElement;

export interface SheetDescriptionProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function SheetDescription(props: SheetDescriptionProps): React.ReactElement;

export interface SheetFooterProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function SheetFooter(props: SheetFooterProps): React.ReactElement;

export interface SheetHeaderProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function SheetHeader(props: SheetHeaderProps): React.ReactElement;

export interface SheetTitleProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function SheetTitle(props: SheetTitleProps): React.ReactElement;

export interface SheetTriggerProps {
  // Also takes the props of: ButtonHTMLAttributes, HTMLAttributes.
}
export declare function SheetTrigger(props: SheetTriggerProps): React.ReactElement;

export interface ShimmerProps {
  children: string;
  as?: ElementType;
  className?: string;
  duration?: number;
  spread?: number;
}
export declare function Shimmer(props: ShimmerProps): React.ReactElement;

export interface SidebarProps {
  side?: 'right' | 'left';
  variant?: 'inset' | 'sidebar' | 'floating';
  collapsible?: 'none' | 'icon' | 'offcanvas';
  // Also takes the props of: HTMLAttributes.
}
export declare function Sidebar(props: SidebarProps): React.ReactElement;

export interface SidebarContentProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function SidebarContent(props: SidebarContentProps): React.ReactElement;

export interface SidebarFooterProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function SidebarFooter(props: SidebarFooterProps): React.ReactElement;

export interface SidebarGroupProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function SidebarGroup(props: SidebarGroupProps): React.ReactElement;

export interface SidebarGroupActionProps {
  asChild?: boolean;
  // Also takes the props of: ButtonHTMLAttributes, HTMLAttributes.
}
export declare function SidebarGroupAction(props: SidebarGroupActionProps): React.ReactElement;

export interface SidebarGroupContentProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function SidebarGroupContent(props: SidebarGroupContentProps): React.ReactElement;

export interface SidebarGroupLabelProps {
  asChild?: boolean;
  // Also takes the props of: HTMLAttributes.
}
export declare function SidebarGroupLabel(props: SidebarGroupLabelProps): React.ReactElement;

export interface SidebarHeaderProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function SidebarHeader(props: SidebarHeaderProps): React.ReactElement;

export interface SidebarInputProps {
  // Also takes the props of: InputHTMLAttributes, HTMLAttributes.
}
export declare function SidebarInput(props: SidebarInputProps): React.ReactElement;

export interface SidebarInsetProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function SidebarInset(props: SidebarInsetProps): React.ReactElement;

export interface SidebarMenuProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function SidebarMenu(props: SidebarMenuProps): React.ReactElement;

export interface SidebarMenuActionProps {
  asChild?: boolean;
  showOnHover?: boolean;
  // Also takes the props of: ButtonHTMLAttributes, HTMLAttributes.
}
export declare function SidebarMenuAction(props: SidebarMenuActionProps): React.ReactElement;

export interface SidebarMenuBadgeProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function SidebarMenuBadge(props: SidebarMenuBadgeProps): React.ReactElement;

export interface SidebarMenuButtonProps {
  asChild?: boolean;
  isActive?: boolean;
  tooltip?: string | (TooltipContentProps & React.RefAttributes<HTMLDivElement>);
  variant?: 'default' | 'outline' | null;
  size?: 'sm' | 'lg' | 'default' | null;
  // Also takes the props of: ButtonHTMLAttributes, HTMLAttributes.
}
export declare function SidebarMenuButton(props: SidebarMenuButtonProps): React.ReactElement;

export interface SidebarMenuItemProps {
  // Also takes the props of: LiHTMLAttributes, HTMLAttributes.
}
export declare function SidebarMenuItem(props: SidebarMenuItemProps): React.ReactElement;

export interface SidebarMenuSkeletonProps {
  showIcon?: boolean;
  // Also takes the props of: HTMLAttributes.
}
export declare function SidebarMenuSkeleton(props: SidebarMenuSkeletonProps): React.ReactElement;

export interface SidebarMenuSubProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function SidebarMenuSub(props: SidebarMenuSubProps): React.ReactElement;

export interface SidebarMenuSubButtonProps {
  asChild?: boolean;
  size?: 'sm' | 'md';
  isActive?: boolean;
  // Also takes the props of: AnchorHTMLAttributes, HTMLAttributes.
}
export declare function SidebarMenuSubButton(props: SidebarMenuSubButtonProps): React.ReactElement;

export interface SidebarMenuSubItemProps {
  // Also takes the props of: LiHTMLAttributes, HTMLAttributes.
}
export declare function SidebarMenuSubItem(props: SidebarMenuSubItemProps): React.ReactElement;

export interface SidebarProviderProps {
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: ((open: boolean) => void);
  // Also takes the props of: HTMLAttributes.
}
export declare function SidebarProvider(props: SidebarProviderProps): React.ReactElement;

export interface SidebarRailProps {
  // Also takes the props of: ButtonHTMLAttributes, HTMLAttributes.
}
export declare function SidebarRail(props: SidebarRailProps): React.ReactElement;

export interface SidebarSeparatorProps {
  // Also takes the props of: SeparatorProps, HTMLAttributes.
}
export declare function SidebarSeparator(props: SidebarSeparatorProps): React.ReactElement;

export interface SidebarTriggerProps {
  variant?: 'link' | 'default' | 'secondary' | 'destructive' | 'outline' | 'ghost' | null;
  size?: 'sm' | 'lg' | 'default' | 'xs' | 'icon' | 'icon-xs' | 'icon-sm' | 'icon-lg' | null;
  asChild?: boolean;
  // Also takes the props of: ButtonHTMLAttributes, HTMLAttributes.
}
export declare function SidebarTrigger(props: SidebarTriggerProps): React.ReactElement;

export interface SkeletonProps {
  // Also takes the props of: HTMLAttributes.
}
export declare function Skeleton(props: SkeletonProps): React.ReactElement;

export interface SpinnerProps {
  // Also takes the props of: SVGAttributes.
}
export declare function Spinner(props: SpinnerProps): React.ReactElement;

/** Thread and MCP server status. Pulses while running. */
export interface StatusDotProps {
  status: StatusDotStatus;
  /** Show the status word next to the dot. Color alone never carries status. */
  showLabel?: boolean;
  /** Override the default word ("Running", "Needs your input", …). */
  label?: string;
  size?: 'sm' | 'default';
  className?: string;
}
export declare function StatusDot(props: StatusDotProps): React.ReactElement;

export interface SuggestionProps {
  asChild?: boolean;
  variant?: 'link' | 'default' | 'secondary' | 'destructive' | 'outline' | 'ghost' | null;
  size?: 'sm' | 'lg' | 'default' | 'xs' | 'icon' | 'icon-xs' | 'icon-sm' | 'icon-lg' | null;
  suggestion: string;
  onClick?: ((suggestion: string) => void);
  // Also takes the props of: ButtonHTMLAttributes, HTMLAttributes.
}
export declare function Suggestion(props: SuggestionProps): React.ReactElement;

export interface SuggestionsProps {
  // Also takes the props of: ScrollAreaProps, HTMLAttributes.
}
export declare function Suggestions(props: SuggestionsProps): React.ReactElement;

export interface SwitchProps {
  size?: 'sm' | 'default';
  // Also takes the props of: SwitchProps, ButtonHTMLAttributes, HTMLAttributes.
}
export declare function Switch(props: SwitchProps): React.ReactElement;

export interface TabsProps {
  // Also takes the props of: TabsProps, HTMLAttributes.
}
export declare function Tabs(props: TabsProps): React.ReactElement;

export interface TabsContentProps {
  // Also takes the props of: TabsContentProps, HTMLAttributes.
}
export declare function TabsContent(props: TabsContentProps): React.ReactElement;

export interface TabsListProps {
  variant?: 'line' | 'default' | 'icon' | null;
  // Also takes the props of: TabsListProps, HTMLAttributes.
}
export declare function TabsList(props: TabsListProps): React.ReactElement;

export interface TabsTriggerProps {
  // Also takes the props of: TabsTriggerProps, ButtonHTMLAttributes, HTMLAttributes.
}
export declare function TabsTrigger(props: TabsTriggerProps): React.ReactElement;

/** A strip of document-style tabs: closable, reorderable, with a menu on each tab and an indicator for tabs that changed while you were elsewhere. It knows nothing about what the tabs hold. Use `Tabs` for the two to four fixed sections of one page. */
export interface TabStripProps {
  /** Names the tab and panel elements. Give the same id to `TabStripPanel`. */
  id: string;
  tabs: TabStripTab[];
  /** The id of the selected tab. */
  value: string;
  onValueChange: (id: string) => void;
  /** Makes closable tabs show a close button, and adds Close to their menu. */
  onClose?: ((id: string) => void);
  /** Adds "Close others" to the menu. Tabs that can't be closed should stay. */
  onCloseOthers?: ((id: string) => void);
  /** Adds "Close all" to the menu. Tabs that can't be closed should stay. */
  onCloseAll?: (() => void);
  /** Makes tabs draggable, and adds "Move left" and "Move right" to the menu. Called with every tab id in the new order. */
  onReorder?: ((ids: string[]) => void);
  /** A preview tab was double-clicked: stop treating it as a preview. */
  onKeep?: ((id: string) => void);
  /** Defines a string value that labels the current element. */
  "aria-label": string;
  // Also takes the props of: HTMLAttributes.
}
export declare function TabStrip(props: TabStripProps): React.ReactElement;

/** The content of one tab. Render the selected tab's panel, or keep others mounted with `hidden`. */
export interface TabStripPanelProps {
  /** The `id` of the `TabStrip` this panel belongs to. */
  stripId: string;
  /** The id of the tab that shows this panel. */
  tabId: string;
  // Also takes the props of: HTMLAttributes.
}
export declare function TabStripPanel(props: TabStripPanelProps): React.ReactElement;

export interface TextareaProps {
  // Also takes the props of: TextareaHTMLAttributes, HTMLAttributes.
}
export declare function Textarea(props: TextareaProps): React.ReactElement;

/** Applies the active theme to `<html>` and remembers it. */
export interface ThemeProviderProps {
  children: React.ReactNode;
  /** Start on this theme instead of the stored one. */
  defaultTheme?: 'vscode-dark' | 'vscode-light' | 'darcula' | 'one-dark-pro' | 'nord';
  /** localStorage key. Pass `null` to not persist. */
  storageKey?: string | null;
}
export declare function ThemeProvider(props: ThemeProviderProps): React.ReactElement;

/** The toast region. Mount it once, then call `toast()` from anywhere. Toasts use the theme's `popover` surface; an action renders as a small primary button. */
export interface ToasterProps {
  // Also takes the props of: ToasterProps.
}
export declare function Toaster(props: ToasterProps): React.ReactElement;

export interface ToolProps {
  // Also takes the props of: CollapsibleProps, HTMLAttributes.
}
export declare function Tool(props: ToolProps): React.ReactElement;

export interface ToolContentProps {
  // Also takes the props of: CollapsibleContentProps, HTMLAttributes.
}
export declare function ToolContent(props: ToolContentProps): React.ReactElement;

export interface ToolHeaderProps {
  title?: string;
  className?: string;
  /** Replaces the state badge, for a state the tool part doesn't have (such as a withdrawn request). */
  badge?: ReactNode;
  type: `tool-${string}` | 'dynamic-tool';
  state: 'input-streaming' | 'input-available' | 'approval-requested' | 'approval-responded' | 'output-available' | 'output-error' | 'output-denied';
  toolName?: string;
}
export declare function ToolHeader(props: ToolHeaderProps): React.ReactElement;

export interface ToolInputProps {
  input: unknown;
  // Also takes the props of: HTMLAttributes.
}
export declare function ToolInput(props: ToolInputProps): React.ReactElement;

export interface ToolOutputProps {
  output: unknown;
  errorText: string;
  // Also takes the props of: HTMLAttributes.
}
export declare function ToolOutput(props: ToolOutputProps): React.ReactElement;

export interface TooltipProps {
  // Also takes the props of: TooltipProps.
}
export declare function Tooltip(props: TooltipProps): React.ReactElement;

export interface TooltipContentProps {
  // Also takes the props of: TooltipContentProps, TooltipContentImplProps, HTMLAttributes, PopperContentProps.
}
export declare function TooltipContent(props: TooltipContentProps): React.ReactElement;

export interface TooltipProviderProps {
  // Also takes the props of: TooltipProviderProps.
}
export declare function TooltipProvider(props: TooltipProviderProps): React.ReactElement;

export interface TooltipTriggerProps {
  // Also takes the props of: ButtonHTMLAttributes, HTMLAttributes.
}
export declare function TooltipTrigger(props: TooltipTriggerProps): React.ReactElement;

// Also exported (functions, hooks and constants): accentColors, applyTheme, badgeVariants, buttonGroupVariants, buttonVariants, checkSummary, cn, countDiff, DEFAULT_THEME, diffLines, entityColors, getStatusBadge, getTheme, highlightCode, iconNames, icons, initials, messagesToMarkdown, statusLabel, syntaxTheme, syntaxThemes, tabsListVariants, tabStripIds, THEME_STORAGE_KEY, themes, toast, useIsMobile, usePromptInputAttachments, usePromptInputController, usePromptInputReferencedSources, useProviderAttachments, useReasoning, useSidebar, useTheme.

declare global {
  interface Window {
    Primepaw: typeof import("./index");
  }
}
