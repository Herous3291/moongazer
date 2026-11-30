// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import iconUrl from "@logo/icon.svg?url"
import {
  Backpack,
  ClipboardList,
  CloudDownload,
  CloudUpload,
  Gem,
  House,
  Info,
  LayoutDashboard,
  Library,
  Menu,
  RefreshCw,
  Settings,
  Sparkles,
  Sword,
  UserRound,
  Users,
  X,
} from "lucide-react"
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react"
import { ProfileAvatar } from "@/components/ProfileAvatar"
import type { AccountGroup } from "@/domain/accounts"
import {
  AccountList,
  DeleteAccountDialog,
  useShownAccount,
} from "@/features/accounts/AccountSwitcher"
import { MessageCenter } from "@/features/messages/MessageCenter"
import { CloudSyncMobileAction } from "@/features/sync/CloudSyncControl"
import { SyncShade } from "@/features/sync/SyncCard"
import { text } from "@/i18n"
import { setWindowTitle } from "@/lib/backend"
import { cn } from "@/lib/cn"
import { motionAllowed } from "@/lib/motion"
import { navigate, type PageKey, usePage } from "@/lib/route"
import { useAccountStore } from "@/stores/accountStore"
import { useCloudSyncStore } from "@/stores/cloudSyncStore"
import { useUpdateStore } from "@/stores/updateStore"
import { PAGES } from "./route"
import { SidePanel } from "./SidePanel"

const NAV_ICONS = {
  home: House,
  overview: LayoutDashboard,
  characters: Users,
  weapons: Sword,
  artifacts: Gem,
  materials: Backpack,
  collection: Library,
  wishes: Sparkles,
  planner: ClipboardList,
  settings: Settings,
  about: Info,
} as const

const MOBILE_PRIMARY_TABS: readonly PageKey[] = ["home", "overview", "characters", "wishes"]
const MOBILE_DRAWER_PAGES: readonly PageKey[] = [
  "weapons",
  "artifacts",
  "materials",
  "collection",
  "planner",
  "settings",
  "about",
]

/** How long the outgoing page stays on screen: its transition in index.css. */
const LEAVE_MS = 420

type Props = { pages: Record<PageKey, ReactNode> }

function pageIndex(page: PageKey) {
  return PAGES.findIndex(p => p.key === page)
}

/**
 * Title bar on top, side menu on the left and the page on the right (with
 * mobile header, bottom tab bar, and slide-up drawer on narrow screens). A page
 * stays mounted after its first visit and is only hidden, so forms, progress
 * and scroll positions survive switching.
 */
