import './SevenSegmentTime.css'

const digitSegments: Record<string, string> = {
  '0': 'abcdef', '1': 'bc', '2': 'abdeg', '3': 'abcdg', '4': 'bcfg',
  '5': 'acdfg', '6': 'acdefg', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg',
}

const segmentShapes: Record<string, string> = {
  a: '12,4 48,4 54,10 46,18 14,18 6,10',
  b: '55,12 58,16 58,46 51,52 44,45 44,23',
  c: '51,56 58,62 58,92 55,96 44,85 44,63',
  d: '14,90 46,90 54,98 48,104 12,104 6,98',
  e: '5,56 12,63 12,85 1,96 0,92 0,62',
  f: '1,12 12,23 12,45 5,52 0,46 0,16',
  g: '14,47 44,47 51,54 44,61 14,61 7,54',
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
