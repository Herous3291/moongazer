// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { Tip } from "@/components/Tip"
import type { AccountGroup } from "@/domain/accounts"
import { versionSpan } from "@/domain/calendar"
import { gameDate, nextDailyReset, nextWeeklyReset } from "@/domain/gameTime"
import { formatCountdown } from "@/features/tasks/taskText"
import { text } from "@/i18n"
import { formatDateTime } from "@/lib/format"
import { useNow } from "@/lib/useNow"
import { useNewestAccount } from "@/stores/accountStore"
import { CalendarCard } from "./CalendarCard"
import { LatestCard } from "./LatestCard"
import { UsageCard } from "./UsageCard"

const h = text.home

/**
 * The home page with an account, on the game rather than the account: the
 * game's date and what is counted down to, the newest snapshot with the tasks
 * left, the time played, then the calendar. Always of the account's newest
 * snapshot, whatever the overview shows. Blocks are direct children of the
 * root, so they rise in one after another.
 */
export function HomeBoard({ group }: { group: AccountGroup }) {
  const now = useNow()
  const newest = useNewestAccount(group)
  return (
    <div className="mx-auto flex max-w-[1240px] flex-col gap-4 p-6">
      <Header now={now} />
      <div className="flex flex-wrap items-stretch gap-4">
        <LatestCard group={group} newest={newest} now={now} />
        <UsageCard snapshots={group.snapshots} now={now} />
      </div>
      <CalendarCard account={newest.account} now={now} />
    </div>
  )
}

/** The game's date, which turns at 04:00, the two resets and the next version, counted down. */
function Header({ now }: { now: number }) {
  const { month, day, weekday } = gameDate(now)
  const version = versionSpan(now)
  return (
    <header className="flex flex-col items-center gap-3 text-center md:flex-row md:flex-wrap md:items-end md:justify-between md:gap-x-8 md:text-left">
      <h1 className="font-semibold text-[20px] leading-[1.3]">{h.date(month, day, weekday)}</h1>
      <div className="grid w-full grid-cols-3 gap-2 md:flex md:w-auto md:flex-wrap md:gap-x-8 md:gap-y-2">
        <Countdown label={h.dailyReset} at={nextDailyReset(now)} now={now} />
        <Countdown label={h.weeklyReset} at={nextWeeklyReset(now)} now={now} />
        <Countdown
          label={h.versionUpdate}
          at={version.end}
          now={now}
          tip={h.versionTip(formatDateTime(version.end))}
        />
      </div>
    </header>
  )
}

type CountdownProps = { label: string; at: number; now: number; tip?: string }

function Countdown({ label, at, now, tip }: CountdownProps) {
  return (
    <Tip
      as="div"
      content={tip ?? formatDateTime(at)}
      className="flex flex-col items-center text-center md:items-end md:text-right"
    >
      <span className="text-[12px] text-muted">{label}</span>
      <span className="tabular whitespace-nowrap font-semibold text-[16px] leading-tight sm:text-[19px] md:text-[22px]">
        {formatCountdown(at - now)}
      </span>
    </Tip>
  )
}
