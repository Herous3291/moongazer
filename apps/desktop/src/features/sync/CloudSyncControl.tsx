// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { AlertDialog, Button } from "@heroui/react"
import {
  Cloud,
  CloudDownload,
  CloudUpload,
  Eye,
  EyeOff,
  RefreshCw,
  Settings,
} from "lucide-react"
import { useEffect, useState } from "react"
import { ROW_BUTTON, Section } from "@/features/settings/parts"
import { text } from "@/i18n"
import { cn } from "@/lib/cn"
import { formatDateTime, formatWhen } from "@/lib/format"
import { useCloudSyncStore } from "@/stores/cloudSyncStore"
import { useUpdateStore } from "@/stores/updateStore"

const t = text.cloudSync

const FIELD =
  "flex h-9 items-center gap-2 rounded-[9px] border border-(--field-border) bg-(--field-background) px-2.5 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent has-[:focus-visible]:outline-offset-2"
const INPUT = "min-w-0 flex-1 bg-transparent text-[13px] text-foreground outline-none placeholder:text-muted"

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function useIsMobileSync(): boolean {
  const appMobile = useUpdateStore(s => s.info?.mobile ?? false)
  const syncMobile = useCloudSyncStore(s => s.config?.mobile ?? false)
  return appMobile || syncMobile
}

/**
 * Compact sidebar control for desktop: triggers a push to cloud sync or opens
 * the configuration modal when unconfigured or via the gear button.
 */
export function CloudSyncSideButton() {
  const config = useCloudSyncStore(s => s.config)
  const busy = useCloudSyncStore(s => s.busy)
  const error = useCloudSyncStore(s => s.error)
  const lastResult = useCloudSyncStore(s => s.lastResult)
  const store = useCloudSyncStore.getState

  const configured = Boolean(config?.url)
  const pushing = busy === "push"
  const disabled = busy !== null && !pushing

  let statusLine: { text: string; tone: "err" | "ok" | "muted" } | null = null
  if (error) {
    statusLine = { text: error, tone: "err" }
  } else if (lastResult) {
    statusLine = {
      text: t.pushSuccess(lastResult.version, formatBytes(lastResult.bytes)),
      tone: "ok",
    }
  } else if (config?.lastPushedAt) {
    statusLine = {
      text: t.lastPushed(formatWhen(config.lastPushedAt)),
      tone: "muted",
    }
  } else if (config && !config.url) {
    statusLine = { text: t.notConfigured, tone: "muted" }
  }

  return (
    <div className="glass-inset flex flex-col gap-1.5 rounded-[10px] border border-border bg-surface-secondary px-2.5 py-2">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={pushing || disabled}
          onClick={() => {
            if (!configured) store().setModalOpen(true)
            else void store().push()
          }}
          className={cn(
            "flex h-7 min-w-0 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-[7px] px-2 font-medium text-[12px] transition-colors duration-150 motion-reduce:transition-none",
            configured
              ? "bg-(--accent-soft) text-(--accent-text) hover:bg-accent hover:text-(--on-accent)"
              : "bg-default/60 text-foreground hover:bg-default",
            (pushing || disabled) && "cursor-not-allowed opacity-60",
          )}
        >
          {pushing ? (
            <RefreshCw aria-hidden className="size-3.5 flex-none animate-spin" />
          ) : (
            <CloudUpload aria-hidden className="size-3.5 flex-none" />
          )}
          <span className="truncate">{pushing ? t.pushing : t.pushButton}</span>
        </button>
        <button
          type="button"
          aria-label={t.configure}
          onClick={() => store().setModalOpen(true)}
          className="flex size-7 flex-none cursor-pointer items-center justify-center rounded-[7px] text-muted transition-colors hover:bg-default/60 hover:text-foreground motion-reduce:transition-none"
        >
          <Settings aria-hidden className="size-3.5" />
        </button>
      </div>
      {statusLine && (
        <span
          className={cn(
            "truncate px-0.5 text-[11px] leading-[1.35] tabular",
            statusLine.tone === "err"
              ? "text-(--err)"
              : statusLine.tone === "ok"
                ? "text-(--ok)"
                : "text-muted",
          )}
          title={statusLine.text}
        >
          {statusLine.text}
        </span>
      )}
    </div>
  )
}

/**
 * Prominent cloud sync button for mobile empty/welcome view and mobile drawer.
 */
