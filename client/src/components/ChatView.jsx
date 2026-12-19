import { useCallback, useEffect, useRef, useState } from 'react'

function ChatView({
  messages,
  typing,
  chatEnded,
  commonInterests,
  status,
  onSend,
  onTyping,
  onEnd,
  onNew,
}) {
  const [draft, setDraft] = useState('')
  const [actionState, setActionState] = useState('stop')
  const actionStateRef = useRef(actionState)
  const typingTimeoutRef = useRef(null)
  const messagesEndRef = useRef(null)

  useEffect(() => {
    actionStateRef.current = actionState
  }, [actionState])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, typing])

  useEffect(() => {
    return () => clearTimeout(typingTimeoutRef.current)
  }, [])

  const handleAction = useCallback(() => {
    if (chatEnded) {
      onNew()
      return
    }

    if (actionStateRef.current === 'stop') {
      actionStateRef.current = 'confirm'
      setActionState('confirm')
      return
    }

    if (actionStateRef.current === 'confirm') {
      actionStateRef.current = 'new'
      setActionState('new')
      onEnd()
      return
    }

    onNew()
  }, [chatEnded, onEnd, onNew])

  useEffect(() => {
    function handleEscape(event) {
      if (event.key !== 'Escape') return
      event.preventDefault()
      handleAction()
    }

    window.addEventListener('keydown', handleEscape)
    return () => window.removeEventListener('keydown', handleEscape)
  }, [handleAction])

  function clearTypingTimer() {
    clearTimeout(typingTimeoutRef.current)
    typingTimeoutRef.current = null
  }

  function handleDraftChange(event) {
    const nextDraft = event.target.value
    setDraft(nextDraft)
    clearTypingTimer()

    if (nextDraft.trim()) {
      onTyping(true)
      typingTimeoutRef.current = setTimeout(() => {
        onTyping(false)
        typingTimeoutRef.current = null
      }, 650)
    } else {
      onTyping(false)
    }
  }

  function sendDraft() {
    const text = draft.trim()
    if (!text || chatEnded) return

    clearTypingTimer()
    onTyping(false)
    onSend(text)
    setDraft('')
  }

  function handleDraftKeyDown(event) {
    if (event.nativeEvent.isComposing) return

    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      sendDraft()
    }
  }

  const effectiveActionState = chatEnded ? 'new' : actionState
  const actionLabel =
    effectiveActionState === 'stop'
      ? 'Stop'
      : effectiveActionState === 'confirm'
        ? 'Really?'
        : 'New'

  return (
    <main className="chat-view">
      <section className="chat-log" aria-live="polite" aria-label="Chat log">
        {commonInterests.length > 0 ? (
          <p className="system-message">
            You have these interests in common: {commonInterests.join(', ')}
          </p>
        ) : (
          <p className="system-message">
            Connected through the global FIFO queue.
          </p>
        )}

        {status && <p className="system-message">{status}</p>}

        {messages.map((message) => (
          <div className="message-line" key={message.id}>
            <span
              className={`message-label ${
                message.sender === 'you' ? 'you' : 'stranger'
              }`}
            >
              {message.sender === 'you' ? 'You:' : 'Stranger:'}
            </span>{' '}
            <span>{message.text}</span>
          </div>
        ))}

        {typing && !chatEnded && (
          <p className="typing-indicator">Stranger is typing...</p>
        )}
        <div ref={messagesEndRef} />
      </section>

      <div className="control-bar">
        <button
          type="button"
          className="stop-button"
          onClick={handleAction}
        >
          {actionLabel}
        </button>
        <textarea
          className="message-input"
          value={draft}
          onChange={handleDraftChange}
          onKeyDown={handleDraftKeyDown}
          disabled={chatEnded}
          rows={1}
          aria-label="Message"
          placeholder={
            chatEnded ? 'This chat has ended.' : 'Type a message...'
          }
        />
        <button
          type="button"
          className="send-button"
          onClick={sendDraft}
          disabled={chatEnded || !draft.trim()}
        >
          Send
        </button>
      </div>
    </main>
  )
}

export default ChatView
