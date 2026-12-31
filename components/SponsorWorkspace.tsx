'use client'
import { useState } from 'react'
import EntryGrid from './EntryGrid'
import Sheet from './Sheet'
export default function SponsorWorkspace({ sponsorId, canExport, canAdd }: { sponsorId: string; canExport: boolean; canAdd: boolean }) {
  const [open, setOpen] = useState(canAdd); const [key, setKey] = useState(0)
  return (
    <div className="space-y-5">
      {canAdd && (open
        ? <div className="space-y-2"><EntryGrid sponsorId={sponsorId} onSaved={() => setKey(k => k + 1)} /><button className="text-sm underline" onClick={() => setOpen(false)}>Hide the spreadsheet</button></div>
        : <button className="btn-green" onClick={() => setOpen(true)}>Open spreadsheet entry</button>)}
      <Sheet key={key} sponsorId={sponsorId} canExport={canExport} />
    </div>
  )
}
