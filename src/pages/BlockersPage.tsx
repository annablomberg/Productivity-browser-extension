import { VinylAnimation } from '../components/VinylAnimation'
import { GoogleAIOverviewBlocker } from '../components/GoogleAIOverviewBlocker'
import { YouTubeBlocker } from '../components/YouTubeBlocker'
import { YouTubeShortsBlocker } from '../components/YouTubeShortsBlocker'

export function BlockersPage() {
  return (
    <>
      <h1>Distraction Blockers</h1>
      <VinylAnimation />
      <div className="panel">
        <p>Choose which distractions to hide while you focus.</p>
        <YouTubeShortsBlocker />
        <YouTubeBlocker />
        <GoogleAIOverviewBlocker />
      </div>
    </>
  )
}