export function AppShell({ pages }: Props) {
  const page = usePage()
  const index = pageIndex(page)
  const appInfo = useUpdateStore(s => s.info)
  const isDesktop = appInfo !== null && !appInfo.mobile
  const isMobile = appInfo?.mobile ?? false
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [deleting, setDeleting] = useState<AccountGroup | null>(null)
  // Mounted during render, not in an effect, so a first visit shows in the
  // same frame as the switch.
  const [mounted, setMounted] = useState<Set<PageKey>>(() => new Set([page]))
  if (!mounted.has(page)) {
    setMounted(new Set(mounted).add(page))
  }
  // The incoming page rises when the user moves down the menu, sinks when up.
  // The outgoing one stays on screen behind it while it drops back. When the
  // user goes back before it is gone, the two keep their order: swapping them
  // while both are half transparent made the view jump.
  const [entered, setEntered] = useState({ page, up: true })
  const [leaving, setLeaving] = useState<PageKey | null>(null)
  const [front, setFront] = useState(page)
  if (entered.page !== page) {
    setEntered({ page, up: index > pageIndex(entered.page) })
    setLeaving(motionAllowed() ? entered.page : null)
    if (page !== leaving) setFront(page)
  }
  useEffect(() => {
    if (!leaving) return
    const timer = setTimeout(() => setLeaving(null), LEAVE_MS)
    return () => clearTimeout(timer)
  }, [leaving])

  return (
    <div className="flex h-full min-h-0 flex-col">
      {isDesktop && <TitleBar />}
      <MobileHeader isMobile={isMobile} onOpenDrawer={() => setDrawerOpen(true)} />
      <div className="flex min-h-0 flex-1">
        {/* Scrolls in a window too short for it, rather than squeezing the panel at the bottom. */}
        <nav
          aria-label={text.nav.label}
          className="glass hidden w-44 flex-none flex-col overflow-y-auto border-border border-r bg-surface px-2 py-3 [--glass-shadow:none] md:flex"
        >
          <SideMenu page={page} />
          <span className="min-h-4 flex-1" />
          <SidePanel />
        </nav>
        {/* Each page scrolls on its own and main clips, so a page sliding in
            never makes main overflow and flash a scrollbar. */}
        <main
          className={cn(
            "relative min-h-0 min-w-0 flex-1 overflow-clip pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0",
            entered.up ? "[--page-shift:12px]" : "[--page-shift:-12px]",
          )}
        >
          {PAGES.map(p =>
            mounted.has(p.key) ? (
              <section
                key={p.key}
                data-page={p.key}
                data-leaving={p.key === leaving || undefined}
                hidden={p.key !== page && p.key !== leaving}
                inert={p.key === leaving}
                className={cn(
                  "h-full min-h-0 overflow-x-hidden overflow-y-auto [scrollbar-gutter:stable]",
                  p.key === leaving ? "absolute inset-0" : "relative",
                  p.key === front ? "z-2" : "z-1",
                )}
              >
                {pages[p.key]}
              </section>
            ) : null,
          )}
          <SyncShade />
        </main>
      </div>
      <MobileTabBar page={page} drawerOpen={drawerOpen} onOpenDrawer={() => setDrawerOpen(true)} />
      {drawerOpen && (
        <MobileDrawer
          page={page}
          onClose={() => setDrawerOpen(false)}
          onDelete={account => {
            setDrawerOpen(false)
            setDeleting(account)
          }}
        />
      )}
      <DeleteAccountDialog account={deleting} onClose={() => setDeleting(null)} />
    </div>
  )
}

function MobileHeader({ isMobile, onOpenDrawer }: { isMobile: boolean; onOpenDrawer: () => void }) {
  const page = usePage()
  const shown = useShownAccount()
  const faces = useAccountStore(s => s.faces)
  const face = shown ? faces[shown.group.token] : undefined
  const config = useCloudSyncStore(s => s.config)
  const busy = useCloudSyncStore(s => s.busy)
  const syncStore = useCloudSyncStore.getState

  const currentLabel = PAGES.find(p => p.key === page)?.label ?? text.appName
  const configured = Boolean(config?.url)
  const syncing = busy === "pull" || busy === "push"
  const syncLabel = isMobile ? text.cloudSync.pullButton : text.cloudSync.pushButton

  return (
    <header className="glass z-20 flex flex-none items-center justify-between gap-2 border-border border-b bg-surface px-3.5 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 [--glass-shadow:none] md:hidden">
      <div className="flex min-w-0 items-center gap-2">
        <img
          src={iconUrl}
          alt=""
          width={20}
          height={20}
          className="pointer-events-none size-5 flex-none rounded"
        />
        <span className="truncate font-semibold text-sm">{currentLabel}</span>
      </div>
      <div className="flex flex-none items-center gap-1.5">
        <button
          type="button"
          aria-label={syncLabel}
          disabled={busy !== null}
          onClick={() => {
            if (!configured) syncStore().setModalOpen(true)
            else if (isMobile) void syncStore().pull()
            else void syncStore().push()
          }}
          className={cn(
            "flex size-8 items-center justify-center rounded-[9px] border border-border bg-surface-secondary text-foreground transition-colors hover:bg-default/60",
            busy !== null && "opacity-60",
          )}
        >
          {syncing ? (
            <RefreshCw aria-hidden className="size-4 animate-spin text-(--accent-text)" />
          ) : isMobile ? (
            <CloudDownload aria-hidden className="size-4 text-(--accent-text)" />
          ) : (
            <CloudUpload aria-hidden className="size-4 text-(--accent-text)" />
          )}
        </button>
        <button
          type="button"
          aria-label={text.accounts.pick}
          onClick={onOpenDrawer}
          className="flex max-w-[148px] items-center gap-1.5 rounded-full border border-border bg-surface-secondary py-0.5 pr-2.5 pl-0.5 text-[12px] text-foreground transition-colors hover:bg-default/60"
        >
          {shown ? (
            <ProfileAvatar
              picture={face?.picture}
              frame={face?.frame}
              label={shown.name}
              size="small"
            />
          ) : (
            <span className="flex size-8 flex-none items-center justify-center rounded-full bg-default text-muted">
              <UserRound aria-hidden className="size-4" />
            </span>
          )}
          <span className="truncate font-medium">{shown?.name ?? text.accounts.none}</span>
        </button>
      </div>
    </header>
  )
}

