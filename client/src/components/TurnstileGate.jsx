import { useEffect, useRef, useState } from 'react'

const TURNSTILE_SCRIPT_ID = 'cloudflare-turnstile-script'
const TURNSTILE_SCRIPT_URL =
  'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
const TEST_SITE_KEY = '1x00000000000000000000AA'

function loadTurnstileScript() {
  if (window.turnstile) return Promise.resolve()

  const existingScript = document.getElementById(TURNSTILE_SCRIPT_ID)
  if (existingScript) {
    return new Promise((resolve, reject) => {
      existingScript.addEventListener('load', resolve, { once: true })
      existingScript.addEventListener('error', reject, { once: true })
    })
  }

  return new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.id = TURNSTILE_SCRIPT_ID
    script.src = TURNSTILE_SCRIPT_URL
    script.async = true
    script.defer = true
    script.addEventListener('load', resolve, { once: true })
    script.addEventListener('error', reject, { once: true })
    document.head.appendChild(script)
  })
}

function TurnstileGate({ onVerified, onExpired }) {
  const containerRef = useRef(null)
  const siteKey =
    import.meta.env.VITE_TURNSTILE_SITE_KEY ||
    (import.meta.env.DEV ? TEST_SITE_KEY : '')
  const [status, setStatus] = useState(
    siteKey ? 'loading' : 'configuration-error',
  )

  useEffect(() => {
    let cancelled = false
    let widgetId

    if (!siteKey) return undefined

    loadTurnstileScript()
      .then(() => {
        if (cancelled || !containerRef.current) return

        widgetId = window.turnstile.render(containerRef.current, {
          sitekey: siteKey,
          theme: 'light',
          callback: (token) => {
            setStatus('verified')
            onVerified(token)
          },
          'expired-callback': () => {
            setStatus('expired')
            onExpired()
          },
          'error-callback': () => {
            setStatus('error')
          },
        })
        setStatus('ready')
      })
      .catch(() => {
        if (!cancelled) setStatus('error')
      })

    return () => {
      cancelled = true
      if (widgetId !== undefined && window.turnstile) {
        window.turnstile.remove(widgetId)
      }
    }
  }, [onExpired, onVerified, siteKey])

  return (
    <main className="human-check-view">
      <section className="human-check-card" aria-labelledby="human-check-title">
        <div className="brand">Blinkmatch</div>
        <h1 id="human-check-title">Human check</h1>
        <p>
          Complete this quick privacy-friendly check before entering anonymous
          chat.
        </p>
        <div
          ref={containerRef}
          className="turnstile-container"
          aria-label="Cloudflare human verification"
        />
        {status === 'loading' && (
          <p className="human-check-status">Loading protection...</p>
        )}
        {status === 'expired' && (
          <p className="human-check-status">
            The check expired. Please complete it again.
          </p>
        )}
        {status === 'error' && (
          <p className="human-check-status">
            Protection could not load. Refresh the page to try again.
          </p>
        )}
        {status === 'configuration-error' && (
          <p className="human-check-status">
            Human protection is not configured for this deployment.
          </p>
        )}
      </section>
    </main>
  )
}

export default TurnstileGate
