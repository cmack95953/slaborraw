import { Capacitor } from '@capacitor/core'

export function isNativeApp(): boolean {
  return Capacitor.isNativePlatform()
}

export async function bootNativeShell(): Promise<void> {
  if (!isNativeApp()) return
  document.documentElement.classList.add('native-shell')
  const [{ StatusBar, Style }, { SplashScreen }] = await Promise.all([
    import('@capacitor/status-bar'),
    import('@capacitor/splash-screen'),
  ])
  await StatusBar.setStyle({ style: Style.Dark }).catch(() => undefined)
  await StatusBar.setBackgroundColor({ color: '#0f172a' }).catch(() => undefined)
  await SplashScreen.hide().catch(() => undefined)
}

export async function ensureCameraPermission(): Promise<void> {
  if (!isNativeApp()) return
  const { Camera } = await import('@capacitor/camera')
  const current = await Camera.checkPermissions()
  if (current.camera === 'granted') return
  await Camera.requestPermissions({ permissions: ['camera'] })
}

export async function captureNativePhoto(): Promise<Blob | null> {
  if (!isNativeApp()) return null
  const { Camera, CameraResultType, CameraSource } = await import('@capacitor/camera')
  const photo = await Camera.getPhoto({
    quality: 90,
    resultType: CameraResultType.Uri,
    source: CameraSource.Camera,
    correctOrientation: true,
  })
  if (!photo.webPath) return null
  const response = await fetch(photo.webPath)
  return response.blob()
}