function MobileTabBar({
  page,
  drawerOpen,
  onOpenDrawer,
}: {
  page: PageKey
  drawerOpen: boolean
  onOpenDrawer: () => void
}) {
  const moreActive = drawerOpen || MOBILE_DRAWER_PAGES.includes(page)
  return (
    <nav
      aria-label={text.nav.label}
      className="glass fixed inset-x-0 bottom-0 z-30 border-border border-t bg-surface pb-[env(safe-area-inset-bottom)] [--glass-shadow:none] md:hidden"
    >
      <div className="grid h-16 grid-cols-5">
        {MOBILE_PRIMARY_TABS.map(key => {
          const item = PAGES.find(p => p.key === key)
          if (!item) return null
          const Icon = NAV_ICONS[key]
          const active = !drawerOpen && page === key
          return (
            <button
              key={key}
              type="button"
              aria-current={active ? "page" : undefined}
              onClick={() => navigate(key)}
              className={cn(
                "flex min-w-0 flex-col items-center justify-center gap-1 px-1 transition-colors",
                active ? "font-semibold text-(--accent-text)" : "text-muted hover:text-foreground",
              )}
            >
              <Icon size={19} aria-hidden />
              <span className="max-w-full truncate text-[11px] leading-none">{item.label}</span>
            </button>
          )
        })}
        <button
          type="button"
          aria-expanded={drawerOpen}
          onClick={onOpenDrawer}
          className={cn(
            "flex min-w-0 flex-col items-center justify-center gap-1 px-1 transition-colors",
            moreActive ? "font-semibold text-(--accent-text)" : "text-muted hover:text-foreground",
          )}
        >
          <Menu size={19} aria-hidden />
          <span className="max-w-full truncate text-[11px] leading-none">{text.nav.more}</span>
        </button>
      </div>
    </nav>
  )
}

function MobileDrawer({
  page,
  onClose,
  onDelete,
}: {
  page: PageKey
  onClose: () => void
  onDelete: (account: AccountGroup) => void
}) {
  const accounts = useAccountStore(s => s.accounts)
  const shownAccount = useAccountStore(s => s.shownAccount)
  const initialShownRef = useRef(shownAccount)

  useEffect(() => {
    if (shownAccount !== initialShownRef.current) {
      onClose()
    }
  }, [shownAccount, onClose])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [onClose])

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end md:hidden">
      <button
        type="button"
        aria-label={text.cloudSync.close}
        onClick={onClose}
        className="absolute inset-0 bg-black/40 backdrop-blur-[2px]"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={text.nav.more}
        className="glass relative flex max-h-[84vh] w-full flex-col gap-3.5 overflow-y-auto rounded-t-[20px] border-border border-t bg-(--overlay-glass,var(--overlay)) px-4 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-(--pop-shadow)"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-[15px]">{text.nav.more}</span>
          <button
            type="button"
            aria-label={text.cloudSync.close}
            onClick={onClose}
            className="flex size-8 items-center justify-center rounded-full text-muted transition-colors hover:bg-default/60 hover:text-foreground"
          >
            <X aria-hidden className="size-4" />
          </button>
        </div>

        <div className="grid grid-cols-4 gap-2">
          {MOBILE_DRAWER_PAGES.map(key => {
            const item = PAGES.find(p => p.key === key)
            if (!item) return null
            const Icon = NAV_ICONS[key]
            const active = page === key
            return (
              <button
                key={key}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => {
                  navigate(key)
                  onClose()
                }}
                className={cn(
                  "glass-inset flex flex-col items-center justify-center gap-1.5 rounded-[12px] border px-2 py-3 text-center transition-colors",
                  active
                    ? "border-accent bg-(--accent-soft) font-medium text-(--accent-text)"
                    : "border-border bg-surface-secondary text-foreground hover:bg-default/60",
                )}
              >
                <Icon size={18} aria-hidden />
                <span className="max-w-full truncate text-[11px] leading-tight">{item.label}</span>
              </button>
            )
          })}
        </div>

        <span aria-hidden className="h-px bg-(--separator)" />
        <CloudSyncMobileAction compact onOpenConfig={onClose} />

        {accounts.length > 0 && (
          <>
            <span aria-hidden className="h-px bg-(--separator)" />
            <AccountList onDelete={onDelete} />
          </>
        )}
      </div>
    </div>
  )
}

