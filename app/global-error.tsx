'use client'
export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="en"><body style={{ fontFamily: 'system-ui, sans-serif', display: 'grid', placeItems: 'center', minHeight: '100vh', margin: 0, background: '#f4f1ee' }}>
      <div style={{ maxWidth: 420, background: '#fff', padding: 32, borderRadius: 24, textAlign: 'center' }}>
        <h1 style={{ color: '#05341D' }}>The system is temporarily unavailable</h1>
        <p style={{ color: '#475569', fontSize: 14 }}>Please wait a few minutes and try again. Your saved data is safe.</p>
        <button onClick={() => reset()} style={{ background: '#16a34a', color: '#fff', border: 0, borderRadius: 999, padding: '10px 22px', fontWeight: 600 }}>Try again</button>
      </div></body></html>
  )
}
