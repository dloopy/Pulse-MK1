import { Pulse } from './components/Pulse'
import { BackLink } from './components/BackLink'
import { Analytics } from '@vercel/analytics/react'

export default function App() {
  return (
    <>
      <BackLink />
      <Pulse />
      <Analytics />
    </>
  )
}
