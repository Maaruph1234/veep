import { NextResponse } from 'next/server'
// Sponsor token login was retired. Operators sign in with email and password on the home page.
export async function POST() { return NextResponse.json({ error: 'Gone' }, { status: 410 }) }
