import { useCallback, useMemo } from "react"

import { resolveFileRef, type FileRef } from "@/data/files"
import { useFiles } from "@/data/files-store"
import { pullRequestNumbers } from "@/data/git"
import { useGit } from "@/data/git-store"
import type { Thread } from "@/data/types"

import { FileLink } from "./file-link"
import { useThreadFiles } from "./use-file-actions"

export interface FileLinks {
  /** For `MessageResponse`: an inline code span that names one of the thread's files becomes a link to it. */
  inlineCode: (text: string) => React.ReactNode
  /** The files a tool call's input names, each once, as they were written. */
  refsIn: (input: unknown) => { text: string; ref: FileRef }[]
  open: (ref: FileRef) => void
  /** Marks each mention of one of the thread's pull requests ("PR #1452") so `inlineCode` can link it. */
  mark: (text: string) => string
  /** The thread's pull requests that a tool call names, in its input or its result. */
  pullRequestsIn: (...values: unknown[]) => number[]
  openPullRequest: (number: number) => void
}

const mention = /^PR #(\d+)$/

/**
 * Turns file paths in a thread's conversation into links that open the file in a
 * tab that stays, and mentions of the thread's own pull requests into links to
 * the Git view. Other pull requests stay as text.
 */
export function useFileLinks(thread: Pick<Thread, "id" | "workspaceId" | "worktree"> | null): FileLinks {
  const { roots } = useThreadFiles(thread)
  const { openFile } = useFiles()
  const { showPullRequest } = useGit()
  const threadId = thread?.id
  const folder = thread?.worktree?.folder
  const branch = thread?.worktree?.branch
  const numbers = useMemo(() => pullRequestNumbers(folder, branch), [folder, branch])

  const openPullRequest = useCallback(
    (number: number) => {
      if (threadId) showPullRequest(threadId, number)
    },
    [threadId, showPullRequest],
  )

  const mark = useCallback(
    // Already inside a code span or a link: leave it as it was written.
    (text: string) => (numbers.length ? text.replace(/(?<![`[\w])PR #(\d+)\b(?![`\]])/g, (all, n: string) => (numbers.includes(Number(n)) ? `\`${all}\`` : all)) : text),
    [numbers],
  )

  const pullRequestsIn = useCallback(
    (...values: unknown[]) => {
      const found = new Set<number>()
      for (const m of JSON.stringify(values).matchAll(/#(\d+)\b|"(?:number|pr|pullRequest)":(\d+)/g)) {
        const n = Number(m[1] ?? m[2])
        if (numbers.includes(n)) found.add(n)
      }
      return [...found]
    },
    [numbers],
  )

  const open = useCallback(
    (ref: FileRef) => {
      if (threadId) openFile(threadId, ref, "keep")
    },
    [threadId, openFile],
  )

  const inlineCode = useCallback(
    (text: string) => {
      const pr = mention.exec(text)
      if (pr && numbers.includes(Number(pr[1]))) {
        return (
          <FileLink title={`Show pull request #${pr[1]} in the Git view`} onClick={() => openPullRequest(Number(pr[1]))} className="font-sans">
            {text}
          </FileLink>
        )
      }
      const ref = resolveFileRef(roots, text)
      return ref ? (
        <FileLink title={`Open ${ref.path}`} onClick={() => open(ref)}>
          {text}
        </FileLink>
      ) : undefined
    },
    [roots, open, numbers, openPullRequest],
  )

  const refsIn = useCallback(
    (input: unknown) => {
      const found = new Map<string, { text: string; ref: FileRef }>()
      const look = (value: unknown) => {
        if (typeof value === "string") {
          const ref = resolveFileRef(roots, value)
          if (ref) found.set(`${ref.rootId}:${ref.path}`, { text: value, ref })
        } else if (Array.isArray(value)) value.forEach(look)
        else if (value && typeof value === "object") Object.values(value).forEach(look)
      }
      look(input)
      return [...found.values()]
    },
    [roots],
  )

  return useMemo(() => ({ inlineCode, refsIn, open, mark, pullRequestsIn, openPullRequest }), [inlineCode, refsIn, open, mark, pullRequestsIn, openPullRequest])
}
