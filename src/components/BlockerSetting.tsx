import { useId } from 'react'
import './BlockerSetting.css'

type BlockerSettingProps = {
  title: string
  description: string
  label: string
  available: boolean
  loading: boolean
  saving: boolean
  blocked: boolean
  error: string
  onChange: (blocked: boolean) => void
}

export function BlockerSetting({
  title,
  description,
  label,
  available,
  loading,
  saving,
  blocked,
  error,
  onChange,
}: BlockerSettingProps) {
  const titleId = useId()
  const statusId = useId()

  return (
    <section className="panel-section blocker" aria-labelledby={titleId}>
      <div className="blocker__details">
        <h2 id={titleId}>{title}</h2>
        <p>{description}</p>
      </div>
      <label className="blocker__control">
        <span className="blocker__switch">
          <input
            type="checkbox"
            role="switch"
            aria-label={label}
            aria-describedby={statusId}
            checked={blocked}
            disabled={!available || loading || saving}
            onChange={(event) => onChange(event.target.checked)}
          />
          <span className="blocker__track" aria-hidden="true" />
        </span>
        <span className="blocker__status" id={statusId}>{loading && available ? 'Loading' : blocked ? 'On' : 'Off'}</span>
      </label>
      {!available && <p className="blocker__message">Load the Chrome extension to use this switch.</p>}
      {error && <p className="blocker__message" role="alert">{error}</p>}
    </section>
  )
}
