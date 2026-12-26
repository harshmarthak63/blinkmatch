import cors from 'cors'
import express from 'express'
import http from 'node:http'
import { Server } from 'socket.io'

const PORT = Number(process.env.PORT) || 3001
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || 'http://localhost:5173'
const TURNSTILE_SECRET_KEY =
  process.env.TURNSTILE_SECRET_KEY ||
  (process.env.NODE_ENV !== 'production'
    ? '1x0000000000000000000000000000000AA'
    : '')
const INTEREST_WAIT_MS = 3000
const MESSAGE_WINDOW_MS = 3000
const MAX_MESSAGES_PER_WINDOW = 5

const app = express()
app.use(cors({ origin: CLIENT_ORIGIN }))
app.use(express.json())

app.get('/health', (_request, response) => {
  response.json({ status: 'ok' })
})

const httpServer = http.createServer(app)
const io = new Server(httpServer, {
  cors: {
    origin: CLIENT_ORIGIN,
    methods: ['GET', 'POST'],
  },
})

const queue = []
const waitingBySocket = new Map()
const partners = new Map()
const rooms = new Map()
const roomBySocket = new Map()
const messageWindows = new Map()
const verifiedSockets = new Set()
let roomCounter = 0

function normalizeInterests(value) {
  if (!Array.isArray(value)) return []

  const normalized = []
  const seen = new Set()

  for (const item of value) {
    if (typeof item !== 'string') continue

    const interest = item.trim().toLowerCase().replace(/\s+/g, ' ')
    if (!interest || interest.length > 24 || seen.has(interest)) continue

    seen.add(interest)
    normalized.push(interest)
    if (normalized.length === 10) break
  }

  return normalized
}

function getPayload(payload) {
  return payload && typeof payload === 'object' ? payload : {}
}

async function verifyTurnstileToken(token, remoteIp) {
  if (!TURNSTILE_SECRET_KEY) {
    throw new Error('TURNSTILE_SECRET_KEY is not configured')
  }

  if (typeof token !== 'string' || token.length === 0) return false

  const body = new URLSearchParams({
    secret: TURNSTILE_SECRET_KEY,
    response: token,
  })
  if (remoteIp) body.set('remoteip', remoteIp)

  const response = await fetch(
    'https://challenges.cloudflare.com/turnstile/v0/siteverify',
    {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
      },
      body,
      signal: AbortSignal.timeout(5000),
    },
  )

  if (!response.ok) {
    throw new Error(`Turnstile returned HTTP ${response.status}`)
  }

  const result = await response.json()
  return result.success === true
}

function findCommonInterests(first, second) {
  const secondSet = new Set(second)
  return first.filter((interest) => secondSet.has(interest))
}

function emitOnlineCount() {
  io.emit('online:update', { count: io.sockets.sockets.size })
}

function removeFromQueue(socketId) {
  const entry = waitingBySocket.get(socketId)
  if (!entry) return

  clearTimeout(entry.timer)
  waitingBySocket.delete(socketId)
  const queueIndex = queue.indexOf(entry)
  if (queueIndex >= 0) queue.splice(queueIndex, 1)
}

function pairUsers(first, second) {
  if (
    waitingBySocket.get(first.socketId) !== first ||
    waitingBySocket.get(second.socketId) !== second
  ) {
    return false
  }

  removeFromQueue(first.socketId)
  removeFromQueue(second.socketId)

  const roomId = `room-${Date.now()}-${roomCounter++}`
  const commonInterests = findCommonInterests(first.interests, second.interests)

  rooms.set(roomId, { users: [first.socketId, second.socketId] })
  roomBySocket.set(first.socketId, roomId)
  roomBySocket.set(second.socketId, roomId)
  partners.set(first.socketId, second.socketId)
  partners.set(second.socketId, first.socketId)

  io.to(first.socketId).emit('chat:matched', {
    commonInterests,
    roomId,
  })
  io.to(second.socketId).emit('chat:matched', {
    commonInterests,
    roomId,
  })

  return true
}

function tryInterestMatch(entry) {
  const candidate = queue.find((waiting) => {
    if (waiting === entry) return false
    return findCommonInterests(entry.interests, waiting.interests).length > 0
  })

  if (!candidate) return false
  return pairUsers(entry, candidate)
}

function fallbackMatch(entry) {
  if (waitingBySocket.get(entry.socketId) !== entry) return

  const candidate = queue.find((waiting) => waiting !== entry)
  if (candidate) pairUsers(entry, candidate)
}

