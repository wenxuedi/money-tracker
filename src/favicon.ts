// The signed-in Google profile photo doubles as the app logo and favicon.
// The URL is kept on this device so both show right away on the next visit.

export const PROFILE_PICTURE_KEY = 'money-tracker-profile-picture-v1'
const DEFAULT_FAVICON = `${import.meta.env.BASE_URL}favicon.svg`

export const readProfilePicture = () => {
  const stored = localStorage.getItem(PROFILE_PICTURE_KEY) ?? ''
  return stored.startsWith('https://') ? stored : ''
}

/** Point the tab icon at the profile photo, cropped to a circle when the image allows it. */
export const setFavicon = (picture: string) => {
  let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
  if (!link) {
    link = document.createElement('link')
    link.rel = 'icon'
    document.head.append(link)
  }
  const icon = link
  const apply = (href: string, type: string) => {
    icon.type = type
    icon.href = href
  }
  if (!picture) return apply(DEFAULT_FAVICON, 'image/svg+xml')
  icon.referrerPolicy = 'no-referrer'
  const image = new Image()
  image.crossOrigin = 'anonymous'
  image.referrerPolicy = 'no-referrer'
  image.onload = () => {
    try {
      const canvas = document.createElement('canvas')
      canvas.width = 64
      canvas.height = 64
      const context = canvas.getContext('2d')!
      context.beginPath()
      context.arc(32, 32, 32, 0, Math.PI * 2)
      context.clip()
      context.drawImage(image, 0, 0, 64, 64)
      apply(canvas.toDataURL('image/png'), 'image/png')
    } catch {
      apply(picture, '')
    }
  }
  image.onerror = () => apply(picture, '')
  image.src = picture
}
