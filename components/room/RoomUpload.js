'use client'
import Link from 'next/link'
import { useState } from 'react'
import { sendPack } from './transfer'
import './room.css'

export default function RoomUpload({ language }) {
  const t = (ru, en) => (language === 'en' ? en : ru)
  const [progress, setProgress] = useState(null),
    [message, setMessage] = useState(null)
  async function send(file) {
    if (!file) return
    setMessage(null)
    setProgress(0)
    try {
      await sendPack(file, setProgress)
      // a full load on purpose: the menus learn about the room too
      location.assign('/room')
    } catch (error) {
      setProgress(null)
      setMessage(
        error.code === 'NOT_A_ROOM'
          ? t('Это не файл комнаты.', 'This is not a room file.')
          : error.code === 'ROOM_NOT_SIGNED'
            ? t(
                'Файл не подписан компьютером хозяина, сайт его не примет.',
                'The file is not signed by its owner, so the site will not take it.',
              )
            : t(
                'Не получилось загрузить. Проверьте интернет и попробуйте ещё раз.',
                'The upload failed. Check the connection and try again.',
              ),
      )
    }
  }
  return (
    <main className="room room-upload">
      <Link className="room-home" href="/app">
        {t('В Chronicle', 'Back to Chronicle')}
      </Link>
      <section>
        <h1>{t('Загрузить комнату', 'Upload a room')}</h1>
        <p>
          {t(
            'Выберите файл комнаты. Увидеть её сможете только вы, под своим входом.',
            'Choose the file of your room. Only you will see it, signed in to your account.',
          )}
        </p>
        <label className="room-file" data-busy={progress !== null || undefined}>
          <input
            type="file"
            accept=".room"
            disabled={progress !== null}
            onChange={(event) => send(event.target.files[0])}
          />
          {t('Выбрать файл', 'Choose a file')}
        </label>
        {progress !== null && <progress value={progress} max={1} />}
        {message && <p role="alert">{message}</p>}
      </section>
    </main>
  )
}
