import './globals.css'
import SwRegister from '@/components/SwRegister'
export const metadata = { title: 'VEEP 2027', description: 'APC Voter Engagement & Vote Protection Project, Kebbi State' }
export default function Root({ children }: { children: React.ReactNode }) {
  return (<html lang="en"><head>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap" rel="stylesheet" />
  </head><body><SwRegister />{children}</body></html>)
}
