import Link from 'next/link'

export default function LabNotFound() {
  return (
    <div className="lab-missing">
      <h1>Эксперимент не найден</h1>
      <p className="muted">Возможно, автор снял его с публикации или ссылка неполная.</p>
      <Link className="button button-secondary" href="/lab">
        Вся лента
      </Link>
    </div>
  )
}
