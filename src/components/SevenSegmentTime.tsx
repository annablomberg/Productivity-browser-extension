import './SevenSegmentTime.css'

const digitSegments: Record<string, string> = {
  '0': 'abcdef', '1': 'bc', '2': 'abdeg', '3': 'abcdg', '4': 'bcfg',
  '5': 'acdfg', '6': 'acdefg', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg',
}

// Mirror around (29, 54). At 45°, a 7-unit offset gives a gap of
// 7 / √2 ≈ 4.95 units. Leave the same gap between the vertical tips.
const segmentShapes: Record<string, string> = {
  a: '12,4 46,4 50.5,8.5 41,18 17,18 7.5,8.5',
  b: '54,12 58,16 58,44.525 51,51.525 44,44.525 44,22',
  c: '51,56.475 58,63.475 58,92 54,96 44,86 44,63.475',
  d: '17,90 41,90 50.5,99.5 46,104 12,104 7.5,99.5',
  e: '7,56.475 14,63.475 14,86 4,96 0,92 0,63.475',
  f: '4,12 14,22 14,44.525 7,51.525 0,44.525 0,16',
  g: '18.525,47 39.475,47 46.475,54 39.475,61 18.525,61 11.525,54',
}

export function SevenSegmentTime({ value, label }: { value: string; label: string }) {
  return (
    <output aria-live="off" className="time-display" aria-label={`${label}: ${value}`}>
      <span className="time-display__digits" aria-hidden="true">
        {[...value].map((character, index) =>
          character === ':' ? (
            <svg key={index} className="time-display__colon" viewBox="0 0 18 108" focusable="false">
              <rect x="5" y="33" width="8" height="8" rx="1" />
              <rect x="5" y="69" width="8" height="8" rx="1" />
            </svg>
          ) : (
            <svg key={index} className="time-display__digit" viewBox="-2 0 62 108" focusable="false">
              {Object.entries(segmentShapes).map(([segment, points]) => (
                <polygon key={segment} points={points} className={
                  digitSegments[character]?.includes(segment)
                    ? 'time-display__segment time-display__segment--on'
                    : 'time-display__segment'
                } />
              ))}
            </svg>
          ),
        )}
      </span>
    </output>
  )
}
