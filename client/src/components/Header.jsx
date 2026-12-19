function Header({ onlineCount }) {
  return (
    <header className="site-header">
      <div className="brand">StrangerTalk</div>
      <div className="tagline">Talk anonymously with someone new</div>
      <div className="online-count" aria-live="polite">
        {onlineCount}+ online now
      </div>
    </header>
  )
}

export default Header
