// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { create } from "zustand"
import { toBackendError } from "@/lib/backend"
import {
  type CloudSyncConfig,
  type CloudSyncRemoteMeta,
  type CloudSyncResult,
  getCloudSyncConfig,
  getCloudSyncRemoteMeta,
  pullCloudSync,
  pushCloudSync,
  saveCloudSyncConfig,
} from "@/lib/backend/cloudSync"

export type CloudSyncBusy = "push" | "pull" | "saving" | "checking" | null

type CloudSyncState = {
  config: CloudSyncConfig | null
  remoteMeta: CloudSyncRemoteMeta | null
  remoteChecked: boolean
  loading: boolean
  busy: CloudSyncBusy
  error: string | null
  lastResult: CloudSyncResult | null
  modalOpen: boolean
  setModalOpen: (open: boolean) => void
  clearError: () => void
  load: () => Promise<void>
  saveConfig: (url: string, token: string | null) => Promise<boolean>
  checkRemote: () => Promise<CloudSyncRemoteMeta | null>
  push: () => Promise<CloudSyncResult | null>
  pull: () => Promise<CloudSyncResult | null>
}

export const useCloudSyncStore = create<CloudSyncState>((set, get) => ({
  config: null,
  remoteMeta: null,
  remoteChecked: false,
  loading: false,
  busy: null,
  error: null,
  lastResult: null,
  modalOpen: false,

  setModalOpen(open) {
    set({ modalOpen: open, ...(open ? { error: null } : {}) })
  },

  clearError() {
    set({ error: null })
  },

  async load() {
    set({ loading: true })
    try {
      const config = await getCloudSyncConfig()
      set({ config, loading: false })
    } catch (error) {
      set({ loading: false, error: toBackendError(error).message })
    }
  },

  async saveConfig(url, token) {
    set({ busy: "saving", error: null })
    try {
      await saveCloudSyncConfig(url.trim(), token)
      const config = await getCloudSyncConfig()
      set({ config, busy: null, remoteChecked: false, remoteMeta: null })
      return true
    } catch (error) {
      set({ busy: null, error: toBackendError(error).message })
      return false
    }
  },

  async checkRemote() {
    if (get().busy !== null) return null
    set({ busy: "checking", error: null })
    try {
      const remoteMeta = await getCloudSyncRemoteMeta()
      set({ remoteMeta, remoteChecked: true, busy: null })
      return remoteMeta
    } catch (error) {
      set({ busy: null, error: toBackendError(error).message })
      return null
    }
  },

  async push() {
    if (get().busy !== null) return null
    set({ busy: "push", error: null })
    try {
      const result = await pushCloudSync()
      const config = await getCloudSyncConfig().catch(() => get().config)
      set({ config, lastResult: result, busy: null })
      return result
    } catch (error) {
      set({ busy: null, error: toBackendError(error).message })
      return null
    }
  },

  async pull() {
    if (get().busy !== null) return null
    set({ busy: "pull", error: null })
    try {
      const result = await pullCloudSync()
      const config = await getCloudSyncConfig().catch(() => get().config)
      set({ config, lastResult: result, busy: null })
      setTimeout(() => {
        window.location.reload()
      }, 400)
      return result
    } catch (error) {
      set({ busy: null, error: toBackendError(error).message })
      return null
    }
  },
}))
