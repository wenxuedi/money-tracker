import { useState } from 'react'
import { TrendingUp } from 'lucide-react'

/** App logo: the profile photo when there is one, the trend mark otherwise or if the photo fails. */
export function BrandMark({ picture }: { picture: string }) {
  const [failed, setFailed] = useState('')
  return (
    <span className="brand-mark">
      {picture && failed !== picture
        ? <img src={picture} alt="" referrerPolicy="no-referrer" onError={() => setFailed(picture)} />
        : <TrendingUp size={15} strokeWidth={2.4} />}
    </span>
  )
}
