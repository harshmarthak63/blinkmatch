import { useState } from 'react'

function HomeView({ isSearching, notice, onStart }) {
  const [interestInput, setInterestInput] = useState('')
  const [interests, setInterests] = useState([])

  function addInterest(rawInterest) {
    const interest = rawInterest.trim().toLowerCase().replace(/\s+/g, ' ')
    if (!interest || interest.length > 24) return

    setInterests((current) =>
      current.includes(interest) || current.length >= 10
        ? current
        : [...current, interest],
    )
  }

  function handleInterestKeyDown(event) {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault()
      addInterest(interestInput)
      setInterestInput('')
    }
  }

  function removeInterest(interestToRemove) {
    setInterests((current) =>
      current.filter((interest) => interest !== interestToRemove),
    )
  }

  function handleStart() {
    if (!isSearching) onStart(interests)
  }

  return (
    <main className="home-view">
      <section className="home-card" aria-labelledby="home-title">
        <h1 id="home-title">Talk to a stranger</h1>
        <p className="home-intro">
          Start a random one-on-one text chat. No account, no profile, no
          history.
        </p>

        <div className="interest-section">
          <label htmlFor="interest-input">
            Add optional interests
            <span className="field-hint">Press Enter or comma to add</span>
          </label>
          <div className="interest-input-row">
            <input
              id="interest-input"
              type="text"
              value={interestInput}
              onChange={(event) => setInterestInput(event.target.value)}
              onKeyDown={handleInterestKeyDown}
              disabled={isSearching}
              maxLength={24}
              placeholder="music, games, books..."
            />
          </div>
          {interests.length > 0 && (
            <div className="tag-list" aria-label="Selected interests">
              {interests.map((interest) => (
                <span className="tag" key={interest}>
                  {interest}
                  <button
                    type="button"
                    onClick={() => removeInterest(interest)}
                    disabled={isSearching}
                    aria-label={`Remove ${interest}`}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        {notice && <p className="notice">{notice}</p>}
        {isSearching && (
          <p className="search-status" aria-live="polite">
            Searching for someone...
          </p>
        )}

        <button
          type="button"
          className="primary-button"
          onClick={handleStart}
          disabled={isSearching}
        >
          {isSearching ? 'Searching...' : 'Start Text Chat'}
        </button>
      </section>
    </main>
  )
}

export default HomeView
