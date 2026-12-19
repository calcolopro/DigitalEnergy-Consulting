import { ChatSection } from '@/components/Chat'

/** The contact form is gone: this address now opens the same chat as the home page. */
export default function ContactPage() {
  return (
    <section id="parla" className="page-head border-b-0 pb-20 md:pb-28">
      <ChatSection heading="h1" />
    </section>
  )
}
