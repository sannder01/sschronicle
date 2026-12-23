'use client'
// Checks on every opening (and return to the app) that notifications are still on here.
import { useEffect } from 'react'
import { toast } from 'sonner'
import { useApp } from '@/components/AppContext'
import { api } from '@/lib/client'
import { restorePush, subscribeHere } from '@/components/push'

export default function PushKeeper() {
  const { user, t } = useApp()
  const userId = user?.id
  useEffect(() => {
    if (!userId) return
    let running = false,
      asked = false
    async function turnOn() {
      try {
        if ((await Notification.requestPermission()) !== 'granted') return
        await subscribeHere(userId, (await api('/api/push')).public_key)
        toast.success(t('Уведомления снова включены', 'Notifications are on again'))
      } catch {
        toast.error(t('Не получилось включить уведомления', 'Could not turn notifications on'))
      }
    }
    async function check() {
      if (running || document.visibilityState !== 'visible') return
      running = true
      try {
        const result = await restorePush(userId)
        if (result === 'restored')
          toast.success(t('Уведомления снова включены', 'Notifications are on again'), {
            description: t(
              'Браузер отключил их сам, Chronicle вернул',
              'The browser had dropped them, Chronicle put them back',
            ),
          })
        else if (result === 'ask' && !asked) {
          asked = true
          toast(t('Уведомления на этом устройстве отключились', 'Notifications went off here'), {
            duration: 15000,
            action: { label: t('Включить', 'Turn on'), onClick: turnOn },
          })
        }
      } catch {
        // offline or the push service is down: the next opening tries again
      } finally {
        running = false
      }
    }
    check()
    document.addEventListener('visibilitychange', check)
    return () => document.removeEventListener('visibilitychange', check)
    // `t` only changes with the language
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId])
  return null
}