export function CloudSyncMobileAction({
  compact = false,
  onOpenConfig,
}: {
  compact?: boolean
  onOpenConfig?: () => void
}) {
  const config = useCloudSyncStore(s => s.config)
  const busy = useCloudSyncStore(s => s.busy)
  const error = useCloudSyncStore(s => s.error)
  const lastResult = useCloudSyncStore(s => s.lastResult)
  const isMobile = useIsMobileSync()
  const store = useCloudSyncStore.getState

  const configured = Boolean(config?.url)
  const syncing = busy === "pull" || busy === "push"
  const actionLabel = isMobile
    ? busy === "pull"
      ? t.pulling
      : t.pullButton
    : busy === "push"
      ? t.pushing
      : t.pushButton

  const openConfig = () => {
    onOpenConfig?.()
    store().setModalOpen(true)
  }

  return (
    <div
      className={cn(
        "flex flex-col gap-2.5",
        compact ? "w-full" : "w-full max-w-[320px] items-center text-center",
      )}
    >
      <div className={cn("flex items-center gap-2", compact ? "w-full" : "justify-center")}>
        <Button
          variant="primary"
          isDisabled={busy !== null}
          onPress={() => {
            if (!configured) openConfig()
            else if (isMobile) void store().pull()
            else void store().push()
          }}
          className={cn(
            "h-[38px] gap-2 rounded-[9px] px-4 font-medium text-[13px]",
            compact && "flex-1",
          )}
        >
          {syncing ? (
            <RefreshCw aria-hidden className="m-0 size-4 animate-spin" />
          ) : isMobile ? (
            <CloudDownload aria-hidden className="m-0 size-4" />
          ) : (
            <CloudUpload aria-hidden className="m-0 size-4" />
          )}
          {configured ? actionLabel : t.configure}
        </Button>
        {configured && (
          <Button
            variant="secondary"
            isDisabled={busy !== null}
            onPress={openConfig}
            className={ROW_BUTTON}
          >
            <Settings aria-hidden className="m-0 size-[15px]" />
            {t.configure}
          </Button>
        )}
      </div>
      {error && <p className="select-text text-[12px] text-(--err)">{error}</p>}
      {lastResult && (
        <p className="text-[12px] text-(--ok) tabular">
          {isMobile
            ? t.pullSuccess(lastResult.version, formatBytes(lastResult.bytes))
            : t.pushSuccess(lastResult.version, formatBytes(lastResult.bytes))}
        </p>
      )}
      {!compact && !error && !lastResult && (
        <p className="text-[12px] text-muted">
          {configured ? t.mobileWelcomeHint : t.notConfigured}
        </p>
      )}
    </div>
  )
}

