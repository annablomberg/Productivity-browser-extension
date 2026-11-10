import { CatAnimation } from "../components/CatAnimation";
import { WeeklyTracker } from "../components/WeeklyTracker";

export function WeeklyPage() {
  return (
    <section aria-label="Weekly hour tracker">
      <h1>Weekly hour tracker</h1>
      <CatAnimation state={3} />
      <WeeklyTracker />
    </section>
  )
}
