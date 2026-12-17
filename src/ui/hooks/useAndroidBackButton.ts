import { App } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { useEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

type BackHandler = () => boolean

const registeredBackHandlers: Array<{ id: number; handler: BackHandler }> = []
let nextHandlerId = 1

/**
 * Registers a temporary highest-priority hardware Back handler (e.g., open modal
 * or active quiz session exit confirmation). Returning `true` consumes the event.
 */
export function useBackButtonHandler(
  handler: BackHandler,
  enabled: boolean = true,
): void {
  const handlerRef = useRef(handler)
  handlerRef.current = handler

  useEffect(() => {
    if (!enabled) return
    const id = nextHandlerId++
    const entry = {
      id,
      handler: () => handlerRef.current(),
    }
    registeredBackHandlers.push(entry)
    return () => {
      const idx = registeredBackHandlers.findIndex((item) => item.id === id)
      if (idx >= 0) {
        registeredBackHandlers.splice(idx, 1)
      }
    }
  }, [enabled])
}

/**
 * Centralized Android hardware Back / edge-swipe listener mounted at App root.
 * - Consumes registered modal or active-session handlers first.
 * - On non-home tabs (/review, /words, /profile), navigates back to /.
 * - Only on / root with no modal open: calls App.minimizeApp().
 */
export function useAndroidBackButton(): void {
  const location = useLocation()
  const navigate = useNavigate()
  const pathnameRef = useRef(location.pathname)
  pathnameRef.current = location.pathname

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return

    let disposed = false
    let removeListener: (() => Promise<void>) | null = null

    void App.addListener('backButton', () => {
      for (let i = registeredBackHandlers.length - 1; i >= 0; i -= 1) {
        if (registeredBackHandlers[i].handler()) {
          return
        }
      }

      const currentPath = pathnameRef.current
      if (currentPath !== '/') {
        navigate('/')
        return
      }

      void App.minimizeApp()
    }).then((handle) => {
      if (disposed) {
        void handle.remove()
      } else {
        removeListener = () => handle.remove()
      }
    })

    return () => {
      disposed = true
      if (removeListener) {
        void removeListener()
      }
    }
  }, [navigate])
}
