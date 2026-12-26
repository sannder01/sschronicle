'use client'
import { useState } from 'react'
import { createMock } from '../data/mock'
import World from './World'

/** The open page: the whole world on invented records. Nothing is sent anywhere. */
export default function Demo({ first }) {
  const [mock] = useState(createMock)
  return <World base="/world-demo" first={first} demo api={mock.api} profile={mock.profile} user={mock.profile.user} />
}
