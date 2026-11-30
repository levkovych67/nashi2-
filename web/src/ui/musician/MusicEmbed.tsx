import { useState } from 'react'
import type { components } from '../../api/types.gen'
import { useCopy } from '../../core/i18n/copy'
import { musicEmbedHeight, musicEmbedSrc } from '../../core/musician/embeds'
import { ExternalLink } from './ExternalLink'
import './musician.css'

/** Nothing is requested from the music service until the visitor turns the player on. */
export function MusicEmbed({ embed }: { embed: components['schemas']['MusicEmbed'] }) {
  const t = useCopy()
  const [open, setOpen] = useState(false)
  const src = musicEmbedSrc(embed)
  const provider = t(`musician.music.provider.${embed.provider}`)
  const title = embed.title ? `${provider}: ${embed.title}` : provider
  return (
    <li className="n-musician__music-item" data-testid="musician-music-item">
      <p className="n-musician__music-title">{title}</p>
      {src && open && (
        <iframe
          src={src}
          height={musicEmbedHeight(embed)}
          loading="lazy"
          allow="encrypted-media; clipboard-write"
          referrerPolicy="strict-origin-when-cross-origin"
          title={title}
        />
      )}
      <div className="n-musician__music-actions">
        {src && !open && (
          <button type="button" className="n-button n-button--compact n-button--primary" onClick={() => setOpen(true)}>
            {t('musician.music.load', { provider })}
          </button>
        )}
        <ExternalLink href={embed.url} className="n-button n-button--compact">
          {t('musician.music.open', { provider })}
        </ExternalLink>
      </div>
    </li>
  )
}