/** Settings page section for configuring Cloud Sync URL, token, remote check, and push/pull. */
export function CloudSyncSettingsSection() {
  const config = useCloudSyncStore(s => s.config)
  const remoteMeta = useCloudSyncStore(s => s.remoteMeta)
  const remoteChecked = useCloudSyncStore(s => s.remoteChecked)
  const busy = useCloudSyncStore(s => s.busy)
  const error = useCloudSyncStore(s => s.error)
  const lastResult = useCloudSyncStore(s => s.lastResult)
  const isMobile = useIsMobileSync()
  const store = useCloudSyncStore.getState

  const [urlInput, setUrlInput] = useState(config?.url ?? "")
  const [tokenInput, setTokenInput] = useState("")
  const [showToken, setShowToken] = useState(false)
  const [savedNotice, setSavedNotice] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)

  useEffect(() => {
    if (config) setUrlInput(config.url)
  }, [config])

  const configured = Boolean(config?.url)
  const lastAt = isMobile ? config?.lastPulledAt : config?.lastPushedAt

  const handleSave = async () => {
    setLocalError(null)
    setSavedNotice(false)
    const trimmedUrl = urlInput.trim()
    if (!trimmedUrl) {
      setLocalError(t.urlRequired)
      return
    }
    const token = tokenInput.trim()
    const ok = await store().saveConfig(trimmedUrl, token ? token : null)
    if (ok) {
      setTokenInput("")
      setSavedNotice(true)
    }
  }

  return (
    <Section title={t.title}>
      <p className="pb-3 text-[12px] text-muted">{t.subtitle}</p>
      <div className="flex flex-col gap-3 border-(--separator) border-t py-3.5">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5">
            <span className="font-medium text-[13px]">{t.urlLabel}</span>
            <span className={FIELD}>
              <Cloud aria-hidden className="size-4 flex-none text-muted" />
              <input
                type="url"
                value={urlInput}
                placeholder={t.urlPlaceholder}
                onChange={e => {
                  setUrlInput(e.currentTarget.value)
                  setSavedNotice(false)
                  setLocalError(null)
                }}
                className={INPUT}
              />
            </span>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="font-medium text-[13px]">{t.tokenLabel}</span>
            <span className={FIELD}>
              <input
                type={showToken ? "text" : "password"}
                value={tokenInput}
                placeholder={config?.hasToken ? t.tokenSavedHint : t.tokenPlaceholder}
                onChange={e => {
                  setTokenInput(e.currentTarget.value)
                  setSavedNotice(false)
                }}
                className={INPUT}
              />
              <button
                type="button"
                aria-label={t.tokenLabel}
                onClick={() => setShowToken(v => !v)}
                className="flex size-7 flex-none cursor-pointer items-center justify-center rounded-[6px] text-muted transition-colors hover:bg-default/60 hover:text-foreground"
              >
                {showToken ? (
                  <EyeOff aria-hidden className="size-3.5" />
                ) : (
                  <Eye aria-hidden className="size-3.5" />
                )}
              </button>
            </span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          <Button
            variant="primary"
            isDisabled={busy !== null}
            onPress={() => void handleSave()}
            className="h-9 rounded-[9px] px-3.5 font-medium text-[13px]"
          >
            {busy === "saving" ? t.saving : t.save}
          </Button>
          <Button
            variant="secondary"
            isDisabled={busy !== null || !configured}
            onPress={() => void store().checkRemote()}
            className={ROW_BUTTON}
          >
            <RefreshCw
              aria-hidden
              className={cn("m-0 size-[15px]", busy === "checking" && "animate-spin")}
            />
            {busy === "checking" ? t.checking : t.checkRemote}
          </Button>
          <Button
            variant="secondary"
            isDisabled={busy !== null || !configured}
            onPress={() => void (isMobile ? store().pull() : store().push())}
            className={ROW_BUTTON}
          >
            {busy === "push" || busy === "pull" ? (
              <RefreshCw aria-hidden className="m-0 size-[15px] animate-spin" />
            ) : isMobile ? (
              <CloudDownload aria-hidden className="m-0 size-[15px]" />
            ) : (
              <CloudUpload aria-hidden className="m-0 size-[15px]" />
            )}
            {isMobile
              ? busy === "pull"
                ? t.pulling
                : t.pullButton
              : busy === "push"
                ? t.pushing
                : t.pushButton}
          </Button>
        </div>

        {(localError || error) && (
          <p className="select-text text-[12px] text-(--err)">
            {localError ?? `${t.failed}: ${error}`}
          </p>
        )}
        {savedNotice && <p className="text-[12px] text-(--ok)">{t.saved}</p>}
        {lastResult && (
          <p className="text-[12px] text-(--ok) tabular">
            {isMobile
              ? t.pullSuccess(lastResult.version, formatBytes(lastResult.bytes))
              : t.pushSuccess(lastResult.version, formatBytes(lastResult.bytes))}
          </p>
        )}
        {remoteChecked && (
          <p className="text-[12px] text-muted tabular">
            {remoteMeta
              ? t.remoteVersion(
                  remoteMeta.version,
                  formatDateTime(remoteMeta.updatedAt),
                  formatBytes(remoteMeta.bytes),
                )
              : t.remoteEmpty}
          </p>
        )}
        {lastAt !== null && lastAt !== undefined && (
          <p className="text-[12px] text-muted tabular">
            {isMobile ? t.lastPulled(formatWhen(lastAt)) : t.lastPushed(formatWhen(lastAt))}
          </p>
        )}
      </div>
    </Section>
  )
}

/** Modal dialog for editing Cloud Sync URL & token, checking remote status, and pushing/pulling. */
export function CloudSyncConfigDialog() {
  const modalOpen = useCloudSyncStore(s => s.modalOpen)
  const setModalOpen = useCloudSyncStore(s => s.setModalOpen)
  const config = useCloudSyncStore(s => s.config)

  return (
    <AlertDialog isOpen={modalOpen} onOpenChange={open => setModalOpen(open)}>
      <AlertDialog.Backdrop isDismissable isKeyboardDismissDisabled={false}>
        <AlertDialog.Container>
          <AlertDialog.Dialog className="max-w-[460px]">
            {modalOpen && (
              <ConfigForm
                key={`${config?.url ?? ""}:${String(config?.hasToken ?? false)}`}
                onClose={() => setModalOpen(false)}
              />
            )}
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </AlertDialog>
  )
}

