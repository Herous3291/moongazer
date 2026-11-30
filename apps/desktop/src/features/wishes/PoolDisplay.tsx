// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Button, Popover } from "@heroui/react"
import { SlidersHorizontal, X } from "lucide-react"
import { useEffect, useState } from "react"
import { Switch } from "@/components/Switch"
import type { PoolSummary } from "@/domain/wishes"
import { text } from "@/i18n"
import { useUpdateStore } from "@/stores/updateStore"
import { useWishStore } from "@/stores/wishStore"

const t = text.wishes

/** Which pools the records show: the ones without records and the novice wish can be hidden. */
export function PoolDisplay({ pools }: { pools: readonly PoolSummary[] }) {
  const open = useWishStore(s => s.displayOpen)
  const hideEmpty = useWishStore(s => s.hideEmpty)
  const hideNovice = useWishStore(s => s.hideNovice)
  const isMobileApp = useUpdateStore(s => s.info?.mobile ?? false)
  const [narrowScreen, setNarrowScreen] = useState(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(max-width: 767px)").matches
      : false,
  )
  const store = useWishStore.getState

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return
    const media = window.matchMedia("(max-width: 767px)")
    const onChange = (event: MediaQueryListEvent) => setNarrowScreen(event.matches)
    media.addEventListener("change", onChange)
    return () => media.removeEventListener("change", onChange)
  }, [])

  const isNarrow = isMobileApp || narrowScreen

  useEffect(() => {
    if (!isNarrow || !open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") useWishStore.getState().setDisplayOpen(false)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [isNarrow, open])

  const empty = t.list(pools.filter(pool => pool.total === 0).map(pool => t.pools[pool.key]))
  const options = [
    {
      label: t.display.hideEmpty,
      note: t.display.hideEmptyNote(empty),
      on: hideEmpty,
      set: store().setHideEmpty,
    },
    {
      label: t.display.hideNovice,
      note: t.display.hideNoviceNote,
      on: hideNovice,
      set: store().setHideNovice,
    },
  ]

  const optionsBody = (
    <>
      {options.map(option => (
        <div key={option.label} className="flex items-center gap-2.5 rounded-[8px] px-1.5 py-2">
          <span className="flex min-w-0 flex-1 flex-col">
            <span>{option.label}</span>
            <span className="text-[11px] text-muted">{option.note}</span>
          </span>
          <Switch checked={option.on} label={option.label} onChange={option.set} />
        </div>
      ))}
      <span className="px-1.5 pt-1 pb-0.5 text-[11px] text-muted">{t.display.note}</span>
    </>
  )

  if (isNarrow) {
    const close = () => store().setDisplayOpen(false)
    return (
      <>
        <Button
          isIconOnly
          variant="secondary"
          aria-label={t.display.button}
          onPress={() => store().setDisplayOpen(true)}
        >
          <SlidersHorizontal aria-hidden size={16} />
        </Button>
        {open && (
          <div className="fixed inset-0 z-50 flex flex-col justify-end">
            <button
              type="button"
              aria-label={text.cloudSync.close}
              onClick={close}
              className="absolute inset-0 bg-black/40 backdrop-blur-[2px]"
            />
            <div
              role="dialog"
              aria-modal="true"
              aria-label={t.display.title}
              className="glass relative flex max-h-[80vh] w-full flex-col gap-1 overflow-y-auto rounded-t-[20px] border-border border-t bg-(--overlay-glass,var(--overlay)) px-4 pt-3.5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] text-[13px] shadow-(--pop-shadow)"
            >
              <div className="flex items-center justify-between gap-2 pb-1">
                <span className="font-semibold text-[15px]">{t.display.title}</span>
                <button
                  type="button"
                  aria-label={text.cloudSync.close}
                  onClick={close}
                  className="flex size-8 items-center justify-center rounded-full text-muted transition-colors hover:bg-default/60 hover:text-foreground"
                >
                  <X aria-hidden className="size-4" />
                </button>
              </div>
              {optionsBody}
            </div>
          </div>
        )}
      </>
    )
  }

  return (
    <Popover isOpen={open} onOpenChange={store().setDisplayOpen}>
      <Button isIconOnly variant="secondary" aria-label={t.display.button}>
        <SlidersHorizontal aria-hidden size={16} />
      </Button>
      <Popover.Content
        placement="bottom end"
        offset={6}
        className="glass w-[300px] max-w-[calc(100vw-32px)] rounded-[12px] border border-border bg-(--overlay-glass,var(--overlay)) p-0 shadow-(--pop-shadow)"
      >
        <Popover.Dialog
          aria-label={t.display.title}
          className="flex flex-col gap-0.5 p-2.5 text-[13px] outline-none"
        >
          <span className="px-1.5 pt-0.5 pb-1 text-[11px] text-muted tracking-[0.08em]">
            {t.display.title}
          </span>
          {optionsBody}
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  )
}
