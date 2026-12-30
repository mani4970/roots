import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { getDefaultTranslationId } from '@/lib/translationDefaults'
import { saveProfilePreferences } from '@/lib/profilePreferences'
import { isInviteDestination } from '@/lib/inviteDestination'

const SUPPORTED_LANGS = ["ko", "de", "en", "fr", "es"] as const
type Lang = typeof SUPPORTED_LANGS[number]

function isLang(value: string | null): value is Lang {
  return !!value && (SUPPORTED_LANGS as readonly string[]).includes(value)
}

function getSafeNext(value: string | null) {
  if (!value) return "/";
  if (!value.startsWith("/") || value.startsWith("//")) return "/";
  return value;
}

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')
  const selectedLang = searchParams.get('lang')
  const next = getSafeNext(searchParams.get('next'))

  if (code) {
    const cookieStore = await cookies()
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() { return cookieStore.getAll() },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options))
          },
        },
      }
    )

    await supabase.auth.exchangeCodeForSession(code)

    if (isLang(selectedLang) && !isInviteDestination(next)) {
      const { data: { user } } = await supabase.auth.getUser()
      if (user) {
        try {
          await saveProfilePreferences(supabase, {
            preferredLanguage: selectedLang,
            preferredTranslation: getDefaultTranslationId(selectedLang),
          })
        } catch (error) {
          console.error("OAuth language preference save failed", error)
        }
      }
    }
  }

  return NextResponse.redirect(`${origin}${next}`)
}