function ConfigForm({ onClose }: { onClose: () => void }) {
  const config = useCloudSyncStore(s => s.config)
  const remoteMeta = useCloudSyncStore(s => s.remoteMeta)
  const remoteChecked = useCloudSyncStore(s => s.remoteChecked)
  const busy = useCloudSyncStore(s => s.busy)
  const error = useCloudSyncStore(s => s.error)
  const lastResult = useCloudSyncStore(s => s.lastResult)
  const isMobile = useIsMobileSync()
  const store = useCloudSyncStore.getState

  const [urlInput, setUrlInput] = useState(config?.url ?? "")
  const [tokenInput, setTokenInput] = useState("")
  const [showToken, setShowToken] = useState(false)
  const [savedNotice, setSavedNotice] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)

  const configured = Boolean(config?.url)

  const handleSave = async () => {
    setLocalError(null)
    setSavedNotice(false)
    const trimmedUrl = urlInput.trim()
    if (!trimmedUrl) {
      setLocalError(t.urlRequired)
      return
    }
    const token = tokenInput.trim()
    const ok = await store().saveConfig(trimmedUrl, token ? token : null)
    if (ok) {
      setTokenInput("")
      setSavedNotice(true)
    }
  }

  return (
    <>
      <AlertDialog.Header>
        <AlertDialog.Heading>{t.title}</AlertDialog.Heading>
      </AlertDialog.Header>
      <AlertDialog.Body className="flex flex-col gap-3 text-[13px]">
        <p className="text-[12px] text-muted">{t.subtitle}</p>
        <label className="flex flex-col gap-1.5">
          <span className="font-medium text-[13px]">{t.urlLabel}</span>
          <span className={FIELD}>
            <Cloud aria-hidden className="size-4 flex-none text-muted" />
            <input
              type="url"
              value={urlInput}
              placeholder={t.urlPlaceholder}
              onChange={e => {
                setUrlInput(e.currentTarget.value)
                setSavedNotice(false)
                setLocalError(null)
              }}
              className={INPUT}
            />
          </span>
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="font-medium text-[13px]">{t.tokenLabel}</span>
          <span className={FIELD}>
            <input
              type={showToken ? "text" : "password"}
              value={tokenInput}
              placeholder={config?.hasToken ? t.tokenSavedHint : t.tokenPlaceholder}
              onChange={e => {
                setTokenInput(e.currentTarget.value)
                setSavedNotice(false)
              }}
              className={INPUT}
            />
            <button
              type="button"
              aria-label={t.tokenLabel}
              onClick={() => setShowToken(v => !v)}
              className="flex size-7 flex-none cursor-pointer items-center justify-center rounded-[6px] text-muted transition-colors hover:bg-default/60 hover:text-foreground"
            >
              {showToken ? (
                <EyeOff aria-hidden className="size-3.5" />
              ) : (
                <Eye aria-hidden className="size-3.5" />
              )}
            </button>
          </span>
        </label>

        {configured && (
          <div className="glass-inset flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-border bg-surface-secondary px-3 py-2.5">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-[12px]">
              {remoteChecked ? (
                <span className="text-foreground tabular">
                  {remoteMeta
                    ? t.remoteVersion(
                        remoteMeta.version,
                        formatDateTime(remoteMeta.updatedAt),
                        formatBytes(remoteMeta.bytes),
                      )
                    : t.remoteEmpty}
                </span>
              ) : (
                <span className="text-muted">{t.configuredHint}</span>
              )}
              {lastResult && (
                <span className="text-(--ok) tabular">
                  {isMobile
                    ? t.pullSuccess(lastResult.version, formatBytes(lastResult.bytes))
                    : t.pushSuccess(lastResult.version, formatBytes(lastResult.bytes))}
                </span>
              )}
            </div>
            <div className="flex flex-none gap-1.5">
              <Button
                variant="secondary"
                isDisabled={busy !== null}
                onPress={() => void store().checkRemote()}
                className="h-8 rounded-[8px] border border-border bg-transparent px-2.5 text-[12px]"
              >
                {busy === "checking" ? t.checking : t.checkRemote}
              </Button>
              <Button
                variant="secondary"
                isDisabled={busy !== null}
                onPress={() => void (isMobile ? store().pull() : store().push())}
                className="h-8 rounded-[8px] border border-border bg-transparent px-2.5 text-[12px]"
              >
                {isMobile
                  ? busy === "pull"
                    ? t.pulling
                    : t.pullButton
                  : busy === "push"
                    ? t.pushing
                    : t.pushButton}
              </Button>
            </div>
          </div>
        )}

        {(localError || error) && (
          <p className="select-text text-[12px] text-(--err)">
            {localError ?? `${t.failed}: ${error}`}
          </p>
        )}
        {savedNotice && <p className="text-[12px] text-(--ok)">{t.saved}</p>}
      </AlertDialog.Body>
      <AlertDialog.Footer>
        <Button variant="tertiary" onPress={onClose}>
          {t.close}
        </Button>
        <Button variant="primary" isDisabled={busy !== null} onPress={() => void handleSave()}>
          {busy === "saving" ? t.saving : t.save}
        </Button>
      </AlertDialog.Footer>
    </>
  )
}
