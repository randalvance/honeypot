import { BranchRef, CheckList, cn, DiffStat } from "@primepaw/ui"

import type { MergeInfo } from "@/data/types"

/** What a merge would land: the branch, the size of the diff, the checks and the biggest files. */
export function MergeSummary({ branch, base = "main", commits, files, additions, deletions, checks = [], changes = [], className }: MergeInfo & { className?: string }) {
  return (
    <div data-slot="merge-summary" className={cn("space-y-3 text-sm", className)}>
      <p>
        <BranchRef name={branch} into={base} />
      </p>
      <p className="flex flex-wrap items-center gap-x-1.5 text-muted-foreground tabular-nums">
        {commits !== undefined && (
          <>
            {commits} {commits === 1 ? "commit" : "commits"} ·{" "}
          </>
        )}
        {files} {files === 1 ? "file" : "files"} · <DiffStat additions={additions} deletions={deletions} />
      </p>
      <CheckList checks={checks} />
      {changes.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-muted-foreground">Largest changes</p>
          <ul className="space-y-1">
            {changes.map((f) => (
              <li key={f.path} className="flex items-center gap-2 text-xs">
                <code className="min-w-0 flex-1 truncate">{f.path}</code>
                <DiffStat additions={f.additions} deletions={f.deletions} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
