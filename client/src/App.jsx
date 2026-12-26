import { useCallback, useEffect, useRef, useState } from 'react'
import ChatView from './components/ChatView.jsx'
import Header from './components/Header.jsx'
import HomeView from './components/HomeView.jsx'
import TurnstileGate from './components/TurnstileGate.jsx'
import { socket } from './socket.js'

let messageId = 0

function App() {
  const [onlineCount, setOnlineCount] = useState(0)
  const [view, setView] = useState('home')
  const [messages, setMessages] = useState([])
  const [typing, setTyping] = useState(false)
  const [chatEnded, setChatEnded] = useState(false)
  const [commonInterests, setCommonInterests] = useState([])
  const [notice, setNotice] = useState('')
  const [humanVerified, setHumanVerified] = useState(false)
  const interestsRef = useRef([])
  const turnstileTokenRef = useRef('')

  const handleVerified = useCallback((token) => {
    turnstileTokenRef.current = token
    setHumanVerified(true)
  }, [])

  const handleTurnstileExpired = useCallback(() => {
    turnstileTokenRef.current = ''
    setHumanVerified(false)
  }, [])

  useEffect(() => {
    if (!humanVerified) return undefined

    function handleOnlineUpdate(payload = {}) {
      if (typeof payload.count === 'number') setOnlineCount(payload.count)
    }

    function handleSearching() {
      setView('searching')
      setNotice('')
    }

    function handleMatched(payload = {}) {
      setMessages([])
      setTyping(false)
      setChatEnded(false)
      setCommonInterests(
        Array.isArray(payload.commonInterests)
          ? payload.commonInterests
          : [],
      )
      setNotice('')
      setView('chat')
    }

    function handleMessage(payload = {}) {
      if (
        (payload.sender !== 'you' && payload.sender !== 'stranger') ||
        typeof payload.text !== 'string'
      ) {
        return
      }

      setMessages((current) => [
        ...current,
        {
          id: messageId++,
          sender: payload.sender,
          text: payload.text,
        },
      ])
    }

    function handleTyping(payload = {}) {
      setTyping(Boolean(payload.isTyping))
    }

    function handleChatEnded(payload = {}) {
      setTyping(false)
      setChatEnded(true)
      setNotice(
        payload.reason === 'stopped' && payload.initiator
          ? 'You ended the chat.'
          : 'Stranger has disconnected.',
      )
    }

    function handlePartnerDisconnected() {
      setTyping(false)
      setChatEnded(true)
      setNotice('Stranger has disconnected.')
    }

    function handleError(payload = {}) {
      setNotice(
        typeof payload.message === 'string'
          ? payload.message
          : 'Something went wrong.',
      )
    }

    function handleVerificationFailed(payload = {}) {
      turnstileTokenRef.current = ''
      setHumanVerified(false)
      setView('home')
      setNotice(
        typeof payload.message === 'string'
          ? payload.message
          : 'Human verification failed. Please try again.',
      )
    }

    function handleDisconnect() {
      turnstileTokenRef.current = ''
      setHumanVerified(false)
      setView('home')
      setNotice('Connection lost. Complete the human check to reconnect.')
    }

    socket.on('online:update', handleOnlineUpdate)
    socket.on('chat:searching', handleSearching)
    socket.on('chat:matched', handleMatched)
    socket.on('chat:message', handleMessage)
    socket.on('chat:typing', handleTyping)
    socket.on('chat:ended', handleChatEnded)
    socket.on('chat:partner-disconnected', handlePartnerDisconnected)
    socket.on('chat:error', handleError)
    socket.on('chat:verification-failed', handleVerificationFailed)
    socket.on('disconnect', handleDisconnect)
    socket.connect()

    return () => {
      socket.off('online:update', handleOnlineUpdate)
      socket.off('chat:searching', handleSearching)
      socket.off('chat:matched', handleMatched)
      socket.off('chat:message', handleMessage)
      socket.off('chat:typing', handleTyping)
      socket.off('chat:ended', handleChatEnded)
      socket.off('chat:partner-disconnected', handlePartnerDisconnected)
      socket.off('chat:error', handleError)
      socket.off('chat:verification-failed', handleVerificationFailed)
      socket.off('disconnect', handleDisconnect)
      socket.disconnect()
    }
  }, [humanVerified])

  const startChat = useCallback((nextInterests) => {
    interestsRef.current = nextInterests
    setMessages([])
    setTyping(false)
    setChatEnded(false)
    setCommonInterests([])
    setNotice('')
    setView('searching')
    socket.emit('chat:start', {
      interests: nextInterests,
      turnstileToken: turnstileTokenRef.current,
    })
  }, [])

  const startNewChat = useCallback(() => {
    setMessages([])
    setTyping(false)
    setChatEnded(false)
    setCommonInterests([])
    setNotice('')
    setView('searching')
    socket.emit('chat:start', {
      interests: interestsRef.current,
      turnstileToken: turnstileTokenRef.current,
    })
  }, [])

  const sendMessage = useCallback((text) => {
    socket.emit('chat:message', { text })
  }, [])

  const sendTyping = useCallback((isTyping) => {
    socket.emit('chat:typing', { isTyping })
  }, [])

  const endChat = useCallback(() => {
    socket.emit('chat:end')
  }, [])

  if (!humanVerified) {
    return (
      <TurnstileGate
        onVerified={handleVerified}
        onExpired={handleTurnstileExpired}
      />
    )
  }

  return (
    <div className="app-shell">
      <Header onlineCount={onlineCount} />
      {view === 'chat' ? (
        <ChatView
          messages={messages}
          typing={typing}
          chatEnded={chatEnded}
          commonInterests={commonInterests}
          status={notice}
          onSend={sendMessage}
          onTyping={sendTyping}
          onEnd={endChat}
          onNew={startNewChat}
        />
      ) : (
        <HomeView
          isSearching={view === 'searching'}
          notice={notice}
          onStart={startChat}
        />
      )}
    </div>
  )
}

export default App
