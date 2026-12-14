export function RpgNovelLine({ line }) {
  if (!line) return null
  return (
    <div className="leitstand-rpg-novel" data-testid="rpg-novel-line" style={{ position: 'absolute', left: 12, bottom: 12, zIndex: 5, padding: '6px 10px', background: 'rgba(0,0,0,.6)', color: '#fff', borderRadius: 6, maxWidth: '60%' }}>
      <span className="leitstand-rpg-speaker">{line.speaker}</span>
      <span className="leitstand-rpg-text">{line.text}</span>
    </div>
  )
}
