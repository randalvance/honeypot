import {
  DatabaseIcon,
  FileArchiveIcon,
  FileBracesIcon,
  FileCodeIcon,
  FileCogIcon,
  FileIcon,
  FileImageIcon,
  FileLockIcon,
  FileTerminalIcon,
  FileTextIcon,
  FileTypeIcon,
  type LucideIcon,
  type LucideProps,
} from "lucide-react"

const byExtension: Record<string, LucideIcon> = {
  ts: FileCodeIcon,
  tsx: FileCodeIcon,
  js: FileCodeIcon,
  jsx: FileCodeIcon,
  mjs: FileCodeIcon,
  cjs: FileCodeIcon,
  go: FileCodeIcon,
  py: FileCodeIcon,
  rs: FileCodeIcon,
  css: FileCodeIcon,
  html: FileCodeIcon,
  sql: FileCodeIcon,
  tf: FileCodeIcon,
  hcl: FileCodeIcon,
  json: FileBracesIcon,
  yaml: FileCogIcon,
  yml: FileCogIcon,
  toml: FileCogIcon,
  md: FileTextIcon,
  mdx: FileTextIcon,
  txt: FileTextIcon,
  png: FileImageIcon,
  jpg: FileImageIcon,
  jpeg: FileImageIcon,
  gif: FileImageIcon,
  webp: FileImageIcon,
  svg: FileImageIcon,
  ico: FileImageIcon,
  woff: FileTypeIcon,
  woff2: FileTypeIcon,
  ttf: FileTypeIcon,
  sh: FileTerminalIcon,
  zip: FileArchiveIcon,
  gz: FileArchiveIcon,
  lock: FileLockIcon,
  sqlite: DatabaseIcon,
  db: DatabaseIcon,
}

const byName: Record<string, LucideIcon> = {
  dockerfile: FileCogIcon,
  makefile: FileTerminalIcon,
  ".gitignore": FileCogIcon,
  ".env": FileLockIcon,
  ".env.local": FileLockIcon,
  "pnpm-lock.yaml": FileLockIcon,
  "go.sum": FileLockIcon,
}

export interface FileTypeGlyphProps extends LucideProps {
  /** The file's name or path. Only the name's ending is used. */
  name: string
}

/** The icon for a file, picked from its name: code, data, text, image, font and so on. */
export function FileTypeGlyph({ name, ...props }: FileTypeGlyphProps) {
  const base = (name.split("/").pop() ?? name).toLowerCase()
  const Glyph = byName[base] ?? byExtension[base.split(".").pop() ?? ""] ?? FileIcon
  return <Glyph aria-hidden data-slot="file-type-glyph" {...props} />
}
