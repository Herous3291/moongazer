// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import {
  call,
  isNullableNumber,
  isNumber,
  isRecord,
  protocolError,
} from "@/lib/backend/shared"

export type CloudSyncConfig = {
  url: string
  hasToken: boolean
  lastPushedAt: number | null
  lastPulledAt: number | null
  lastVersion: number | null
  mobile: boolean
}

export type CloudSyncRemoteMeta = {
  version: number
  updatedAt: number
  bytes: number
  sha256: string
  chunks: number
}

export type CloudSyncResult = {
  version: number
  updatedAt: number
  bytes: number
}

function parseCloudSyncConfig(value: unknown): CloudSyncConfig {
  if (
    isRecord(value) &&
    typeof value.url === "string" &&
    typeof value.hasToken === "boolean" &&
    isNullableNumber(value.lastPushedAt) &&
    isNullableNumber(value.lastPulledAt) &&
    isNullableNumber(value.lastVersion) &&
    typeof value.mobile === "boolean"
  ) {
    return {
      url: value.url,
      hasToken: value.hasToken,
      lastPushedAt: value.lastPushedAt,
      lastPulledAt: value.lastPulledAt,
      lastVersion: value.lastVersion,
      mobile: value.mobile,
    }
  }
  throw protocolError("cloud sync config")
}

function parseCloudSyncRemoteMeta(value: unknown): CloudSyncRemoteMeta | null {
  if (value === null) return null
  if (
    isRecord(value) &&
    isNumber(value.version) &&
    isNumber(value.updatedAt) &&
    isNumber(value.bytes) &&
    typeof value.sha256 === "string" &&
    isNumber(value.chunks)
  ) {
    return {
      version: value.version,
      updatedAt: value.updatedAt,
      bytes: value.bytes,
      sha256: value.sha256,
      chunks: value.chunks,
    }
  }
  throw protocolError("cloud sync remote meta")
}

function parseCloudSyncResult(value: unknown): CloudSyncResult {
  if (
    isRecord(value) &&
    isNumber(value.version) &&
    isNumber(value.updatedAt) &&
    isNumber(value.bytes)
  ) {
    return {
      version: value.version,
      updatedAt: value.updatedAt,
      bytes: value.bytes,
    }
  }
  throw protocolError("cloud sync result")
}

export async function getCloudSyncConfig(): Promise<CloudSyncConfig> {
  return parseCloudSyncConfig(await call("cloud_sync_config"))
}

export async function saveCloudSyncConfig(url: string, token: string | null): Promise<void> {
  await call("save_cloud_sync_config", { url, token })
}

export async function getCloudSyncRemoteMeta(): Promise<CloudSyncRemoteMeta | null> {
  return parseCloudSyncRemoteMeta(await call("cloud_sync_remote_meta"))
}

export async function pushCloudSync(): Promise<CloudSyncResult> {
  return parseCloudSyncResult(await call("cloud_sync_push"))
}

export async function pullCloudSync(): Promise<CloudSyncResult> {
  return parseCloudSyncResult(await call("cloud_sync_pull"))
}
