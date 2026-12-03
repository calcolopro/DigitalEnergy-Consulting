import { pageMetadata } from '@/lib/pageMeta'

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  return pageMetadata(locale, '/about')
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