/** The menu items, with one highlight that slides to the current page. */
function SideMenu({ page }: { page: PageKey }) {
  const items = useRef(new Map<PageKey, HTMLButtonElement>())
  // Measured, since group labels and dividers make the rows uneven. Before
  // paint, so the highlight never shows at the old place. Offsets are from
  // this menu's own box.
  const [highlight, setHighlight] = useState<{ top: number; height: number } | null>(null)
  useLayoutEffect(() => {
    const item = items.current.get(page)
    if (item) setHighlight({ top: item.offsetTop, height: item.offsetHeight })
  }, [page])

  return (
    <div className="relative flex flex-col gap-0.5">
      {highlight && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 rounded-[6px] bg-(--accent-soft) transition-transform duration-200 ease-(--ease-out-soft) before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-accent motion-reduce:transition-none"
          style={{ height: highlight.height, transform: `translateY(${highlight.top}px)` }}
        />
      )}
      {PAGES.map((p, i) => {
        const active = p.key === page
        const Icon = NAV_ICONS[p.key]
        return (
          <div key={p.key} className="contents">
            {p.group && p.group !== PAGES[i - 1]?.group && (
              <span className="px-3 pt-3 pb-1 text-[11px] text-muted tracking-[0.08em]">
                {p.group}
              </span>
            )}
            {p.divider && <span aria-hidden className="mx-3 my-2 h-px bg-(--separator)" />}
            <button
              ref={element => {
                if (element) items.current.set(p.key, element)
                else items.current.delete(p.key)
              }}
              type="button"
              onClick={() => navigate(p.key)}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative flex h-9 cursor-pointer items-center gap-2.5 whitespace-nowrap rounded-[6px] px-3 text-left text-sm transition-colors",
                active
                  ? "font-medium text-foreground"
                  : "text-muted hover:bg-default/60 hover:text-foreground",
              )}
            >
              <Icon size={17} aria-hidden />
              {p.label}
            </button>
          </div>
        )
      })}
    </div>
  )
}

/**
 * The window is frameless; tauri-plugin-decorum finds this element by its
 * data attribute and appends the minimize, maximize and close buttons.
 * Only elements that carry data-tauri-drag-region themselves drag the window,
 * so the icon and the label ignore the pointer.
 *
 * decorum looks for this element at DOMContentLoaded, before React renders,
 * so it also adds its own fixed drag strip (z-index 100) across the top. The
 * z-[101] keeps this bar and its buttons above that strip.
 */
function TitleBar() {
  const testBuild = useUpdateStore(s => s.info?.testBuild ?? false)
  // The window's own title too, which the taskbar shows.
  useEffect(() => {
    if (!testBuild) return
    const title = `${text.appName} ${text.testBuild}`
    document.title = title
    void setWindowTitle(title)
  }, [testBuild])
  return (
    <header
      data-tauri-decorum-tb=""
      className="glass relative z-[101] box-content hidden h-8 flex-none items-stretch border-border border-b bg-surface [--glass-shadow:none] md:flex"
    >
      <div data-tauri-drag-region="" className="flex flex-1 items-center gap-2 px-3">
        <img
          src={iconUrl}
          alt=""
          width={16}
          height={16}
          className="pointer-events-none size-4 rounded"
        />
        <span className="pointer-events-none font-semibold text-xs tracking-[0.04em]">
          {text.appName}
        </span>
        {/* Under the dev server, or in a test build, so neither is taken for a release. */}
        {(import.meta.env.DEV || testBuild) && (
          <span className="pointer-events-none rounded-[5px] border border-(--warn) px-1.5 text-(--warn) text-[11px] leading-4">
            {import.meta.env.DEV ? text.devBuild : text.testBuild}
          </span>
        )}
      </div>
      {/* The window controls are added after it, at the end of the bar. */}
      <MessageCenter />
    </header>
  )
}