function addToQueue(socketId, interests) {
  const entry = {
    socketId,
    interests,
    timer: null,
  }

  queue.push(entry)
  waitingBySocket.set(socketId, entry)

  if (tryInterestMatch(entry)) return

  entry.timer = setTimeout(() => {
    entry.timer = null
    fallbackMatch(entry)
  }, INTEREST_WAIT_MS)
}

function endRoom(socketId, reason) {
  const partnerId = partners.get(socketId)
  const roomId = roomBySocket.get(socketId)

  if (!partnerId || !roomId) return false

  partners.delete(socketId)
  partners.delete(partnerId)
  roomBySocket.delete(socketId)
  roomBySocket.delete(partnerId)
  rooms.delete(roomId)

  if (reason === 'stopped') {
    io.to(socketId).emit('chat:ended', { reason, initiator: true })
    io.to(partnerId).emit('chat:ended', { reason, initiator: false })
  } else {
    io.to(partnerId).emit('chat:partner-disconnected', { reason })
  }

  return true
}

function isRateLimited(socketId) {
  const now = Date.now()
  const timestamps = (messageWindows.get(socketId) || []).filter(
    (timestamp) => now - timestamp < MESSAGE_WINDOW_MS,
  )

  if (timestamps.length >= MAX_MESSAGES_PER_WINDOW) {
    messageWindows.set(socketId, timestamps)
    return true
  }

  timestamps.push(now)
  messageWindows.set(socketId, timestamps)
  return false
}

io.on('connection', (socket) => {
  emitOnlineCount()

  socket.on('chat:start', async (rawPayload = {}) => {
    const payload = getPayload(rawPayload)

    if (waitingBySocket.has(socket.id) || partners.has(socket.id)) {
      socket.emit('chat:error', {
        message: 'You are already searching or chatting.',
      })
      return
    }

    if (!verifiedSockets.has(socket.id)) {
      try {
        const verified = await verifyTurnstileToken(
          payload.turnstileToken,
          socket.handshake.address,
        )

        if (!verified) {
          socket.emit('chat:verification-failed', {
            message: 'Human verification failed. Please try again.',
          })
          return
        }
      } catch (error) {
        console.error('Turnstile verification error:', error)
        socket.emit('chat:verification-failed', {
          message:
            'Human verification is temporarily unavailable. Please try again.',
        })
        return
      }

      verifiedSockets.add(socket.id)
    }

    const interests = normalizeInterests(payload.interests)
    socket.emit('chat:searching')
    addToQueue(socket.id, interests)
  })

  socket.on('chat:message', (rawPayload = {}) => {
    const payload = getPayload(rawPayload)

    const partnerId = partners.get(socket.id)
    if (!partnerId) {
      socket.emit('chat:error', { message: 'You are not in an active chat.' })
      return
    }

    if (typeof payload.text !== 'string') {
      socket.emit('chat:error', { message: 'Message text is required.' })
      return
    }

    const text = payload.text.trim()
    if (!text) {
      socket.emit('chat:error', { message: 'Message cannot be empty.' })
      return
    }

    if (text.length > 2000) {
      socket.emit('chat:error', {
        message: 'Message is too long (maximum 2000 characters).',
      })
      return
    }

    if (isRateLimited(socket.id)) {
      socket.emit('chat:error', {
        message: 'Slow down — you are sending messages too quickly.',
      })
      return
    }

    io.to(socket.id).emit('chat:message', { sender: 'you', text })
    io.to(partnerId).emit('chat:message', { sender: 'stranger', text })
  })

  socket.on('chat:typing', (rawPayload = {}) => {
    const payload = getPayload(rawPayload)

    const partnerId = partners.get(socket.id)
    if (!partnerId || typeof payload.isTyping !== 'boolean') return

    io.to(partnerId).emit('chat:typing', {
      isTyping: payload.isTyping,
    })
  })

  socket.on('chat:end', () => {
    if (!endRoom(socket.id, 'stopped')) {
      socket.emit('chat:error', { message: 'There is no active chat to stop.' })
    }
  })

  socket.on('disconnect', () => {
    removeFromQueue(socket.id)
    messageWindows.delete(socket.id)
    verifiedSockets.delete(socket.id)
    endRoom(socket.id, 'disconnected')
    emitOnlineCount()
  })
})

httpServer.listen(PORT, () => {
  console.log(`Server listening on http://localhost:${PORT}`)
})
